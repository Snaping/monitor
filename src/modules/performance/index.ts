/**
 * 性能指标采集模块
 * 采集 Core Web Vitals (LCP, FID, CLS) 及其他性能指标
 */

import {
  PerformanceEvent,
  EventType,
  ResolvedConfig,
  WebVitals,
  NavigationTiming,
  ResourceTiming,
} from '../../types';
import {
  generateId,
  getTimestamp,
  now,
  getPageURL,
  getUserAgent,
  getSessionId,
} from '../../utils';

export type PerformanceCallback = (event: PerformanceEvent) => void;

export class PerformanceCapture {
  private config: ResolvedConfig;
  private callback: PerformanceCallback;
  private observers: PerformanceObserver[] = [];
  private vitals: WebVitals = {};
  private reported = false;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(config: ResolvedConfig, callback: PerformanceCallback) {
    this.config = config;
    this.callback = callback;
  }

  /** 启动性能指标采集 */
  install(): void {
    if (typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') return;

    this.observeLCP();
    this.observeFID();
    this.observeCLS();
    this.observeFCP();
    this.observeINP();
    this.captureTTFB();

    // 在页面隐藏时上报（保证指标完整性）
    window.addEventListener('pagehide', this.handlePageHide);
    // 兜底：10s 后强制上报一次
    this.flushTimer = setTimeout(() => this.flush(), 10000);
  }

  /** 卸载 */
  uninstall(): void {
    for (const obs of this.observers) {
      try { obs.disconnect(); } catch { /* noop */ }
    }
    this.observers = [];
    if (this.flushTimer) clearTimeout(this.flushTimer);
    window?.removeEventListener('pagehide', this.handlePageHide);
  }

  // ============================================================
  // Core Web Vitals Observers
  // ============================================================

  /** Largest Contentful Paint */
  private observeLCP(): void {
    this.createObserver('largest-contentful-paint', (entries) => {
      const last = entries[entries.length - 1] as PerformanceEntry;
      if (last) {
        this.vitals.LCP = Math.round(last.startTime);
      }
    });
  }

  /** First Input Delay */
  private observeFID(): void {
    this.createObserver('first-input', (entries) => {
      const first = entries[0] as PerformanceEventTiming;
      if (first) {
        this.vitals.FID = Math.round(first.processingStart - first.startTime);
      }
    });
  }

  /** Cumulative Layout Shift */
  private observeCLS(): void {
    let clsValue = 0;
    let sessionValue = 0;
    let sessionEntries: PerformanceEntry[] = [];

    this.createObserver('layout-shift', (entries) => {
      for (const entry of entries as LayoutShiftEntry[]) {
        // 仅统计非用户交互引起的偏移
        if (entry.hadRecentInput) continue;

        const firstEntry = sessionEntries[0];
        const latestEntry = sessionEntries[sessionEntries.length - 1];

        // 新 session: 与第一条间隔 >5s 或与上一条间隔 >1s
        if (
          sessionEntries.length > 0 &&
          (entry.startTime - firstEntry.startTime > 5000 ||
           entry.startTime - latestEntry.startTime > 1000)
        ) {
          sessionValue = entry.value;
          sessionEntries = [entry];
        } else {
          sessionValue += entry.value;
          sessionEntries.push(entry);
        }

        if (sessionValue > clsValue) {
          clsValue = sessionValue;
        }
      }
      this.vitals.CLS = Math.round(clsValue * 1000) / 1000;
    });
  }

  /** First Contentful Paint */
  private observeFCP(): void {
    this.createObserver('paint', (entries) => {
      for (const entry of entries) {
        if (entry.name === 'first-contentful-paint') {
          this.vitals.FCP = Math.round(entry.startTime);
        }
      }
    });
  }

  /** Interaction to Next Paint */
  private observeINP(): void {
    let maxDuration = 0;
    this.createObserver('event', (entries) => {
      for (const entry of entries as PerformanceEventTiming[]) {
        if (entry.duration > maxDuration) {
          maxDuration = entry.duration;
        }
      }
      this.vitals.INP = Math.round(maxDuration);
    });
  }

  /** Time to First Byte */
  private captureTTFB(): void {
    try {
      // Navigation Timing Level 2
      const navEntries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      if (navEntries.length > 0) {
        this.vitals.TTFB = Math.round(navEntries[0].responseStart);
        return;
      }
      // Fallback: legacy timing
      if (performance.timing) {
        this.vitals.TTFB = Math.round(
          performance.timing.responseStart - performance.timing.navigationStart
        );
      }
    } catch {
      // noop
    }
  }

  // ============================================================
  // Resource & Navigation Timing
  // ============================================================

  private getResourceTimings(): ResourceTiming[] {
    try {
      const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      return entries.slice(-20).map((e) => ({
        name: e.name,
        initiatorType: e.initiatorType,
        duration: Math.round(e.duration),
        transferSize: e.transferSize || 0,
        startTime: Math.round(e.startTime),
      }));
    } catch {
      return [];
    }
  }

  private getNavigationTiming(): NavigationTiming | undefined {
    try {
      const entries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      if (entries.length === 0) return undefined;
      const nav = entries[0];
      return {
        dnsLookup: Math.round(nav.domainLookupEnd - nav.domainLookupStart),
        tcpConnect: Math.round(nav.connectEnd - nav.connectStart),
        tlsHandshake: Math.round(nav.connectEnd - nav.secureConnectionStart),
        request: Math.round(nav.responseStart - nav.requestStart),
        response: Math.round(nav.responseEnd - nav.responseStart),
        domInteractive: Math.round(nav.domInteractive),
        domComplete: Math.round(nav.domComplete),
        loadEvent: Math.round(nav.loadEventEnd - nav.loadEventStart),
      };
    } catch {
      return undefined;
    }
  }

  // ============================================================
  // Helpers
  // ============================================================

  private createObserver(type: string, callback: (entries: PerformanceEntryList) => void): void {
    try {
      const observer = new PerformanceObserver((list) => {
        callback(list.getEntries());
      });
      observer.observe({ type, buffered: true } as PerformanceObserverInit);
      this.observers.push(observer);
    } catch {
      // 不支持此指标类型，忽略
    }
  }

  private handlePageHide = (): void => {
    this.flush();
  };

  private flush(): void {
    if (this.reported) return;
    if (Object.keys(this.vitals).length === 0) return;

    this.reported = true;
    if (this.flushTimer) clearTimeout(this.flushTimer);

    const event: PerformanceEvent = {
      eventId: generateId(),
      type: EventType.Performance,
      timestamp: getTimestamp(),
      time: now(),
      url: getPageURL(),
      userAgent: getUserAgent(),
      appId: this.config.appId,
      appVersion: this.config.appVersion,
      environment: this.config.environment,
      sessionId: getSessionId(),
      vitals: { ...this.vitals },
      resourceTimings: this.getResourceTimings(),
      navigation: this.getNavigationTiming(),
    };

    this.callback(event);
  }
}

// ============================================================
// Type Extensions for PerformanceObserver entries
// ============================================================

interface PerformanceEventTiming extends PerformanceEntry {
  processingStart: number;
  processingEnd: number;
  duration: number;
  cancelable: boolean;
}

interface LayoutShiftEntry extends PerformanceEntry {
  value: number;
  hadRecentInput: boolean;
}
