// Feature: claude-anywhere, Property 9: 必需环境变量缺失时启动失败

import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { REQUIRED_ENV_VARS, validateRequiredEnvVars } from "./config";

type RequiredEnvVar = (typeof REQUIRED_ENV_VARS)[number];

// mock process.exit 和 console.error，避免 vi.spyOn 的类型推断问题
const mockExit = vi.fn<(code?: number | string | null) => never>();
const mockError = vi.fn<(...args: unknown[]) => void>();

describe("属性 9：必需环境变量缺失时启动失败", () => {
  let originalEnv: NodeJS.ProcessEnv;
  let originalExit: typeof process.exit;
  let originalError: typeof console.error;

  beforeEach(() => {
    originalEnv = { ...process.env };
    originalExit = process.exit.bind(process);
    originalError = console.error.bind(console); // eslint-disable-line no-console -- 测试需要保存原始引用

    mockExit.mockImplementation((_code?: number | string | null) => {
      throw new Error("process.exit called");
    });
    mockError.mockImplementation(() => undefined);

    process.exit = mockExit as unknown as typeof process.exit;
    console.error = mockError; // eslint-disable-line no-console -- 测试需要替换为 mock
  });

  afterEach(() => {
    process.env = originalEnv;
    process.exit = originalExit;
    console.error = originalError; // eslint-disable-line no-console -- 测试需要恢复原始引用
    mockExit.mockReset();
    mockError.mockReset();
  });

  it("应该退出进程并输出变量名 当任意必需环境变量缺失时", () => {
    // **Validates: Requirements 6.1**
    fc.assert(
      fc.property(
        fc
          .subarray(REQUIRED_ENV_VARS as unknown as RequiredEnvVar[], {
            minLength: 1,
          })
          .filter((subset) => subset.length > 0),
        (missingVars) => {
          // 设置所有必需变量为有效值
          for (const key of REQUIRED_ENV_VARS) {
            process.env[key] = `test-value-${key}`;
          }
          // 删除选中的缺失变量
          for (const key of missingVars) {
            delete process.env[key];
          }

          mockExit.mockClear();
          mockError.mockClear();

          mockExit.mockImplementation((code?: number | string | null) => {
            throw new Error(`process.exit(${String(code)})`);
          });

          let exitCalled = false;
          try {
            validateRequiredEnvVars();
          } catch {
            exitCalled = true;
          }

          expect(exitCalled).toBe(true);
          expect(mockExit).toHaveBeenCalledWith(1);

          const errorCalls = mockError.mock.calls
            .map((args: unknown[]) => String(args[0]))
            .join("\n");

          for (const key of missingVars) {
            expect(errorCalls).toContain(key);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it("应该正常启动 当所有必需环境变量均存在时", () => {
    for (const key of REQUIRED_ENV_VARS) {
      process.env[key] = `test-value-${key}`;
    }

    expect(() => validateRequiredEnvVars()).not.toThrow();
    expect(mockExit).not.toHaveBeenCalled();
  });
});
