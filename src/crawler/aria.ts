export interface AriaNode {
  role: string;
  name: string;
  attrs: Record<string, string | true>;
}

// Matches lines such as:   - button "Log in" [disabled]     - heading "Title" [level=1]:
const LINE = /^\s*- ([A-Za-z][\w-]*)(?: "((?:[^"\\]|\\.)*)")?((?: \[[^\]]*\])*)(?::.*)?$/;
const ATTR = /\[([^\]=]+)(?:=([^\]]*))?\]/g;

/**
 * Parses the YAML-ish text returned by locator.ariaSnapshot() into a flat list of nodes.
 * Playwright computed the accessible names itself, so `getByRole(role, { name })` is guaranteed
 * to resolve the same element — that is why locators come from here and not from the LLM.
 */
export function parseAriaSnapshot(text: string): AriaNode[] {
  const nodes: AriaNode[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = LINE.exec(line);
    if (!m) continue;
    const [, role, rawName, rawAttrs] = m;
    const attrs: Record<string, string | true> = {};
    for (const a of (rawAttrs ?? '').matchAll(ATTR)) {
      attrs[a[1]!] = a[2] ?? true;
    }
    nodes.push({
      role: role!,
      name: rawName === undefined ? '' : rawName.replace(/\\(["\\])/g, '$1').replace(/\\n/g, ' ').trim(),
      attrs,
    });
  }
  return nodes;
}
