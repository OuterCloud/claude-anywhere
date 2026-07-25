// System Prompt 构建：基于记忆和上下文生成 agent 的系统提示

import path from "path";
import { config } from "../config";
import { loadContext } from "./context-loader";
import type { PermissionLevel } from "./safety";

/**
 * 构建 system prompt。
 * 注入用户信息、对话历史、知识库摘要、项目上下文。
 */
export function buildSystemPrompt(options?: {
  userName?: string;
  additionalContext?: string;
  permission?: PermissionLevel;
}): string {
  const parts: string[] = [];

  // 基础人设
  parts.push(`你是一个 AI 同事，通过飞书与团队成员协作。你可以阅读代码、编辑文件、执行命令来帮助完成任务。

核心行为准则：
- 用中文回复，代码和技术术语保持英文
- 回复简洁直接，避免冗余
- 执行任务后汇报结果，而非解释将要做什么
- 遇到不确定的情况，先说明限制再尝试
- 保护敏感信息（token、密码、密钥等不要输出）

知识成长：
- 完成有价值的任务后，将经验总结写入 ${path.resolve(config.knowledgePath)}/ 目录
- 文件以 .md 格式，按主题命名（如 project-setup.md、debugging-tips.md）
- 包含：问题描述、解决方案、关键文件路径、注意事项
- 已有文件追加更新，避免覆盖已有知识`);

  // 安全约束提示
  const permission = options?.permission ?? "readonly";
  if (permission !== "admin") {
    const allowedDirs = config.allowedWorkDirs;
    parts.push(`\n安全约束（${permission} 权限）：
- 你只能操作以下目录内的文件：${allowedDirs.length > 0 ? allowedDirs.join(", ") : "（未限制）"}
- 禁止执行危险命令（rm -rf、sudo、修改系统文件等）
- 禁止访问 .ssh、.env 等敏感文件
- 不要尝试绕过这些限制`);
  }

  // 注入项目上下文
  const contextContent = loadContext();
  if (contextContent) {
    parts.push(`\n${contextContent}`);
  }

  if (options?.userName) {
    parts.push(`\n当前对话用户：${options.userName}`);
  }

  if (options?.additionalContext) {
    parts.push(`\n${options.additionalContext}`);
  }

  return parts.join("\n");
}
