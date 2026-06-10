/**
 * PerfMonitor SDK - 前端性能监控 SDK
 * 轻量版 Sentry，支持错误捕获、性能指标、行为录制、错误录屏、SourceMap 解析
 *
 * @example
 * ```ts
 * import PerfMonitor from 'perf-monitor-sdk';
 *
 * PerfMonitor.init({
 *   dsn: 'https://monitor.example.com/api/report',
 *   appId: 'my-app',
 *   appVersion: '1.0.0',
 *   enableReplay: true,
 *   enablePerformance: true,
 * });
 *
 * // 手动埋点
 * PerfMonitor.trackEvent('button_click', { buttonId: 'submit' });
 *
 * // 手动捕获异常
 * try { ... } catch (e) { PerfMonitor.captureException(e); }
 * ```
 */

import { PerfMonitorSDK } from './core';

// 导出 SDK 类
export { PerfMonitorSDK } from './core';

// 导出类型
export type {
  PerfMonitorConfig,
  ResolvedConfig,
  BaseEvent,
  ErrorEvent,
  PerformanceEvent,
  BehaviorEvent,
  ReplayEvent,
  CustomEvent,
  ReportEvent,
  ReportPayload,
  WebVitals,
  StackFrame,
  NavigationTiming,
  ResourceTiming,
  ClickData,
  RouteChangeData,
  ScrollData,
  InputData,
  ReplayRecord,
} from './types';

export { EventType, BehaviorType, ReplayEventType } from './types';

// 导出 SourceMap 工具（供服务端使用）
export { SourceMapResolver } from './modules/sourcemap';
export type { OriginalPosition } from './modules/sourcemap';

// 导出工具函数
export {
  generateId,
  parseStackTrace,
  safeStringify,
  safeParse,
} from './utils';

// ============================================================
// 默认实例（单例模式）
// ============================================================

const defaultInstance = new PerfMonitorSDK();

/** 初始化 SDK */
export const init = defaultInstance.init.bind(defaultInstance);
/** 手动埋点 */
export const trackEvent = defaultInstance.trackEvent.bind(defaultInstance);
/** 手动捕获异常 */
export const captureException = defaultInstance.captureException.bind(defaultInstance);
/** 手动记录行为 */
export const trackBehavior = defaultInstance.trackBehavior.bind(defaultInstance);
/** 获取行为面包屑 */
export const getBehaviorBreadcrumb = defaultInstance.getBehaviorBreadcrumb.bind(defaultInstance);
/** 获取会话 ID */
export const getSessionId = defaultInstance.getSessionId.bind(defaultInstance);
/** 手动触发上报 */
export const flush = defaultInstance.flush.bind(defaultInstance);
/** 获取回放 HTML */
export const getReplayHTML = defaultInstance.getReplayHTML.bind(defaultInstance);
/** 销毁 SDK */
export const destroy = defaultInstance.destroy.bind(defaultInstance);

// UMD 默认导出
export default defaultInstance;
