# testmyapp

*By Diego Cardozo*

Point it at a URL, get a **Playwright + TypeScript** test suite: Page Objects, smoke tests and a one-time login,
in a standalone project you own.

```
config (YAML) → login → crawler → site-map.json → Page Objects + smoke tests → run → report
```

- **Deterministic first.** The crawler and the locator generation use no LLM: cheap, repeatable, and the locators
  come from Playwright's own accessibility tree (`getByRole`, `getByTestId`), so they are never invented.
- **You own the output.** The generated folder is a normal Playwright project with its own `package.json`.
  Move it to another repo and testmyapp is no longer needed.
- **Safe to regenerate.** Generated files carry an `@generated` header. Edit one by hand, delete that line,
  and later runs leave it alone.
- **LLM-ready.** A provider interface (Anthropic implemented) is in place for the next phase: flows, Gherkin/BDD
  and self-healing. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start

Requires Node.js 20+.

```bash
git clone [https://github.com/diego-cardozo/testmyapp/](https://github.com/diego-cardozo/testmyapp) && cd testmyapp
npm install
npx playwright install chromium

npm run init          # creates testmyapp.config.yaml (+ .env) from the example
npm run doctor        # checks Node, config, browser, target URL
npm run generate      # login → crawl → writes ./generated/<name>/
npm run run:suite     # installs the suite's deps on first run, then executes the tests
```

The example config points at the public demo shop <https://www.saucedemo.com>, so you can try the tool without your own app.

No internet? Try the bundled demo site instead (two terminals):

```bash
npm run demo-site                                          # http://localhost:4173  (demo / demo-pass)
npx tsx src/cli.ts generate -c examples/demo-site.config.yaml
npx tsx src/cli.ts run      -c examples/demo-site.config.yaml
```

Behind a corporate proxy, or can't download Chromium? Set `browser.channel: msedge` (or `chrome`) in the config.

## What you get

```
generated/saucedemo/
├── package.json  tsconfig.json  playwright.config.ts  .env.example  README.md
├── pages/
│   ├── login.page.ts            one Page Object per route (/product/1 and /product/2 share one)
│   ├── inventory.page.ts
│   ├── navigation.component.ts  links that appear on most pages, extracted once
│   └── index.ts
├── tests/
│   ├── auth.setup.ts            signs in once, saves .auth/state.json
│   ├── smoke.public.spec.ts     pages reachable signed-out
│   └── smoke.auth.spec.ts       pages that need the session (reuse the saved login)
└── .testmyapp/
    ├── site-map.json            everything the crawler saw (pages, elements, links, skipped URLs)
    ├── screenshots/
    └── runs/                    one JSON per `run` (status, stats, duration) — feeds a future dashboard
```

A generated Page Object:

```ts
export class ProductsPage {
  static readonly path = '/products';
  readonly page: Page;
  readonly sortBySelect: Locator;
  readonly addToCartButton: Locator;
  constructor(page: Page) {
    this.page = page;
    this.sortBySelect = page.getByRole('combobox', { name: 'Sort by', exact: true });
    this.addToCartButton = page.getByRole('button', { name: 'Add to cart', exact: true }).first();
  }
  async goto() { await this.page.goto(ProductsPage.path); }
  async expectLoaded() { /* URL + title */ }
}
```

## Configuration

See [`testmyapp.config.example.yaml`](testmyapp.config.example.yaml). Use `${VAR}` / `${VAR:-default}` to read secrets from
`.env` or the environment; never commit real credentials.

| Key | Default | Notes |
|---|---|---|
| `app.baseUrl` | — | required |
| `app.auth` | `none` | `type: form` + `loginUrl`, `username`, `password`; selectors are auto-detected, override with `usernameSelector` / `passwordSelector` / `submitSelector` |
| `app.testIdAttribute` | `data-testid` | e.g. `data-test`, `data-qa` |
| `crawl.maxDepth` / `maxPages` | `2` / `25` | hard limits |
| `crawl.maxPerPattern` | `2` | `/product/1…900` counts as one pattern |
| `crawl.exclude` | logout, delete, payment… | substring, or `re:<regex>` |
| `browser.channel` / `executablePath` / `args` | — | use an installed browser |
| `llm.provider` | `none` | `none` or `anthropic` (reads `ANTHROPIC_API_KEY`) |
| `output.dir` | `./generated/<name>` | |

Reserved, parsed but not used yet: `apis` (OpenAPI → API tests).

## Commands

| Command | |
|---|---|
| `init` | create the config and `.env` from the example |
| `doctor` | check Node, config, browser, target URL and LLM connectivity |
| `generate` | login, crawl, write the Playwright project |
| `run [--headed] [-g <title>]` | execute the generated suite and record the run |

Watch the browser or step through actions:

```bash
npm run run:suite -- --headed               # open Chromium visibly while tests run
PWDEBUG=1 npm run run:suite                 # step-by-step in Playwright Inspector (PowerShell: $env:PWDEBUG="1"; npm run run:suite)
npm --prefix generated/<name> run test:ui   # interactive Playwright UI Mode
```

## Scope and limits (today)

- The crawler **follows links only**; it never clicks buttons or submits forms, so it cannot change data.
  Logout/delete-style URLs are still excluded by default because they can be plain GET links.
- Link-based crawling: client-side-only navigation (buttons that call `pushState`) and `#/hash` routes are not discovered yet.
- `<canvas>` content is not in the DOM: pages with a canvas are reported, no locators are generated for it.
- Form login only (no SSO/MFA). Bring a session via `storageState` in a later phase.
- Smoke tests check that each page loads, has the right URL/title and no uncaught JS errors. Business flows come with the LLM phase.

## Responsible use

Only crawl applications you own or are authorised to test. Prefer a staging environment and a dedicated test user.

## Development

```bash
npm test            # unit tests (vitest)
npm run typecheck
npm run build
npm run test:e2e    # drives a real browser against examples/demo-site
```

## Roadmap

1. ✅ Core: config, login, crawler, Page Objects, smoke tests, runner, run history
2. LLM: flow detection, Gherkin + `playwright-bdd`, run → heal → re-run, flaky quarantine
3. API tests from OpenAPI, REST API + dashboard (`serve`)
4. Context providers: Jira, Confluence, PDFs

## License

MIT © Diego Cardozo
