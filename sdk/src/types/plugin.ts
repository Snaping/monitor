import type { MonitorEvent, EventContext } from './events';
import type { ResolvedConfig } from './config';

export interface ClientAPI {
  /** Push an event into the processing pipeline */
  captureEvent(event: Omit<MonitorEvent, 'id' | 'timestamp' | 'context'>): void;
  /** Read current config */
  getConfig(): Readonly<ResolvedConfig>;
  /** Read current context */
  getContext(): EventContext;
  /** Subscribe to internal hub events */
  on(event: string, handler: (...args: unknown[]) => void): void;
}

export interface Plugin {
  /** Unique plugin name */
  name: string;
  /** Called once during init. Register listeners here. */
  setup(client: ClientAPI): void;
  /** Called on destroy. Remove listeners, flush state. */
  teardown?(): void;
}
