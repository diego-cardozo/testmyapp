import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ResolvedConfig } from '../config/schema.js';
import { TestMyAppError } from '../core/errors.js';
import type { Logger } from '../core/logger.js';

export interface RunStats {
  expected: number;
  unexpected: number;
  flaky: number;
  skipped: number;
}

/** One line of history. A future dashboard (phase 3) only needs to read these files. */
export interface RunRecord {
  id: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  exitCode: number;
  passed: boolean;
  stats: RunStats | null;
  /** Relative to the suite folder. */
  report: string;
}

export interface RunOptions {
  headed?: boolean;
  grep?: string;
  /** Run `npm install` in the suite folder when node_modules is missing (default true). */
  install?: boolean;
}

function sh(command: string, cwd: string, env: NodeJS.ProcessEnv = process.env): Promise<number> {
  // shell:true so "npm"/"npx" resolve to npm.cmd / npx.cmd on Windows.
  return new Promise((resolve, reject) => {
    const child = spawn(command, { cwd, env, shell: true, stdio: 'inherit' });
    child.on('error', reject);
    child.on('close', (code) => resolve(code ?? 1));
  });
}

function readStats(dir: string): RunStats | null {
  const file = join(dir, 'test-results', 'results.json');
  if (!existsSync(file)) return null;
  try {
    const json = JSON.parse(readFileSync(file, 'utf8')) as { stats?: Partial<RunStats> };
    const s = json.stats ?? {};
    return { expected: s.expected ?? 0, unexpected: s.unexpected ?? 0, flaky: s.flaky ?? 0, skipped: s.skipped ?? 0 };
  } catch {
    return null;
  }
}

export async function runSuite(cfg: ResolvedConfig, opts: RunOptions, log: Logger): Promise<RunRecord> {
  const dir = cfg.outputDir;
  if (!existsSync(join(dir, 'playwright.config.ts'))) {
    throw new TestMyAppError(`No generated suite found in ${dir}.`, 'Run "testmyapp generate" first.');
  }

  if (opts.install !== false && !existsSync(join(dir, 'node_modules'))) {
    log.step('Installing the suite dependencies (first run only)');
    const code = await sh('npm install --no-audit --no-fund', dir);
    if (code !== 0) throw new TestMyAppError('npm install failed in the generated suite.');
  }

  const env: NodeJS.ProcessEnv = { ...process.env, BASE_URL: cfg.app.baseUrl };
  if (cfg.app.auth.type === 'form') {
    env.APP_USERNAME ??= cfg.app.auth.username;
    env.APP_PASSWORD ??= cfg.app.auth.password;
  }
  if (cfg.browser.executablePath) env.BROWSER_PATH ??= cfg.browser.executablePath;

  const args = ['npx', 'playwright', 'test'];
  if (opts.headed) args.push('--headed');
  if (opts.grep) args.push('--grep', JSON.stringify(opts.grep));

  log.step(`Running ${args.slice(1).join(' ')}  (in ${dir})`);
  const started = new Date();
  const exitCode = await sh(args.join(' '), dir, env);
  const finished = new Date();

  const record: RunRecord = {
    id: started.toISOString().replace(/[:.]/g, '-'),
    startedAt: started.toISOString(),
    finishedAt: finished.toISOString(),
    durationMs: finished.getTime() - started.getTime(),
    exitCode,
    passed: exitCode === 0,
    stats: readStats(dir),
    report: 'playwright-report/index.html',
  };
  const runsDir = join(dir, '.testmyapp', 'runs');
  mkdirSync(runsDir, { recursive: true });
  writeFileSync(join(runsDir, `${record.id}.json`), JSON.stringify(record, null, 2) + '\n', 'utf8');
  return record;
}
