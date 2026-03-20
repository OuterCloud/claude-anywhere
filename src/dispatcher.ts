// Dispatcher：指令分发与内置指令处理

import { readFile } from "fs/promises";

import { config } from "./config";
import { executor } from "./executor";
import { logger } from "./logger";
import type { HistoryEntry, Task, TaskResult } from "./queue";
import { taskQueue } from "./queue";
import * as safetyChecker from "./safety-checker";
import { sessionStore } from "./session";

/** 并发执行时的拒绝提示 */
const MSG_BUSY = "上一条指令仍在执行中，请等待完成后再发送新指令";

/** /reset 指令的回复 */
const MSG_RESET = "会话已重置";

/** /help 指令的回复 */
const MSG_HELP = `可用指令：
/help  - 显示此帮助信息
/reset - 清除当前会话状态
其他内容将直接发送给 Claude Code CLI 执行`;

/** 指令摘要最大字符数 */
const CMD_SUMMARY_LEN = 50;

/**
 * Dispatcher 接口，负责将任务路由到对应处理逻辑。
 */
export interface IDispatcher {
  /**
   * 分发任务：处理内置指令或调用 Executor 执行 CLI 任务，结果写回队列。
   *
   * @param task 从队列取出的任务对象
   * @returns 处理完成的 Promise
   */
  dispatch(task: Task): Promise<void>;
}

/**
 * 默认 Dispatcher 实现。
 *
 * 处理流程：
 * 1. 并发检查：同一用户已有任务时拒绝
 * 2. 内置指令：`/reset`、`/help`
 * 3. 普通指令：调用 Executor → 结果写回 Redis
 */
export class Dispatcher implements IDispatcher {
  /**
   * 分发任务到对应处理逻辑。
   *
   * @param task 从队列取出的任务对象
   */
  async dispatch(task: Task): Promise<void> {
    const { id: taskId, text } = task;
    // 使用 taskId 作为 userId，保证每个任务独立会话
    const userId = taskId;
    const startTime = Date.now();

    // 并发检查
    const existing = sessionStore.get(userId);
    if (existing?.isExecuting) {
      await this.writeResult(taskId, text, MSG_BUSY, false);
      return;
    }

    const trimmed = text.trim();

    // 内置指令处理
    if (trimmed === "/reset") {
      sessionStore.delete(userId);
      await this.writeResult(taskId, trimmed, MSG_RESET, true);
      logger.info({ taskId }, "会话已重置");
      return;
    }

    if (trimmed === "/help") {
      await this.writeResult(taskId, trimmed, MSG_HELP, true);
      return;
    }

    // 普通指令：先安全审核，通过后标记执行中，调用 Executor
    const safetyResult = await safetyChecker.checkSafety(trimmed);
    if (!safetyResult.safe) {
      const refusal = `🚫 安全审核未通过：${safetyResult.reason ?? "指令被拒绝"}`;
      await this.writeResult(taskId, trimmed, refusal, false);
      logger.warn({ taskId, reason: safetyResult.reason }, "指令被安全审核拒绝");
      return;
    }

    // 标记执行中，调用 Executor
    sessionStore.set(userId, {
      userId,
      sessionId: taskId,
      isExecuting: true,
      createdAt: existing?.createdAt ?? new Date(),
    });

    try {
      const workspaceContext = await this.loadWorkspaceContext();
      const fullCommand = this.buildCommandWithContext(workspaceContext, trimmed);
      const result = await executor.execute(userId, fullCommand);
      const durationMs = Date.now() - startTime;
      const cmdSummary = trimmed.slice(0, CMD_SUMMARY_LEN);

      logger.info({ taskId, cmdSummary, durationMs }, "任务处理完成");

      let output: string;
      let success: boolean;

      if (result.timedOut) {
        output = "任务执行超时，已自动终止";
        success = false;
      } else if (result.exitCode !== 0) {
        const errDetail = result.stderr ? `\n错误信息：${result.stderr}` : "";
        output = `执行失败（退出码 ${result.exitCode}）${errDetail}`;
        if (result.stdout) {
          output += `\n输出：${result.stdout}`;
        }
        success = false;
      } else {
        output = result.stdout || "（无输出）";
        success = true;
      }

      await this.writeResult(taskId, trimmed, output, success);
    } finally {
      const session = sessionStore.get(userId);
      if (session) {
        sessionStore.set(userId, { ...session, isExecuting: false });
      }
    }
  }

  /**
   * 读取本地知识库文件内容，文件不存在时静默返回空字符串。
   *
   * @returns 知识库文本，或空字符串
   */
  private async loadWorkspaceContext(): Promise<string> {
    try {
      const content = await readFile(config.workspaceFile, "utf-8");
      return content.trim();
    } catch {
      // 文件不存在或读取失败时不影响正常执行
      return "";
    }
  }

  /**
   * 将知识库上下文拼接到用户指令前面。
   *
   * @param context 知识库内容
   * @param command 用户原始指令
   * @returns 拼接后的完整指令
   */
  private buildCommandWithContext(context: string, command: string): string {
    if (!context) {
      return command;
    }
    return `以下是你需要了解的工作区背景信息：\n\n${context}\n\n---\n\n${command}`;
  }

  /**
   * 将执行结果写回 Redis，并追加到历史记录。
   *
   * @param taskId 任务 ID
   * @param prompt 用户原始指令
   * @param output 输出内容
   * @param success 是否成功
   */
  private async writeResult(
    taskId: string,
    prompt: string,
    output: string,
    success: boolean,
  ): Promise<void> {
    const completedAt = new Date().toISOString();
    const result: TaskResult = { taskId, output, success, completedAt };
    await taskQueue.setResult(result);

    const entry: HistoryEntry = { prompt, output, success, completedAt };
    await taskQueue.appendHistory(entry);
  }
}

/** 全局单例 Dispatcher */
export const dispatcher: IDispatcher = new Dispatcher();
