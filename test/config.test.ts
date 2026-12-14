import { describe, expect, it } from 'vitest';
import { interpolateEnv, resolveConfig, slugify } from '../src/config/load.js';
import { TestMyAppError } from '../src/core/errors.js';

describe('interpolateEnv', () => {
  const env = { USER_X: 'ana', EMPTY: '' } as NodeJS.ProcessEnv;

  it('replaces ${VAR} anywhere in the tree', () => {
    expect(interpolateEnv({ a: { b: ['hi ${USER_X}'] } }, env)).toEqual({ a: { b: ['hi ana'] } });
  });
  it('uses the default after :- when the variable is missing or empty', () => {
    expect(interpolateEnv('${NOPE:-fallback}', env)).toBe('fallback');
    expect(interpolateEnv('${EMPTY:-fallback}', env)).toBe('fallback');
    expect(interpolateEnv('${NOPE:-}', env)).toBe('');
  });
  it('fails loudly (with a hint) when a variable has no value and no default', () => {
    expect(() => interpolateEnv('${NOPE}', env)).toThrow(TestMyAppError);
    expect(() => interpolateEnv('${NOPE}', env)).toThrow(/NOPE/);
  });
  it('leaves non-strings alone', () => {
    expect(interpolateEnv({ n: 3, t: true, z: null }, env)).toEqual({ n: 3, t: true, z: null });
  });
});

describe('resolveConfig', () => {
  const minimal = { app: { baseUrl: 'https://www.example-shop.com' } };

  it('fills in defaults and derives name + output dir', () => {
    const cfg = resolveConfig(minimal, '/work');
    expect(cfg.name).toBe('example-shop-com');
    expect(cfg.outputDir.replace(/\\/g, '/')).toMatch(/\/work\/generated\/example-shop-com$/);
    expect(cfg.app.auth).toEqual({ type: 'none' });
    expect(cfg.crawl.maxDepth).toBe(2);
    expect(cfg.crawl.exclude).toContain('logout');
    expect(cfg.llm.provider).toBe('none');
    expect(cfg.browser.headless).toBe(true);
  });
  it('honours explicit name and output dir', () => {
    const cfg = resolveConfig({ app: { ...minimal.app, name: 'shop' }, output: { dir: 'out/x' } }, '/work');
    expect(cfg.name).toBe('shop');
    expect(cfg.outputDir.replace(/\\/g, '/')).toMatch(/\/work\/out\/x$/);
  });
  it('requires credentials for form auth', () => {
    expect(() => resolveConfig({ app: { ...minimal.app, auth: { type: 'form' } } }, '/w')).toThrow(/username/);
  });
  it('rejects an invalid URL with a readable message', () => {
    expect(() => resolveConfig({ app: { baseUrl: 'not a url' } }, '/w')).toThrow(/Invalid configuration/);
  });
  it('rejects out-of-range crawl limits', () => {
    expect(() => resolveConfig({ ...minimal, crawl: { maxDepth: 99 } }, '/w')).toThrow(TestMyAppError);
  });
});

describe('slugify', () => {
  it('lowercases, strips accents and collapses separators', () => {
    expect(slugify('Mi Aplicación—Nueva!')).toBe('mi-aplicacion-nueva');
  });
});
