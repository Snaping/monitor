import type { MonitorConfig, UserInfo } from './types/config';
import { MonitorClient } from './core/client';

let client: MonitorClient | null = null;

/**
 * Initialize the monitoring SDK. Must be called before any other API.
 */
export function init(config: MonitorConfig): void {
  if (client) {
    console.warn('[Monitor] Already initialized. Call destroy() first to re-initialize.');
    return;
  }
  client = new MonitorClient(config);
  client.init();
}

/**
 * Track a custom event with arbitrary data payload.
 */
export function trackEvent(name: string, data?: Record<string, unknown>): void {
  ensureInitialized();
  client!.captureEvent({
    type: 'custom',
    data: { name, data },
  });
}

/**
 * Associate a user identity with all subsequent events.
 */
export function setUser(user: UserInfo | null): void {
  ensureInitialized();
  client!.setUser(user);
}

/**
 * Manually capture an error (for try/catch scenarios).
 */
export function captureError(error: Error, extra?: Record<string, unknown>): void {
  ensureInitialized();
  client!.captureEvent({
    type: 'error',
    data: {
      type: error.name,
      message: error.message,
      stack: error.stack || '',
      frames: [],
      extra,
    },
  });
}

/**
 * Destroy the SDK instance, remove all listeners, flush remaining events.
 */
export async function destroy(): Promise<void> {
  if (client) {
    await client.destroy();
    client = null;
  }
}

function ensureInitialized(): void {
  if (!client) {
    console.warn('[Monitor] SDK not initialized. Call init() first.');
  }
}

// Re-export types for consumers
export type { MonitorConfig, UserInfo } from './types/config';
export type { MonitorEvent, EventBatch, StackFrame, ErrorData, PerformanceData, BehaviorData, CustomData } from './types/events';
