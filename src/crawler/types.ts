export interface PageElement {
  /** ARIA role as Playwright's getByRole understands it: button, link, textbox, ... */
  role: string;
  /** Accessible name (empty for elements that only have a test id). */
  name: string;
  testId?: string;
  /** Heading level, for role === 'heading'. */
  level?: number;
  /** How many elements on the page share the same role + name (or test id). */
  count: number;
}

export interface FormInfo {
  action: string;
  method: string;
  fields: { tag: string; type: string; name: string; id: string }[];
}

export interface PageInfo {
  url: string;
  /** pathname + search of the final URL (after redirects). */
  path: string;
  /** Route pattern, e.g. /product/:id — used to dedupe dynamic pages. */
  pattern: string;
  title: string;
  depth: number;
  status: number | null;
  /** 'public' pages are tested without a session; 'authenticated' ones with the saved storageState. */
  access: 'public' | 'authenticated';
  /** Internal links found on the page (normalized, same origin). */
  links: string[];
  elements: PageElement[];
  forms: FormInfo[];
  canvasCount: number;
  /** Playwright's own accessibility snapshot of <body> (YAML). Feeds the LLM in phase 2. */
  ariaSnapshot: string;
  /** Screenshot path relative to the suite folder. */
  screenshot?: string;
}

export interface SkippedUrl {
  url: string;
  reason: string;
}

export interface AuthInfo {
  type: 'form';
  loginPath: string;
  usernameSelector: string;
  passwordSelector: string;
  /** null → the form was submitted by pressing Enter. */
  submitSelector: string | null;
}

export interface SiteMap {
  schemaVersion: 1;
  baseUrl: string;
  generatedAt: string;
  options: { maxDepth: number; maxPages: number; maxPerPattern: number };
  auth: AuthInfo | null;
  pages: PageInfo[];
  skipped: SkippedUrl[];
}
