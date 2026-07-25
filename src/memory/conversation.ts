// 对话历史 CRUD

import { getDb } from "./database";

export interface Conversation {
  id: number;
  userId: string;
  chatId: string;
  agentSessionId: string | null;
  startedAt: string;
  lastMessageAt: string;
  status: "active" | "idle" | "closed";
}

export interface Message {
  id: number;
  conversationId: number;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

/**
 * 获取用户在指定 chat 中的活跃会话。
 */
export function getActiveConversation(userId: string, chatId: string): Conversation | null {
  const db = getDb();
  const row = db.prepare(
    "SELECT * FROM conversations WHERE user_id = ? AND chat_id = ? AND status = 'active' ORDER BY last_message_at DESC LIMIT 1",
  ).get(userId, chatId) as {
    id: number;
    user_id: string;
    chat_id: string;
    agent_session_id: string | null;
    started_at: string;
    last_message_at: string;
    status: string;
  } | undefined;

  if (!row) return null;

  return {
    id: row.id,
    userId: row.user_id,
    chatId: row.chat_id,
    agentSessionId: row.agent_session_id,
    startedAt: row.started_at,
    lastMessageAt: row.last_message_at,
    status: row.status as Conversation["status"],
  };
}

/**
 * 创建新会话。
 */
export function createConversation(userId: string, chatId: string): Conversation {
  const db = getDb();
  const now = new Date().toISOString();

  const result = db.prepare(
    "INSERT INTO conversations (user_id, chat_id, started_at, last_message_at, status) VALUES (?, ?, ?, ?, 'active')",
  ).run(userId, chatId, now, now);

  return {
    id: result.lastInsertRowid as number,
    userId,
    chatId,
    agentSessionId: null,
    startedAt: now,
    lastMessageAt: now,
    status: "active",
  };
}

/**
 * 更新会话的 agent session ID。
 */
export function updateConversationSessionId(conversationId: number, sessionId: string): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    "UPDATE conversations SET agent_session_id = ?, last_message_at = ? WHERE id = ?",
  ).run(sessionId, now, conversationId);
}

/**
 * 关闭会话。
 */
export function closeConversation(conversationId: number): void {
  const db = getDb();
  db.prepare("UPDATE conversations SET status = 'closed' WHERE id = ?").run(conversationId);
}

/**
 * 添加消息到会话。
 */
export function addMessage(conversationId: number, role: "user" | "assistant", content: string): Message {
  const db = getDb();
  const now = new Date().toISOString();

  const result = db.prepare(
    "INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)",
  ).run(conversationId, role, content, now);

  // 更新会话最后消息时间
  db.prepare("UPDATE conversations SET last_message_at = ? WHERE id = ?").run(now, conversationId);

  return {
    id: result.lastInsertRowid as number,
    conversationId,
    role,
    content,
    createdAt: now,
  };
}

/**
 * 获取会话的最近 N 条消息。
 */
export function getRecentMessages(conversationId: number, limit: number = 20): Message[] {
  const db = getDb();
  const rows = db.prepare(
    "SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT ?",
  ).all(conversationId, limit) as Array<{
    id: number;
    conversation_id: number;
    role: string;
    content: string;
    created_at: string;
  }>;

  return rows.reverse().map((row) => ({
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role as Message["role"],
    content: row.content,
    createdAt: row.created_at,
  }));
}

/**
 * 获取用户最近的对话历史摘要（用于注入 system prompt）。
 */
export function getUserRecentHistory(userId: string, messageLimit: number = 10): string {
  const db = getDb();

  // 获取最近的活跃会话
  const conversations = db.prepare(
    "SELECT id FROM conversations WHERE user_id = ? ORDER BY last_message_at DESC LIMIT 3",
  ).all(userId) as Array<{ id: number }>;

  if (conversations.length === 0) return "";

  const conversationIds = conversations.map((c) => c.id);
  const placeholders = conversationIds.map(() => "?").join(",");

  const messages = db.prepare(
    `SELECT role, content, created_at FROM messages WHERE conversation_id IN (${placeholders}) ORDER BY created_at DESC LIMIT ?`,
  ).all(...conversationIds, messageLimit) as Array<{
    role: string;
    content: string;
    created_at: string;
  }>;

  if (messages.length === 0) return "";

  const history = messages.reverse().map((m) =>
    `[${m.role}] ${m.content.slice(0, 200)}`,
  ).join("\n");

  return `最近对话历史：\n${history}`;
}
