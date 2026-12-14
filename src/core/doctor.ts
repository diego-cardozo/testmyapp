import { z } from 'zod';
import { loadConfig } from '../config/load.js';
import type { ResolvedConfig } from '../config/schema.js';
import { createProvider } from '../llm/index.js';
import { launchBrowser } from './browser.js';
import { TestMyAppError } from './errors.js';
import { color, type Logger } from './logger.js';

interface Check {
  label: string;
  run: () => Promise<string | void>;
}

/** Environment self-check: the first thing to run when "it does not work on my machine". */
export async function doctor(configPath: string | undefined, log: Logger): Promise<boolean> {
  let cfg: ResolvedConfig | undefined;

  const checks: Check[] = [
    {
      label: 'Node.js >= 20',
      run: async () => {
        const major = Number(process.versions.node.split('.')[0]);
        if (major < 20) throw new Error(`found ${process.versions.node}`);
        return process.versions.node;
      },
    },
    {
      label: 'Config file',
      run: async () => {
        cfg = loadConfig(configPath);
        return `${cfg.app.baseUrl}  →  ${cfg.outputDir}`;
      },
    },
    {
      label: 'Browser',
      run: async () => {
        if (!cfg) throw new Error('skipped: no valid config');
        const browser = await launchBrowser(cfg);
        const version = browser.version();
        await browser.close();
        return `Chromium ${version}`;
      },
    },
    {
      label: 'Target reachable',
      run: async () => {
        if (!cfg) throw new Error('skipped: no valid config');
        const res = await fetch(cfg.app.baseUrl, { redirect: 'follow', signal: AbortSignal.timeout(10_000) });
        return `HTTP ${res.status}`;
      },
    },
  ];

  checks.push({
    label: 'LLM provider',
    run: async () => {
      if (!cfg) throw new Error('skipped: no valid config');
      if (cfg.llm.provider === 'none') return 'none (deterministic mode — fine for phase 1)';
      const provider = createProvider(cfg);
      const answer = await provider.generateJson({
        system: 'You are a connectivity check.',
        prompt: 'Return ok=true.',
        schemaName: 'report_status',
        schema: z.object({ ok: z.boolean() }),
        maxTokens: 64,
      });
      if (!answer.ok) throw new Error('unexpected answer');
      return provider.id;
    },
  });

  let allGood = true;
  for (const check of checks) {
    try {
      const detail = await check.run();
      log.info(`${color.green('✔')} ${check.label}${detail ? color.dim('  ' + detail) : ''}`);
    } catch (e) {
      allGood = false;
      const err = e as Error;
      log.info(`${color.red('✖')} ${check.label}  ${err.message.split('\n')[0]}`);
      if (err instanceof TestMyAppError && err.hint) log.info(color.dim(`    ${err.hint}`));
    }
  }
  return allGood;
}
