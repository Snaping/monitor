import type { EventBatch } from '../types/events';
import type { ResolvedConfig } from '../types/config';

export class Transport {
  private config: ResolvedConfig;

  constructor(config: ResolvedConfig) {
    this.config = config;
  }

  async send(batch: EventBatch): Promise<boolean> {
    const payload = JSON.stringify(batch);

    for (let attempt = 0; attempt <= this.config.maxRetries; attempt++) {
      try {
        const response = await fetch(this.config.dsn, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
        });

        if (response.ok) {
          return true;
        }

        // Don't retry on client errors (4xx)
        if (response.status >= 400 && response.status < 500) {
          this.log(`Client error ${response.status}, not retrying`);
          return false;
        }

        // Server error (5xx) - retry
        if (attempt < this.config.maxRetries) {
          await this.backoff(attempt);
        }
      } catch {
        // Network error - retry
        if (attempt < this.config.maxRetries) {
          await this.backoff(attempt);
        }
      }
    }

    this.log('All retry attempts exhausted');
    return false;
  }

  /** Use sendBeacon for page unload - fire and forget, no retry */
  sendBeacon(batch: EventBatch): boolean {
    if (typeof navigator === 'undefined' || !navigator.sendBeacon) {
      return false;
    }

    const payload = JSON.stringify(batch);
    const blob = new Blob([payload], { type: 'application/json' });
    return navigator.sendBeacon(this.config.dsn, blob);
  }

  private backoff(attempt: number): Promise<void> {
    const baseDelay = 1000;
    const maxDelay = 30000;
    const delay = Math.min(baseDelay * Math.pow(2, attempt), maxDelay);
    const jitter = Math.random() * delay * 0.1;
    this.log(`Retry attempt ${attempt + 1} after ${Math.round(delay + jitter)}ms`);
    return new Promise((resolve) => setTimeout(resolve, delay + jitter));
  }

  private log(msg: string): void {
    if (this.config.debug) {
      console.log(`[Monitor:Transport] ${msg}`);
    }
  }
}
