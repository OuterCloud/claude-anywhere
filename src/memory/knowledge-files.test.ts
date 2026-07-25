// Feature: memory-knowledge-files
// 覆盖知识库 Markdown 文件的写入/读取/列举（指向临时 KNOWLEDGE_PATH，避免污染仓库）

import fs from "fs";
import os from "os";
import path from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let tmpDir: string;
type KnowledgeFileApi = typeof import("./knowledge");

/** 以临时 KNOWLEDGE_PATH 重新加载 knowledge 模块。 */
async function loadApi(): Promise<KnowledgeFileApi> {
  vi.stubEnv("KNOWLEDGE_PATH", tmpDir);
  vi.resetModules();
  return import("./knowledge");
}

describe("knowledge 文件读写", () => {
  beforeEach(() => {
    tmpDir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kb-test-")), "knowledge");
  });

  afterEach(() => {
    fs.rmSync(path.dirname(tmpDir), { recursive: true, force: true });
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("应该写入并读回同一内容 当调用 write/readKnowledgeFile 时", async () => {
    const api = await loadApi();
    api.writeKnowledgeFile("tips.md", "# Tips\n\n有用的经验");
    expect(api.readKnowledgeFile("tips.md")).toBe("# Tips\n\n有用的经验");
  });

  it("应该自动创建知识库目录 当目录不存在时", async () => {
    const api = await loadApi();
    expect(fs.existsSync(tmpDir)).toBe(false);
    api.ensureKnowledgeDir();
    expect(fs.existsSync(tmpDir)).toBe(true);
  });

  it("应该只列出 .md 文件 当调用 listKnowledgeFiles 时", async () => {
    const api = await loadApi();
    api.writeKnowledgeFile("a.md", "a");
    api.writeKnowledgeFile("b.md", "b");
    fs.writeFileSync(path.join(tmpDir, "note.txt"), "ignored");

    const files = api.listKnowledgeFiles().sort();
    expect(files).toEqual(["a.md", "b.md"]);
  });

  it("应该返回 null 当读取不存在的文件时", async () => {
    const api = await loadApi();
    expect(api.readKnowledgeFile("missing.md")).toBeNull();
  });
});
