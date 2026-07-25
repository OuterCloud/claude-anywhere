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

/** 默认 Agent 最大迭代次数 */
const DEFAULT_AGENT_MAX_TURNS = 50;

/** 默认 Agent 超时（毫秒） */
const DEFAULT_AGENT_TIMEOUT_MS = 600000;

/**
 * 校验指定的环境变量是否存在。
 * 若有缺失，输出包含变量名的错误信息并退出进程。
 */
export function validateEnvVars(vars: readonly string[]): void {
  const missing = vars.filter((key) => !process.env[key]);

  if (missing.length > 0) {
    for (const key of missing) {
      // eslint-disable-next-line no-console -- 启动校验阶段允许输出到 stderr
      console.error(`[config] 缺少必需环境变量: ${key}`);
    }
    process.exit(1);
  }
}

/** 向后兼容别名 */
export const validateRequiredEnvVars = (): void => validateEnvVars(REQUIRED_ENV_VARS);

/** Web/Worker 模式的必需环境变量 */
export const REQUIRED_ENV_VARS = [
  "REDIS_HOST",
  "AUTH_TOKEN",
] as const;

/** 飞书 Bot 模式的必需环境变量 */
export const FEISHU_REQUIRED_ENV_VARS = [
  "FEISHU_APP_ID",
  "FEISHU_APP_SECRET",
] as const;

// 根据入口模式决定校验哪些环境变量
// 飞书模式通过 src/feishu/index.ts 启动，不需要 REDIS_HOST/AUTH_TOKEN
const isFeishuMode = process.env["FEISHU_MODE"] === "1";
if (!isFeishuMode) {
  validateEnvVars(REQUIRED_ENV_VARS);
}

function parseCommaSeparated(value: string | undefined): string[] {
  if (!value) return [];
  return value.split(",").map((s) => s.trim()).filter(Boolean);
}

/**
 * 类型化的应用配置对象，从环境变量加载。
 */
export const config = {
  // === HTTP 服务 ===
  port: process.env["PORT"] ? parseInt(process.env["PORT"], 10) : DEFAULT_PORT,

  // === Redis ===
  redisHost: process.env["REDIS_HOST"] ?? "",
  redisPort: process.env["REDIS_PORT"]
    ? parseInt(process.env["REDIS_PORT"], 10)
    : DEFAULT_REDIS_PORT,
  redisUser: process.env["REDIS_USER"],
  redisPassword: process.env["REDIS_PASSWORD"],

  // === Claude CLI ===
  claudeExecTimeoutMs: process.env["CLAUDE_EXEC_TIMEOUT_MS"]
    ? parseInt(process.env["CLAUDE_EXEC_TIMEOUT_MS"], 10)
    : DEFAULT_CLAUDE_EXEC_TIMEOUT_MS,

  // === LLM Safety Checker ===
  llmApiKey: process.env["LLM_API_KEY"],
  llmApiBaseUrl: process.env["LLM_API_BASE_URL"] ?? DEFAULT_LLM_API_BASE_URL,
  llmModel: process.env["LLM_MODEL"] ?? DEFAULT_LLM_MODEL,

  // === 通用 ===
  logLevel: process.env["LOG_LEVEL"] ?? DEFAULT_LOG_LEVEL,
  authToken: process.env["AUTH_TOKEN"] ?? "",
  workspaceFile: process.env["WORKSPACE_FILE"] ?? "./workspace.md",
  projectsFile: process.env["PROJECTS_FILE"] ?? "./projects.local.json",

  // === 飞书 ===
  feishuAppId: process.env["FEISHU_APP_ID"] ?? "",
  feishuAppSecret: process.env["FEISHU_APP_SECRET"] ?? "",
  feishuEncryptKey: process.env["FEISHU_ENCRYPT_KEY"] ?? "",

  // === Agent ===
  agentMaxTurns: process.env["AGENT_MAX_TURNS"]
    ? parseInt(process.env["AGENT_MAX_TURNS"], 10)
    : DEFAULT_AGENT_MAX_TURNS,
  agentTimeoutMs: process.env["AGENT_TIMEOUT_MS"]
    ? parseInt(process.env["AGENT_TIMEOUT_MS"], 10)
    : DEFAULT_AGENT_TIMEOUT_MS,

  // === 记忆 ===
  sqliteDbPath: process.env["SQLITE_DB_PATH"] ?? "./data/memory.db",
  knowledgePath: process.env["KNOWLEDGE_PATH"] ?? "./knowledge",

  // === 权限 ===
  authorizedUsers: parseCommaSeparated(process.env["AUTHORIZED_USERS"]),
  adminUsers: parseCommaSeparated(process.env["ADMIN_USERS"]),

  // === 安全沙箱 ===
  allowedWorkDirs: parseCommaSeparated(process.env["ALLOWED_WORK_DIRS"]),
  contextPath: process.env["CONTEXT_PATH"] ?? "./context",
} as const;
