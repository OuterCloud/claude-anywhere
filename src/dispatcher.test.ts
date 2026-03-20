// Feature: claude-anywhere
// Property 4: 并发任务被拒绝

import * as fc from "fast-check";
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
    type MockInstance,
} from "vitest";

// Mock fs/promises 使 loadWorkspaceContext 返回空字符串，隔离文件系统依赖
vi.mock("fs/promises", () => ({
  readFile: vi.fn().mockRejectedValue(new Error("file not found")),
}));

import { Dispatcher } from "./dispatcher";
import type { ExecutionResult } from "./executor";
import { executor } from "./executor";
import type { Task } from "./queue";
import { taskQueue } from "./queue";
import * as safetyChecker from "./safety-checker";
import { sessionStore } from "./session";

vi.mock("./safety-checker");

// ─── 测试辅助 ────────────────────────────────────────────────────────────────

/** 构造一个最小化的 Task */
function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-001",
    text: "hello",
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

/** 构造一个成功的 ExecutionResult */
function makeSuccessResult(stdout = "ok"): ExecutionResult {
  return { stdout, stderr: "", exitCode: 0, timedOut: false };
}

// ─── 属性 4：并发任务被拒绝 ──────────────────────────────────────────────────

describe("属性 4：并发任务被拒绝", () => {
  // **Validates: Requirements 3.5, 4.7**

  let executeSpy: MockInstance;
  let setResultSpy: MockInstance;

  beforeEach(() => {
    executeSpy = vi
      .spyOn(executor, "execute")
      .mockResolvedValue(makeSuccessResult());
    setResultSpy = vi
      .spyOn(taskQueue, "setResult")
      .mockResolvedValue(undefined);
    vi.spyOn(taskQueue, "appendHistory").mockResolvedValue(undefined);
    vi.mocked(safetyChecker.checkSafety).mockResolvedValue({ safe: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    sessionStore.delete("task-001");
  });

  it("应该拒绝并发任务并写入拒绝结果 当同一任务 ID 已有任务正在执行时", async () => {
    // **Validates: Requirements 3.5, 4.7**
    sessionStore.set("task-001", {
      userId: "task-001",
      sessionId: "task-001",
      isExecuting: true,
      createdAt: new Date(),
    });

    const disp = new Dispatcher();
    const task = makeTask();

    await disp.dispatch(task);

    expect(setResultSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        taskId: "task-001",
        output: "上一条指令仍在执行中，请等待完成后再发送新指令",
        success: false,
      }),
    );
    expect(executeSpy).not.toHaveBeenCalled();
  });

  it("应该对任意 taskId 拒绝并发任务 当该任务处于执行中状态时", async () => {
    // **Validates: Requirements 3.5, 4.7**
    const samples = fc.sample(fc.uuid(), 100);

    for (const taskId of samples) {
      executeSpy.mockClear();
      setResultSpy.mockClear();

      sessionStore.set(taskId, {
        userId: taskId,
        sessionId: taskId,
        isExecuting: true,
        createdAt: new Date(),
      });

      const disp = new Dispatcher();
      const task = makeTask({ id: taskId });

      await disp.dispatch(task);

      expect(executeSpy).not.toHaveBeenCalled();
      expect(setResultSpy).toHaveBeenCalledWith(
        expect.objectContaining({ success: false }),
      );

      sessionStore.delete(taskId);
    }
  });
});

// ─── 单元测试：内置指令 ───────────────────────────────────────────────────────

describe("Dispatcher 内置指令", () => {
  let executeSpy: MockInstance;
  let setResultSpy: MockInstance;

  beforeEach(() => {
    executeSpy = vi
      .spyOn(executor, "execute")
      .mockResolvedValue(makeSuccessResult());
    setResultSpy = vi
      .spyOn(taskQueue, "setResult")
      .mockResolvedValue(undefined);
    vi.spyOn(taskQueue, "appendHistory").mockResolvedValue(undefined);
    vi.mocked(safetyChecker.checkSafety).mockResolvedValue({ safe: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    sessionStore.delete("task-001");
  });

  it("应该清除 Session 并写入重置结果 当收到 /reset 指令时", async () => {
    sessionStore.set("task-001", {
      userId: "task-001",
      sessionId: "task-001",
      isExecuting: false,
      createdAt: new Date(),
    });

    const disp = new Dispatcher();
    await disp.dispatch(makeTask({ text: "/reset" }));

    expect(setResultSpy).toHaveBeenCalledWith(
      expect.objectContaining({ output: "会话已重置", success: true }),
    );
    expect(sessionStore.get("task-001")).toBeUndefined();
    expect(executeSpy).not.toHaveBeenCalled();
  });

  it("应该写入帮助信息 当收到 /help 指令时", async () => {
    const disp = new Dispatcher();
    await disp.dispatch(makeTask({ text: "/help" }));

    expect(setResultSpy).toHaveBeenCalledOnce();
    const [result] = setResultSpy.mock.calls[0] as [{ output: string }];
    expect(result.output).toContain("/help");
    expect(result.output).toContain("/reset");
    expect(executeSpy).not.toHaveBeenCalled();
  });

  it("应该调用 executor 并写入成功结果 当收到普通指令时", async () => {
    const disp = new Dispatcher();
    await disp.dispatch(makeTask({ text: "list files" }));

    expect(executeSpy).toHaveBeenCalledWith("task-001", "list files");
    expect(setResultSpy).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, output: "ok" }),
    );
  });

  it("应该在执行完成后清除 isExecuting 状态", async () => {
    const disp = new Dispatcher();
    await disp.dispatch(makeTask({ text: "do something" }));

    const session = sessionStore.get("task-001");
    expect(session?.isExecuting).toBe(false);
  });

  it("应该写入超时提示 当 CLI 执行超时时", async () => {
    executeSpy.mockResolvedValue({
      stdout: "",
      stderr: "",
      exitCode: 1,
      timedOut: true,
    } satisfies ExecutionResult);

    const disp = new Dispatcher();
    await disp.dispatch(makeTask({ text: "long task" }));

    expect(setResultSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        output: "任务执行超时，已自动终止",
        success: false,
      }),
    );
  });

  it("应该写入错误信息 当 CLI 非零退出时", async () => {
    executeSpy.mockResolvedValue({
      stdout: "",
      stderr: "command not found",
      exitCode: 127,
      timedOut: false,
    } satisfies ExecutionResult);

    const disp = new Dispatcher();
    await disp.dispatch(makeTask({ text: "bad cmd" }));

    expect(setResultSpy).toHaveBeenCalledWith(
      expect.objectContaining({ success: false }),
    );
    const [result] = setResultSpy.mock.calls[0] as [{ output: string }];
    expect(result.output).toContain("执行失败");
    expect(result.output).toContain("127");
  });

  it("应该写入拒绝结果且不调用 executor 当安全审核未通过时", async () => {
    vi.mocked(safetyChecker.checkSafety).mockResolvedValue({
      safe: false,
      reason: "危险操作：删除系统目录",
    });

    const disp = new Dispatcher();
    await disp.dispatch(makeTask({ text: "rm -rf /etc" }));

    expect(executeSpy).not.toHaveBeenCalled();
    expect(setResultSpy).toHaveBeenCalledWith(
      expect.objectContaining({ success: false }),
    );
    const [result] = setResultSpy.mock.calls[0] as [{ output: string }];
    expect(result.output).toContain("安全审核未通过");
    expect(result.output).toContain("危险操作：删除系统目录");
  });
});
