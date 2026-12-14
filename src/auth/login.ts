import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { BrowserContext, Locator, Page } from 'playwright';
import type { AuthFormConfig } from '../config/schema.js';
import { TestMyAppError } from '../core/errors.js';
import { elementSelector } from '../crawler/dom-script.js';
import type { AuthInfo } from '../crawler/types.js';
import { normalizeUrl, pathOf } from '../crawler/url.js';

const TEXT_INPUT =
  'input:not([type]), input[type="text"], input[type="email"], input[type="tel"], input[type="search"]';

export interface LoginOptions {
  context: BrowserContext;
  auth: AuthFormConfig;
  baseUrl: string;
  /** Where to save the session (Playwright storageState). */
  storageStatePath: string;
  timeoutMs: number;
  /** Called on the login page *before* credentials are typed, so the page can be captured for the POM. */
  onLoginPage?: (page: Page) => Promise<void>;
}

export interface LoginResult {
  info: AuthInfo;
  /** URL the app landed on after signing in. */
  landingUrl: string;
  loginUrl: string;
}

async function firstVisible(locator: Locator): Promise<Locator | null> {
  const count = await locator.count();
  for (let i = 0; i < count; i++) {
    const candidate = locator.nth(i);
    if (await candidate.isVisible()) return candidate;
  }
  return null;
}

async function selectorOf(locator: Locator): Promise<string> {
  return locator.evaluate(elementSelector);
}

/**
 * Signs in through the login form and stores the session. Fields are detected heuristically
 * (visible password input, first text input next to it, submit button of the same form) unless
 * explicit selectors are configured. The selectors that were used are returned so the generated
 * suite can repeat the exact same login.
 */
export async function loginWithForm(opts: LoginOptions): Promise<LoginResult> {
  const { context, auth, baseUrl, timeoutMs } = opts;
  const loginUrl = normalizeUrl(auth.loginUrl, baseUrl);
  if (!loginUrl) throw new TestMyAppError(`app.auth.loginUrl is not a valid URL: ${auth.loginUrl}`);

  const page = await context.newPage();
  page.setDefaultTimeout(timeoutMs);
  try {
    await page.goto(loginUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => undefined);
    await opts.onLoginPage?.(page);

    const password = auth.passwordSelector
      ? page.locator(auth.passwordSelector).first()
      : await firstVisible(page.locator('input[type="password"]'));
    if (!password || !(await password.isVisible())) {
      throw new TestMyAppError(
        `No password field found on ${loginUrl}.`,
        'Check app.auth.loginUrl, or set app.auth.passwordSelector (and usernameSelector).',
      );
    }

    const form = password.locator('xpath=ancestor::form[1]');
    const scope = (await form.count()) > 0 ? form : page.locator('body');
    const username = auth.usernameSelector
      ? page.locator(auth.usernameSelector).first()
      : await firstVisible(scope.locator(TEXT_INPUT));
    if (!username) {
      throw new TestMyAppError('No username field found next to the password field.', 'Set app.auth.usernameSelector.');
    }

    let submit: Locator | null = null;
    if (auth.submitSelector) {
      submit = page.locator(auth.submitSelector).first();
    } else {
      submit = await firstVisible(
        scope.locator('button[type="submit"], input[type="submit"], button:not([type]), input[type="button"]'),
      );
    }

    const info: AuthInfo = {
      type: 'form',
      loginPath: pathOf(loginUrl),
      usernameSelector: auth.usernameSelector ?? (await selectorOf(username)),
      passwordSelector: auth.passwordSelector ?? (await selectorOf(password)),
      submitSelector: submit ? (auth.submitSelector ?? (await selectorOf(submit))) : null,
    };

    await username.fill(auth.username);
    await password.fill(auth.password);
    if (submit) await submit.click();
    else await password.press('Enter');

    // Success = the password field went away or we left the login URL. Works for SPAs too.
    const deadline = Date.now() + Math.max(timeoutMs, 5000);
    let signedIn = false;
    while (Date.now() < deadline) {
      const left = normalizeUrl(page.url()) !== loginUrl;
      const gone = !(await password.isVisible().catch(() => false));
      if (left || gone) {
        signedIn = true;
        break;
      }
      await page.waitForTimeout(250);
    }
    if (!signedIn) {
      throw new TestMyAppError(
        'Login did not seem to work: still on the login page with the password field visible.',
        'Check the credentials in app.auth, or set explicit selectors.',
      );
    }
    await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => undefined);

    mkdirSync(dirname(opts.storageStatePath), { recursive: true });
    await context.storageState({ path: opts.storageStatePath });
    return { info, landingUrl: normalizeUrl(page.url()) ?? baseUrl, loginUrl };
  } finally {
    await page.close();
  }
}
