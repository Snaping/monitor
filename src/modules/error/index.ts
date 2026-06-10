/**
 * 错误捕获模块
 * 捕获全局未处理的同步错误和 Promise rejection
 */

import {
  ErrorEvent,
  EventType,
  ResolvedConfig,
  StackFrame,
} from '../../types';
import {
  generateId,
  getTimestamp,
  now,
  getPageURL,
  getUserAgent,
  getSessionId,
  parseStackTrace,
  shouldIgnoreError,
} from '../../utils';

export type ErrorCallback = (event: ErrorEvent) => void;

/** 错误事件的额外字段（不含 BaseEvent 公共字段） */
interface ErrorPayload {
  type: EventType.Error | EventType.UnhandledRejection;
  message: string;
  name: string;
  stack?: string;
  frames?: StackFrame[];
  tags?: Record<string, string>;
  extra?: Record<string, unknown>;
}

export class ErrorCapture {
  private config: ResolvedConfig;
  private callback: ErrorCallback;
  private installed = false;

  // 保存原始处理器以便恢复
  private originalOnError: any = null;
  private originalOnUnhandledRejection: any = null;

  constructor(config: ResolvedConfig, callback: ErrorCallback) {
    this.config = config;
    this.callback = callback;
  }

  /** 安装全局错误监听 */
  install(): void {
    if (this.installed || typeof window === 'undefined') return;

    // 保存原始处理器
    this.originalOnError = window.onerror;
    this.originalOnUnhandledRejection = window.onunhandledrejection;

    // 同步错误和资源错误（capture phase 可以捕获资源加载错误）
    window.addEventListener('error', this.handleError, true);

    // Promise rejection
    window.addEventListener('unhandledrejection', this.handleUnhandledRejection, true);

    this.installed = true;
  }

  /** 卸载监听，恢复原始处理器 */
  uninstall(): void {
    if (!this.installed || typeof window === 'undefined') return;

    window.removeEventListener('error', this.handleError, true);
    window.removeEventListener('unhandledrejection', this.handleUnhandledRejection, true);

    window.onerror = this.originalOnError;
    window.onunhandledrejection = this.originalOnUnhandledRejection;

    this.installed = false;
  }

  // ============================================================
  // Event Handlers
  // ============================================================

  private handleError = (event: Event): void => {
    if (event instanceof globalThis.ErrorEvent) {
      // JS 运行时错误
      const message = event.message || 'Unknown error';

      if (shouldIgnoreError(message, this.config.ignoreErrors)) return;

      const error = event.error as Error | undefined;
      const frames = error?.stack ? this.parseFrames(error.stack) : [
        {
          filename: event.filename || '',
          function: '<anonymous>',
          lineno: event.lineno || null,
          colno: event.colno || null,
        },
      ];

      this.report({
        type: EventType.Error,
        message,
        name: error?.name || 'Error',
        stack: error?.stack || `${message}\n    at ${event.filename}:${event.lineno}:${event.colno}`,
        frames,
      });
    } else {
      // 资源加载错误 (img, script, link 等)
      const target = event.target as HTMLElement | null;
      if (target && target.tagName) {
        const resourceUrl =
          (target as HTMLImageElement).src ||
          (target as HTMLLinkElement).href ||
          '';
        if (resourceUrl) {
          this.report({
            type: EventType.Error,
            message: `Resource load failed: ${resourceUrl}`,
            name: 'ResourceError',
            frames: [],
            tags: {
              resource: target.tagName.toLowerCase(),
              resourceUrl,
            },
          });
        }
      }
    }
  };

  private handleUnhandledRejection = (event: PromiseRejectionEvent): void => {
    const reason = event.reason;
    let message: string;
    let name: string;
    let stack: string | undefined;
    let frames: StackFrame[] | undefined;

    if (reason instanceof Error) {
      message = reason.message || 'Unhandled Promise rejection';
      name = reason.name || 'UnhandledRejection';
      stack = reason.stack;
      frames = stack ? this.parseFrames(stack) : undefined;
    } else if (typeof reason === 'string') {
      message = reason;
      name = 'UnhandledRejection';
    } else {
      message = 'Unhandled Promise rejection (non-Error)';
      name = 'UnhandledRejection';
    }

    if (shouldIgnoreError(message, this.config.ignoreErrors)) return;

    this.report({
      type: EventType.UnhandledRejection,
      message,
      name,
      stack,
      frames,
    });
  };

  // ============================================================
  // Helpers
  // ============================================================

  private parseFrames(stack: string): StackFrame[] {
    return parseStackTrace(stack).map((f) => ({
      filename: f.filename,
      function: f.function,
      lineno: f.lineno,
      colno: f.colno,
    }));
  }

  private report(payload: ErrorPayload): void {
    const event: ErrorEvent = {
      eventId: generateId(),
      type: payload.type,
      timestamp: getTimestamp(),
      time: now(),
      url: getPageURL(),
      userAgent: getUserAgent(),
      appId: this.config.appId,
      appVersion: this.config.appVersion,
      environment: this.config.environment,
      sessionId: getSessionId(),
      message: payload.message,
      name: payload.name,
      stack: payload.stack,
      frames: payload.frames,
      tags: payload.tags,
      extra: payload.extra,
    };

    this.callback(event);
  }
}
