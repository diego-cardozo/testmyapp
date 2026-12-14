export function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function words(s: string): string[] {
  return stripAccents(s)
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
}

const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

export const toPascal = (ws: string[]) => ws.map(cap).join('');
export const toCamel = (ws: string[]) => ws.map((w, i) => (i === 0 ? w.toLowerCase() : cap(w))).join('');
export const toKebab = (ws: string[]) => ws.map((w) => w.toLowerCase()).join('-');

/** "/products/:id" → "ProductsDetailPage",  "/" → "HomePage",  "/inventory.html" → "InventoryPage" */
export function pageClassName(pattern: string): string {
  const pathPart = pattern.split('?')[0] ?? '';
  const parts: string[] = [];
  for (const segment of pathPart.split('/').filter(Boolean)) {
    if (segment === ':id') {
      parts.push('Detail');
      continue;
    }
    parts.push(...words(segment.replace(/\.[a-z0-9]+$/i, '')));
  }
  const base = parts.length ? toPascal(parts) : 'Home';
  return (/^[0-9]/.test(base) ? `Page${base}` : base) + 'Page';
}

/** "ProductsDetailPage" → "products-detail.page.ts" */
export function pageFileName(className: string): string {
  const stem = className.replace(/Page$/, '');
  const parts = stem.match(/[A-Z][a-z0-9]*|[0-9]+/g) ?? [stem];
  return `${toKebab(parts)}.page.ts`;
}

/** Returns `name`, or `name2`, `name3`... if it is already taken. Records the result in `used`. */
export function uniqueName(name: string, used: Set<string>): string {
  let candidate = name;
  for (let i = 2; used.has(candidate); i++) candidate = `${name}${i}`;
  used.add(candidate);
  return candidate;
}

/** Single-quoted TypeScript string literal. */
export function q(value: string): string {
  return `'${value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r?\n/g, '\\n')}'`;
}

export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}
