// Executor：Claude Code CLI 子进程调用

import { spawn } from "node:child_process";

import { config } from "./config";
import { logger } from "./logger";

/** CLI 执行超时时长（毫秒），从配置读取 */
const CLAUDE_EXEC_TIMEOUT_MS = config.claudeExecTimeoutMs;

/** 超时后发送 SIGTERM，等待此时长后再发送 SIGKILL（毫秒） */
const SIGKILL_DELAY_MS = 1000;

/**
 * CLI 子进程执行结果。
 */
export interface ExecutionResult {
  /** 子进程标准输出内容 */
  readonly stdout: string;
  /** 子进程标准错误输出内容 */
  readonly stderr: string;
  /** 子进程退出码 */
  readonly exitCode: number;
  /** 是否因超时被终止 */
  readonly timedOut: boolean;
}

/**
 * CLI 执行器接口，负责调用 Claude Code CLI 并返回执行结果。
 */
export interface IExecutor {
  /**
   * 执行 Claude Code CLI 指令，收集输出并返回结果。
   *
   * @param userId 发起执行的用户 ID，用于日志追踪
   * @param command 传递给 CLI 的指令文本
   * @returns 包含 stdout、stderr、exitCode 和 timedOut 的执行结果
   */
  execute(userId: string, command: string): Promise<ExecutionResult>;
}

/**
 * 基于 `child_process.spawn` 的 CLI 执行器实现。
 *
 * 使用 `AbortController` + `setTimeout` 实现超时控制：
 * 超时时先发送 SIGTERM，1 秒后若进程仍存活则发送 SIGKILL。
 */
export class CliExecutor implements IExecutor {
  /**
   * 执行 Claude Code CLI 指令。
   *
   * @param userId 发起执行的用户 ID
   * @param command 传递给 CLI 的指令文本
   * @returns 执行结果
   */
  async execute(userId: string, command: string): Promise<ExecutionResult> {
    const startTime = Date.now();
    const controller = new AbortController();

    return new Promise<ExecutionResult>((resolve) => {
      const stdoutChunks: string[] = [];
      const stderrChunks: string[] = [];
      let timedOut = false;

      // 使用数组形式传参，防止命令注入
      // --dangerously-skip-permissions：跳过交互式权限确认，避免无 tty 环境下卡死
      const child = spawn("claude", ["--print", "--dangerously-skip-permissions", command], {
        signal: controller.signal,
      });

      logger.info({ userId, pid: child.pid }, "CLI 子进程已启动");

      // 设置超时：先 SIGTERM，1 秒后 SIGKILL
      const timeoutHandle = setTimeout(() => {
        timedOut = true;
        child.kill("SIGTERM");

        setTimeout(() => {
          // 若进程仍未退出，强制 SIGKILL
          if (!child.killed) {
            child.kill("SIGKILL");
          }
        }, SIGKILL_DELAY_MS);
      }, CLAUDE_EXEC_TIMEOUT_MS);

      child.stdout.on("data", (chunk: Buffer) => {
        stdoutChunks.push(chunk.toString());
      });

      child.stderr.on("data", (chunk: Buffer) => {
        stderrChunks.push(chunk.toString());
      });

      child.on("close", (code: number | null) => {
        clearTimeout(timeoutHandle);

        const durationMs = Date.now() - startTime;
        const exitCode = code ?? 1;
        const stdout = stdoutChunks.join("");
        const stderr = stderrChunks.join("");

        logger.info(
          { userId, pid: child.pid, exitCode, durationMs },
          "CLI 子进程已退出",
        );

        if (stderr) {
          logger.warn({ userId, pid: child.pid, stderr }, "CLI 子进程产生错误输出");
        }

        resolve({ stdout, stderr, exitCode, timedOut });
      });

      child.on("error", (err: Error) => {
        clearTimeout(timeoutHandle);

        const durationMs = Date.now() - startTime;

        logger.error(
          { userId, pid: child.pid, durationMs, err: err.message },
          "CLI 子进程启动失败",
        );

        resolve({
          stdout: stdoutChunks.join(""),
          stderr: err.message,
          exitCode: 1,
          timedOut,
        });
      });
    });
  }
}

/** 全局单例 Executor，供 Dispatcher 等模块共享使用 */
export const executor: IExecutor = new CliExecutor();
