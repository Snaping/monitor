import type { VNode } from '../types/events';

const IGNORED_TAGS = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT']);
const MAX_TEXT_LENGTH = 100;

/**
 * Serialize a DOM node into a lightweight virtual DOM tree.
 */
export function serializeNode(node: Node): VNode | null {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent?.trim();
    if (!text) return null;
    return {
      tag: '#text',
      attrs: {},
      children: [],
      text: text.length > MAX_TEXT_LENGTH ? text.slice(0, MAX_TEXT_LENGTH) + '...' : text,
    };
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const el = node as Element;
  if (IGNORED_TAGS.has(el.tagName)) return null;

  const attrs: Record<string, string> = {};
  for (const attr of Array.from(el.attributes)) {
    // Skip event handlers and long data attributes
    if (attr.name.startsWith('on')) continue;
    const value = attr.value;
    attrs[attr.name] = value.length > 200 ? value.slice(0, 200) + '...' : value;
  }

  const children: VNode[] = [];
  for (const child of Array.from(el.childNodes)) {
    const vnode = serializeNode(child);
    if (vnode) children.push(vnode);
  }

  return {
    tag: el.tagName.toLowerCase(),
    attrs,
    children,
  };
}

/**
 * Get XPath for a node (for mutation target identification).
 */
export function getNodeXPath(node: Node): string {
  const parts: string[] = [];
  let current: Node | null = node;

  while (current && current !== document) {
    if (current.nodeType === Node.ELEMENT_NODE) {
      const el = current as Element;
      let index = 1;
      let sibling = el.previousElementSibling;
      while (sibling) {
        if (sibling.tagName === el.tagName) index++;
        sibling = sibling.previousElementSibling;
      }
      parts.unshift(`${el.tagName.toLowerCase()}[${index}]`);
    }
    current = current.parentNode;
  }

  return '/' + parts.join('/');
}
