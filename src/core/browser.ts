import { chromium, type Browser } from 'playwright';
import type { ResolvedConfig } from '../config/schema.js';
import { TestMyAppError } from './errors.js';

export async function launchBrowser(cfg: ResolvedConfig): Promise<Browser> {
  const { headless, channel, executablePath, args } = cfg.browser;
  try {
    return await chromium.launch({
      headless,
      channel: channel || undefined,
      executablePath: executablePath || undefined,
      args,
    });
  } catch (e) {
    const message = (e as Error).message;
    if (/Executable doesn't exist|browserType\.launch: Failed to launch|executable/i.test(message)) {
      throw new TestMyAppError(
        'Could not start the browser.',
        'Run "npx playwright install chromium", or set browser.channel ("chrome" / "msedge") ' +
          'to use a browser that is already installed.',
      );
    }
    throw e;
  }
}
