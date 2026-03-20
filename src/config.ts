// 环境变量校验与加载

import dotenv from "dotenv";

dotenv.config();

/** 默认 HTTP 监听端口 */
const DEFAULT_PORT = 3000;

/** 默认 CLI 执行超时（毫秒） */
const DEFAULT_CLAUDE_EXEC_TIMEOUT_MS = 300000;

/** 默认 LLM API base URL */
const DEFAULT_LLM_API_BASE_URL = "https://api.openai.com/v1";

/** 默认 LLM 模型 */
const DEFAULT_LLM_MODEL = "claude-haiku-4-5-20251001";

/** 默认日志级别 */
const DEFAULT_LOG_LEVEL = "info";

/** 默认 Redis 端口 */
const DEFAULT_REDIS_PORT = 6379;

/** 所有必需环境变量名称列表 */
export const REQUIRED_ENV_VARS = [
  "REDIS_HOST",
  "AUTH_TOKEN",
] as const;

/**
 * 校验所有必需环境变量是否存在。
 * 若有缺失，输出包含变量名的错误信息并退出进程。
 */
export function validateRequiredEnvVars(): void {
  const missing = REQUIRED_ENV_VARS.filter((key) => !process.env[key]);

  if (missing.length > 0) {
    for (const key of missing) {
      // eslint-disable-next-line no-console -- 启动校验阶段允许输出到 stderr
      console.error(`[config] 缺少必需环境变量: ${key}`);
    }
    process.exit(1);
  }
}

validateRequiredEnvVars();

/**
 * 类型化的应用配置对象，从环境变量加载。
 *
 * @property port - HTTP 监听端口，默认 3000
 * @property redisHost - Redis 主机地址
 * @property redisPort - Redis 端口，默认 6379
 * @property redisUser - Redis 用户名（可选）
 * @property redisPassword - Redis 密码（可选）
 * @property claudeExecTimeoutMs - Claude CLI 执行超时（毫秒），默认 300000
 * @property llmApiKey - LLM API 密钥（设置后优先使用 API，否则 fallback 到 CLI）
 * @property llmApiBaseUrl - LLM API base URL
 * @property llmModel - 使用的模型 ID
 * @property logLevel - 日志级别，默认 "info"
 * @property authToken - Bearer token 鉴权凭据
 * @property workspaceFile - 知识库文件路径，执行前注入为上下文，默认 ./workspace.md
 */
export const config = {
  port: process.env["PORT"] ? parseInt(process.env["PORT"], 10) : DEFAULT_PORT,
  redisHost: process.env["REDIS_HOST"] as string,
  redisPort: process.env["REDIS_PORT"]
    ? parseInt(process.env["REDIS_PORT"], 10)
    : DEFAULT_REDIS_PORT,
  redisUser: process.env["REDIS_USER"],
  redisPassword: process.env["REDIS_PASSWORD"],
  claudeExecTimeoutMs: process.env["CLAUDE_EXEC_TIMEOUT_MS"]
    ? parseInt(process.env["CLAUDE_EXEC_TIMEOUT_MS"], 10)
    : DEFAULT_CLAUDE_EXEC_TIMEOUT_MS,
  llmApiKey: process.env["LLM_API_KEY"],
  llmApiBaseUrl: process.env["LLM_API_BASE_URL"] ?? DEFAULT_LLM_API_BASE_URL,
  llmModel: process.env["LLM_MODEL"] ?? DEFAULT_LLM_MODEL,
  logLevel: process.env["LOG_LEVEL"] ?? DEFAULT_LOG_LEVEL,
  authToken: process.env["AUTH_TOKEN"] as string,
  workspaceFile: process.env["WORKSPACE_FILE"] ?? "./workspace.md",
  projectsFile: process.env["PROJECTS_FILE"] ?? "./projects.local.json",
} as const;
