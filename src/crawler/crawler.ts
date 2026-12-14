import type { BrowserContext } from 'playwright';
import type { ResolvedConfig } from '../config/schema.js';
import type { Logger } from '../core/logger.js';
import { capturePage } from './capture.js';
import type { PageInfo, SkippedUrl } from './types.js';
import { isExcluded, isSameOrigin, looksLikeFile, normalizeUrl, pathOf, routePattern } from './url.js';

export interface CrawlInput {
  cfg: ResolvedConfig;
  context: BrowserContext;
  log: Logger;
  /** URLs to start from (depth 0). */
  seeds: string[];
  /** URLs that must not be visited again (e.g. the login page, already captured). */
  alreadyVisited?: string[];
  /** First screenshot index to use. */
  startIndex?: number;
  access: PageInfo['access'];
}

export interface CrawlResult {
  pages: PageInfo[];
  skipped: SkippedUrl[];
}

/**
 * Deterministic breadth-first crawl. It only *navigates* to links (never clicks), stays on the
 * same origin, normalizes + dedupes URLs, caps depth, total pages and pages per route pattern.
 * No LLM is involved: this part must be cheap, repeatable and safe.
 */
export async function crawl(input: CrawlInput): Promise<CrawlResult> {
  const { cfg, context, log } = input;
  const { maxDepth, maxPages, maxPerPattern, exclude, navigationTimeoutMs, delayMs } = cfg.crawl;

  const pages: PageInfo[] = [];
  const skipped: SkippedUrl[] = [];
  const seen = new Set<string>(input.alreadyVisited ?? []);
  const patternCounts = new Map<string, number>();
  const queue: { url: string; depth: number }[] = [];

  const skip = (url: string, reason: string) => skipped.push({ url, reason });

  const enqueue = (rawUrl: string, depth: number, base?: string) => {
    const url = normalizeUrl(rawUrl, base);
    if (!url || seen.has(url)) return;
    if (!isSameOrigin(url, cfg.app.baseUrl)) return; // external links are ignored silently
    if (looksLikeFile(url)) {
      seen.add(url);
      return skip(url, 'file');
    }
    if (isExcluded(url, exclude)) {
      seen.add(url);
      return skip(url, 'excluded');
    }
    seen.add(url);
    queue.push({ url, depth });
  };

  for (const seed of input.seeds) enqueue(seed, 0, cfg.app.baseUrl);

  const page = await context.newPage();
  page.setDefaultNavigationTimeout(navigationTimeoutMs);
  let index = input.startIndex ?? 1;

  try {
    while (queue.length > 0 && pages.length < maxPages) {
      const item = queue.shift()!;
      const pattern = routePattern(item.url);
      if ((patternCounts.get(pattern) ?? 0) >= maxPerPattern) {
        skip(item.url, `pattern limit (${pattern})`);
        continue;
      }

      try {
        const response = await page.goto(item.url, { waitUntil: 'domcontentloaded' });
        await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => undefined);

        const status = response?.status() ?? null;
        if (status !== null && status >= 400) {
          skip(item.url, `HTTP ${status}`);
          continue;
        }
        const contentType = (await response?.headerValue('content-type')) ?? 'text/html';
        if (!/html/i.test(contentType)) {
          skip(item.url, `not HTML (${contentType.split(';')[0]})`);
          continue;
        }

        const finalUrl = normalizeUrl(page.url()) ?? item.url;
        if (finalUrl !== item.url) {
          if (!isSameOrigin(finalUrl, cfg.app.baseUrl)) {
            skip(item.url, 'redirects to another origin');
            continue;
          }
          if (seen.has(finalUrl)) {
            skip(item.url, `redirects to already seen ${pathOf(finalUrl)}`);
            continue;
          }
          if (isExcluded(finalUrl, exclude)) {
            skip(item.url, 'redirects to an excluded URL');
            continue;
          }
          seen.add(finalUrl);
        }

        patternCounts.set(pattern, (patternCounts.get(pattern) ?? 0) + 1);
        const info = await capturePage(page, {
          cfg,
          depth: item.depth,
          access: input.access,
          status,
          index: index++,
        });
        pages.push(info);
        log.info(`  [${pages.length}/${maxPages}] depth ${item.depth}  ${info.path}  (${info.elements.length} elements)`);

        if (item.depth < maxDepth) {
          for (const link of info.links) enqueue(link, item.depth + 1);
        }
      } catch (e) {
        skip(item.url, `error: ${(e as Error).message.split('\n')[0]}`);
      }

      if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    }
  } finally {
    await page.close();
  }

  for (const item of queue) skip(item.url, 'maxPages reached');
  return { pages, skipped };
}
