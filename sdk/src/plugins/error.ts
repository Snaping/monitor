import type { Plugin, ClientAPI } from '../types/plugin';
import { parseStack } from '../utils/stack';

export function createErrorPlugin(): Plugin {
  let clientAPI: ClientAPI;
  let onError: ((event: ErrorEvent) => void) | null = null;
  let onRejection: ((event: PromiseRejectionEvent) => void) | null = null;

  return {
    name: 'error',

    setup(client: ClientAPI): void {
      clientAPI = client;

      onError = (event: ErrorEvent) => {
        const { error, message, filename, lineno, colno } = event;
        const stack = error?.stack || '';

        clientAPI.captureEvent({
          type: 'error',
          data: {
            type: error?.name || 'Error',
            message: error?.message || message || 'Unknown error',
            stack,
            frames: parseStack(stack),
            filename: filename || undefined,
            lineno: lineno || undefined,
            colno: colno || undefined,
          },
        });
      };

      onRejection = (event: PromiseRejectionEvent) => {
        const reason = event.reason;
        let type = 'UnhandledRejection';
        let message = 'Unhandled Promise rejection';
        let stack = '';

        if (reason instanceof Error) {
          type = reason.name;
          message = reason.message;
          stack = reason.stack || '';
        } else if (typeof reason === 'string') {
          message = reason;
        } else if (reason !== undefined && reason !== null) {
          message = String(reason);
        }

        clientAPI.captureEvent({
          type: 'error',
          data: {
            type,
            message,
            stack,
            frames: parseStack(stack),
          },
        });
      };

      window.addEventListener('error', onError);
      window.addEventListener('unhandledrejection', onRejection);
    },

    teardown(): void {
      if (onError) {
        window.removeEventListener('error', onError);
        onError = null;
      }
      if (onRejection) {
        window.removeEventListener('unhandledrejection', onRejection);
        onRejection = null;
      }
    },
  };
}
