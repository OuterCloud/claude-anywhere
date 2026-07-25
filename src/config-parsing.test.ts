// Feature: config
// 覆盖新增配置的解析逻辑：逗号分隔列表、数值解析、默认值、validateEnvVars 泛化

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type AppConfig = typeof import("./config").config;

/** 以给定环境变量重新加载 config，返回解析后的 config 对象。传入 undefined 表示删除该变量。 */
async function loadConfig(env: Record<string, string | undefined>): Promise<AppConfig> {
  for (const [key, value] of Object.entries(env)) {
    vi.stubEnv(key, value as string);
  }
  vi.resetModules();
  return (await import("./config")).config;
}

describe("config — 逗号分隔列表解析", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("应该拆分并去除空白 当列表含空格与尾随逗号时", async () => {
    const config = await loadConfig({
      AUTHORIZED_USERS: "ou_a, ou_b ,ou_c",
      ADMIN_USERS: "ou_admin",
      ALLOWED_WORK_DIRS: "/a,/b,",
    });
    expect(config.authorizedUsers).toEqual(["ou_a", "ou_b", "ou_c"]);
    expect(config.adminUsers).toEqual(["ou_admin"]);
    expect(config.allowedWorkDirs).toEqual(["/a", "/b"]);
  });

  it("应该返回空数组 当相关变量未设置时", async () => {
    const config = await loadConfig({
      AUTHORIZED_USERS: "",
      ADMIN_USERS: "",
      ALLOWED_WORK_DIRS: "",
    });
    expect(config.authorizedUsers).toEqual([]);
    expect(config.adminUsers).toEqual([]);
    expect(config.allowedWorkDirs).toEqual([]);
  });
});

describe("config — 数值与默认值解析", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("应该解析自定义数值 当设置 AGENT_MAX_TURNS/AGENT_TIMEOUT_MS 时", async () => {
    const config = await loadConfig({
      AGENT_MAX_TURNS: "7",
      AGENT_TIMEOUT_MS: "12345",
    });
    expect(config.agentMaxTurns).toBe(7);
    expect(config.agentTimeoutMs).toBe(12345);
  });

  it("应该使用默认值 当 Agent/记忆相关变量未设置时", async () => {
    const config = await loadConfig({
      AGENT_MAX_TURNS: undefined,
      AGENT_TIMEOUT_MS: undefined,
      SQLITE_DB_PATH: undefined,
      KNOWLEDGE_PATH: undefined,
      CONTEXT_PATH: undefined,
    });
    expect(config.agentMaxTurns).toBe(50);
    expect(config.agentTimeoutMs).toBe(600000);
    expect(config.sqliteDbPath).toBe("./data/memory.db");
    expect(config.knowledgePath).toBe("./knowledge");
    expect(config.contextPath).toBe("./context");
  });
});

describe("validateEnvVars", () => {
  const mockExit = vi.fn<(code?: number | string | null) => never>();
  const mockError = vi.fn<(...args: unknown[]) => void>();
  let originalExit: typeof process.exit;
  let originalError: typeof console.error;

  beforeEach(() => {
    originalExit = process.exit.bind(process);
    originalError = console.error.bind(console); // eslint-disable-line no-console -- 保存原始引用
    mockExit.mockImplementation(() => {
      throw new Error("process.exit called");
    });
    mockError.mockImplementation(() => undefined);
    process.exit = mockExit as unknown as typeof process.exit;
    console.error = mockError; // eslint-disable-line no-console -- 替换为 mock
  });

  afterEach(() => {
    process.exit = originalExit;
    console.error = originalError; // eslint-disable-line no-console -- 恢复原始引用
    mockExit.mockReset();
    mockError.mockReset();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("应该退出进程并输出缺失变量名 当飞书必需变量缺失时", async () => {
    vi.stubEnv("FEISHU_APP_ID", "");
    vi.resetModules();
    const { validateEnvVars, FEISHU_REQUIRED_ENV_VARS } = await import("./config");

    expect(() => validateEnvVars(FEISHU_REQUIRED_ENV_VARS)).toThrow();
    expect(mockExit).toHaveBeenCalledWith(1);
    const errorOutput = mockError.mock.calls.map((args) => String(args[0])).join("\n");
    expect(errorOutput).toContain("FEISHU_APP_ID");
  });

  it("应该正常返回 当所有指定变量均存在时", async () => {
    vi.stubEnv("FEISHU_APP_ID", "cli_test");
    vi.stubEnv("FEISHU_APP_SECRET", "secret_test");
    vi.resetModules();
    const { validateEnvVars, FEISHU_REQUIRED_ENV_VARS } = await import("./config");

    expect(() => validateEnvVars(FEISHU_REQUIRED_ENV_VARS)).not.toThrow();
    expect(mockExit).not.toHaveBeenCalled();
  });
});
