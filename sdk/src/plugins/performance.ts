import type { Plugin, ClientAPI } from '../types/plugin';
import type { MetricName, MetricRating } from '../types/events';

// Google's published thresholds
const THRESHOLDS: Record<MetricName, [number, number]> = {
  LCP: [2500, 4000],
  FID: [100, 300],
  CLS: [0.1, 0.25],
};

function getRating(metric: MetricName, value: number): MetricRating {
  const [good, poor] = THRESHOLDS[metric];
  if (value <= good) return 'good';
  if (value <= poor) return 'needs-improvement';
  return 'poor';
}

export function createPerformancePlugin(): Plugin {
  const observers: PerformanceObserver[] = [];

  return {
    name: 'performance',

    setup(client: ClientAPI): void {
      if (typeof PerformanceObserver === 'undefined') return;

      // --- LCP ---
      try {
        let lcpValue = 0;
        const lcpObserver = new PerformanceObserver((list) => {
          const entries = list.getEntries();
          const lastEntry = entries[entries.length - 1] as PerformanceEntry & { startTime: number };
          if (lastEntry) {
            lcpValue = lastEntry.startTime;
          }
        });
        lcpObserver.observe({ type: 'largest-contentful-paint', buffered: true });
        observers.push(lcpObserver);

        // Report LCP when user first interacts or page hides
        const reportLCP = () => {
          if (lcpValue > 0) {
            client.captureEvent({
              type: 'performance',
              data: {
                metric: 'LCP',
                value: Math.round(lcpValue),
                rating: getRating('LCP', lcpValue),
              },
            });
          }
          removeListeners();
        };

        const removeListeners = () => {
          ['keydown', 'click', 'scroll'].forEach((type) =>
            window.removeEventListener(type, reportLCP, { capture: true } as EventListenerOptions)
          );
          document.removeEventListener('visibilitychange', onVisChange);
        };

        const onVisChange = () => {
          if (document.hidden) reportLCP();
        };

        ['keydown', 'click', 'scroll'].forEach((type) =>
          window.addEventListener(type, reportLCP, { once: true, capture: true })
        );
        document.addEventListener('visibilitychange', onVisChange);
      } catch {
        // LCP not supported
      }

      // --- FID ---
      try {
        const fidObserver = new PerformanceObserver((list) => {
          const entries = list.getEntries();
          for (const entry of entries) {
            const fidEntry = entry as PerformanceEntry & { processingStart: number; startTime: number };
            const value = fidEntry.processingStart - fidEntry.startTime;
            client.captureEvent({
              type: 'performance',
              data: {
                metric: 'FID',
                value: Math.round(value),
                rating: getRating('FID', value),
              },
            });
            break; // Only first input matters
          }
        });
        fidObserver.observe({ type: 'first-input', buffered: true });
        observers.push(fidObserver);
      } catch {
        // FID not supported
      }

      // --- CLS ---
      try {
        let clsValue = 0;
        let sessionEntries: Array<{ value: number; startTime: number }> = [];

        const clsObserver = new PerformanceObserver((list) => {
          const entries = list.getEntries();
          for (const entry of entries) {
            const lsEntry = entry as PerformanceEntry & { hadRecentInput: boolean; value: number; startTime: number };
            if (lsEntry.hadRecentInput) continue;

            // Session window algorithm: gap < 1s, window < 5s
            if (
              sessionEntries.length > 0 &&
              (lsEntry.startTime - sessionEntries[sessionEntries.length - 1].startTime > 1000 ||
                lsEntry.startTime - sessionEntries[0].startTime > 5000)
            ) {
              sessionEntries = [];
            }

            sessionEntries.push({ value: lsEntry.value, startTime: lsEntry.startTime });

            const sessionValue = sessionEntries.reduce((sum, e) => sum + e.value, 0);
            if (sessionValue > clsValue) {
              clsValue = sessionValue;
            }
          }
        });
        clsObserver.observe({ type: 'layout-shift', buffered: true });
        observers.push(clsObserver);

        // Report CLS on page hide
        const reportCLS = () => {
          client.captureEvent({
            type: 'performance',
            data: {
              metric: 'CLS',
              value: parseFloat(clsValue.toFixed(4)),
              rating: getRating('CLS', clsValue),
            },
          });
        };

        document.addEventListener('visibilitychange', () => {
          if (document.hidden) reportCLS();
        });
      } catch {
        // CLS not supported
      }
    },

    teardown(): void {
      observers.forEach((o) => o.disconnect());
      observers.length = 0;
    },
  };
}
