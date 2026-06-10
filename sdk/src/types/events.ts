export interface EventContext {
  url: string;
  userAgent: string;
  sessionId: string;
  user?: import('./config').UserInfo;
}

export interface MonitorEvent {
  id: string;
  type: 'error' | 'performance' | 'behavior' | 'custom';
  timestamp: number;
  context: EventContext;
  data: ErrorData | PerformanceData | BehaviorData | CustomData;
}

export interface EventBatch {
  appId: string;
  release?: string;
  environment?: string;
  sentAt: number;
  events: MonitorEvent[];
}

// --- Error ---

export interface StackFrame {
  filename: string;
  function: string;
  lineno: number;
  colno: number;
}

export interface ErrorData {
  type: string;
  message: string;
  stack: string;
  frames: StackFrame[];
  filename?: string;
  lineno?: number;
  colno?: number;
  extra?: Record<string, unknown>;
  replayData?: ReplaySnapshot;
}

// --- Performance ---

export type MetricName = 'LCP' | 'FID' | 'CLS';
export type MetricRating = 'good' | 'needs-improvement' | 'poor';

export interface PerformanceData {
  metric: MetricName;
  value: number;
  rating: MetricRating;
}

// --- Behavior ---

export type BehaviorSubtype = 'click' | 'navigation';

export interface ClickData {
  subtype: 'click';
  tagName: string;
  id: string;
  className: string;
  text: string;
  xpath: string;
}

export interface NavigationData {
  subtype: 'navigation';
  from: string;
  to: string;
}

export type BehaviorData = ClickData | NavigationData;

// --- Custom ---

export interface CustomData {
  name: string;
  data?: Record<string, unknown>;
}

// --- Replay ---

export interface VNode {
  tag: string;
  attrs: Record<string, string>;
  children: VNode[];
  text?: string;
}

export interface MutationRecord_ {
  timestamp: number;
  type: 'childList' | 'attributes' | 'characterData';
  target: string; // xpath
  addedNodes?: VNode[];
  removedNodes?: string[]; // xpaths
  attributeName?: string;
  oldValue?: string;
  newValue?: string;
}

export interface ReplaySnapshot {
  initialDOM?: VNode;
  mutations: MutationRecord_[];
  startTime: number;
  endTime: number;
}
