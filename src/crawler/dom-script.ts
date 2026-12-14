/**
 * Script evaluated inside the page. It is a plain JS string on purpose: tsx/esbuild can inject
 * helpers (like __name) into functions, and those helpers do not exist in the browser.
 */
export function domExtractionScript(testIdAttribute: string): string {
  return `(() => {
    const attr = ${JSON.stringify(testIdAttribute)};
    const labelOf = (el) => (el.labels && el.labels.length
      ? Array.from(el.labels).map((l) => l.textContent).join(' ') : '');
    const text = (el) => (el.getAttribute('aria-label') || labelOf(el) || el.placeholder || el.value || el.textContent || '')
      .replace(/\\s+/g, ' ').trim().slice(0, 80);
    const links = Array.from(document.querySelectorAll('a[href]')).map((a) => a.href);
    const forms = Array.from(document.forms).map((f) => ({
      action: f.action,
      method: (f.method || 'get').toLowerCase(),
      fields: Array.from(f.elements)
        .filter((e) => e.tagName !== 'FIELDSET' && e.type !== 'hidden')
        .map((e) => ({ tag: e.tagName.toLowerCase(), type: e.type || '', name: e.name || '', id: e.id || '' })),
    }));
    const testIds = Array.from(document.querySelectorAll('[' + attr + ']')).map((el) => ({
      id: el.getAttribute(attr),
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute('type') || '',
      role: el.getAttribute('role') || '',
      text: text(el),
    }));
    return {
      title: document.title || '',
      links,
      forms,
      canvasCount: document.querySelectorAll('canvas').length,
      testIds,
    };
  })()`;
}

export interface DomExtraction {
  title: string;
  links: string[];
  forms: { action: string; method: string; fields: { tag: string; type: string; name: string; id: string }[] }[];
  canvasCount: number;
  testIds: { id: string; tag: string; type: string; role: string; text: string }[];
}

/**
 * Runs inside the page, on a single element: returns a CSS selector that is as stable as the markup
 * allows. Used once, to record how the login form was filled so the generated suite can repeat it.
 * Keep it free of inner named functions: they would be serialized together with tsx's helpers.
 */
export function elementSelector(el: Element): string {
  const id = el.id;
  if (id && /^[A-Za-z][A-Za-z0-9_-]*$/.test(id)) return '#' + id;
  for (const attr of ['data-testid', 'data-test', 'data-qa', 'data-cy']) {
    const value = el.getAttribute(attr);
    if (value) return '[' + attr + '=' + JSON.stringify(value) + ']';
  }
  const tag = el.tagName.toLowerCase();
  const name = el.getAttribute('name');
  if (name) return tag + '[name=' + JSON.stringify(name) + ']';
  const type = el.getAttribute('type');
  if (type) return tag + '[type=' + JSON.stringify(type) + ']';
  return tag;
}
