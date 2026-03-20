// Feature: claude-anywhere
// Property 5: CLI 输出完整收集
// Property 6: 非零退出码产生错误结果
// Property 13: CLI 执行日志包含进程信息

import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";

import * as fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Mock child_process.spawn（外部依赖）
vi.mock("node:child_process", () => ({
  spawn: vi.fn(),
}));

import { spawn } from "node:child_process";

import { CliExecutor } from "./executor";

// ─── 辅助：构造 mock 子进程 ──────────────────────────────────────────────────

interface MockChildProcess extends EventEmitter {
  stdout: PassThrough;
  stderr: PassThrough;
  pid: number;
  killed: boolean;
  kill: (signal?: string) => boolean;
}

/**
 * 构造一个模拟 child_process 对象，可控制 stdout/stderr 输出和退出码。
 *
 * @param pid 模拟进程 ID
 * @returns mock 子进程对象
 */
function createMockChild(pid: number): MockChildProcess {
  const child = new EventEmitter() as MockChildProcess;
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = pid;
  child.killed = false;
  child.kill = (_signal?: string): boolean => {
    child.killed = true;
    return true;
  };
  return child;
}

/**
 * 模拟子进程产生输出并以指定退出码退出。
 *
 * @param child mock 子进程
 * @param stdoutData 标准输出内容
 * @param stderrData 标准错误内容
 * @param exitCode 退出码
 */
function simulateProcess(
  child: MockChildProcess,
  stdoutData: string,
  stderrData: string,
  exitCode: number,
): void {
  // 使用 setImmediate 确保事件在 Promise 链建立后触发
  setImmediate(() => {
    if (stdoutData) child.stdout.push(stdoutData);
    child.stdout.end();

    if (stderrData) child.stderr.push(stderrData);
    child.stderr.end();

    child.emit("close", exitCode);
  });
}

const mockSpawn = vi.mocked(spawn);

// ─── 属性 5：CLI 输出完整收集 ────────────────────────────────────────────────

describe("属性 5：CLI 输出完整收集", () => {
  // **Validates: Requirements 4.2, 4.3**

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("应该完整收集所有 stdout 和 stderr 内容 当子进程产生任意输出时", async () => {
    // **Validates: Requirements 4.2, 4.3**
    await fc.assert(
      fc.asyncProperty(
        fc.string(),
        fc.string(),
        fc.integer({ min: 1, max: 65535 }),
        async (stdoutData, stderrData, pid) => {
          const child = createMockChild(pid);
          mockSpawn.mockReturnValueOnce(
            child as unknown as ReturnType<typeof spawn>,
          );

          const executor = new CliExecutor();
          const resultPromise = executor.execute("user-1", "test command");

          simulateProcess(child, stdoutData, stderrData, 0);

          const result = await resultPromise;

          // stdout 必须完整包含子进程产生的全部标准输出
          expect(result.stdout).toBe(stdoutData);
          // stderr 必须完整包含子进程产生的全部标准错误输出
          expect(result.stderr).toBe(stderrData);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("应该将多个 stdout 数据块拼接为完整输出 当子进程分多次写入 stdout 时", async () => {
    // **Validates: Requirements 4.2**
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.string(), { minLength: 1, maxLength: 10 }),
        fc.integer({ min: 1, max: 65535 }),
        async (chunks, pid) => {
          const child = createMockChild(pid);
          mockSpawn.mockReturnValueOnce(
            child as unknown as ReturnType<typeof spawn>,
          );

          const executor = new CliExecutor();
          const resultPromise = executor.execute("user-1", "test command");

          setImmediate(() => {
            for (const chunk of chunks) {
              child.stdout.push(chunk);
            }
            child.stdout.end();
            child.stderr.end();
            child.emit("close", 0);
          });

          const result = await resultPromise;

          // 所有块拼接后应等于完整输出
          expect(result.stdout).toBe(chunks.join(""));
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ─── 属性 6：非零退出码产生错误结果 ─────────────────────────────────────────

describe("属性 6：非零退出码产生错误结果", () => {
  // **Validates: Requirements 4.6**

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("应该在 ExecutionResult 中保留非零退出码 当子进程以非零退出码退出时", async () => {
    // **Validates: Requirements 4.6**
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 255 }),
        fc.integer({ min: 1, max: 65535 }),
        async (exitCode, pid) => {
          const child = createMockChild(pid);
          mockSpawn.mockReturnValueOnce(
            child as unknown as ReturnType<typeof spawn>,
          );

          const executor = new CliExecutor();
          const resultPromise = executor.execute("user-1", "test command");

          simulateProcess(child, "", "error output", exitCode);

          const result = await resultPromise;

          // exitCode 必须不为 0
          expect(result.exitCode).not.toBe(0);
          // exitCode 必须与子进程退出码一致
          expect(result.exitCode).toBe(exitCode);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("应该将 exitCode 设为 0 当子进程正常退出时", async () => {
    // **Validates: Requirements 4.6**
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 65535 }),
        async (pid) => {
          const child = createMockChild(pid);
          mockSpawn.mockReturnValueOnce(
            child as unknown as ReturnType<typeof spawn>,
          );

          const executor = new CliExecutor();
          const resultPromise = executor.execute("user-1", "test command");

          simulateProcess(child, "output", "", 0);

          const result = await resultPromise;

          expect(result.exitCode).toBe(0);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ─── 属性 13：CLI 执行日志包含进程信息 ──────────────────────────────────────

describe("属性 13：CLI 执行日志包含进程信息", () => {
  // **Validates: Requirements 7.4**

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("应该记录包含 pid、exitCode、durationMs 的日志 当子进程启动和退出时", async () => {
    // **Validates: Requirements 7.4**
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 65535 }),
        fc.integer({ min: 0, max: 255 }),
        async (pid, exitCode) => {
          const child = createMockChild(pid);
          mockSpawn.mockReturnValueOnce(
            child as unknown as ReturnType<typeof spawn>,
          );

          // 捕获 logger 调用
          const loggedEntries: Array<Record<string, unknown>> = [];

          // 动态 import logger 并 spy
          const loggerModule = await import("./logger");
          const infoSpy = vi
            .spyOn(loggerModule.logger, "info")
            .mockImplementation(
              (obj: unknown, _msg?: string): void => {
                if (obj !== null && typeof obj === "object") {
                  loggedEntries.push(obj as Record<string, unknown>);
                }
              },
            );

          const executor = new CliExecutor();
          const resultPromise = executor.execute("user-1", "test command");

          simulateProcess(child, "output", "", exitCode);

          await resultPromise;

          infoSpy.mockRestore();

          // 至少有一条日志包含 pid 字段（启动日志）
          const startLog = loggedEntries.find(
            (e) => e["pid"] === pid && !("exitCode" in e),
          );
          expect(startLog).toBeDefined();
          expect(startLog?.["pid"]).toBe(pid);

          // 至少有一条日志包含 pid、exitCode、durationMs（退出日志）
          const exitLog = loggedEntries.find(
            (e) =>
              e["pid"] === pid &&
              "exitCode" in e &&
              "durationMs" in e,
          );
          expect(exitLog).toBeDefined();
          expect(exitLog?.["pid"]).toBe(pid);
          expect(exitLog?.["exitCode"]).toBe(exitCode);
          expect(typeof exitLog?.["durationMs"]).toBe("number");
        },
      ),
      { numRuns: 100 },
    );
  });
});
