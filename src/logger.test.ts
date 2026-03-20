// Feature: claude-anywhere
// Property 10: 日志中敏感字段被脱敏
// Property 11: 日志格式包含必需字段
// Property 12: 消息处理日志包含追踪字段

import { Writable } from "node:stream";

import * as fc from "fast-check";
import pino from "pino";
import { describe, expect, it } from "vitest";

import { redactSensitiveFields } from "./logger";

// ─── 辅助：自定义 timestamp 函数（与 logger.ts 保持一致）────────────────────

function isoTimestamp(): string {
  return `,"timestamp":"${new Date().toISOString()}"`;
}

// ─── 辅助：创建写入内存缓冲区的 pino 实例 ───────────────────────────────────

/** 收集 pino 输出行的内存缓冲区 */
interface LogCapture {
  lines: string[];
  pinoInstance: pino.Logger;
}

/**
 * 创建一个将日志写入内存数组的 pino 实例，用于测试断言。
 * 复用 logger.ts 中相同的配置（formatters、timestamp、messageKey）。
 *
 * @param requestId 注入到 child logger 的请求 ID
 * @returns 包含日志行数组和 pino 实例的对象
 */
function createTestLogger(requestId: string): LogCapture {
  const lines: string[] = [];

  const dest = new Writable({
    write(chunk: Buffer, _encoding: BufferEncoding, callback: () => void): void {
      const line = chunk.toString().trim();
      if (line) lines.push(line);
      callback();
    },
  });

  const pinoInstance = pino(
    {
      level: "trace",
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
    },
    dest,
  ).child({ requestId });

  return { lines, pinoInstance };
}

/** 解析最后一条日志行为 JSON 对象 */
function parseLastLog(lines: string[]): Record<string, unknown> {
  const last = lines[lines.length - 1];
  expect(last).toBeDefined();
  return JSON.parse(last) as Record<string, unknown>;
}

// ─── 有效日志级别集合 ────────────────────────────────────────────────────────

const VALID_LOG_LEVELS = new Set([
  "trace",
  "debug",
  "info",
  "warn",
  "error",
  "fatal",
]);

// ─── 属性 10：日志中敏感字段被脱敏 ──────────────────────────────────────────

describe("属性 10：日志中敏感字段被脱敏", () => {
  // **Validates: Requirements 6.4**

  /** 敏感字段名称（含大小写变体） */
  const sensitiveKeyArb = fc.oneof(
    fc.constantFrom("token", "secret", "key", "password"),
    fc.constantFrom("Token", "Secret", "Key", "Password"),
    fc.constantFrom("accessToken", "apiSecret", "apiKey", "userPassword"),
  );

  /** 非空非 *** 的任意字符串作为敏感值 */
  const sensitiveValueArb = fc
    .string({ minLength: 1 })
    .filter((s) => s !== "***");

  it("应该将敏感字段值替换为 *** 当对象包含敏感字段时", () => {
    fc.assert(
      fc.property(
        sensitiveKeyArb,
        sensitiveValueArb,
        fc.string(),
        (sensitiveKey, sensitiveValue, msg) => {
          const input = { [sensitiveKey]: sensitiveValue, message: msg };
          const result = redactSensitiveFields(input) as Record<string, unknown>;

          // 敏感字段值必须被替换为 ***
          expect(result[sensitiveKey]).toBe("***");
          // 非敏感字段不受影响
          expect(result["message"]).toBe(msg);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("应该递归脱敏嵌套对象中的敏感字段 当对象存在嵌套结构时", () => {
    fc.assert(
      fc.property(
        sensitiveKeyArb,
        sensitiveValueArb,
        (sensitiveKey, sensitiveValue) => {
          const input = {
            nested: { [sensitiveKey]: sensitiveValue },
            deepNested: { level2: { [sensitiveKey]: sensitiveValue } },
          };
          const result = redactSensitiveFields(input) as {
            nested: Record<string, unknown>;
            deepNested: { level2: Record<string, unknown> };
          };

          // 嵌套敏感字段必须被脱敏
          expect(result.nested[sensitiveKey]).toBe("***");
          expect(result.deepNested.level2[sensitiveKey]).toBe("***");
        },
      ),
      { numRuns: 100 },
    );
  });

  it("应该不修改非敏感字段 当对象只包含普通字段时", () => {
    fc.assert(
      fc.property(
        fc.record({
          platform: fc.string(),
          userId: fc.string(),
          durationMs: fc.nat(),
        }),
        (safeObj) => {
          const result = redactSensitiveFields(safeObj) as typeof safeObj;
          expect(result.platform).toBe(safeObj.platform);
          expect(result.userId).toBe(safeObj.userId);
          expect(result.durationMs).toBe(safeObj.durationMs);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ─── 属性 11：日志格式包含必需字段 ──────────────────────────────────────────

describe("属性 11：日志格式包含必需字段", () => {
  // **Validates: Requirements 7.1**

  /** 合法的 ISO 8601 时间戳正则 */
  const ISO_8601_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

  it("应该包含 timestamp、level、requestId、message 四个必需字段 当调用任意日志方法时", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1 }),
        fc.string({ minLength: 1 }),
        fc.constantFrom<"info" | "warn" | "error" | "debug">("info", "warn", "error", "debug"),
        (requestId, message, level) => {
          const { lines, pinoInstance } = createTestLogger(requestId);

          pinoInstance[level](message);

          const log = parseLastLog(lines);

          // 必须包含四个必需字段
          expect(log).toHaveProperty("timestamp");
          expect(log).toHaveProperty("level");
          expect(log).toHaveProperty("requestId");
          expect(log).toHaveProperty("message");

          // timestamp 必须为合法 ISO 8601 格式
          expect(typeof log["timestamp"]).toBe("string");
          expect(log["timestamp"] as string).toMatch(ISO_8601_RE);

          // level 必须为有效日志级别
          expect(VALID_LOG_LEVELS.has(log["level"] as string)).toBe(true);

          // requestId 和 message 值正确
          expect(log["requestId"]).toBe(requestId);
          expect(log["message"]).toBe(message);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ─── 属性 12：消息处理日志包含追踪字段 ──────────────────────────────────────

describe("属性 12：消息处理日志包含追踪字段", () => {
  // **Validates: Requirements 7.3**

  /** 指令摘要：取前 50 字 */
  function commandSummary(text: string): string {
    return text.slice(0, 50);
  }

  it("应该包含 platform、userId、commandSummary、durationMs 字段 当记录消息处理日志时", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1 }),
        fc.constantFrom<"feishu" | "wecom">("feishu", "wecom"),
        fc.string({ minLength: 1 }),
        fc.string({ minLength: 1 }),
        fc.nat({ max: 300000 }),
        (requestId, platform, userId, command, durationMs) => {
          const { lines, pinoInstance } = createTestLogger(requestId);

          const summary = commandSummary(command);

          pinoInstance.info(
            { platform, userId, commandSummary: summary, durationMs },
            "消息处理完成",
          );

          const log = parseLastLog(lines);

          // 必须包含追踪字段
          expect(log).toHaveProperty("platform", platform);
          expect(log).toHaveProperty("userId", userId);
          expect(log).toHaveProperty("durationMs", durationMs);

          // commandSummary 必须为原始指令的前 50 字
          expect(log).toHaveProperty("commandSummary");
          expect(typeof log["commandSummary"]).toBe("string");
          expect((log["commandSummary"] as string).length).toBeLessThanOrEqual(50);
          expect(log["commandSummary"]).toBe(summary);
        },
      ),
      { numRuns: 100 },
    );
  });
});
