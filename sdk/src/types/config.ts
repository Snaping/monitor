export interface MonitorConfig {
  /** Server endpoint URL for reporting */
  dsn: string;
  /** Application identifier */
  appId: string;
  /** App version for sourcemap matching */
  release?: string;
  /** Environment name */
  environment?: string;
  /** Sampling rate 0.0 - 1.0, default 1.0 */
  sampleRate?: number;
  /** Max events per batch, default 10 */
  maxBatchSize?: number;
  /** Milliseconds between flushes, default 5000 */
  flushInterval?: number;
  /** Max retry attempts, default 3 */
  maxRetries?: number;
  /** Which plugins to activate, default all */
  plugins?: PluginName[];
  /** Enable debug logging */
  debug?: boolean;
}

export type PluginName = 'error' | 'performance' | 'behavior' | 'replay' | 'event';

export interface ResolvedConfig extends Required<Omit<MonitorConfig, 'release' | 'environment'>> {
  release?: string;
  environment?: string;
}

export interface UserInfo {
  id: string;
  email?: string;
  name?: string;
  [key: string]: unknown;
}
