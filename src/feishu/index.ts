// 飞书 Bot 入口：WSClient 长连接模式

// 设置模式标记（必须在 import config 之前）
process.env["FEISHU_MODE"] = "1";

import { config, validateEnvVars, FEISHU_REQUIRED_ENV_VARS } from "../config";
import { logger } from "../logger";
import { executeAgent } from "../agent/engine";
import { sessionManager } from "../agent/session-manager";
import { buildSystemPrompt } from "../agent/system-prompt";
import type { PermissionLevel } from "../agent/safety";
import { getDb, closeDb } from "../memory/database";
import { getOrCreateUser } from "../memory/user-profile";
import {
  getActiveConversation,
  createConversation,
  updateConversationSessionId,
  addMessage,
  getUserRecentHistory,
} from "../memory/conversation";
import { getKnowledgeSummary } from "../memory/knowledge";
import { startWSClient, stopWSClient } from "./client";
import { setupEventHandlers, onMessage } from "./event-handler";
import type { ParsedMessage } from "./types";
import { replyText } from "./message-sender";

// 校验飞书必需环境变量
validateEnvVars(FEISHU_REQUIRED_ENV_VARS);

/**
 * 根据用户 open_id 确定权限等级。
 */
function getUserPermission(userId: string): PermissionLevel {
  if (config.adminUsers.includes(userId)) return "admin";
  // 如果配置了 authorizedUsers 且用户在列表中，给 full 权限
  if (config.authorizedUsers.length === 0 || config.authorizedUsers.includes(userId)) return "full";
  return "readonly";
}

/**
 * 处理用户消息：调用 Agent SDK 执行并回复结果。
 */
async function handleMessage(msg: ParsedMessage): Promise<void> {
  const { userId, chatId, messageId, text } = msg;

  // 记录用户
  getOrCreateUser(userId);

  // 内置命令
  if (text === "/reset") {
    sessionManager.clear(userId, chatId);
    await replyText(messageId, "会话已重置，下次对话将开启新会话。");
    return;
  }

  if (text === "/help") {
    await replyText(messageId, [
      "可用指令：",
      "/help - 显示此帮助",
      "/reset - 重置当前会话",
      "其他消息 - 发送给 AI Agent 处理",
    ].join("\n"));
    return;
  }

  // 并发检查
  if (sessionManager.isExecuting(userId, chatId)) {
    await replyText(messageId, "上一个任务仍在执行中，请稍候...");
    return;
  }

  // 标记执行中
  sessionManager.markExecuting(userId, chatId);

  try {
    // 获取或创建会话记录
    let conversation = getActiveConversation(userId, chatId);
    if (!conversation) {
      conversation = createConversation(userId, chatId);
    }

    // 存储用户消息
    addMessage(conversation.id, "user", text);

    // 获取 resume session（优先用 DB，fallback 到内存）
    const existingSession = sessionManager.get(userId, chatId);
    const resumeId = existingSession?.sessionId ?? conversation.agentSessionId ?? undefined;

    // 确定用户权限
    const permission = getUserPermission(userId);

    // 构建 system prompt（注入记忆上下文）
    const recentHistory = getUserRecentHistory(userId);
    const knowledgeSummary = getKnowledgeSummary();
    const additionalContext = [recentHistory, knowledgeSummary].filter(Boolean).join("\n\n");

    const systemPrompt = buildSystemPrompt({
      additionalContext: additionalContext || undefined,
      permission,
    });

    logger.info({ userId, chatId, conversationId: conversation.id, hasResume: !!resumeId, permission }, "开始 Agent 执行");

    const result = await executeAgent({
      prompt: text,
      systemPrompt,
      resumeSessionId: resumeId,
      cwd: process.cwd(),
      permission,
    });

    // 保存 session ID
    if (result.sessionId) {
      sessionManager.set(userId, chatId, result.sessionId);
      updateConversationSessionId(conversation.id, result.sessionId);
    }

    // 存储 assistant 回复
    addMessage(conversation.id, "assistant", result.text);

    // 回复结果
    const replyContent = result.success ? result.text : `Error: ${result.text}`;
    await replyText(messageId, replyContent);

    logger.info(
      { userId, sessionId: result.sessionId, durationMs: result.durationMs, costUsd: result.costUsd },
      "Agent 执行完成",
    );
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    logger.error({ userId, error: reason }, "消息处理异常");
    await replyText(messageId, `处理异常: ${reason}`);
  } finally {
    sessionManager.markDone(userId, chatId);
  }

}

/**
 * 注册消息处理器。
 */
function registerAgentHandler(): void {
  onMessage(handleMessage);
}

async function start(): Promise<void> {
  // 初始化数据库
  getDb();

  // 注册事件处理
  setupEventHandlers();

  // Agent 处理器
  registerAgentHandler();

  // 启动 WebSocket 连接
  await startWSClient();

  // eslint-disable-next-line no-console -- 启动信息
  console.log([
    "",
    " ┌─────────────────────────────────────────────┐",
    " │        Claude Anywhere · Feishu Bot          │",
    " ├─────────────────────────────────────────────┤",
    ` │ App ID:  ${config.feishuAppId.slice(0, 20).padEnd(20)}             │`,
    " │ Mode:    Agent + Memory (Phase 3)             │",
    " │ Status:  WSClient connected                  │",
    " └─────────────────────────────────────────────┘",
    "",
  ].join("\n"));
}

// 优雅退出
function gracefulShutdown(signal: string): void {
  logger.info({ signal }, "收到退出信号，关闭连接...");
  stopWSClient();
  closeDb();
  process.exit(0);
}

process.on("SIGINT", () => gracefulShutdown("SIGINT"));
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));

start().catch((err: unknown) => {
  const reason = err instanceof Error ? err.message : String(err);
  // eslint-disable-next-line no-console -- 启动失败时 logger 可能未就绪
  console.error("Feishu Bot 启动异常:", reason);
  process.exit(1);
});
