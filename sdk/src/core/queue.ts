import type { MonitorEvent, EventBatch } from '../types/events';
import type { ResolvedConfig } from '../types/config';
import { Transport } from './transport';
import { now } from '../utils/time';

export class EventQueue {
  private queue: MonitorEvent[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private transport: Transport;
  private config: ResolvedConfig;
  private flushing = false;

  constructor(config: ResolvedConfig, transport: Transport) {
    this.config = config;
    this.transport = transport;
  }

  start(): void {
    this.timer = setInterval(() => {
      this.flush();
    }, this.config.flushInterval);

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', this.onBeforeUnload);
    }
  }

  add(event: MonitorEvent): void {
    this.queue.push(event);
    this.log(`Event queued (${this.queue.length}/${this.config.maxBatchSize})`);

    if (this.queue.length >= this.config.maxBatchSize) {
      this.flush();
    }
  }

  async flush(): Promise<void> {
    if (this.flushing || this.queue.length === 0) {
      return;
    }

    this.flushing = true;
    const events = this.queue.splice(0, this.config.maxBatchSize);
    const batch = this.createBatch(events);

    try {
      await this.transport.send(batch);
    } catch {
      this.log('Flush failed');
    } finally {
      this.flushing = false;
    }

    // If there are still events left, flush again
    if (this.queue.length >= this.config.maxBatchSize) {
      this.flush();
    }
  }

  /** Synchronous flush for page unload */
  flushSync(): void {
    if (this.queue.length === 0) return;

    const events = this.queue.splice(0);
    const batch = this.createBatch(events);
    this.transport.sendBeacon(batch);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', this.onBeforeUnload);
    }
  }

  get size(): number {
    return this.queue.length;
  }

  private createBatch(events: MonitorEvent[]): EventBatch {
    return {
      appId: this.config.appId,
      release: this.config.release,
      environment: this.config.environment,
      sentAt: now(),
      events,
    };
  }

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.flushSync();
    }
  };

  private onBeforeUnload = (): void => {
    this.flushSync();
  };

  private log(msg: string): void {
    if (this.config.debug) {
      console.log(`[Monitor:Queue] ${msg}`);
    }
  }
}
