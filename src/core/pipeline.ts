import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loginWithForm } from '../auth/login.js';
import type { ResolvedConfig } from '../config/schema.js';
import { DATA_DIR, capturePage } from '../crawler/capture.js';
import { crawl } from '../crawler/crawler.js';
import type { PageInfo, SiteMap } from '../crawler/types.js';
import { normalizeUrl } from '../crawler/url.js';
import { scaffoldSuite, type SuiteSummary } from '../generator/suite.js';
import { launchBrowser } from './browser.js';
import { color, type Logger } from './logger.js';

export interface GenerateResult {
  siteMap: SiteMap;
  suite: SuiteSummary;
  siteMapPath: string;
}

/**
 * config → (login) → crawl → site-map.json → Page Objects + smoke tests.
 * Every stage hands over plain JSON, so later stages (LLM analysis, BDD, API tests)
 * can be added, re-run or cached independently.
 */
export async function generate(cfg: ResolvedConfig, log: Logger): Promise<GenerateResult> {
  mkdirSync(join(cfg.outputDir, DATA_DIR), { recursive: true });

  if (cfg.apis) log.warn('"apis" is parsed but not used yet (OpenAPI → API tests is planned for phase 3).');
  if (cfg.llm.provider !== 'none') log.warn('LLM stages are not wired into "generate" yet; the provider is only used by "doctor".');

  log.step(`Starting browser${cfg.browser.headless ? '' : ' (headed)'}`);
  const browser = await launchBrowser(cfg);

  let pages: PageInfo[] = [];
  let skipped: SiteMap['skipped'] = [];
  let authInfo: SiteMap['auth'] = null;

  try {
    const context = await browser.newContext({ viewport: cfg.browser.viewport });
    const seeds = [cfg.app.baseUrl];
    const alreadyVisited: string[] = [];
    let access: PageInfo['access'] = 'public';
    let index = 1;

    if (cfg.app.auth.type === 'form') {
      log.step(`Signing in at ${cfg.app.auth.loginUrl}`);
      let loginPage: PageInfo | undefined;
      const login = await loginWithForm({
        context,
        auth: cfg.app.auth,
        baseUrl: cfg.app.baseUrl,
        storageStatePath: join(cfg.outputDir, '.auth', 'state.json'),
        timeoutMs: cfg.crawl.navigationTimeoutMs,
        // The login page can only be seen while signed out, so capture it before typing credentials.
        onLoginPage: async (page) => {
          loginPage = await capturePage(page, { cfg, depth: 0, access: 'public', status: 200, index: index++ });
        },
      });
      authInfo = login.info;
      access = 'authenticated';
      if (loginPage) pages.push(loginPage);
      alreadyVisited.push(login.loginUrl);
      seeds.push(login.landingUrl);
      log.success('Signed in (session saved to .auth/state.json)');
    }

    log.step(`Crawling ${cfg.app.baseUrl}  (maxDepth ${cfg.crawl.maxDepth}, maxPages ${cfg.crawl.maxPages})`);
    const crawled = await crawl({ cfg, context, log, seeds, alreadyVisited, startIndex: index, access });
    pages = pages.concat(crawled.pages);
    skipped = crawled.skipped;
    await context.close();
  } finally {
    await browser.close();
  }

  if (pages.length === 0) {
    log.warn('The crawler did not capture any page. Check app.baseUrl and the "skipped" list in site-map.json.');
  }

  const siteMap: SiteMap = {
    schemaVersion: 1,
    baseUrl: normalizeUrl(cfg.app.baseUrl) ?? cfg.app.baseUrl,
    generatedAt: new Date().toISOString(),
    options: { maxDepth: cfg.crawl.maxDepth, maxPages: cfg.crawl.maxPages, maxPerPattern: cfg.crawl.maxPerPattern },
    auth: authInfo,
    pages,
    skipped,
  };
  const siteMapPath = join(cfg.outputDir, DATA_DIR, 'site-map.json');
  writeFileSync(siteMapPath, JSON.stringify(siteMap, null, 2) + '\n', 'utf8');

  log.step('Generating the Playwright project');
  const suite = scaffoldSuite(siteMap, cfg);

  const canvasPages = pages.filter((p) => p.canvasCount > 0);
  if (canvasPages.length > 0) {
    log.warn(
      `<canvas> found on ${canvasPages.map((p) => p.path).join(', ')} — its content is not in the DOM, so no locators were generated for it.`,
    );
  }

  for (const f of suite.files) {
    const tag =
      f.status === 'created' ? color.green('created  ') :
      f.status === 'updated' ? color.cyan('updated  ') :
      f.status === 'unchanged' ? color.dim('unchanged') :
      color.yellow('kept     ');
    log.info(`  ${tag} ${f.path}`);
  }
  return { siteMap, suite, siteMapPath };
}
