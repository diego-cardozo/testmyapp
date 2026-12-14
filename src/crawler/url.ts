const TRACKING_PARAM = /^(utm_.*|fbclid|gclid|mc_cid|mc_eid|_ga)$/i;
const FILE_EXTENSION =
  /\.(pdf|zip|gz|tar|rar|7z|png|jpe?g|gif|webp|svg|ico|bmp|css|js|mjs|map|json|xml|txt|csv|mp3|mp4|webm|mov|avi|woff2?|ttf|eot|docx?|xlsx?|pptx?)$/i;
const ID_SEGMENT = /^(\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,})$/i;

/**
 * Canonical form of a URL, so the same page is never visited twice:
 * resolves relative links, drops #hash and tracking params, sorts the query, trims a trailing slash.
 * Returns null for anything that is not http(s).
 */
export function normalizeUrl(raw: string, base?: string): string | null {
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  url.hash = '';
  const params = [...url.searchParams.entries()]
    .filter(([key]) => !TRACKING_PARAM.test(key))
    .sort(([a], [b]) => a.localeCompare(b));
  url.search = '';
  for (const [key, value] of params) url.searchParams.append(key, value);
  if (url.pathname.length > 1 && url.pathname.endsWith('/')) url.pathname = url.pathname.slice(0, -1);
  return url.toString();
}

export function isSameOrigin(a: string, b: string): boolean {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
}

/** pathname + search, e.g. "/products?page=2". */
export function pathOf(url: string): string {
  const u = new URL(url);
  return u.pathname + u.search;
}

export function looksLikeFile(url: string): boolean {
  try {
    return FILE_EXTENSION.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

/**
 * Route pattern of a URL: numeric / uuid / long-hex path segments become ":id" and query values
 * become "*". /product/1 and /product/2 share the pattern /product/:id.
 */
export function routePattern(url: string): string {
  const u = new URL(url);
  const segments = u.pathname.split('/').map((s) => (ID_SEGMENT.test(s) ? ':id' : s));
  const keys = [...new Set(u.searchParams.keys())].sort();
  return segments.join('/') + (keys.length ? '?' + keys.map((k) => `${k}=*`).join('&') : '');
}

/** Exclusion patterns: case-insensitive substring of path+query, or `re:<regex>`. */
export function isExcluded(url: string, patterns: string[]): boolean {
  const target = pathOf(url).toLowerCase();
  return patterns.some((p) => {
    if (p.startsWith('re:')) {
      try {
        return new RegExp(p.slice(3), 'i').test(pathOf(url));
      } catch {
        return false;
      }
    }
    return target.includes(p.toLowerCase());
  });
}
