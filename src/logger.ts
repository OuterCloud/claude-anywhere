// 结构化日志（基于 pino）

import pino from "pino";

/** 敏感字段名称列表，序列化前将其值替换为 *** */
const SENSITIVE_KEYS = ["token", "secret", "key", "password"] as const;

/** 脱敏后的占位符 */
const REDACTED = "***";

/**
 * 递归遍历对象，将敏感字段的值替换为 `***`。
 * 该函数为纯函数，不修改原始对象，返回新对象。
 *
 * @param value 待脱敏的值（任意类型）
 * @returns 脱敏后的新值
 */
export function redactSensitiveFields(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map(redactSensitiveFields);
  }

  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const lowerKey = k.toLowerCase();
    const isSensitive = SENSITIVE_KEYS.some((sensitive) =>
      lowerKey.includes(sensitive),
    );
    result[k] = isSensitive ? REDACTED : redactSensitiveFields(v);
  }
  return result;
}

/**
 * 自定义时间戳函数，输出字段名为 `timestamp`（ISO 8601 格式）。
 * pino 默认使用 `time` 作为字段名，此函数将其改为设计文档要求的 `timestamp`。
 *
 * @returns pino timestamp 片段字符串
 */
function isoTimestamp(): string {
  return `,"timestamp":"${new Date().toISOString()}"`;
}

/**
 * 结构化日志实例，基于 pino 封装。
 *
 * 输出 JSON 格式，每条日志包含：
 * - `timestamp`：ISO 8601 格式时间戳
 * - `level`：日志级别
 * - `requestId`：请求追踪 ID（由调用方通过 child logger 注入）
 * - `message`：日志消息
 *
 * 敏感字段（`token`、`secret`、`key`、`password`）在序列化前自动替换为 `***`。
 * 日志级别通过环境变量 `LOG_LEVEL` 配置，默认为 `info`。
 */
export const logger = pino({
  level: process.env["LOG_LEVEL"] ?? "info",
  timestamp: isoTimestamp,
  messageKey: "message",
  base: undefined,
  formatters: {
    level(label: string): Record<string, string> {
      return { level: label };
    },
    log(obj: Record<string, unknown>): Record<string, unknown> {
      return redactSensitiveFields(obj) as Record<string, unknown>;
    },
  },
});
