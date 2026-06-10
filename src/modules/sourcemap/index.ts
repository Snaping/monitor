/**
 * SourceMap 解析模块
 * 将压缩/混淆后的错误堆栈还原为源码位置
 *
 * 注意：SourceMap 解析通常在后端完成（避免暴露 .map 文件）。
 * 此模块同时支持前端（用于调试）和后端场景。
 */

import { StackFrame, ResolvedConfig } from '../../types';

// ============================================================
// SourceMap Consumer 接口抽象
// ============================================================

/** 解析后的源码位置 */
export interface OriginalPosition {
  source: string | null;
  line: number | null;
  column: number | null;
  name: string | null;
}

/** SourceMap Consumer 接口 */
interface SourceMapConsumer {
  originalPositionFor(pos: { line: number; column: number }): OriginalPosition;
  destroy?(): void;
}

/**
 * SourceMap 解析器
 * 支持在浏览器端（需加载 source-map 库）或 Node.js 端使用
 */
export class SourceMapResolver {
  private config: ResolvedConfig;
  /** SourceMap 缓存：URL -> Consumer */
  private cache = new Map<string, Promise<SourceMapConsumer | null>>();

  constructor(config: ResolvedConfig) {
    this.config = config;
  }

  /**
   * 解析堆栈帧，还原为源码位置
   * 对每个 frame 异步查询对应的 SourceMap
   */
  async resolveFrames(frames: StackFrame[]): Promise<StackFrame[]> {
    const resolved = await Promise.all(
      frames.map((frame) => this.resolveFrame(frame))
    );
    return resolved;
  }

  /**
   * 解析单个堆栈帧
   */
  private async resolveFrame(frame: StackFrame): Promise<StackFrame> {
    if (!frame.filename || frame.lineno === null || frame.colno === null) {
      return frame;
    }

    // 查找 SourceMap URL
    const sourceMapUrl = await this.findSourceMapUrl(frame.filename);
    if (!sourceMapUrl) return frame;

    try {
      const consumer = await this.getConsumer(sourceMapUrl);
      if (!consumer) return frame;

      const original = consumer.originalPositionFor({
        line: frame.lineno,
        column: frame.colno,
      });

      if (original.source && original.line !== null) {
        return {
          ...frame,
          original: {
            filename: original.source,
            lineno: original.line,
            colno: original.column,
          },
        };
      }
    } catch {
      // SourceMap 解析失败，返回原始帧
    }

    return frame;
  }

  /**
   * 从 JS 文件中提取 SourceMap URL
   * 查找 //# sourceMappingURL= 注释或 SourceMap HTTP 头
   */
  private async findSourceMapUrl(scriptUrl: string): Promise<string | null> {
    // 如果配置了 sourceMapUrl 模式，直接使用
    if (this.config.sourceMapUrl) {
      // 替换模式中的变量
      const url = this.config.sourceMapUrl
        .replace('{filename}', this.extractFilename(scriptUrl))
        .replace('{url}', encodeURIComponent(scriptUrl));
      return url;
    }

    // 尝试从文件内容中提取 sourceMappingURL
    try {
      const response = await fetch(scriptUrl, { method: 'GET' });
      if (!response.ok) return null;

      // 检查 HTTP 头
      const headerMap = response.headers.get('SourceMap') || response.headers.get('X-SourceMap');
      if (headerMap) {
        return this.resolveRelativeUrl(scriptUrl, headerMap);
      }

      // 读取文件尾部查找 sourceMappingURL
      const text = await response.text();
      const match = text.match(/\/\/[#@]\s*sourceMappingURL=(.+?)\s*$/m);
      if (match) {
        return this.resolveRelativeUrl(scriptUrl, match[1].trim());
      }
    } catch {
      // 无法获取文件
    }

    return null;
  }

  /**
   * 获取或创建 SourceMap Consumer (带缓存)
   */
  private async getConsumer(sourceMapUrl: string): Promise<SourceMapConsumer | null> {
    if (this.cache.has(sourceMapUrl)) {
      return this.cache.get(sourceMapUrl)!;
    }

    const promise = this.loadSourceMap(sourceMapUrl);
    this.cache.set(sourceMapUrl, promise);
    return promise;
  }

  /**
   * 加载并解析 SourceMap 文件
   */
  private async loadSourceMap(url: string): Promise<SourceMapConsumer | null> {
    try {
      const response = await fetch(url);
      if (!response.ok) return null;

      const rawSourceMap = await response.json();

      // 尝试使用 source-map 库
      if (typeof globalThis !== 'undefined' && (globalThis as any).sourceMap) {
        const { SourceMapConsumer } = (globalThis as any).sourceMap;
        return await new SourceMapConsumer(rawSourceMap);
      }

      // 简易 fallback: 使用 VLQ 解码的轻量实现
      return this.createSimpleConsumer(rawSourceMap);
    } catch {
      return null;
    }
  }

  /**
   * 轻量 SourceMap Consumer (简化实现)
   * 仅支持基本的 mappings 查询
   */
  private createSimpleConsumer(rawMap: RawSourceMap): SourceMapConsumer {
    const { sources, names, mappings } = rawMap;

    // 解析 VLQ mappings
    const decodedMappings = decodeVLQ(mappings);

    return {
      originalPositionFor(pos: { line: number; column: number }): OriginalPosition {
        // line 是 1-based, decodedMappings 是 0-based
        const lineIndex = pos.line - 1;
        if (lineIndex < 0 || lineIndex >= decodedMappings.length) {
          return { source: null, line: null, column: null, name: null };
        }

        const lineMappings = decodedMappings[lineIndex];
        if (!lineMappings || lineMappings.length === 0) {
          return { source: null, line: null, column: null, name: null };
        }

        // 找到最接近的列映射
        let best = lineMappings[0];
        for (const mapping of lineMappings) {
          if (mapping.generatedColumn > pos.column) break;
          best = mapping;
        }

        return {
          source: best.sourceIndex !== null ? sources[best.sourceIndex] || null : null,
          line: best.originalLine !== null ? best.originalLine + 1 : null,
          column: best.originalColumn,
          name: best.nameIndex !== null ? names[best.nameIndex] || null : null,
        };
      },
    };
  }

  /**
   * 从 URL 中提取文件名
   */
  private extractFilename(url: string): string {
    try {
      const path = new URL(url).pathname;
      return path.split('/').pop() || '';
    } catch {
      return url.split('/').pop() || '';
    }
  }

  /**
   * 解析相对 URL
   */
  private resolveRelativeUrl(baseUrl: string, relativeUrl: string): string {
    if (relativeUrl.startsWith('http://') || relativeUrl.startsWith('https://')) {
      return relativeUrl;
    }
    try {
      return new URL(relativeUrl, baseUrl).href;
    } catch {
      const base = baseUrl.substring(0, baseUrl.lastIndexOf('/') + 1);
      return base + relativeUrl;
    }
  }

  /** 清理缓存 */
  destroy(): void {
    for (const [, promise] of this.cache) {
      promise.then((consumer) => consumer?.destroy?.());
    }
    this.cache.clear();
  }
}

// ============================================================
// VLQ Decoding (简化版)
// ============================================================

interface DecodedMapping {
  generatedColumn: number;
  sourceIndex: number | null;
  originalLine: number | null;
  originalColumn: number | null;
  nameIndex: number | null;
}

const VLQ_BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const VLQ_BASE_SHIFT = 5;
const VLQ_BASE = 1 << VLQ_BASE_SHIFT;
const VLQ_BASE_MASK = VLQ_BASE - 1;
const VLQ_CONTINUATION_BIT = VLQ_BASE;

function decodeVLQ(mappings: string): DecodedMapping[][] {
  const lines: DecodedMapping[][] = [];
  const lineStrings = mappings.split(';');

  for (const lineStr of lineStrings) {
    const segments: DecodedMapping[] = [];
    const segmentStrings = lineStr.split(',');

    let generatedColumn = 0;
    let sourceIndex = 0;
    let originalLine = 0;
    let originalColumn = 0;
    let nameIndex = 0;

    for (const segStr of segmentStrings) {
      if (!segStr) continue;
      const values = decodeVLQSegment(segStr);
      if (values.length === 0) continue;

      generatedColumn += values[0];
      const mapping: DecodedMapping = {
        generatedColumn,
        sourceIndex: null,
        originalLine: null,
        originalColumn: null,
        nameIndex: null,
      };

      if (values.length >= 4) {
        sourceIndex += values[1];
        originalLine += values[2];
        originalColumn += values[3];
        mapping.sourceIndex = sourceIndex;
        mapping.originalLine = originalLine;
        mapping.originalColumn = originalColumn;
      }

      if (values.length >= 5) {
        nameIndex += values[4];
        mapping.nameIndex = nameIndex;
      }

      segments.push(mapping);
    }

    lines.push(segments);
  }

  return lines;
}

function decodeVLQSegment(segment: string): number[] {
  const values: number[] = [];
  let i = 0;

  while (i < segment.length) {
    let value = 0;
    let shift = 0;
    let continuation: boolean;

    do {
      const charCode = VLQ_BASE64.indexOf(segment[i++]);
      if (charCode === -1) break;
      continuation = (charCode & VLQ_CONTINUATION_BIT) !== 0;
      value += (charCode & VLQ_BASE_MASK) << shift;
      shift += VLQ_BASE_SHIFT;
    } while (continuation);

    // VLQ 值的符号在最低位
    const isNegative = (value & 1) !== 0;
    value = value >> 1;
    values.push(isNegative ? -value : value);
  }

  return values;
}

// ============================================================
// Raw SourceMap Type
// ============================================================

interface RawSourceMap {
  version: number;
  sources: string[];
  names: string[];
  mappings: string;
  sourceRoot?: string;
  sourcesContent?: (string | null)[];
  file?: string;
}
