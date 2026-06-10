/**
 * 错误录屏模块
 * 录制用户操作为可回放的 DOM 快照序列
 * 类似于轻量版 RRWeb
 */

import {
  ReplayEvent,
  ReplayRecord,
  ReplayEventType,
  EventType,
  ResolvedConfig,
} from '../../types';
import {
  generateId,
  getTimestamp,
  now,
  getPageURL,
  getUserAgent,
  getSessionId,
  getSelector,
} from '../../utils';

export type ReplayCallback = (event: ReplayEvent) => void;

// ============================================================
// DOM 序列化
// ============================================================

/** 将 DOM 树序列化为简化 JSON 结构 */
function serializeNode(node: Node, parentId: number, idCounter: { value: number }): SerializedNode | null {
  const id = idCounter.value++;

  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent || '';
    // 忽略纯空白文本
    if (!text.trim()) return null;
    return { id, parentId, type: 'text', textContent: text.slice(0, 500) };
  }

  if (node.nodeType === Node.COMMENT_NODE) return null;

  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const el = node as Element;
  const tagName = el.tagName.toLowerCase();

  // 跳过 script、noscript、svg(简化)
  if (tagName === 'script' || tagName === 'noscript' || tagName === 'noscript') return null;

  const attributes: Record<string, string> = {};
  for (const attr of Array.from(el.attributes)) {
    // 跳过 data 属性和过长的值
    if (attr.name.startsWith('data-') && attr.value.length > 200) continue;
    attributes[attr.name] = attr.value.slice(0, 200);
  }

  // 隐私保护：mask input values for password/email
  if (tagName === 'input' && (attributes['type'] === 'password' || attributes['type'] === 'email')) {
    attributes['value'] = '***';
  }

  const children: SerializedNode[] = [];
  for (const child of Array.from(node.childNodes)) {
    const serialized = serializeNode(child, id, idCounter);
    if (serialized) children.push(serialized);
  }

  return {
    id,
    parentId,
    type: 'element',
    tagName,
    attributes,
    children,
  };
}

interface SerializedNode {
  id: number;
  parentId: number;
  type: 'element' | 'text';
  tagName?: string;
  attributes?: Record<string, string>;
  children?: SerializedNode[];
  textContent?: string;
}

/** 将序列化节点还原为 HTML 字符串 */
export function serializeToHTML(node: SerializedNode): string {
  if (node.type === 'text') {
    return escapeHTML(node.textContent || '');
  }

  const tag = node.tagName || 'div';
  const attrs = node.attributes
    ? Object.entries(node.attributes)
        .map(([k, v]) => `${k}="${escapeHTML(v)}"`)
        .join(' ')
    : '';
  const open = attrs ? `<${tag} ${attrs}>` : `<${tag}>`;
  const children = (node.children || []).map(serializeToHTML).join('');
  return `${open}${children}</${tag}>`;
}

function escapeHTML(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ============================================================
// Mutation 记录
// ============================================================

interface MutationRecord {
  type: 'add' | 'remove' | 'attr' | 'text';
  targetSelector: string;
  targetId?: number;
  data: Record<string, unknown>;
}

// ============================================================
// ReplayCapture Class
// ============================================================

/** 录制时长上限 (ms) */
const MAX_DURATION = 30000; // 30 seconds
/** 快照间隔 (ms) */
const SNAPSHOT_INTERVAL = 5000;
/** 鼠标移动采样间隔 (ms) */
const MOUSE_SAMPLE = 100;

export class ReplayCapture {
  private config: ResolvedConfig;
  private callback: ReplayCallback;
  private records: ReplayRecord[] = [];
  private startTime = 0;
  private installed = false;

  // Timers
  private snapshotTimer: ReturnType<typeof setInterval> | null = null;

  // Observers
  private mutationObserver: MutationObserver | null = null;

  // Mouse tracking
  private lastMouseTime = 0;

  constructor(config: ResolvedConfig, callback: ReplayCallback) {
    this.config = config;
    this.callback = callback;
  }

  /** 启动录制 */
  install(): void {
    if (this.installed || typeof window === 'undefined' || !this.config.enableReplay) return;

    this.startTime = now();
    this.records = [];

    // 初始快照
    this.takeSnapshot();

    // 定期快照
    this.snapshotTimer = setInterval(() => this.takeSnapshot(), SNAPSHOT_INTERVAL);

    // Mutation Observer
    this.installMutationObserver();

    // Mouse
    window.addEventListener('mousemove', this.handleMouseMove, { passive: true });
    window.addEventListener('click', this.handleClick, true);
    window.addEventListener('scroll', this.handleScroll, { passive: true, capture: true });
    window.addEventListener('input', this.handleInput, { passive: true, capture: true });
    window.addEventListener('resize', this.handleResize, { passive: true });

    this.installed = true;
  }

  /** 停止录制并输出回放数据 */
  uninstall(): void {
    if (!this.installed) return;

    if (this.snapshotTimer) clearInterval(this.snapshotTimer);
    if (this.mutationObserver) this.mutationObserver.disconnect();

    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('click', this.handleClick, true);
    window.removeEventListener('scroll', this.handleScroll, true);
    window.removeEventListener('input', this.handleInput, true);
    window.removeEventListener('resize', this.handleResize);

    this.installed = false;
  }

  /**
   * 导出当前录制数据并重置
   * @param errorEventId 关联的错误事件 ID
   */
  export(errorEventId?: string): ReplayEvent | null {
    if (this.records.length === 0) return null;

    const duration = now() - this.startTime;
    const event: ReplayEvent = {
      eventId: generateId(),
      type: EventType.Replay,
      timestamp: getTimestamp(),
      time: now(),
      url: getPageURL(),
      userAgent: getUserAgent(),
      appId: this.config.appId,
      appVersion: this.config.appVersion,
      environment: this.config.environment,
      sessionId: getSessionId(),
      errorEventId,
      duration,
      records: [...this.records],
    };

    // 重置录制
    this.records = [];
    this.startTime = now();

    return event;
  }

  /** 生成可回放的 HTML 片段 */
  generateReplayHTML(): string {
    const snapshotRecords = this.records.filter(
      (r) => r.eventType === ReplayEventType.DomSnapshot
    );
    if (snapshotRecords.length === 0) return '<p>No snapshot data</p>';

    const firstSnapshot = snapshotRecords[0].data as { html: string };
    const mutations = this.records.filter(
      (r) => r.eventType === ReplayEventType.DomMutation
    );

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { margin: 0; padding: 16px; font-family: system-ui; }
    .replay-controls { padding: 8px; background: #f0f0f0; margin-bottom: 16px; border-radius: 4px; }
    .replay-frame { border: 1px solid #ccc; padding: 8px; min-height: 200px; }
    .replay-timeline { display: flex; gap: 4px; margin-top: 8px; }
    .replay-timeline span { cursor: pointer; padding: 2px 6px; background: #ddd; border-radius: 2px; font-size: 12px; }
    .replay-timeline span.active { background: #4a90d9; color: white; }
  </style>
</head>
<body>
  <div class="replay-controls">
    <strong>Session Replay</strong> - ${snapshotRecords.length} snapshots, ${mutations.length} mutations
    <div class="replay-timeline">
      ${snapshotRecords.map((_, i) => `<span onclick="showSnapshot(${i})">Snapshot ${i + 1}</span>`).join('')}
    </div>
  </div>
  <div class="replay-frame" id="replay-frame">
    ${firstSnapshot.html}
  </div>
  <script>
    const snapshots = ${JSON.stringify(snapshotRecords.map((r) => (r.data as { html: string }).html))};
    function showSnapshot(idx) {
      document.getElementById('replay-frame').innerHTML = snapshots[idx] || '';
      document.querySelectorAll('.replay-timeline span').forEach((el, i) => {
        el.classList.toggle('active', i === idx);
      });
    }
  </script>
</body>
</html>`;

    return html;
  }

  // ============================================================
  // Recording Methods
  // ============================================================

  private takeSnapshot(): void {
    try {
      const body = document.body;
      if (!body) return;

      const idCounter = { value: 1 };
      const tree = serializeNode(body, 0, idCounter);
      if (!tree) return;

      const html = serializeToHTML(tree);

      this.addRecord(ReplayEventType.DomSnapshot, { html, nodeId: tree.id });
    } catch {
      // 序列化失败，忽略
    }
  }

  private installMutationObserver(): void {
    if (typeof MutationObserver === 'undefined') return;

    this.mutationObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        this.recordMutation(mutation);
      }
    });

    this.mutationObserver.observe(document.body, {
      childList: true,
      attributes: true,
      subtree: true,
      attributeOldValue: true,
      characterData: true,
    });
  }

  private recordMutation(mutation: globalThis.MutationRecord): void {
    const target = mutation.target as Element;
    const selector = target && target.nodeType === Node.ELEMENT_NODE
      ? getSelector(target)
      : 'unknown';

    let record: MutationRecord;

    switch (mutation.type) {
      case 'childList': {
        const added = Array.from(mutation.addedNodes).map((n) => n.nodeName.toLowerCase()).join(',');
        const removed = Array.from(mutation.removedNodes).map((n) => n.nodeName.toLowerCase()).join(',');
        record = {
          type: added ? 'add' : 'remove',
          targetSelector: selector,
          data: { added, removed },
        };
        break;
      }
      case 'attributes': {
        record = {
          type: 'attr',
          targetSelector: selector,
          data: {
            attrName: mutation.attributeName,
            oldValue: (mutation.oldValue || '').slice(0, 100),
            newValue: ((target as Element).getAttribute(mutation.attributeName || '') || '').slice(0, 100),
          },
        };
        break;
      }
      case 'characterData': {
        record = {
          type: 'text',
          targetSelector: selector,
          data: {
            oldValue: (mutation.oldValue || '').slice(0, 200),
            newValue: (target.textContent || '').slice(0, 200),
          },
        };
        break;
      }
      default:
        return;
    }

    this.addRecord(ReplayEventType.DomMutation, record);
  }

  private handleMouseMove = (event: MouseEvent): void => {
    const current = now();
    if (current - this.lastMouseTime < MOUSE_SAMPLE) return;
    this.lastMouseTime = current;

    this.addRecord(ReplayEventType.MouseMove, {
      x: Math.round(event.clientX),
      y: Math.round(event.clientY),
    });
  };

  private handleClick = (event: MouseEvent): void => {
    const target = event.target as Element;
    this.addRecord(ReplayEventType.MouseClick, {
      x: Math.round(event.clientX),
      y: Math.round(event.clientY),
      selector: target ? getSelector(target) : '',
      tagName: target?.tagName?.toLowerCase() || '',
    });
  };

  private handleScroll = (): void => {
    this.addRecord(ReplayEventType.Scroll, {
      x: window.scrollX || document.documentElement.scrollLeft,
      y: window.scrollY || document.documentElement.scrollTop,
    });
  };

  private handleInput = (event: Event): void => {
    const target = event.target as HTMLInputElement;
    if (!target) return;

    const isSensitive = target.type === 'password' || target.type === 'email';
    this.addRecord(ReplayEventType.Input, {
      selector: getSelector(target),
      value: isSensitive ? '***' : (target.value || '').slice(0, 200),
      inputType: target.type,
    });
  };

  private handleResize = (): void => {
    this.addRecord(ReplayEventType.Resize, {
      width: window.innerWidth,
      height: window.innerHeight,
    });
  };

  // ============================================================
  // Buffer Management
  // ============================================================

  private addRecord(eventType: ReplayEventType, data: unknown): void {
    const timeOffset = now() - this.startTime;

    // 如果超过最大录制时长，丢弃旧数据并重新开始
    if (timeOffset > MAX_DURATION) {
      // 保留最后一个快照和之后的记录
      const cutoff = timeOffset - MAX_DURATION;
      this.records = this.records.filter((r) => r.timeOffset >= cutoff);
      this.startTime = now() - (this.records[0]?.timeOffset || 0);
    }

    this.records.push({ timeOffset, eventType, data });
  }
}
