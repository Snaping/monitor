import fs from 'fs';
import path from 'path';
import { SourceMapConsumer } from 'source-map';
import { getSourcemapPath } from './storage';

interface StackFrame {
  filename: string;
  function: string;
  lineno: number;
  colno: number;
}

interface ResolvedFrame extends StackFrame {
  originalFile: string | null;
  originalLine: number | null;
  originalColumn: number | null;
  originalFunction: string | null;
}

// LRU cache for parsed sourcemap consumers
const consumerCache = new Map<string, SourceMapConsumer>();
const MAX_CACHE_SIZE = 20;

async function getConsumer(filepath: string): Promise<SourceMapConsumer | null> {
  if (consumerCache.has(filepath)) {
    return consumerCache.get(filepath)!;
  }

  try {
    const rawSourceMap = JSON.parse(fs.readFileSync(filepath, 'utf-8'));
    const consumer = await new SourceMapConsumer(rawSourceMap);

    // Evict oldest entry if cache is full
    if (consumerCache.size >= MAX_CACHE_SIZE) {
      const firstKey = consumerCache.keys().next().value!;
      const oldConsumer = consumerCache.get(firstKey);
      oldConsumer?.destroy();
      consumerCache.delete(firstKey);
    }

    consumerCache.set(filepath, consumer);
    return consumer;
  } catch {
    return null;
  }
}

/**
 * Resolve minified stack frames to original source positions.
 */
export async function resolveStackTrace(
  frames: StackFrame[],
  appId: string,
  release: string,
): Promise<ResolvedFrame[]> {
  const resolved: ResolvedFrame[] = [];

  for (const frame of frames) {
    // Extract the filename from a potentially full URL
    const basename = path.basename(frame.filename);
    const sourcemapFilepath = getSourcemapPath(appId, release, basename + '.map');

    if (!sourcemapFilepath) {
      resolved.push({
        ...frame,
        originalFile: null,
        originalLine: null,
        originalColumn: null,
        originalFunction: null,
      });
      continue;
    }

    const consumer = await getConsumer(sourcemapFilepath);

    if (!consumer) {
      resolved.push({
        ...frame,
        originalFile: null,
        originalLine: null,
        originalColumn: null,
        originalFunction: null,
      });
      continue;
    }

    const pos = consumer.originalPositionFor({
      line: frame.lineno,
      column: frame.colno,
    });

    resolved.push({
      ...frame,
      originalFile: pos.source,
      originalLine: pos.line,
      originalColumn: pos.column,
      originalFunction: pos.name,
    });
  }

  return resolved;
}
