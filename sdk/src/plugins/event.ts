import type { Plugin, ClientAPI } from '../types/plugin';

export function createEventPlugin(): Plugin {
  return {
    name: 'event',

    setup(_client: ClientAPI): void {
      // No automatic behavior - trackEvent is driven by the public API
      // through client.captureEvent() directly in index.ts
    },

    teardown(): void {
      // Nothing to clean up
    },
  };
}
