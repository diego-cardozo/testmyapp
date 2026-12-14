import { describe, expect, it } from 'vitest';
import { parseAriaSnapshot } from '../src/crawler/aria.js';
import { buildElements, roleFromTag } from '../src/crawler/elements.js';

// Output captured from Playwright's locator.ariaSnapshot() (shape matters, not the page).
const SNAPSHOT = `- banner:
  - link "Swag \\"Labs\\"":
    - /url: /
  - navigation:
    - link "Home"
- main:
  - heading "Sign in" [level=1]
  - heading "Details" [level=2]
  - text: Welcome back
  - textbox "Username"
  - textbox "Password"
  - checkbox "Remember me" [checked]
  - button "Add to cart"
  - button "Add to cart"
  - button
  - paragraph: Some text`;

describe('parseAriaSnapshot', () => {
  const nodes = parseAriaSnapshot(SNAPSHOT);

  it('extracts role, name and attributes', () => {
    expect(nodes).toContainEqual({ role: 'heading', name: 'Sign in', attrs: { level: '1' } });
    expect(nodes).toContainEqual({ role: 'checkbox', name: 'Remember me', attrs: { checked: true } });
  });
  it('unescapes quotes inside names', () => {
    expect(nodes.find((n) => n.role === 'link')?.name).toBe('Swag "Labs"');
  });
  it('ignores /url lines and keeps unnamed nodes with an empty name', () => {
    expect(nodes.some((n) => n.role.startsWith('/'))).toBe(false);
    expect(nodes.filter((n) => n.role === 'button').map((n) => n.name)).toEqual(['Add to cart', 'Add to cart', '']);
  });
});

describe('buildElements', () => {
  const aria = parseAriaSnapshot(SNAPSHOT);

  it('keeps interactive roles and the h1 only, and counts duplicates', () => {
    const els = buildElements(aria, []);
    expect(els.map((e) => `${e.role}:${e.name}`)).toEqual([
      'link:Swag "Labs"',
      'link:Home',
      'heading:Sign in',
      'textbox:Username',
      'textbox:Password',
      'checkbox:Remember me',
      'button:Add to cart',
    ]);
    expect(els.find((e) => e.name === 'Add to cart')?.count).toBe(2);
    expect(els.find((e) => e.role === 'heading')?.level).toBe(1);
  });

  it('upgrades a matching element with its test id and appends unmatched test ids', () => {
    const els = buildElements(aria, [
      { id: 'username', tag: 'input', type: 'text', role: '', text: 'Username' },
      { id: 'mystery-button', tag: 'button', type: '', role: '', text: '' },
      { id: 'row-action', tag: 'button', type: '', role: '', text: 'Edit' },
      { id: 'row-action', tag: 'button', type: '', role: '', text: 'Edit' },
    ]);
    expect(els.find((e) => e.name === 'Username')?.testId).toBe('username');
    expect(els.filter((e) => e.testId === 'mystery-button')).toHaveLength(1);
    // duplicated test ids are not merged into a unique element: they keep a count for .first()
    expect(els.find((e) => e.testId === 'row-action')?.count).toBe(2);
  });
});

describe('roleFromTag', () => {
  it('maps tags and input types', () => {
    expect(roleFromTag('a', '', '')).toBe('link');
    expect(roleFromTag('input', 'submit', '')).toBe('button');
    expect(roleFromTag('input', 'email', '')).toBe('textbox');
    expect(roleFromTag('select', '', '')).toBe('combobox');
    expect(roleFromTag('div', '', '')).toBeNull();
    expect(roleFromTag('div', '', 'button')).toBe('button');
  });
});
