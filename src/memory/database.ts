// SQLite 数据库初始化与连接管理

import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import { config } from "../config";
import { logger } from "../logger";

let db: Database.Database | null = null;

/**
 * 获取数据库连接（单例）。
 * 首次调用时自动创建数据库文件和表结构。
 */
export function getDb(): Database.Database {
  if (db) return db;

  // 确保数据目录存在
  const dbDir = path.dirname(config.sqliteDbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  db = new Database(config.sqliteDbPath);

  // 启用 WAL 模式提升并发性能
  db.pragma("journal_mode = WAL");

  // 初始化表结构
  initSchema(db);

  logger.info({ path: config.sqliteDbPath }, "SQLite 数据库已连接");
  return db;
}

/**
 * 关闭数据库连接。
 */
export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
    logger.info("SQLite 数据库已关闭");
  }
}

/**
 * 创建表结构（幂等）。
 */
function initSchema(database: Database.Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT,
      permissions TEXT NOT NULL DEFAULT 'full',
      preferences TEXT NOT NULL DEFAULT '{}',
      first_seen_at TEXT NOT NULL,
      last_active_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      chat_id TEXT NOT NULL,
      agent_session_id TEXT,
      started_at TEXT NOT NULL,
      last_message_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active'
    );

    CREATE INDEX IF NOT EXISTS idx_conversations_user_chat
      ON conversations(user_id, chat_id);
    CREATE INDEX IF NOT EXISTS idx_conversations_status
      ON conversations(status);

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id)
    );

    CREATE INDEX IF NOT EXISTS idx_messages_conversation
      ON messages(conversation_id);

    CREATE TABLE IF NOT EXISTS knowledge (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_knowledge_category
      ON knowledge(category);
  `);
}
