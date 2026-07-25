// Session Manager：用户 ↔ Agent Session 映射

import { logger } from "../logger";

/** 会话状态 */
export interface SessionState {
  /** Agent SDK session ID（用于 resume） */
  sessionId: string;
  /** 用户 ID */
  userId: string;
  /** 会话 ID（飞书 chat_id） */
  chatId: string;
  /** 最后活跃时间 */
  lastActiveAt: Date;
  /** 是否正在执行 */
  isExecuting: boolean;
}

/** 会话超时时间（30 分钟无活动则重开新会话） */
const SESSION_TIMEOUT_MS = 30 * 60 * 1000;

/**
 * 内存中的会话管理器。
 * Phase 3 会迁移到 SQLite 持久化。
 */
class SessionManager {
  /** key = `${userId}:${chatId}` */
  private sessions = new Map<string, SessionState>();

  private key(userId: string, chatId: string): string {
    return `${userId}:${chatId}`;
  }

  /**
   * 获取用户当前活跃的会话。
   * 如果会话超时则返回 null。
   */
  get(userId: string, chatId: string): SessionState | null {
    const session = this.sessions.get(this.key(userId, chatId));
    if (!session) return null;

    // 检查超时
    if (Date.now() - session.lastActiveAt.getTime() > SESSION_TIMEOUT_MS) {
      this.sessions.delete(this.key(userId, chatId));
      logger.info({ userId, chatId }, "会话超时，已清除");
      return null;
    }

    return session;
  }

  /**
   * 保存/更新会话。
   */
  set(userId: string, chatId: string, sessionId: string): void {
    this.sessions.set(this.key(userId, chatId), {
      sessionId,
      userId,
      chatId,
      lastActiveAt: new Date(),
      isExecuting: false,
    });
  }

  /**
   * 标记会话正在执行。
   */
  markExecuting(userId: string, chatId: string): boolean {
    const session = this.get(userId, chatId);
    if (session?.isExecuting) return false; // 已在执行中

    if (session) {
      session.isExecuting = true;
    }
    return true;
  }

  /**
   * 标记会话执行完成。
   */
  markDone(userId: string, chatId: string): void {
    const session = this.sessions.get(this.key(userId, chatId));
    if (session) {
      session.isExecuting = false;
      session.lastActiveAt = new Date();
    }
  }

  /**
   * 检查用户是否有正在执行的任务。
   */
  isExecuting(userId: string, chatId: string): boolean {
    const session = this.get(userId, chatId);
    return session?.isExecuting ?? false;
  }

  /**
   * 清除会话（用于 /reset）。
   */
  clear(userId: string, chatId: string): void {
    this.sessions.delete(this.key(userId, chatId));
  }

  /**
   * 清除所有会话。
   */
  clearAll(): void {
    this.sessions.clear();
  }
}

export const sessionManager = new SessionManager();
