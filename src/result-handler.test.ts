// Feature: claude-anywhere
// Property 7: 长文本分割不超过限制
// Property 8: 分段消息包含序号标注

import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { splitMessage, WEB_MSG_LIMIT } from "./result-handler";

// ─── 属性 7：长文本分割不超过限制 ────────────────────────────────────────────

describe("属性 7：长文本分割不超过限制", () => {
  // **Validates: Requirements 5.2**

  it("应该使每段不超过字数限制 当文本经 splitMessage 分割时", () => {
    // **Validates: Requirements 5.2**
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: WEB_MSG_LIMIT * 3 }),
        fc.integer({ min: 100, max: WEB_MSG_LIMIT }),
        (text, limit) => {
          const segments = splitMessage(text, limit);
          for (const seg of segments) {
            expect(seg.length).toBeLessThanOrEqual(limit);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it("应该使所有分段去除标注后拼接等价于原始内容 当文本经 splitMessage 分割时", () => {
    // **Validates: Requirements 5.2**
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: WEB_MSG_LIMIT * 3 }),
        fc.integer({ min: 100, max: WEB_MSG_LIMIT }),
        (text, limit) => {
          const segments = splitMessage(text, limit);

          if (segments.length === 1) {
            expect(segments[0]).toBe(text);
          } else {
            const total = segments.length;
            const stripped = segments.map((seg, i) => {
              const suffix = `（第 ${i + 1} 条 / 共 ${total} 条）`;
              expect(seg.endsWith(suffix)).toBe(true);
              return seg.slice(0, seg.length - suffix.length);
            });
            expect(stripped.join("")).toBe(text);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ─── 属性 8：分段消息包含序号标注 ────────────────────────────────────────────

describe("属性 8：分段消息包含序号标注", () => {
  // **Validates: Requirements 5.3**

  it("应该在每段末尾包含正确格式的序号标注 当文本被分割为多段时", () => {
    // **Validates: Requirements 5.3**
    fc.assert(
      fc.property(
        fc.string({ minLength: WEB_MSG_LIMIT + 1, maxLength: WEB_MSG_LIMIT * 4 }),
        fc.integer({ min: 100, max: WEB_MSG_LIMIT }),
        (text, limit) => {
          const segments = splitMessage(text, limit);
          if (segments.length <= 1) return;

          const total = segments.length;
          segments.forEach((seg, i) => {
            const expectedSuffix = `（第 ${i + 1} 条 / 共 ${total} 条）`;
            expect(seg.endsWith(expectedSuffix)).toBe(true);
          });
        },
      ),
      { numRuns: 100 },
    );
  });

  it("应该使序号 N 从 1 开始连续递增 当文本被分割为多段时", () => {
    // **Validates: Requirements 5.3**
    fc.assert(
      fc.property(
        fc.string({ minLength: WEB_MSG_LIMIT + 1, maxLength: WEB_MSG_LIMIT * 4 }),
        fc.integer({ min: 100, max: WEB_MSG_LIMIT }),
        (text, limit) => {
          const segments = splitMessage(text, limit);
          if (segments.length <= 1) return;

          segments.forEach((seg, i) => {
            const match = /（第 (\d+) 条 \/ 共 \d+ 条）$/.exec(seg);
            expect(match).not.toBeNull();
            if (match) {
              expect(parseInt(match[1], 10)).toBe(i + 1);
            }
          });
        },
      ),
      { numRuns: 100 },
    );
  });
});
