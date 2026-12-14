import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright';
import { slugify } from '../config/load.js';
import type { ResolvedConfig } from '../config/schema.js';
import { parseAriaSnapshot } from './aria.js';
import { domExtractionScript, type DomExtraction } from './dom-script.js';
import { buildElements } from './elements.js';
import type { PageInfo } from './types.js';
import { isSameOrigin, normalizeUrl, pathOf, routePattern } from './url.js';

export const DATA_DIR = '.testmyapp';
const MAX_ARIA_CHARS = 30_000;

export interface CaptureOptions {
  cfg: ResolvedConfig;
  depth: number;
  access: PageInfo['access'];
  status: number | null;
  /** Sequence number, only used to give screenshots unique, ordered names. */
  index: number;
}

/** Reads everything the generator needs from the page the browser is currently on. */
export async function capturePage(page: Page, opts: CaptureOptions): Promise<PageInfo> {
  const { cfg } = opts;
  const url = normalizeUrl(page.url()) ?? page.url();

  const ariaSnapshot = await page.locator('body').ariaSnapshot();
  const dom = (await page.evaluate(domExtractionScript(cfg.app.testIdAttribute))) as DomExtraction;

  const links = new Set<string>();
  for (const href of dom.links) {
    const normalized = normalizeUrl(href, url);
    if (normalized && isSameOrigin(normalized, cfg.app.baseUrl)) links.add(normalized);
  }

  let screenshot: string | undefined;
  if (cfg.crawl.screenshots) {
    const dir = join(cfg.outputDir, DATA_DIR, 'screenshots');
    mkdirSync(dir, { recursive: true });
    const slug = slugify(pathOf(url)) || 'home';
    const file = `${String(opts.index).padStart(2, '0')}-${slug.slice(0, 60)}.png`;
    try {
      await page.screenshot({ path: join(dir, file), animations: 'disabled' });
      screenshot = `${DATA_DIR}/screenshots/${file}`;
    } catch {
      // A failed screenshot must never abort the crawl.
    }
  }

  return {
    url,
    path: pathOf(url),
    pattern: routePattern(url),
    title: dom.title,
    depth: opts.depth,
    status: opts.status,
    access: opts.access,
    links: [...links],
    elements: buildElements(parseAriaSnapshot(ariaSnapshot), dom.testIds),
    forms: dom.forms,
    canvasCount: dom.canvasCount,
    ariaSnapshot: ariaSnapshot.slice(0, MAX_ARIA_CHARS),
    screenshot,
  };
}
