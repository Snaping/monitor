/**
 * 行为录制模块
 * 自动记录用户点击、路由变化、滚动、输入等关键行为
 */

import {
  BehaviorEvent,
  BehaviorType,
  EventType,
  ResolvedConfig,
  ClickData,
  RouteChangeData,
  ScrollData,
  InputData,
  BehaviorData,
} from '../../types';
import {
  generateId,
  getTimestamp,
  now,
  getPageURL,
  getUserAgent,
  getSessionId,
  getSelector,
  getElementText,
  throttle,
  debounce,
} from '../../utils';

export type BehaviorCallback = (event: BehaviorEvent) => void;

/** 行为环形缓冲区，用于保存最近 N 条行为供错误回放 */
export class BehaviorBuffer {
  private buffer: BehaviorEvent[] = [];
  private maxSize: number;

  constructor(maxSize = 100) {
    this.maxSize = maxSize;
  }

  push(event: BehaviorEvent): void {
    if (this.buffer.length >= this.maxSize) {
      this.buffer.shift();
    }
    this.buffer.push(event);
  }

  /** 获取最近 N 条行为记录 */
  getRecent(count?: number): BehaviorEvent[] {
    return count ? this.buffer.slice(-count) : [...this.buffer];
  }

  clear(): void {
    this.buffer = [];
  }
}

export class BehaviorCapture {
  private config: ResolvedConfig;
  private callback: BehaviorCallback;
  private buffer: BehaviorBuffer;
  private installed = false;

  // 路由追踪
  private lastURL: string = '';

  // 原始方法保存
  private originalPushState: typeof history.pushState | null = null;
  private originalReplaceState: typeof history.replaceState | null = null;

  constructor(config: ResolvedConfig, callback: BehaviorCallback, buffer?: BehaviorBuffer) {
    this.config = config;
    this.callback = callback;
    this.buffer = buffer || new BehaviorBuffer();
    this.lastURL = getPageURL();
  }

  /** 获取行为缓冲区 */
  getBuffer(): BehaviorBuffer {
    return this.buffer;
  }

  /** 开始录制 */
  install(): void {
    if (this.installed || typeof window === 'undefined') return;

    this.installClick();
    this.installRoute();
    this.installScroll();
    this.installInput();
    this.installVisibility();

    this.installed = true;
  }

  /** 停止录制 */
  uninstall(): void {
    if (!this.installed || typeof window === 'undefined') return;

    window.removeEventListener('click', this.handleClick, true);
    window.removeEventListener('scroll', this.handleScroll, true);
    window.removeEventListener('input', this.handleInput, true);
    window.removeEventListener('popstate', this.handlePopState);
    window.removeEventListener('hashchange', this.handleHashChange);
    document.removeEventListener('visibilitychange', this.handleVisibility);

    // 恢复 history 方法
    if (this.originalPushState) history.pushState = this.originalPushState;
    if (this.originalReplaceState) history.replaceState = this.originalReplaceState;

    this.installed = false;
  }

  // ============================================================
  // Click Tracking
  // ============================================================

  private installClick(): void {
    window.addEventListener('click', this.handleClick, true);
  }

  private handleClick = (event: MouseEvent): void => {
    const target = event.target as Element | null;
    if (!target || !(target instanceof Element)) return;

    const el = target.closest?.('a,button,input,[role="button"]') || target;

    const data: ClickData = {
      tagName: el.tagName.toLowerCase(),
      id: (el as HTMLElement).id || undefined,
      className: (typeof el.className === 'string' ? el.className : '').trim() || undefined,
      textContent: getElementText(el) || undefined,
      x: Math.round(event.clientX),
      y: Math.round(event.clientY),
      selector: getSelector(el),
    };

    this.emit(BehaviorType.Click, data);
  };

  // ============================================================
  // Route Change Tracking
  // ============================================================

  private installRoute(): void {
    // Monkey-patch pushState
    this.originalPushState = history.pushState;
    history.pushState = (...args: Parameters<typeof history.pushState>) => {
      this.originalPushState!.apply(history, args);
      this.onRouteChange('pushState');
    };

    // Monkey-patch replaceState
    this.originalReplaceState = history.replaceState;
    history.replaceState = (...args: Parameters<typeof history.replaceState>) => {
      this.originalReplaceState!.apply(history, args);
      this.onRouteChange('replaceState');
    };

    window.addEventListener('popstate', this.handlePopState);
    window.addEventListener('hashchange', this.handleHashChange);
  }

  private handlePopState = (): void => {
    this.onRouteChange('popstate');
  };

  private handleHashChange = (): void => {
    this.onRouteChange('hashchange');
  };

  private onRouteChange(type: RouteChangeData['type']): void {
    const currentURL = getPageURL();
    if (currentURL === this.lastURL) return;

    const data: RouteChangeData = {
      from: this.lastURL,
      to: currentURL,
      type,
    };

    this.lastURL = currentURL;
    this.emit(BehaviorType.RouteChange, data);
  }

  // ============================================================
  // Scroll Tracking
  // ============================================================

  private installScroll(): void {
    window.addEventListener('scroll', this.handleScroll, { passive: true, capture: true });
  }

  private handleScroll = throttle((): void => {
    const data: ScrollData = {
      x: window.scrollX || document.documentElement.scrollLeft,
      y: window.scrollY || document.documentElement.scrollTop,
    };
    this.emit(BehaviorType.Scroll, data);
  }, 500);

  // ============================================================
  // Input Tracking
  // ============================================================

  private installInput(): void {
    window.addEventListener('input', this.handleInput, { passive: true, capture: true });
  }

  private handleInput = debounce((event: Event): void => {
    const target = event.target as HTMLInputElement;
    if (!target) return;

    const tagName = target.tagName.toLowerCase();
    // 密码字段不记录值
    const isSensitive = target.type === 'password' || target.type === 'hidden';

    const data: InputData = {
      tagName,
      inputType: target.type || undefined,
      value: isSensitive ? '***' : (target.value || ''),
      selector: getSelector(target),
    };

    this.emit(BehaviorType.Input, data);
  }, 300);

  // ============================================================
  // Visibility Tracking
  // ============================================================

  private installVisibility(): void {
    document.addEventListener('visibilitychange', this.handleVisibility);
  }

  private handleVisibility = (): void => {
    if (document.visibilityState === 'hidden') {
      this.emit(BehaviorType.PageHide, {});
    } else {
      this.emit(BehaviorType.PageShow, {});
    }
  };

  // ============================================================
  // Emit
  // ============================================================

  private emit(behaviorType: BehaviorType, data: BehaviorData): void {
    const event: BehaviorEvent = {
      eventId: generateId(),
      type: EventType.Behavior,
      behaviorType,
      data,
      timestamp: getTimestamp(),
      time: now(),
      url: getPageURL(),
      userAgent: getUserAgent(),
      appId: this.config.appId,
      appVersion: this.config.appVersion,
      environment: this.config.environment,
      sessionId: getSessionId(),
    };

    this.buffer.push(event);
    this.callback(event);
  }
}
