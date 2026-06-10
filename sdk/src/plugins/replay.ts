import type { Plugin, ClientAPI } from '../types/plugin';
import type { VNode, MutationRecord_, ReplaySnapshot, ErrorData } from '../types/events';
import { serializeNode, getNodeXPath } from '../utils/dom';
import { now } from '../utils/time';

const DEFAULT_BUFFER_SIZE = 100;

export function createReplayPlugin(): Plugin {
  let observer: MutationObserver | null = null;
  let mutationBuffer: MutationRecord_[] = [];
  let initialDOM: VNode | null = null;
  let startTime = 0;
  let clientAPI: ClientAPI | null = null;

  function recordMutations(mutations: MutationRecord[]) {
    for (const mutation of mutations) {
      const record: MutationRecord_ = {
        timestamp: now(),
        type: mutation.type as MutationRecord_['type'],
        target: getNodeXPath(mutation.target),
      };

      if (mutation.type === 'childList') {
        if (mutation.addedNodes.length > 0) {
          record.addedNodes = [];
          mutation.addedNodes.forEach((node) => {
            const vnode = serializeNode(node);
            if (vnode) record.addedNodes!.push(vnode);
          });
        }
        if (mutation.removedNodes.length > 0) {
          record.removedNodes = [];
          mutation.removedNodes.forEach((node) => {
            record.removedNodes!.push(getNodeXPath(node));
          });
        }
      } else if (mutation.type === 'attributes') {
        record.attributeName = mutation.attributeName || undefined;
        record.oldValue = mutation.oldValue || undefined;
        record.newValue =
          mutation.target.nodeType === Node.ELEMENT_NODE
            ? (mutation.target as Element).getAttribute(mutation.attributeName || '') || undefined
            : undefined;
      } else if (mutation.type === 'characterData') {
        record.oldValue = mutation.oldValue || undefined;
        record.newValue = mutation.target.textContent || undefined;
      }

      // Circular buffer
      if (mutationBuffer.length >= DEFAULT_BUFFER_SIZE) {
        mutationBuffer.shift();
      }
      mutationBuffer.push(record);
    }
  }

  function getSnapshot(): ReplaySnapshot {
    return {
      initialDOM: initialDOM || undefined,
      mutations: [...mutationBuffer],
      startTime,
      endTime: now(),
    };
  }

  return {
    name: 'replay',

    setup(client: ClientAPI): void {
      if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;

      clientAPI = client;
      startTime = now();

      // Take initial DOM snapshot
      if (document.documentElement) {
        initialDOM = serializeNode(document.documentElement);
      }

      // Start observing mutations
      observer = new MutationObserver(recordMutations);
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeOldValue: true,
        characterData: true,
        characterDataOldValue: true,
      });

      // Listen for error events to attach replay data
      client.on('afterCapture', (...args: unknown[]) => {
        const event = args[0] as { type: string; data: ErrorData } | undefined;
        if (event && event.type === 'error' && event.data) {
          event.data.replayData = getSnapshot();
        }
      });
    },

    teardown(): void {
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      mutationBuffer = [];
      initialDOM = null;
      clientAPI = null;
    },
  };
}
