import type { Plugin, ClientAPI } from '../types/plugin';
import { throttle } from '../utils/throttle';

function getXPath(el: Element): string {
  const parts: string[] = [];
  let current: Element | null = el;

  while (current && current !== document.documentElement) {
    let index = 1;
    let sibling = current.previousElementSibling;
    while (sibling) {
      if (sibling.tagName === current.tagName) index++;
      sibling = sibling.previousElementSibling;
    }
    parts.unshift(`${current.tagName.toLowerCase()}[${index}]`);
    current = current.parentElement;
  }

  return '/' + parts.join('/');
}

function truncate(str: string, max: number): string {
  return str.length > max ? str.slice(0, max) + '...' : str;
}

export function createBehaviorPlugin(): Plugin {
  let clickHandler: ((e: MouseEvent) => void) | null = null;
  let popstateHandler: (() => void) | null = null;
  let originalPushState: typeof history.pushState | null = null;
  let originalReplaceState: typeof history.replaceState | null = null;

  return {
    name: 'behavior',

    setup(client: ClientAPI): void {
      if (typeof window === 'undefined') return;

      let lastUrl = window.location.href;

      // --- Click tracking ---
      const handleClick = (e: MouseEvent) => {
        const target = e.target as Element;
        if (!target || !target.tagName) return;

        client.captureEvent({
          type: 'behavior',
          data: {
            subtype: 'click',
            tagName: target.tagName.toLowerCase(),
            id: (target as HTMLElement).id || '',
            className: (target as HTMLElement).className || '',
            text: truncate((target as HTMLElement).innerText || '', 50),
            xpath: getXPath(target),
          },
        });
      };

      clickHandler = throttle(handleClick, 100) as (e: MouseEvent) => void;
      document.addEventListener('click', clickHandler, true);

      // --- Route change tracking ---
      const reportNavigation = (to: string) => {
        if (to === lastUrl) return;
        const from = lastUrl;
        lastUrl = to;

        client.captureEvent({
          type: 'behavior',
          data: {
            subtype: 'navigation',
            from,
            to,
          },
        });
      };

      // Intercept pushState & replaceState
      originalPushState = history.pushState.bind(history);
      originalReplaceState = history.replaceState.bind(history);

      history.pushState = function (...args: Parameters<typeof history.pushState>) {
        originalPushState!(...args);
        reportNavigation(window.location.href);
      };

      history.replaceState = function (...args: Parameters<typeof history.replaceState>) {
        originalReplaceState!(...args);
        reportNavigation(window.location.href);
      };

      popstateHandler = () => {
        reportNavigation(window.location.href);
      };
      window.addEventListener('popstate', popstateHandler);
    },

    teardown(): void {
      if (clickHandler) {
        document.removeEventListener('click', clickHandler, true);
        clickHandler = null;
      }
      if (popstateHandler) {
        window.removeEventListener('popstate', popstateHandler);
        popstateHandler = null;
      }
      if (originalPushState) {
        history.pushState = originalPushState;
        originalPushState = null;
      }
      if (originalReplaceState) {
        history.replaceState = originalReplaceState;
        originalReplaceState = null;
      }
    },
  };
}
