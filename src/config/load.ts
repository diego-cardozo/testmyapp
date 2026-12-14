import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import dotenv from 'dotenv';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import { TestMyAppError } from '../core/errors.js';
import { configSchema, type Config, type ResolvedConfig } from './schema.js';

export const DEFAULT_CONFIG_FILE = 'testmyapp.config.yaml';

/**
 * Replaces ${VAR} and ${VAR:-default} inside every string of a parsed YAML tree.
 * A missing variable without a default is an error: failing early beats a confusing login failure.
 */
export function interpolateEnv(value: unknown, env: NodeJS.ProcessEnv = process.env): unknown {
  if (typeof value === 'string') {
    return value.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}/g, (_m, name: string, fallback?: string) => {
      const v = env[name];
      if (v !== undefined && v !== '') return v;
      if (fallback !== undefined) return fallback;
      throw new TestMyAppError(
        `Environment variable ${name} is referenced in the config but not set.`,
        `Add it to .env or your shell, or give it a default: \${${name}:-default}`,
      );
    });
  }
  if (Array.isArray(value)) return value.map((v) => interpolateEnv(v, env));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, interpolateEnv(v, env)]));
  }
  return value;
}

export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Validates a raw (already interpolated) object and fills in derived fields. */
export function resolveConfig(raw: unknown, configDir: string): ResolvedConfig {
  const parsed = configSchema.safeParse(raw);
  if (!parsed.success) {
    throw new TestMyAppError(
      `Invalid configuration:\n${z.prettifyError(parsed.error)}`,
      'Compare your file with testmyapp.config.example.yaml',
    );
  }
  const config: Config = parsed.data;
  const host = new URL(config.app.baseUrl).hostname.replace(/^www\./, '');
  const name = config.app.name ?? (slugify(host) || 'app');
  const outputDir = resolve(configDir, config.output.dir ?? `generated/${name}`);
  return { ...config, name, outputDir, configDir };
}

export function loadConfig(configPath: string = DEFAULT_CONFIG_FILE): ResolvedConfig {
  const file = resolve(process.cwd(), configPath);
  if (!existsSync(file)) {
    throw new TestMyAppError(
      `Config file not found: ${file}`,
      `Run "testmyapp init" to create ${DEFAULT_CONFIG_FILE} from the example.`,
    );
  }
  const configDir = dirname(file);
  // .env next to the config wins over the one in the current directory.
  dotenv.config({ path: resolve(configDir, '.env'), quiet: true });
  dotenv.config({ quiet: true });

  let raw: unknown;
  try {
    raw = parseYaml(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new TestMyAppError(`Could not parse ${file} as YAML: ${(e as Error).message}`);
  }
  return resolveConfig(interpolateEnv(raw), configDir);
}
