// 文本分割工具

/** Web UI 单次展示的字符数上限 */
export const WEB_MSG_LIMIT = 4000;

/**
 * 将长文本按字数限制分割为多段。
 *
 * 当文本长度不超过 limit 时，直接返回包含原文的单元素数组（无标注）。
 * 当文本需要分割时，在每段末尾追加"（第 N 条 / 共 M 条）"标注，
 * 确保加上标注后每段仍不超过 limit 字符。
 *
 * @param text 原始文本内容
 * @param limit 单段最大字符数（含末尾标注）
 * @returns 分割后的文本段数组
 */
export function splitMessage(text: string, limit: number): string[] {
  if (text.length <= limit) {
    return [text];
  }
  return splitIntoSegments(text, limit);
}

/**
 * 内部实现：将文本切割为带序号标注的段落数组。
 *
 * @param text 原始文本
 * @param limit 每段最大字符数（含标注）
 * @returns 带标注的段落数组
 */
function splitIntoSegments(text: string, limit: number): string[] {
  const MAX_SUFFIX_LEN = 20;
  const conservativeCapacity = limit - MAX_SUFFIX_LEN;

  if (conservativeCapacity <= 0) {
    return chunkString(text, limit);
  }

  const rawChunks = chunkString(text, conservativeCapacity);
  const total = rawChunks.length;

  if (total === 1) {
    const suffix = buildSuffix(1, 1);
    if (text.length + suffix.length <= limit) {
      return [text];
    }
    return [text + suffix];
  }

  const suffix1 = buildSuffix(1, total);
  const exactCapacity = limit - suffix1.length;

  if (exactCapacity <= 0) {
    return chunkString(text, limit);
  }

  const finalChunks = chunkString(text, exactCapacity);
  const finalTotal = finalChunks.length;

  return finalChunks.map((chunk, i) => chunk + buildSuffix(i + 1, finalTotal));
}

/**
 * 构造分段标注字符串。
 *
 * @param n 当前段序号（从 1 开始）
 * @param total 总段数
 * @returns 标注字符串，如"（第 1 条 / 共 3 条）"
 */
function buildSuffix(n: number, total: number): string {
  return `（第 ${n} 条 / 共 ${total} 条）`;
}

/**
 * 将字符串按固定长度切割为数组。
 *
 * @param text 原始字符串
 * @param size 每段最大字符数
 * @returns 切割后的字符串数组
 */
function chunkString(text: string, size: number): string[] {
  if (size <= 0) return [text];
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += size) {
    chunks.push(text.slice(i, i + size));
  }
  return chunks.length > 0 ? chunks : [text];
}
