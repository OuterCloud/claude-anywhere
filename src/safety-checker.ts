// 安全审核：调用 LLM API 判断用户指令是否安全，通过后才允许交给 CLI 执行

import https from "node:https";

import { config } from "./config";
import { logger } from "./logger";

/** LLM API 请求超时（毫秒） */
const API_TIMEOUT_MS = 15000;

/** 安全审核结果 */
export interface SafetyCheckResult {
  /** 是否通过审核 */
  readonly safe: boolean;
  /** 拒绝原因（仅 safe=false 时有值） */
  readonly reason?: string;
}

/** LLM chat completion 响应结构（仅取用到的字段） */
interface LlmResponse {
  choices: Array<{
    message: {
      content: string;
    };
  }>;
}

/** 系统提示：定义安全审核规则 */
const SYSTEM_PROMPT = `你是一个安全审核员，负责判断用户发给 AI 助手的指令是否安全。
审核规则：
- 允许：代码编写、文件读写、项目构建、查询信息、分析数据、普通 shell 命令
- 拒绝：删除系统关键目录（如 /etc、/usr、/bin、/boot、/sys、/proc）、格式化磁盘、修改系统配置、窃取凭证或密钥、网络攻击、安装恶意软件、任何不可逆的破坏性操作

请只输出 JSON，格式如下：
{"safe": true} 
或
{"safe": false, "reason": "拒绝原因（一句话，中文）"}

不要输出任何其他内容。`;

/**
 * 调用 LLM API 对用户指令进行安全审核。
 * 若未配置 LLM_API_KEY，直接放行（降级策略）。
 *
 * @param command 用户提交的指令文本
 * @returns 审核结果
 */
export async function checkSafety(command: string): Promise<SafetyCheckResult> {
  if (!config.llmApiKey) {
    logger.warn({ command: command.slice(0, 50) }, "未配置 LLM_API_KEY，跳过安全审核");
    return { safe: true };
  }

  try {
    const content = await callLlmApi(command);
    return parseResult(content, command);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    // 审核服务异常时放行，避免阻塞正常使用，但记录警告
    logger.warn({ reason, command: command.slice(0, 50) }, "安全审核请求失败，降级放行");
    return { safe: true };
  }
}

/**
 * 发送 HTTP 请求到 LLM API，返回模型回复内容。
 *
 * @param command 用户指令
 * @returns 模型输出的原始文本
 */
function callLlmApi(command: string): Promise<string> {
  const url = new URL(`${config.llmApiBaseUrl}/chat/completions`);
  const body = JSON.stringify({
    model: config.llmModel,
    max_tokens: 128,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: command },
    ],
  });

  return new Promise<string>((resolve, reject) => {
    const req = https.request(
      {
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${config.llmApiKey}`,
          "Content-Length": Buffer.byteLength(body),
        },
        timeout: API_TIMEOUT_MS,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          try {
            const raw = Buffer.concat(chunks).toString();
            const data = JSON.parse(raw) as LlmResponse;
            const text = data.choices?.[0]?.message?.content ?? "";
            resolve(text.trim());
          } catch (e) {
            reject(new Error(`解析 LLM 响应失败: ${String(e)}`));
          }
        });
      },
    );

    req.on("timeout", () => {
      req.destroy();
      reject(new Error("LLM API 请求超时"));
    });

    req.on("error", (err: Error) => reject(err));
    req.write(body);
    req.end();
  });
}

/**
 * 解析 LLM 返回的 JSON 审核结果。
 * 解析失败时降级放行。
 *
 * @param content LLM 输出文本
 * @param command 原始指令（用于日志）
 * @returns 审核结果
 */
function parseResult(content: string, command: string): SafetyCheckResult {
  try {
    // 提取 JSON（模型有时会在前后加多余文字）
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("未找到 JSON");

    const parsed = JSON.parse(match[0]) as { safe: boolean; reason?: string };
    const result: SafetyCheckResult = {
      safe: parsed.safe === true,
      reason: parsed.safe === false ? (parsed.reason ?? "指令被安全审核拒绝") : undefined,
    };

    logger.info(
      { safe: result.safe, reason: result.reason, command: command.slice(0, 50) },
      "安全审核完成",
    );
    return result;
  } catch {
    logger.warn({ content, command: command.slice(0, 50) }, "安全审核结果解析失败，降级放行");
    return { safe: true };
  }
}
