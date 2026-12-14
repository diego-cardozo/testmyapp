import type { ResolvedConfig } from '../config/schema.js';
import type { PageElement, PageInfo, SiteMap } from '../crawler/types.js';
import { writeManaged, type WriteStatus } from './files.js';
import { pageClassName, pageFileName, uniqueName } from './names.js';
import { GENERATED_HEADER, generateComponent, generatePom, type GeneratedPom } from './pom.js';
import {
  authSetup,
  envExample,
  gitignore,
  packageJson,
  playwrightConfig,
  smokeSpec,
  suiteReadme,
  tsconfigJson,
  type SmokePage,
} from './templates.js';

export interface WrittenFile {
  path: string;
  status: WriteStatus;
}

export interface SuiteSummary {
  files: WrittenFile[];
  pomCount: number;
  elementCount: number;
}

/** One Page Object per route pattern (/product/1 and /product/2 are the same class). */
function uniquePages(pages: PageInfo[]): PageInfo[] {
  const seen = new Set<string>();
  const out: PageInfo[] = [];
  for (const p of pages) {
    const key = `${p.access}|${p.pattern}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}


const elementKey = (e: PageElement) => `${e.role}|${e.name}|${e.testId ?? ''}`;

/**
 * Links that appear on most pages are the site navigation. Repeating them in every Page Object
 * is noise, so they move to one NavigationComponent. Needs at least 3 pages to be meaningful.
 */
export function findSharedLinks(pages: PageInfo[], ratio = 0.6): PageElement[] {
  if (pages.length < 3) return [];
  const seen = new Map<string, { element: PageElement; pages: number }>();
  for (const page of pages) {
    const keys = new Set<string>();
    for (const el of page.elements) {
      if (el.role !== 'link') continue;
      const key = elementKey(el);
      if (keys.has(key)) continue;
      keys.add(key);
      const entry = seen.get(key);
      if (entry) entry.pages += 1;
      else seen.set(key, { element: el, pages: 1 });
    }
  }
  const threshold = Math.ceil(pages.length * ratio);
  return [...seen.values()].filter((e) => e.pages >= threshold).map((e) => e.element);
}

/** Turns a site map into a standalone Playwright project inside cfg.outputDir. Pure file generation, no browser. */
export function scaffoldSuite(siteMap: SiteMap, cfg: ResolvedConfig): SuiteSummary {
  const root = cfg.outputDir;
  const files: WrittenFile[] = [];
  const write = (path: string, content: string, mode: 'generated' | 'once') =>
    files.push({ path, status: writeManaged(root, path, content, mode) });

  const unique = uniquePages(siteMap.pages);
  const shared = findSharedLinks(unique);
  const sharedKeys = new Set(shared.map(elementKey));
  const pomOptions = { maxElements: cfg.generate.maxElementsPerPage, maxLinks: cfg.generate.maxLinksPerPage };

  const usedClasses = new Set<string>(['NavigationComponent']);
  const poms: { pom: GeneratedPom; page: PageInfo; file: string }[] = [];
  for (const original of unique) {
    const page: PageInfo = { ...original, elements: original.elements.filter((e) => !sharedKeys.has(elementKey(e))) };
    const className = uniqueName(pageClassName(page.pattern), usedClasses);
    const pom = generatePom(page, className, pomOptions);
    poms.push({ pom, page, file: pageFileName(className) });
  }

  const smoke = (access: PageInfo['access']): SmokePage[] =>
    poms
      .filter((p) => p.page.access === access)
      .map((p) => ({
        className: p.pom.className,
        moduleName: p.file.replace(/\.ts$/, ''),
        path: p.page.path,
        pattern: p.page.pattern,
      }));
  const publicPages = smoke('public');
  const authPages = smoke('authenticated');

  write('package.json', packageJson(cfg), 'once');
  write('tsconfig.json', tsconfigJson(), 'once');
  write('.gitignore', gitignore(), 'once');
  write('.env.example', envExample(cfg), 'once');
  write('README.md', suiteReadme(cfg), 'once');
  write('playwright.config.ts', playwrightConfig(cfg, { hasPublic: publicPages.length > 0, hasAuthenticated: authPages.length > 0 }), 'generated');

  for (const { pom, file } of poms) write(`pages/${file}`, pom.code, 'generated');
  const barrelLines = poms.map((p) => `export * from './${p.file.replace(/\.ts$/, '')}';`);
  if (shared.length > 0) {
    const nav = generateComponent('NavigationComponent', shared, { maxElements: 20, maxLinks: 20 });
    write('pages/navigation.component.ts', nav.code, 'generated');
    barrelLines.push(`export * from './navigation.component';`);
  }
  const barrel = [GENERATED_HEADER, ...barrelLines, ''].join('\n');
  write('pages/index.ts', barrel, 'generated');

  if (siteMap.auth && authPages.length > 0) write('tests/auth.setup.ts', authSetup(siteMap.auth), 'generated');
  if (publicPages.length > 0) write('tests/smoke.public.spec.ts', smokeSpec(publicPages, 'public pages'), 'generated');
  if (authPages.length > 0) write('tests/smoke.auth.spec.ts', smokeSpec(authPages, 'signed-in pages'), 'generated');

  return {
    files,
    pomCount: poms.length,
    elementCount: poms.reduce((n, p) => n + p.pom.members.length, 0),
  };
}
