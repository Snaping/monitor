import type { StackFrame } from '../types/events';

const CHROME_REGEX = /^\s*at\s+(?:(.*?)\s+\()?(?:(.*?):(\d+):(\d+))\)?$/;
const FIREFOX_REGEX = /^(.*?)@(.*?):(\d+):(\d+)$/;

export function parseStack(stack: string): StackFrame[] {
  if (!stack) return [];

  const frames: StackFrame[] = [];
  const lines = stack.split('\n');

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    let match = CHROME_REGEX.exec(trimmed);
    if (match) {
      frames.push({
        function: match[1] || '<anonymous>',
        filename: match[2] || '',
        lineno: parseInt(match[3], 10) || 0,
        colno: parseInt(match[4], 10) || 0,
      });
      continue;
    }

    match = FIREFOX_REGEX.exec(trimmed);
    if (match) {
      frames.push({
        function: match[1] || '<anonymous>',
        filename: match[2] || '',
        lineno: parseInt(match[3], 10) || 0,
        colno: parseInt(match[4], 10) || 0,
      });
    }
  }

  return frames;
}
