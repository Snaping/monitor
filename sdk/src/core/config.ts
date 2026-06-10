import type { MonitorConfig, ResolvedConfig } from '../types/config';

const DEFAULT_CONFIG: Omit<ResolvedConfig, 'dsn' | 'appId'> = {
  sampleRate: 1.0,
  maxBatchSize: 10,
  flushInterval: 5000,
  maxRetries: 3,
  plugins: ['error', 'performance', 'behavior', 'replay', 'event'],
  debug: false,
};

export function resolveConfig(config: MonitorConfig): ResolvedConfig {
  if (!config.dsn) {
    throw new Error('[Monitor] dsn is required');
  }
  if (!config.appId) {
    throw new Error('[Monitor] appId is required');
  }

  return {
    ...DEFAULT_CONFIG,
    ...config,
    sampleRate: clamp(config.sampleRate ?? DEFAULT_CONFIG.sampleRate, 0, 1),
    maxBatchSize: Math.max(1, config.maxBatchSize ?? DEFAULT_CONFIG.maxBatchSize),
    flushInterval: Math.max(1000, config.flushInterval ?? DEFAULT_CONFIG.flushInterval),
    maxRetries: Math.max(0, config.maxRetries ?? DEFAULT_CONFIG.maxRetries),
    plugins: config.plugins ?? DEFAULT_CONFIG.plugins,
    debug: config.debug ?? DEFAULT_CONFIG.debug,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
