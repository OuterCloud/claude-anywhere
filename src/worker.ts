// Worker 入口（部署到本地电脑）：轮询 Redis 任务队列，执行 Claude CLI，写回结果

import { execFile } from "child_process";
import { promisify } from "util";

import { config } from "./config";
import { dispatcher } from "./dispatcher";
import { logger } from "./logger";
import { taskQueue } from "./queue";

const execFileAsync = promisify(execFile);

/** 轮询异常后的重试等待时间（毫秒） */
const POLL_RETRY_DELAY_MS = 1000;

/**
 * 启动前自检：验证安全审核配置和 claude CLI 是否可用。
 */
async function checkPrerequisites(): Promise<void> {
  // 安全审核是强制要求，未配置 LLM_API_KEY 时拒绝启动
  if (!config.llmApiKey) {
    // eslint-disable-next-line no-console -- 启动自检阶段 logger 可能未就绪
    console.error([
      "",
      "  ✗ 未配置 LLM_API_KEY，拒绝启动",
      "",
      "  当前以 --dangerously-skip-permissions 模式运行 Claude CLI，",
      "  必须启用 LLM 安全审核才能防止恶意指令执行。",
      "",
      "  请在 .env 中设置 LLM_API_KEY 后重新启动。",
      "",
    ].join("\n"));
    process.exit(1);
  }

  try {
    await execFileAsync("claude", ["--version"]);
  } catch {
    // eslint-disable-next-line no-console -- 启动自检阶段 logger 可能未就绪
    console.error([
      "",
      "  ✗ 未找到 claude 命令",
      "",
      "  请先安装并登录 Claude Code CLI：",
      "    https://docs.anthropic.com/en/docs/claude-code",
      "",
      "  安装后运行 `claude` 确认可用，再重新启动本服务。",
      "",
    ].join("\n"));
    process.exit(1);
  }
}

/**
 * 启动任务轮询循环：持续从 Redis 队列取任务并分发执行。
 * 使用 BLPOP 阻塞等待，无任务时不占用 CPU。
 */
function startPollLoop(): void {
  const poll = async (): Promise<void> => {
    try {
      const task = await taskQueue.dequeue();
      if (task) {
        logger.info({ taskId: task.id }, "取到任务，开始执行");
        dispatcher.dispatch(task).catch((err: unknown) => {
          const reason = err instanceof Error ? err.message : String(err);
          logger.error({ taskId: task.id, reason }, "任务分发异常");
        });
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      logger.error({ reason }, "轮询异常，1 秒后重试");
      await new Promise<void>((r) => setTimeout(r, POLL_RETRY_DELAY_MS));
    }
    setImmediate(() => { void poll(); });
  };

  void poll();
}

/**
 * 启动 Worker：自检 Claude CLI，连接 Redis，开始轮询。
 */
async function start(): Promise<void> {
  await checkPrerequisites();

  await taskQueue.connect();

  startPollLoop();

  // eslint-disable-next-line no-console -- 启动指引需要直接输出到终端
  console.log([
    "",
    "  ┌─────────────────────────────────────────────┐",
    "  │  Claude Anywhere · Worker                    │",
    "  ├─────────────────────────────────────────────┤",
    "  │  已连接 Redis，等待任务...                   │",
    "  │  任务执行结果将自动写回 Redis                │",
    "  └─────────────────────────────────────────────┘",
    "",
  ].join("\n"));
}

start().catch((err: unknown) => {
  const reason = err instanceof Error ? err.message : String(err);
  // eslint-disable-next-line no-console -- 启动失败时 logger 可能未就绪
  console.error("Worker 启动异常:", reason);
  process.exit(1);
});
