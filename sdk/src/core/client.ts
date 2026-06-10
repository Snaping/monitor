import type { MonitorConfig, ResolvedConfig, UserInfo } from '../types/config';
import type { MonitorEvent } from '../types/events';
import type { Plugin, ClientAPI } from '../types/plugin';
import { resolveConfig } from './config';
import { Context } from './context';
import { Hub } from './hub';
import { EventQueue } from './queue';
import { Transport } from './transport';
import { generateUUID } from '../utils/uuid';
import { now } from '../utils/time';

// Plugin factories - lazy imports to enable tree-shaking
import { createErrorPlugin } from '../plugins/error';
import { createEventPlugin } from '../plugins/event';
import { createPerformancePlugin } from '../plugins/performance';
import { createBehaviorPlugin } from '../plugins/behavior';
import { createReplayPlugin } from '../plugins/replay';

const PLUGIN_FACTORIES: Record<string, () => Plugin> = {
  error: createErrorPlugin,
  event: createEventPlugin,
  performance: createPerformancePlugin,
  behavior: createBehaviorPlugin,
  replay: createReplayPlugin,
};

export class MonitorClient {
  private config: ResolvedConfig;
  private context: Context;
  private hub: Hub;
  private queue: EventQueue;
  private transport: Transport;
  private plugins: Plugin[] = [];
  private initialized = false;

  constructor(userConfig: MonitorConfig) {
    this.config = resolveConfig(userConfig);
    this.context = new Context();
    this.hub = new Hub();
    this.transport = new Transport(this.config);
    this.queue = new EventQueue(this.config, this.transport);
  }

  init(): void {
    if (this.initialized) {
      this.log('Already initialized');
      return;
    }

    const clientAPI = this.createClientAPI();

    // Register configured plugins
    for (const name of this.config.plugins) {
      const factory = PLUGIN_FACTORIES[name];
      if (factory) {
        const plugin = factory();
        plugin.setup(clientAPI);
        this.plugins.push(plugin);
        this.log(`Plugin "${name}" registered`);
      }
    }

    this.queue.start();
    this.initialized = true;
    this.log('Initialized');
  }

  captureEvent(partial: Omit<MonitorEvent, 'id' | 'timestamp' | 'context'>): void {
    if (!this.initialized) return;

    // Apply sampling
    if (Math.random() > this.config.sampleRate) {
      return;
    }

    const event: MonitorEvent = {
      id: generateUUID(),
      timestamp: now(),
      context: this.context.getContext(),
      ...partial,
    };

    this.hub.emit('beforeCapture', event);
    this.queue.add(event);
    this.hub.emit('afterCapture', event);
  }

  setUser(user: UserInfo | null): void {
    this.context.setUser(user);
  }

  async destroy(): Promise<void> {
    if (!this.initialized) return;

    for (const plugin of this.plugins) {
      plugin.teardown?.();
    }
    this.plugins = [];

    await this.queue.flush();
    this.queue.stop();
    this.hub.clear();
    this.initialized = false;
    this.log('Destroyed');
  }

  private createClientAPI(): ClientAPI {
    return {
      captureEvent: (event) => this.captureEvent(event),
      getConfig: () => this.config,
      getContext: () => this.context.getContext(),
      on: (event, handler) => this.hub.on(event, handler),
    };
  }

  private log(msg: string): void {
    if (this.config.debug) {
      console.log(`[Monitor] ${msg}`);
    }
  }
}
