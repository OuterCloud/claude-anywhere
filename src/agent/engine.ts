// Agent Engine：封装 Claude Agent SDK 的 query() 调用

import { config } from "../config";
import { logger } from "../logger";
import { createSafetyHooks, getAllowedTools, type PermissionLevel } from "./safety";

/** Agent 执行结果 */
export interface AgentResult {
  /** 最终文本回复 */
  text: string;
  /** 会话 ID（用于后续 resume） */
  sessionId: string;
  /** 是否成功 */
  success: boolean;
  /** 错误信息（如有） */
  error?: string;
  /** 耗时（毫秒） */
  durationMs: number;
  /** 消耗的 USD */
  costUsd: number;
}

/** 执行进度回调 */
export type ProgressCallback = (text: string) => void;

/** Agent query 参数 */
export interface AgentQueryParams {
  /** 用户消息 */
  prompt: string;
  /** 系统提示（注入记忆/上下文） */
  systemPrompt?: string;
  /** 恢复之前的会话 */
  resumeSessionId?: string;
  /** 工作目录 */
  cwd?: string;
  /** 进度回调 */
  onProgress?: ProgressCallback;
  /** 用户权限等级 */
  permission?: PermissionLevel;
}

/**
 * 动态加载 Agent SDK（ESM 模块需要 dynamic import）。
 */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
async function loadSDK() {
  const sdk = await import("@anthropic-ai/claude-agent-sdk");
  return sdk;
}

/**
 * 执行 Agent 查询。
 * 封装了 Agent SDK 的 query()，处理流式输出、超时、错误。
 */
export async function executeAgent(params: AgentQueryParams): Promise<AgentResult> {
  const startTime = Date.now();
  const { query } = await loadSDK();

  const abortController = new AbortController();
  const timeout = setTimeout(() => {
    abortController.abort();
  }, config.agentTimeoutMs);

  try {
    const permission = params.permission ?? "readonly";
    const safetyHooks = createSafetyHooks(permission);

    const q = query({
      prompt: params.prompt,
      options: {
        abortController,
        cwd: params.cwd ?? process.cwd(),
        maxTurns: config.agentMaxTurns,
        systemPrompt: params.systemPrompt,
        resume: params.resumeSessionId,
        allowedTools: getAllowedTools(permission),
        permissionMode: "acceptEdits",
        hooks: {
          PreToolUse: safetyHooks,
        },
      },
    });

    let resultText = "";
    let sessionId = "";
    let success = false;
    let costUsd = 0;
    let error: string | undefined;

    for await (const message of q) {
      if (message.type === "assistant") {
        // 提取文本内容用于进度回调
        if (params.onProgress && message.message?.content) {
          for (const block of message.message.content) {
            if ("text" in block && block.text) {
              params.onProgress(block.text);
            }
          }
        }
      } else if (message.type === "result") {
        sessionId = message.session_id;
        costUsd = message.total_cost_usd;
        if (message.subtype === "success") {
          resultText = message.result;
          success = true;
        } else {
          success = false;
          error = message.subtype;
          if ("errors" in message && message.errors?.length) {
            error = message.errors.join("; ");
          }
        }
      }
    }

    return {
      text: resultText || error || "(no output)",
      sessionId,
      success,
      error,
      durationMs: Date.now() - startTime,
      costUsd,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    logger.error({ error: reason }, "Agent 执行异常");
    return {
      text: `Agent error: ${reason}`,
      sessionId: "",
      success: false,
      error: reason,
      durationMs: Date.now() - startTime,
      costUsd: 0,
    };
  } finally {
    clearTimeout(timeout);
  }
}
