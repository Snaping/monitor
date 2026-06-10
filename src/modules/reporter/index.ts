/**
 * 聚合上报模块
 * 批量发送 + 指数退避重试 + 离线缓存
 */

import {
  ReportEvent,
  ReportPayload,
  ResolvedConfig,
} from '../../types';
import { safeStringify } from '../../utils';

const SDK_VERSION = '1.0.0';
const STORAGE_KEY = '__perf_monitor_queue__';

export class Reporter {
  private config: ResolvedConfig;
  private queue: ReportEvent[] = [];
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private retryCount = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private sending = false;

  constructor(config: ResolvedConfig) {
    this.config = config;
  }

  /** 启动上报调度 */
  start(): void {
    // 恢复离线队列
    this.restoreQueue();

    // 定时上报
    this.flushTimer = setInterval(() => this.flush(), this.config.flushInterval);

    // 页面隐藏时强制上报
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibility);
    }

    // 页面卸载前上报
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', this.handlePageHide);
    }
  }

  /** 停止上报 */
  stop(): void {
    if (this.flushTimer) clearInterval(this.flushTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);

    document?.removeEventListener('visibilitychange', this.handleVisibility);
    window?.removeEventListener('pagehide', this.handlePageHide);

    // 持久化未发送的队列
    this.persistQueue();
  }

  /** 添加事件到队列 */
  enqueue(event: ReportEvent): void {
    // 应用 beforeSend 钩子
    if (this.config.beforeSend) {
      const result = this.config.beforeSend(event);
      if (!result) return; // 被过滤
      event = result;
    }

    // 采样过滤
    if (Math.random() > this.config.sampleRate) return;

    this.queue.push(event);

    // 达到批大小时立即上报
    if (this.queue.length >= this.config.batchSize) {
      this.flush();
    }
  }

  /** 立即上报所有排队事件 */
  async flush(): Promise<void> {
    if (this.sending || this.queue.length === 0) return;

    // 取消任何待执行的重试
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }

    const events = this.queue.splice(0);
    this.sending = true;

    try {
      await this.send(events);
      this.retryCount = 0; // 成功后重置重试计数
    } catch (err) {
      // 发送失败，放回队列并重试
      this.queue.unshift(...events);
      this.scheduleRetry();
    } finally {
      this.sending = false;
    }
  }

  /** 获取当前队列长度 */
  getQueueSize(): number {
    return this.queue.length;
  }

  // ============================================================
  // Send
  // ============================================================

  private async send(events: ReportEvent[]): Promise<void> {
    const payload: ReportPayload = {
      sdkVersion: SDK_VERSION,
      events,
      sentAt: new Date().toISOString(),
    };

    const body = safeStringify(payload);

    // 优先使用 sendBeacon（页面卸载时可靠）
    if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
      const blob = new Blob([body], { type: 'application/json' });
      const queued = navigator.sendBeacon(this.config.dsn, blob);
      if (queued) return; // sendBeacon 成功入队
    }

    // Fallback: fetch with keepalive
    if (typeof fetch !== 'undefined') {
      const response = await fetch(this.config.dsn, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SDK-Version': SDK_VERSION,
          'X-App-Id': this.config.appId,
        },
        body,
        keepalive: true, // 允许页面卸载时继续
      });

      if (!response.ok) {
        throw new Error(`Report failed: ${response.status} ${response.statusText}`);
      }
      return;
    }

    // 最终 Fallback: XMLHttpRequest
    return new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', this.config.dsn, true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.setRequestHeader('X-SDK-Version', SDK_VERSION);
      xhr.setRequestHeader('X-App-Id', this.config.appId);
      xhr.timeout = 10000;

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve();
        } else {
          reject(new Error(`Report failed: ${xhr.status}`));
        }
      };
      xhr.onerror = () => reject(new Error('Report network error'));
      xhr.ontimeout = () => reject(new Error('Report timeout'));
      xhr.send(body);
    });
  }

  // ============================================================
  // Exponential Backoff Retry
  // ============================================================

  private scheduleRetry(): void {
    if (this.retryCount >= this.config.maxRetries) {
      // 超过最大重试次数，持久化队列并放弃
      this.persistQueue();
      this.retryCount = 0;
      return;
    }

    // 指数退避：1s, 2s, 4s, 8s, 16s ... 上限 60s
    const delay = Math.min(
      1000 * Math.pow(2, this.retryCount) + Math.random() * 500,
      60000
    );
    this.retryCount++;

    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.flush();
    }, delay);
  }

  // ============================================================
  // Offline Persistence (localStorage)
  // ============================================================

  private persistQueue(): void {
    if (this.queue.length === 0) return;
    try {
      if (typeof localStorage !== 'undefined') {
        const existing = localStorage.getItem(STORAGE_KEY);
        const combined = existing ? [...JSON.parse(existing), ...this.queue] : this.queue;
        // 限制存储大小 (最多 500 条)
        const trimmed = combined.slice(-500);
        localStorage.setItem(STORAGE_KEY, safeStringify(trimmed));
      }
    } catch {
      // localStorage 不可用或已满
    }
  }

  private restoreQueue(): void {
    try {
      if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const events = JSON.parse(stored) as ReportEvent[];
          this.queue.push(...events);
          localStorage.removeItem(STORAGE_KEY);
        }
      }
    } catch {
      // 解析失败，忽略
    }
  }

  // ============================================================
  // Event Handlers
  // ============================================================

  private handleVisibility = (): void => {
    if (document.visibilityState === 'hidden') {
      this.flush();
    }
  };

  private handlePageHide = (): void => {
    this.flush();
    this.persistQueue();
  };
}
