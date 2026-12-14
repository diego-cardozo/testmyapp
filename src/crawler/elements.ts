import type { AriaNode } from './aria.js';
import type { PageElement } from './types.js';
import type { DomExtraction } from './dom-script.js';

/** Roles worth turning into locators. Everything else (paragraphs, lists, ...) is layout noise. */
const INTERACTIVE_ROLES = new Set([
  'textbox',
  'searchbox',
  'combobox',
  'checkbox',
  'radio',
  'switch',
  'spinbutton',
  'slider',
  'button',
  'link',
  'tab',
  'menuitem',
]);

/** Best-effort role for an element that only showed up through its test id. */
export function roleFromTag(tag: string, type: string, explicitRole: string): string | null {
  if (explicitRole) return explicitRole;
  switch (tag) {
    case 'button':
      return 'button';
    case 'a':
      return 'link';
    case 'select':
      return 'combobox';
    case 'textarea':
      return 'textbox';
    case 'input': {
      const t = type.toLowerCase();
      if (['button', 'submit', 'reset', 'image'].includes(t)) return 'button';
      if (t === 'checkbox') return 'checkbox';
      if (t === 'radio') return 'radio';
      if (t === 'number') return 'spinbutton';
      if (t === 'range') return 'slider';
      if (t === 'search') return 'searchbox';
      if (t === 'hidden') return null;
      return 'textbox';
    }
    default:
      return null;
  }
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Builds the element list of a page from Playwright's aria snapshot (roles + accessible names)
 * and the DOM extraction (test ids). A test id upgrades an element when it points at the same
 * role + name; test ids that match nothing are kept as extra elements.
 */
export function buildElements(aria: AriaNode[], testIds: DomExtraction['testIds']): PageElement[] {
  const elements: PageElement[] = [];
  const byKey = new Map<string, PageElement>();

  for (const node of aria) {
    const isH1 = node.role === 'heading' && node.attrs['level'] === '1';
    if (!INTERACTIVE_ROLES.has(node.role) && !isH1) continue;
    if (!node.name) continue;
    const key = `${node.role}|${node.name}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.count += 1;
      continue;
    }
    const el: PageElement = { role: node.role, name: node.name, count: 1 };
    if (isH1) el.level = 1;
    byKey.set(key, el);
    elements.push(el);
  }

  // Group duplicated test ids (e.g. one per list row) so we can emit `.first()` for them.
  const testIdCount = new Map<string, number>();
  for (const t of testIds) testIdCount.set(t.id, (testIdCount.get(t.id) ?? 0) + 1);

  const seenTestIds = new Set<string>();
  for (const t of testIds) {
    if (seenTestIds.has(t.id)) continue;
    seenTestIds.add(t.id);
    const role = roleFromTag(t.tag, t.type, t.role);
    if (!role || !INTERACTIVE_ROLES.has(role)) continue;
    const count = testIdCount.get(t.id) ?? 1;
    const match = elements.find((e) => !e.testId && e.role === role && norm(e.name) === norm(t.text));
    if (match && count === 1) {
      match.testId = t.id;
    } else {
      elements.push({ role, name: t.text, testId: t.id, count });
    }
  }
  return elements;
}
