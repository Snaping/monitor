/**
 * 核心 SDK 入口
 * 整合所有模块，提供统一的公开 API
 */

import {
  PerfMonitorConfig,
  ResolvedConfig,
  EventType,
  CustomEvent,
  ReportEvent,
  ErrorEvent,
  BehaviorEvent,
  PerformanceEvent,
  ReplayEvent,
} from './types';
import {
  generateId,
  getTimestamp,
  now,
  getPageURL,
  getUserAgent,
  getSessionId,
  parseStackTrace,
} from './utils';
import { ErrorCapture } from './modules/error';
import { PerformanceCapture } from './modules/performance';
import { BehaviorCapture, BehaviorBuffer } from './modules/behavior';
import { ReplayCapture } from './modules/replay';
import { Reporter } from './modules/reporter';
import { SourceMapResolver } from './modules/sourcemap';

// ============================================================
// Default Configuration
// ============================================================

const DEFAULT_CONFIG: ResolvedConfig = {
  dsn: '',
  appId: 'default',
  appVersion: '0.0.0',
  environment: 'production',
  sampleRate: 1.0,
  enableReplay: false,
  enablePerformance: true,
  enableBehavior: true,
  batchSize: 10,
  flushInterval: 5000,
  maxRetries: 5,
  ignoreErrors: [],
  beforeSend: undefined,
  sourceMapUrl: undefined,
};

// ============================================================
// PerfMonitor SDK Class
// ============================================================

export class PerfMonitorSDK {
  private config!: ResolvedConfig;
  private initialized = false;

  // Modules
  private errorCapture!: ErrorCapture;
  private performanceCapture!: PerformanceCapture;
  private behaviorCapture!: BehaviorCapture;
  private replayCapture!: ReplayCapture;
  private reporter!: Reporter;
  private sourceMapResolver!: SourceMapResolver;
  private behaviorBuffer!: BehaviorBuffer;

  // ============================================================
  // Public API
  // ============================================================

  /**
   * 初始化 SDK
   * @param config 配置项 (dsn 必填)
   */
  init(config: PerfMonitorConfig): void {
    if (this.initialized) {
      console.warn('[PerfMonitor] SDK already initialized');
      return;
    }

    if (!config.dsn) {
      console.error('[PerfMonitor] DSN is required');
      return;
    }

    // 合并配置
    this.config = { ...DEFAULT_CONFIG, ...config } as ResolvedConfig;

    // 初始化模块
    this.initModules();

    // 安装监听
    this.errorCapture.install();
    if (this.config.enablePerformance) this.performanceCapture.install();
    if (this.config.enableBehavior) this.behaviorCapture.install();
    if (this.config.enableReplay) this.replayCapture.install();

    // 启动上报
    this.reporter.start();

    this.initialized = true;

    // 发送初始化事件
    this.log('SDK initialized', {
      appId: this.config.appId,
      appVersion: this.config.appVersion,
      environment: this.config.environment,
    });
  }

  /**
   * 手动埋点：自定义事件
   * @param eventName 事件名称
   * @param payload 事件数据
   * @param duration 耗时 (ms, 可选)
   */
  trackEvent(eventName: string, payload: Record<string, unknown> = {}, duration?: number): void {
    if (!this.ensureInit('trackEvent')) return;

    const event: CustomEvent = {
      eventId: generateId(),
      type: EventType.Custom,
      eventName,
      payload,
      duration,
      timestamp: getTimestamp(),
      time: now(),
      url: getPageURL(),
      userAgent: getUserAgent(),
      appId: this.config.appId,
      appVersion: this.config.appVersion,
      environment: this.config.environment,
      sessionId: getSessionId(),
    };

    this.reporter.enqueue(event);
  }

  /**
   * 手动捕获异常
   * @param error Error 实例或字符串
   * @param context 附加上下文
   */
  captureException(error: Error | string, context?: Record<string, unknown>): void {
    if (!this.ensureInit('captureException')) return;

    const err = typeof error === 'string' ? new Error(error) : error;

    const event: ErrorEvent = {
      eventId: generateId(),
      type: EventType.Error,
      message: err.message,
      name: err.name || 'Error',
      stack: err.stack,
      frames: err.stack
        ? this.parseFrames(err.stack)
        : undefined,
      timestamp: getTimestamp(),
      time: now(),
      url: getPageURL(),
      userAgent: getUserAgent(),
      appId: this.config.appId,
      appVersion: this.config.appVersion,
      environment: this.config.environment,
      sessionId: getSessionId(),
      extra: context,
    } as ErrorEvent;

    // 如果启用了录屏，附加回放数据
    if (this.config.enableReplay) {
      this.attachReplay(event);
    }

    this.reporter.enqueue(event);
  }

  /**
   * 手动记录行为
   * @param behaviorType 行为类型
   * @param data 行为数据
   */
  trackBehavior(behaviorType: string, data: Record<string, unknown>): void {
    if (!this.ensureInit('trackBehavior')) return;

    const event: BehaviorEvent = {
      eventId: generateId(),
      type: EventType.Behavior,
      behaviorType: behaviorType as any,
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

    this.reporter.enqueue(event);
  }

  /**
   * 获取最近 N 条用户行为记录
   * 可用于错误上报时的上下文信息
   */
  getBehaviorBreadcrumb(count = 20): BehaviorEvent[] {
    return this.behaviorBuffer?.getRecent(count) || [];
  }

  /**
   * 获取当前会话 ID
   */
  getSessionId(): string {
    return getSessionId();
  }

  /**
   * 获取当前配置（只读）
   */
  getConfig(): Readonly<ResolvedConfig> {
    return this.config;
  }

  /**
   * 手动触发上报
   */
  async flush(): Promise<void> {
    if (!this.initialized) return;
    await this.reporter.flush();
  }

  /**
   * 获取上报队列大小
   */
  getQueueSize(): number {
    return this.reporter?.getQueueSize() || 0;
  }

  /**
   * 生成错误回放的 HTML
   * 可用于调试或发送给开发者查看
   */
  getReplayHTML(): string | null {
    if (!this.config?.enableReplay) return null;
    return this.replayCapture.generateReplayHTML();
  }

  /**
   * 销毁 SDK，清理所有监听和定时器
   */
  destroy(): void {
    if (!this.initialized) return;

    this.errorCapture.uninstall();
    this.performanceCapture.uninstall();
    this.behaviorCapture.uninstall();
    this.replayCapture.uninstall();
    this.reporter.stop();
    this.sourceMapResolver.destroy();

    this.initialized = false;
    this.log('SDK destroyed');
  }

  // ============================================================
  // Internal
  // ============================================================

  private initModules(): void {
    // 行为缓冲区（共享给错误和行为模块）
    this.behaviorBuffer = new BehaviorBuffer(100);

    // 错误捕获
    this.errorCapture = new ErrorCapture(this.config, (event) => {
      // 错误发生时附加行为面包屑
      event.metadata = {
        ...event.metadata,
        breadcrumb: this.behaviorBuffer.getRecent(20),
      };
      // 附加录屏
      if (this.config.enableReplay) {
        this.attachReplay(event);
      }
      this.reporter.enqueue(event);
    });

    // 性能采集
    this.performanceCapture = new PerformanceCapture(this.config, (event) => {
      this.reporter.enqueue(event);
    });

    // 行为录制
    this.behaviorCapture = new BehaviorCapture(
      this.config,
      (event) => {
        // 行为事件不单独上报，仅存入缓冲区
        // 如需上报，取消下面的注释：
        // this.reporter.enqueue(event);
      },
      this.behaviorBuffer
    );

    // 错误录屏
    this.replayCapture = new ReplayCapture(this.config, (event) => {
      this.reporter.enqueue(event);
    });

    // 上报器
    this.reporter = new Reporter(this.config);

    // SourceMap 解析器
    this.sourceMapResolver = new SourceMapResolver(this.config);
  }

  /**
   * 附加录制数据到错误事件
   */
  private attachReplay(errorEvent: ErrorEvent): void {
    const replayEvent = this.replayCapture.export(errorEvent.eventId);
    if (replayEvent) {
      this.reporter.enqueue(replayEvent);
    }
  }

  private parseFrames(stack: string) {
    return parseStackTrace(stack).map((f) => ({
      filename: f.filename,
      function: f.function,
      lineno: f.lineno,
      colno: f.colno,
    }));
  }

  private ensureInit(method: string): boolean {
    if (!this.initialized) {
      console.warn(`[PerfMonitor] SDK not initialized. Call init() before ${method}()`);
      return false;
    }
    return true;
  }

  private log(message: string, data?: Record<string, unknown>): void {
    if (this.config?.environment === 'development') {
      console.log(`[PerfMonitor] ${message}`, data || '');
    }
  }
}
