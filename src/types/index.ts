// ============================================================
// SDK Configuration
// ============================================================

export interface PerfMonitorConfig {
  /** 上报端点 URL */
  dsn: string;
  /** 应用标识 */
  appId?: string;
  /** 应用版本 */
  appVersion?: string;
  /** 环境标识 (production / staging / development) */
  environment?: string;
  /** 采样率 0~1, 1 = 100% */
  sampleRate?: number;
  /** 是否启用错误录屏 */
  enableReplay?: boolean;
  /** 是否采集 Web Vitals */
  enablePerformance?: boolean;
  /** 是否自动记录行为 */
  enableBehavior?: boolean;
  /** 上报批大小 */
  batchSize?: number;
  /** 上报间隔 (ms) */
  flushInterval?: number;
  /** 最大重试次数 */
  maxRetries?: number;
  /** SourceMap 服务端地址 */
  sourceMapUrl?: string;
  /** 忽略的错误 (消息或正则) */
  ignoreErrors?: (string | RegExp)[];
  /** 自定义上报前钩子 */
  beforeSend?: (event: ReportEvent) => ReportEvent | null;
}

export interface ResolvedConfig extends Required<Omit<PerfMonitorConfig, 'beforeSend' | 'sourceMapUrl' | 'appId' | 'appVersion'>> {
  beforeSend?: PerfMonitorConfig['beforeSend'];
  sourceMapUrl?: string;
  appId: string;
  appVersion: string;
}

// ============================================================
// Event Types
// ============================================================

export enum EventType {
  Error = 'error',
  UnhandledRejection = 'unhandledrejection',
  Performance = 'performance',
  Behavior = 'behavior',
  Replay = 'replay',
  Custom = 'custom',
}

// ============================================================
// Base Event
// ============================================================

export interface BaseEvent {
  /** 事件唯一 ID */
  eventId: string;
  /** 事件类型 */
  type: EventType;
  /** 发生时间 (ISO 8601) */
  timestamp: string;
  /** 发生时间戳 (ms) */
  time: number;
  /** 页面 URL */
  url: string;
  /** User Agent */
  userAgent: string;
  /** 应用 ID */
  appId: string;
  /** 应用版本 */
  appVersion: string;
  /** 环境 */
  environment: string;
  /** 会话 ID */
  sessionId: string;
  /** 附加元数据 */
  metadata?: Record<string, unknown>;
}

// ============================================================
// Error Events
// ============================================================

export interface StackFrame {
  filename: string;
  function: string;
  lineno: number | null;
  colno: number | null;
  /** 原始源码位置（SourceMap 还原后） */
  original?: {
    filename: string;
    lineno: number | null;
    colno: number | null;
  };
}

export interface ErrorEvent extends BaseEvent {
  type: EventType.Error | EventType.UnhandledRejection;
  /** 错误消息 */
  message: string;
  /** 错误名称 / 类型 */
  name: string;
  /** 错误堆栈 (原始) */
  stack?: string;
  /** 解析后的堆栈帧 */
  frames?: StackFrame[];
  /** 附加标签 */
  tags?: Record<string, string>;
  /** 额外上下文 */
  extra?: Record<string, unknown>;
}

// ============================================================
// Performance Events
// ============================================================

export interface WebVitals {
  /** Largest Contentful Paint (ms) */
  LCP?: number;
  /** First Input Delay (ms) */
  FID?: number;
  /** Cumulative Layout Shift */
  CLS?: number;
  /** First Contentful Paint (ms) */
  FCP?: number;
  /** Time to First Byte (ms) */
  TTFB?: number;
  /** Interaction to Next Paint (ms) */
  INP?: number;
}

export interface PerformanceEvent extends BaseEvent {
  type: EventType.Performance;
  /** Web Vitals 指标 */
  vitals: WebVitals;
  /** 资源加载耗时 */
  resourceTimings?: ResourceTiming[];
  /** 导航计时 */
  navigation?: NavigationTiming;
}

export interface ResourceTiming {
  name: string;
  initiatorType: string;
  duration: number;
  transferSize: number;
  startTime: number;
}

export interface NavigationTiming {
  dnsLookup: number;
  tcpConnect: number;
  tlsHandshake: number;
  request: number;
  response: number;
  domInteractive: number;
  domComplete: number;
  loadEvent: number;
}

// ============================================================
// Behavior Events
// ============================================================

export enum BehaviorType {
  Click = 'click',
  RouteChange = 'route_change',
  PageHide = 'page_hide',
  PageShow = 'page_show',
  Scroll = 'scroll',
  Input = 'input',
  Custom = 'custom',
}

export interface BehaviorEvent extends BaseEvent {
  type: EventType.Behavior;
  /** 行为类型 */
  behaviorType: BehaviorType;
  /** 行为数据 */
  data: BehaviorData;
}

export interface ClickData {
  tagName: string;
  id?: string;
  className?: string;
  textContent?: string;
  x: number;
  y: number;
  selector: string;
}

export interface RouteChangeData {
  from: string;
  to: string;
  type: 'pushState' | 'replaceState' | 'popstate' | 'hashchange';
}

export interface ScrollData {
  x: number;
  y: number;
}

export interface InputData {
  tagName: string;
  inputType?: string;
  value?: string;
  selector: string;
}

export type BehaviorData = ClickData | RouteChangeData | ScrollData | InputData | Record<string, unknown>;

// ============================================================
// Replay Events
// ============================================================

export enum ReplayEventType {
  DomSnapshot = 'dom_snapshot',
  DomMutation = 'dom_mutation',
  MouseMove = 'mouse_move',
  MouseClick = 'mouse_click',
  Scroll = 'scroll',
  Input = 'input',
  Resize = 'resize',
}

export interface ReplayRecord {
  /** 相对时间偏移 (ms) */
  timeOffset: number;
  /** 记录类型 */
  eventType: ReplayEventType;
  /** 数据负载 */
  data: unknown;
}

export interface ReplayEvent extends BaseEvent {
  type: EventType.Replay;
  /** 关联的错误事件 ID */
  errorEventId?: string;
  /** 录制时长 (ms) */
  duration: number;
  /** 录制帧 */
  records: ReplayRecord[];
}

// ============================================================
// Custom Track Events
// ============================================================

export interface CustomEvent extends BaseEvent {
  type: EventType.Custom;
  /** 自定义事件名 */
  eventName: string;
  /** 自定义数据 */
  payload: Record<string, unknown>;
  /** 计时 (ms, 可选) */
  duration?: number;
}

// ============================================================
// Report Payload
// ============================================================

export type ReportEvent = ErrorEvent | PerformanceEvent | BehaviorEvent | ReplayEvent | CustomEvent;

export interface ReportPayload {
  /** SDK 版本 */
  sdkVersion: string;
  /** 批次中的事件 */
  events: ReportEvent[];
  /** 发送时间 */
  sentAt: string;
}
