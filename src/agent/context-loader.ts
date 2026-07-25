// 加载 context/ 目录下所有 .md 文件作为 agent 上下文

import fs from "fs";
import path from "path";
import { config } from "../config";
import { logger } from "../logger";

/**
 * 扫描 context 目录，加载所有 .md 文件内容。
 * 每个文件前加 ## 文件名 标题，拼接返回。
 */
export function loadContext(): string {
  const contextDir = path.resolve(config.contextPath);

  if (!fs.existsSync(contextDir)) {
    logger.debug({ contextDir }, "context 目录不存在，跳过加载");
    return "";
  }

  let files: string[];
  try {
    files = fs.readdirSync(contextDir).filter((f) => f.endsWith(".md")).sort();
  } catch (err) {
    logger.warn({ contextDir, error: err }, "读取 context 目录失败");
    return "";
  }

  if (files.length === 0) {
    return "";
  }

  const parts: string[] = ["# 项目上下文\n"];

  for (const file of files) {
    const filePath = path.join(contextDir, file);
    try {
      const content = fs.readFileSync(filePath, "utf-8").trim();
      if (content) {
        parts.push(`## ${file}\n\n${content}`);
      }
    } catch (err) {
      logger.warn({ filePath, error: err }, "读取 context 文件失败");
    }
  }

  return parts.length > 1 ? parts.join("\n\n") : "";
}
