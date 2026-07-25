// Feature: agent-system-prompt
// 覆盖 system prompt 的人设、权限约束注入、用户名与附加上下文拼接

import fs from "fs";
import os from "os";
import path from "path";

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

let emptyContextDir: string;
type BuildSystemPrompt = typeof import("./system-prompt").buildSystemPrompt;

/** 使用空 context 目录加载 system-prompt，保证输出确定性。 */
async function loadBuilder(): Promise<BuildSystemPrompt> {
  vi.stubEnv("CONTEXT_PATH", emptyContextDir);
  vi.resetModules();
  const mod = await import("./system-prompt");
  return mod.buildSystemPrompt;
}

describe("buildSystemPrompt", () => {
  beforeAll(() => {
    emptyContextDir = fs.mkdtempSync(path.join(os.tmpdir(), "sysprompt-empty-"));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("应该包含 AI 同事人设与知识成长说明 当无任何选项时", async () => {
    const build = await loadBuilder();
    const prompt = build();

    expect(prompt).toContain("你是一个 AI 同事");
    expect(prompt).toContain("知识成长");
  });

  it("应该注入安全约束 当权限为 readonly 或 full 时", async () => {
    const build = await loadBuilder();

    expect(build({ permission: "readonly" })).toContain("安全约束");
    expect(build({ permission: "full" })).toContain("安全约束");
  });

  it("应该省略安全约束 当权限为 admin 时", async () => {
    const build = await loadBuilder();
    expect(build({ permission: "admin" })).not.toContain("安全约束");
  });

  it("应该包含用户名 当提供 userName 时", async () => {
    const build = await loadBuilder();
    const prompt = build({ userName: "Alice" });
    expect(prompt).toContain("当前对话用户：Alice");
  });

  it("应该拼接附加上下文 当提供 additionalContext 时", async () => {
    const build = await loadBuilder();
    const marker = "最近对话历史：xyz-marker";
    expect(build({ additionalContext: marker })).toContain(marker);
  });
});
