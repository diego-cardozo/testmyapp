#!/usr/bin/env node
import { copyFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import { DEFAULT_CONFIG_FILE, loadConfig } from './config/load.js';
import { doctor } from './core/doctor.js';
import { TestMyAppError } from './core/errors.js';
import { color, createLogger } from './core/logger.js';
import { generate } from './core/pipeline.js';
import { runSuite } from './runner/run.js';

const require = createRequire(import.meta.url);
const pkg = require('../package.json') as { version: string };
const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const log = createLogger();
const program = new Command();

program
  .name('testmyapp')
  .description('Point it at a URL, get a Playwright + TypeScript suite (Page Objects + smoke tests).')
  .version(pkg.version)
  .addHelpText('after', '\nBy Diego Cardozo');

const configOption = ['-c, --config <path>', 'path to the config file', DEFAULT_CONFIG_FILE] as const;

program
  .command('init')
  .description(`create ${DEFAULT_CONFIG_FILE} (and .env) from the bundled example`)
  .option('-f, --force', 'overwrite an existing config')
  .action((opts: { force?: boolean }) => {
    const target = resolve(process.cwd(), DEFAULT_CONFIG_FILE);
    if (existsSync(target) && !opts.force) {
      throw new TestMyAppError(`${DEFAULT_CONFIG_FILE} already exists.`, 'Use --force to overwrite it.');
    }
    copyFileSync(join(packageRoot, 'testmyapp.config.example.yaml'), target);
    log.success(`Created ${DEFAULT_CONFIG_FILE}`);
    const env = resolve(process.cwd(), '.env');
    if (!existsSync(env) && existsSync(join(packageRoot, '.env.example'))) {
      copyFileSync(join(packageRoot, '.env.example'), env);
      log.success('Created .env (git-ignored)');
    }
    log.info(`\nNext: edit ${DEFAULT_CONFIG_FILE}, then run  ${color.bold('npm run generate')}`);
  });

program
  .command('doctor')
  .description('check Node, config, browser, target URL and LLM connectivity')
  .option(...configOption)
  .action(async (opts: { config: string }) => {
    const ok = await doctor(opts.config, log);
    if (!ok) process.exitCode = 1;
  });

program
  .command('generate')
  .description('crawl the app and generate the Playwright project')
  .option(...configOption)
  .action(async (opts: { config: string }) => {
    const cfg = loadConfig(opts.config);
    const { siteMap, suite, siteMapPath } = await generate(cfg, log);
    log.success(
      `${siteMap.pages.length} pages crawled, ${suite.pomCount} Page Objects, ${suite.elementCount} locators, ` +
        `${siteMap.skipped.length} URLs skipped`,
    );
    log.info(color.dim(`  site map: ${siteMapPath}`));
    log.info(`\nNext: ${color.bold('npm run run:suite')}   (installs the suite deps on first run, then executes the tests)`);
  });

program
  .command('run')
  .description('execute the generated suite (installs its dependencies on first run)')
  .option(...configOption)
  .option('--headed', 'show the browser')
  .option('-g, --grep <pattern>', 'only run tests whose title matches')
  .option('--no-install', 'never run npm install in the suite folder')
  .action(async (opts: { config: string; headed?: boolean; grep?: string; install?: boolean }) => {
    const cfg = loadConfig(opts.config);
    const record = await runSuite(cfg, { headed: opts.headed, grep: opts.grep, install: opts.install }, log);
    const s = record.stats;
    const summary = s ? `${s.expected} passed, ${s.unexpected} failed, ${s.flaky} flaky, ${s.skipped} skipped` : `exit code ${record.exitCode}`;
    (record.passed ? log.success : log.error)(`${record.passed ? 'Suite passed' : 'Suite failed'} — ${summary} (${(record.durationMs / 1000).toFixed(1)}s)`);
    log.info(color.dim(`  report: ${join(cfg.outputDir, record.report)}`));
    if (!record.passed) process.exitCode = record.exitCode || 1;
  });

program.parseAsync().catch((e: unknown) => {
  if (e instanceof TestMyAppError) {
    log.error(e.message);
    if (e.hint) log.info(color.dim(`  ${e.hint}`));
  } else {
    log.error((e as Error).message ?? String(e));
    if (process.env.DEBUG) console.error(e);
  }
  process.exitCode = 1;
});
