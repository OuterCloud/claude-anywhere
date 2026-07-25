// 知识库读写：SQLite + Markdown 文件

import fs from "fs";
import path from "path";
import { config } from "../config";
import { logger } from "../logger";
import { getDb } from "./database";

export interface KnowledgeEntry {
  id: number;
  category: "project" | "solution" | "preference" | "team";
  title: string;
  content: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

/**
 * 添加知识条目。
 */
export function addKnowledge(
  category: KnowledgeEntry["category"],
  title: string,
  content: string,
  tags: string[] = [],
): KnowledgeEntry {
  const db = getDb();
  const now = new Date().toISOString();

  const result = db.prepare(
    "INSERT INTO knowledge (category, title, content, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(category, title, content, JSON.stringify(tags), now, now);

  return {
    id: result.lastInsertRowid as number,
    category,
    title,
    content,
    tags,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * 按分类查询知识。
 */
export function getKnowledgeByCategory(category: KnowledgeEntry["category"], limit: number = 20): KnowledgeEntry[] {
  const db = getDb();
  const rows = db.prepare(
    "SELECT * FROM knowledge WHERE category = ? ORDER BY updated_at DESC LIMIT ?",
  ).all(category, limit) as Array<{
    id: number;
    category: string;
    title: string;
    content: string;
    tags: string;
    created_at: string;
    updated_at: string;
  }>;

  return rows.map(toKnowledgeEntry);
}

/**
 * 搜索知识（标题和内容模糊匹配）。
 */
export function searchKnowledge(query: string, limit: number = 10): KnowledgeEntry[] {
  const db = getDb();
  const pattern = `%${query}%`;
  const rows = db.prepare(
    "SELECT * FROM knowledge WHERE title LIKE ? OR content LIKE ? ORDER BY updated_at DESC LIMIT ?",
  ).all(pattern, pattern, limit) as Array<{
    id: number;
    category: string;
    title: string;
    content: string;
    tags: string;
    created_at: string;
    updated_at: string;
  }>;

  return rows.map(toKnowledgeEntry);
}

/**
 * 获取所有知识的摘要（用于注入 system prompt）。
 */
export function getKnowledgeSummary(limit: number = 20): string {
  const db = getDb();
  const rows = db.prepare(
    "SELECT category, title, content FROM knowledge ORDER BY updated_at DESC LIMIT ?",
  ).all(limit) as Array<{ category: string; title: string; content: string }>;

  if (rows.length === 0) return "";

  const summaries = rows.map((r) => `- [${r.category}] ${r.title}: ${r.content.slice(0, 100)}`);
  return `已学习的知识：\n${summaries.join("\n")}`;
}

/**
 * 确保知识库目录存在。
 */
export function ensureKnowledgeDir(): void {
  if (!fs.existsSync(config.knowledgePath)) {
    fs.mkdirSync(config.knowledgePath, { recursive: true });
    logger.info({ path: config.knowledgePath }, "创建知识库目录");
  }
}

/**
 * 将知识写入 Markdown 文件（供 agent 直接读写）。
 */
export function writeKnowledgeFile(filename: string, content: string): void {
  ensureKnowledgeDir();
  const filePath = path.join(config.knowledgePath, filename);
  fs.writeFileSync(filePath, content, "utf-8");
  logger.info({ path: filePath }, "知识文件已写入");
}

/**
 * 读取知识 Markdown 文件。
 */
export function readKnowledgeFile(filename: string): string | null {
  const filePath = path.join(config.knowledgePath, filename);
  try {
    return fs.readFileSync(filePath, "utf-8");
  } catch {
    return null;
  }
}

/**
 * 列出知识库目录中的所有文件。
 */
export function listKnowledgeFiles(): string[] {
  ensureKnowledgeDir();
  try {
    return fs.readdirSync(config.knowledgePath).filter((f) => f.endsWith(".md"));
  } catch {
    return [];
  }
}

function toKnowledgeEntry(row: {
  id: number;
  category: string;
  title: string;
  content: string;
  tags: string;
  created_at: string;
  updated_at: string;
}): KnowledgeEntry {
  return {
    id: row.id,
    category: row.category as KnowledgeEntry["category"],
    title: row.title,
    content: row.content,
    tags: JSON.parse(row.tags) as string[],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
