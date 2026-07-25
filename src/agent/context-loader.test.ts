// Feature: agent-context-loader
// 覆盖 context/ 目录下 .md 文件的扫描、拼接、排序与异常跳过

import fs from "fs";
import os from "os";
import path from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let tmpDir: string;

/** 在临时 context 目录下写入文件。 */
function writeFile(name: string, content: string): void {
  fs.writeFileSync(path.join(tmpDir, name), content, "utf-8");
}

/** 以指定 CONTEXT_PATH 重新加载 context-loader 模块。 */
async function loadWith(contextPath: string): Promise<string> {
  vi.stubEnv("CONTEXT_PATH", contextPath);
  vi.resetModules();
  const mod = await import("./context-loader");
  return mod.loadContext();
}

describe("loadContext", () => {
  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ctx-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("应该返回空字符串 当 context 目录不存在时", async () => {
    const missing = path.join(tmpDir, "nope");
    expect(await loadWith(missing)).toBe("");
  });

  it("应该返回空字符串 当目录内没有 .md 文件时", async () => {
    writeFile("notes.txt", "ignore me");
    writeFile("data.json", "{}");
    expect(await loadWith(tmpDir)).toBe("");
  });

  it("应该拼接所有 .md 文件内容并带文件名标题 当目录含 md 文件时", async () => {
    writeFile("alpha.md", "alpha content");
    writeFile("beta.md", "beta content");

    const result = await loadWith(tmpDir);

    expect(result).toContain("# 项目上下文");
    expect(result).toContain("## alpha.md");
    expect(result).toContain("alpha content");
    expect(result).toContain("## beta.md");
    expect(result).toContain("beta content");
  });

  it("应该按文件名升序排列 当存在多个 md 文件时", async () => {
    writeFile("zzz.md", "last");
    writeFile("aaa.md", "first");

    const result = await loadWith(tmpDir);

    expect(result.indexOf("## aaa.md")).toBeLessThan(result.indexOf("## zzz.md"));
  });

  it("应该跳过空白文件 当 md 文件内容为空时", async () => {
    writeFile("empty.md", "   \n  ");
    writeFile("real.md", "real content");

    const result = await loadWith(tmpDir);

    expect(result).not.toContain("## empty.md");
    expect(result).toContain("## real.md");
  });
});
