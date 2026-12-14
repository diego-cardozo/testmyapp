import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveConfig } from '../../src/config/load.js';
import { generate } from '../../src/core/pipeline.js';
import { silentLogger } from '../../src/core/logger.js';
// @ts-expect-error plain ESM file without type declarations
import { startServer } from '../../examples/demo-site/server.mjs';

const PORT = 4199;
let server: Server;
let outDir: string;

beforeAll(async () => {
  server = (await startServer(PORT)) as Server;
  outDir = mkdtempSync(join(tmpdir(), 'testmyapp-e2e-'));
});
afterAll(() => {
  server?.close();
  rmSync(outDir, { recursive: true, force: true });
});

describe('generate against the demo site', () => {
  it('logs in, crawls, and writes a Playwright project', async () => {
    const cfg = resolveConfig(
      {
        app: {
          baseUrl: `http://localhost:${PORT}`,
          auth: { type: 'form', loginUrl: '/login', username: 'demo', password: 'demo-pass' },
        },
        crawl: { maxDepth: 3, maxPages: 20 },
        browser: {
          executablePath: process.env.TESTMYAPP_BROWSER_PATH || undefined,
          args: (process.env.TESTMYAPP_BROWSER_ARGS ?? '').split(' ').filter(Boolean),
        },
        output: { dir: outDir },
      },
      outDir,
    );

    const { siteMap, suite } = await generate(cfg, silentLogger);

    const paths = siteMap.pages.map((p) => p.path);
    expect(paths).toEqual(expect.arrayContaining(['/login', '/dashboard', '/products', '/profile', '/about']));
    expect(siteMap.pages.find((p) => p.path === '/login')?.access).toBe('public');
    expect(siteMap.pages.find((p) => p.path === '/products')?.access).toBe('authenticated');
    expect(siteMap.pages.find((p) => p.path === '/chart')?.canvasCount).toBe(1);

    const reasons = siteMap.skipped.map((s) => s.reason);
    expect(reasons).toContain('excluded'); // /logout
    expect(reasons).toContain('file'); // report.pdf
    expect(reasons).toContain('HTTP 404');
    expect(reasons.some((r) => r.startsWith('pattern limit'))).toBe(true); // /products/3, /products/4

    expect(siteMap.auth).toMatchObject({ usernameSelector: '#user', passwordSelector: '#pass', submitSelector: 'button[type="submit"]' });
    expect(suite.pomCount).toBeGreaterThanOrEqual(6);
    for (const f of ['playwright.config.ts', 'tests/auth.setup.ts', 'tests/smoke.auth.spec.ts', 'pages/login.page.ts', '.testmyapp/site-map.json']) {
      expect(existsSync(join(outDir, f)), f).toBe(true);
    }
    expect(readFileSync(join(outDir, 'pages/products.page.ts'), 'utf8')).toContain(`getByTestId('product-search')`);
  });
});
