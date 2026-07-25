// 安全沙箱：命令黑名单、路径白名单、PreToolUse hook 工厂

import path from "path";
import { config } from "../config";
import { logger } from "../logger";

/** 权限等级 */
export type PermissionLevel = "admin" | "full" | "readonly";

/**
 * Bash 命令黑名单（正则）。
 * admin 仅拦截极端操作；full 拦截全部。
 */
const EXTREME_BLOCKED_PATTERNS: RegExp[] = [
  /rm\s+(-\w*\s+)*\//,         // rm 操作绝对路径根目录
  /sudo\s+(reboot|shutdown|halt|rm)/,
  /mkfs\b/,
  /dd\s+if=/,
];

const FULL_BLOCKED_PATTERNS: RegExp[] = [
  ...EXTREME_BLOCKED_PATTERNS,
  /rm\s+-rf\b/,                 // rm -rf
  /sudo\b/,                     // sudo
  /shutdown|reboot|halt/,       // 关机/重启
  /fdisk\b/,                    // 磁盘操作
  /chmod\s+777/,                // 全开权限
  /curl.*\|\s*(bash|sh)/,       // curl | bash 远程执行
  /npm\s+publish/,              // 发包
  /git\s+push.*--force/,        // force push
  />?\s*\/etc\//,               // 写系统配置
  /\.ssh\//,                    // SSH 密钥
  /\.env\b/,                    // 环境变量文件
];

/**
 * 检查 Bash 命令是否被拦截。
 */
export function isBlockedCommand(command: string, permission: PermissionLevel): boolean {
  if (permission === "readonly") return true; // readonly 无 Bash

  const patterns = permission === "admin" ? EXTREME_BLOCKED_PATTERNS : FULL_BLOCKED_PATTERNS;
  for (const pattern of patterns) {
    if (pattern.test(command)) {
      logger.warn({ command, permission, pattern: pattern.source }, "命令被安全策略拦截");
      return true;
    }
  }
  return false;
}

/**
 * 检查文件路径是否在白名单目录内。
 */
export function isPathAllowed(filePath: string): boolean {
  const allowedDirs = config.allowedWorkDirs;
  if (allowedDirs.length === 0) return true; // 未配置则不限制

  const resolved = path.resolve(filePath);
  return allowedDirs.some((dir) => {
    const resolvedDir = path.resolve(dir);
    return resolved.startsWith(resolvedDir + path.sep) || resolved === resolvedDir;
  });
}

/**
 * 创建安全 hooks（PreToolUse）。
 * 返回 HookCallbackMatcher[] 格式，供 Agent SDK 使用。
 */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function createSafetyHooks(permission: PermissionLevel) {
  // eslint-disable-next-line @typescript-eslint/require-await
  const hookFn = async (input: unknown): Promise<Record<string, unknown>> => {
    const hookInput = input as { tool_name?: string; tool_input?: unknown };
    const toolName = hookInput.tool_name ?? "";
    const toolInput = (hookInput.tool_input ?? {}) as Record<string, unknown>;

    // 1. Bash 命令检查
    if (toolName === "Bash") {
      const command = toolInput["command"] as string | undefined;
      if (command && isBlockedCommand(command, permission)) {
        return { decision: "block", reason: `安全策略：该命令被禁止 (${permission})` };
      }
      // 保护 context 目录不被删除
      const contextDir = path.resolve(config.contextPath);
      if (command && /rm\b/.test(command) && command.includes(contextDir)) {
        return { decision: "block", reason: "安全策略：不允许删除 context 目录" };
      }
    }

    // 2. 文件路径检查（非 admin）
    if (permission !== "admin") {
      const fileTools = ["Read", "Write", "Edit"];
      if (fileTools.includes(toolName)) {
        const filePath = toolInput["file_path"] as string | undefined;
        if (filePath && !isPathAllowed(filePath)) {
          return { decision: "block", reason: `安全策略：路径不在允许范围内 — ${filePath}` };
        }
      }
    }

    return { continue: true };
  };

  return [{ hooks: [hookFn] }];
}

/**
 * 根据权限等级返回允许的工具列表。
 */
export function getAllowedTools(permission: PermissionLevel): string[] {
  switch (permission) {
    case "admin":
      return ["Read", "Edit", "Write", "Glob", "Grep", "Bash", "WebSearch", "WebFetch"];
    case "full":
      return ["Read", "Edit", "Write", "Glob", "Grep", "Bash", "WebSearch", "WebFetch"];
    case "readonly":
      return ["Read", "Glob", "Grep", "WebSearch"];
    default:
      return ["Read", "Glob", "Grep"];
  }
}
