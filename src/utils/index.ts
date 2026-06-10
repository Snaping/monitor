/**
 * 通用工具函数
 */

// ============================================================
// ID & Time
// ============================================================

/** 生成唯一事件 ID (UUID v4 简化版) */
export function generateId(): string {
  const hex = '0123456789abcdef';
  let id = '';
  for (let i = 0; i < 32; i++) {
    if (i === 8 || i === 12 || i === 16 || i === 20) id += '-';
    id += hex[Math.floor(Math.random() * 16)];
  }
  return id;
}

/** 生成会话 ID (持久化到 sessionStorage) */
const SESSION_KEY = '__perf_monitor_sid__';
export function getSessionId(): string {
  try {
    let sid = sessionStorage.getItem(SESSION_KEY);
    if (!sid) {
      sid = generateId();
      sessionStorage.setItem(SESSION_KEY, sid);
    }
    return sid;
  } catch {
    return generateId();
  }
}

/** 获取 ISO 8601 时间字符串 */
export function getTimestamp(): string {
  return new Date().toISOString();
}

/** 获取当前毫秒时间戳 */
export function now(): number {
  return Date.now();
}

// ============================================================
// Page Info
// ============================================================

/** 获取当前页面 URL */
export function getPageURL(): string {
  return typeof location !== 'undefined' ? location.href : '';
}

/** 获取 User Agent */
export function getUserAgent(): string {
  return typeof navigator !== 'undefined' ? navigator.userAgent : '';
}

// ============================================================
// Safe Serialization
// ============================================================

/** 安全的 JSON 序列化（处理循环引用） */
export function safeStringify(obj: unknown, maxDepth = 8): string {
  const seen = new WeakSet();
  return JSON.stringify(obj, function replacer(_key, value) {
    if (typeof value === 'object' && value !== null) {
      if (seen.has(value)) return '[Circular]';
      seen.add(value);
    }
    if (typeof value === 'function') return `[Function: ${value.name || 'anonymous'}]`;
    if (value instanceof Error) {
      return {
        name: value.name,
        message: value.message,
        stack: value.stack,
      };
    }
    return value;
  });
}

/** 安全的 JSON 解析 */
export function safeParse<T = unknown>(str: string): T | null {
  try {
    return JSON.parse(str) as T;
  } catch {
    return null;
  }
}

// ============================================================
// DOM Helpers
// ============================================================

/** 生成 CSS 选择器路径 */
export function getSelector(el: Element, maxDepth = 5): string {
  const parts: string[] = [];
  let current: Element | null = el;
  let depth = 0;

  while (current && depth < maxDepth) {
    let selector = current.tagName.toLowerCase();
    if (current.id) {
      selector += `#${current.id}`;
      parts.unshift(selector);
      break;
    }
    if (current.className && typeof current.className === 'string') {
      const cls = current.className.trim().split(/\s+/).slice(0, 2).join('.');
      if (cls) selector += `.${cls}`;
    }
    // nth-child
    const parent = current.parentElement;
    if (parent) {
      const siblings = Array.from(parent.children).filter(
        (c) => c.tagName === current!.tagName
      );
      if (siblings.length > 1) {
        const idx = siblings.indexOf(current) + 1;
        selector += `:nth-of-type(${idx})`;
      }
    }
    parts.unshift(selector);
    current = current.parentElement;
    depth++;
  }

  return parts.join(' > ');
}

/** 获取元素的简短文本内容 */
export function getElementText(el: Element, maxLen = 50): string {
  const text = (el as HTMLElement).innerText || el.textContent || '';
  return text.trim().slice(0, maxLen);
}

// ============================================================
// Function Helpers
// ============================================================

/** 节流函数 */
export function throttle<T extends (...args: any[]) => void>(fn: T, wait: number): T {
  let lastCall = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  return function (this: unknown, ...args: Parameters<T>) {
    const current = now();
    const remaining = wait - (current - lastCall);

    if (remaining <= 0) {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      lastCall = current;
      fn.apply(this, args);
    } else if (!timer) {
      timer = setTimeout(() => {
        lastCall = now();
        timer = null;
        fn.apply(this, args);
      }, remaining);
    }
  } as T;
}

/** 防抖函数 */
export function debounce<T extends (...args: any[]) => void>(fn: T, wait: number): T {
  let timer: ReturnType<typeof setTimeout> | null = null;

  return function (this: unknown, ...args: Parameters<T>) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn.apply(this, args);
    }, wait);
  } as T;
}

// ============================================================
// Stack Trace Parsing
// ============================================================

export interface ParsedFrame {
  filename: string;
  function: string;
  lineno: number | null;
  colno: number | null;
}

/** 解析错误堆栈字符串为结构化帧数组 */
export function parseStackTrace(stack: string): ParsedFrame[] {
  const frames: ParsedFrame[] = [];
  const lines = stack.split('\n');

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('at ')) continue;

    // Chrome/Edge: at functionName (filename:line:col)
    let match = trimmed.match(/^at\s+(.+?)\s+\((.+?):(\d+):(\d+)\)$/);
    if (match) {
      frames.push({
        function: match[1],
        filename: match[2],
        lineno: parseInt(match[3], 10),
        colno: parseInt(match[4], 10),
      });
      continue;
    }

    // Chrome anonymous: at filename:line:col
    match = trimmed.match(/^at\s+(.+?):(\d+):(\d+)$/);
    if (match) {
      frames.push({
        function: '<anonymous>',
        filename: match[1],
        lineno: parseInt(match[2], 10),
        colno: parseInt(match[3], 10),
      });
      continue;
    }

    // Firefox: functionName@filename:line:col
    match = trimmed.match(/^(.+?)@(.+?):(\d+):(\d+)$/);
    if (match) {
      frames.push({
        function: match[1] || '<anonymous>',
        filename: match[2],
        lineno: parseInt(match[3], 10),
        colno: parseInt(match[4], 10),
      });
      continue;
    }

    // Fallback: just at <something>
    match = trimmed.match(/^at\s+(.+)$/);
    if (match) {
      frames.push({
        function: match[1],
        filename: '',
        lineno: null,
        colno: null,
      });
    }
  }

  return frames;
}

// ============================================================
// Error Matching
// ============================================================

/** 判断错误是否应被忽略 */
export function shouldIgnoreError(
  message: string,
  ignoreErrors: (string | RegExp)[]
): boolean {
  return ignoreErrors.some((pattern) => {
    if (typeof pattern === 'string') return message.includes(pattern);
    return pattern.test(message);
  });
}

// ============================================================
// Object Helpers
// ============================================================

/** 深度合并对象 */
export function deepMerge<T extends Record<string, unknown>>(target: T, source: Partial<T>): T {
  const result = { ...target };
  for (const key in source) {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      const sv = source[key];
      const tv = result[key];
      if (
        typeof sv === 'object' && sv !== null && !Array.isArray(sv) &&
        typeof tv === 'object' && tv !== null && !Array.isArray(tv)
      ) {
        (result as Record<string, unknown>)[key] = deepMerge(
          tv as Record<string, unknown>,
          sv as Record<string, unknown>
        );
      } else {
        (result as Record<string, unknown>)[key] = sv;
      }
    }
  }
  return result;
}
