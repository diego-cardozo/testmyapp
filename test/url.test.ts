import { describe, expect, it } from 'vitest';
import { isExcluded, isSameOrigin, looksLikeFile, normalizeUrl, pathOf, routePattern } from '../src/crawler/url.js';

describe('normalizeUrl', () => {
  it('resolves relative links and drops the hash', () => {
    expect(normalizeUrl('/cart#top', 'https://shop.test/products/')).toBe('https://shop.test/cart');
  });
  it('removes tracking params, sorts the rest and trims a trailing slash', () => {
    expect(normalizeUrl('https://shop.test/a/?b=2&utm_source=x&a=1')).toBe('https://shop.test/a?a=1&b=2');
  });
  it('keeps the root slash', () => {
    expect(normalizeUrl('https://shop.test')).toBe('https://shop.test/');
  });
  it('rejects non-http(s) schemes and garbage', () => {
    expect(normalizeUrl('mailto:a@b.c')).toBeNull();
    expect(normalizeUrl('javascript:void(0)')).toBeNull();
    expect(normalizeUrl('http://')).toBeNull();
  });
});

describe('routePattern', () => {
  it('collapses numeric and uuid ids', () => {
    expect(routePattern('https://a.test/product/42')).toBe('/product/:id');
    expect(routePattern('https://a.test/u/3f2b8c1e-1111-4222-8333-444455556666/edit')).toBe('/u/:id/edit');
  });
  it('keeps slugs and records query keys instead of values', () => {
    expect(routePattern('https://a.test/blog/hello-world')).toBe('/blog/hello-world');
    expect(routePattern('https://a.test/item.html?id=4&ref=x')).toBe('/item.html?id=*&ref=*');
  });
});

describe('isExcluded', () => {
  it('matches case-insensitive substrings of path+query', () => {
    expect(isExcluded('https://a.test/Account/LogOut', ['logout'])).toBe(true);
    expect(isExcluded('https://a.test/x?action=delete', ['delete'])).toBe(true);
    expect(isExcluded('https://a.test/products', ['logout', 'delete'])).toBe(false);
  });
  it('supports re: patterns and ignores invalid ones', () => {
    expect(isExcluded('https://a.test/admin/users', ['re:^/admin'])).toBe(true);
    expect(isExcluded('https://a.test/users', ['re:^/admin'])).toBe(false);
    expect(isExcluded('https://a.test/users', ['re:(['])).toBe(false);
  });
});

describe('misc helpers', () => {
  it('detects files by extension', () => {
    expect(looksLikeFile('https://a.test/files/report.PDF')).toBe(true);
    expect(looksLikeFile('https://a.test/inventory.html')).toBe(false);
  });
  it('compares origins and extracts paths', () => {
    expect(isSameOrigin('https://a.test/x', 'https://a.test/y')).toBe(true);
    expect(isSameOrigin('https://a.test/x', 'http://a.test/x')).toBe(false);
    expect(pathOf('https://a.test/x?y=1')).toBe('/x?y=1');
  });
});
