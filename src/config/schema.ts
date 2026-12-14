import { z } from 'zod';

/**
 * Substrings (case-insensitive) matched against path + query. Prefix with `re:` for a regex,
 * e.g. `re:^/admin/`. The crawler only follows links (GET) and never clicks buttons, but a
 * "logout" link is still a GET, so the defaults keep it from ending its own session.
 */
export const DEFAULT_EXCLUDES = [
  'logout',
  'log-out',
  'signout',
  'sign-out',
  'delete',
  'destroy',
  'unsubscribe',
  'payment',
];

const authNone = z.object({ type: z.literal('none') });

const authForm = z.object({
  type: z.literal('form'),
  /** Path or absolute URL of the login page. */
  loginUrl: z.string().default('/login'),
  username: z.string().min(1, 'app.auth.username is required'),
  password: z.string().min(1, 'app.auth.password is required'),
  /** CSS selectors. Leave empty to let testmyapp detect the fields. */
  usernameSelector: z.string().optional(),
  passwordSelector: z.string().optional(),
  submitSelector: z.string().optional(),
});

export const configSchema = z.object({
  app: z.object({
    /** Used for the default output folder. Defaults to the hostname. */
    name: z
      .string()
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/, 'use letters, digits, "-" or "_"')
      .optional(),
    baseUrl: z.url(),
    /** Attribute Playwright treats as a test id (getByTestId). e.g. data-testid, data-test, data-qa */
    testIdAttribute: z.string().default('data-testid'),
    auth: z.discriminatedUnion('type', [authNone, authForm]).default({ type: 'none' }),
  }),

  crawl: z
    .object({
      maxDepth: z.number().int().min(0).max(10).default(2),
      maxPages: z.number().int().min(1).max(500).default(25),
      /** Max pages visited per route pattern, so /product/1../product/900 does not eat the budget. */
      maxPerPattern: z.number().int().min(1).default(2),
      exclude: z.array(z.string()).default(DEFAULT_EXCLUDES),
      screenshots: z.boolean().default(true),
      navigationTimeoutMs: z.number().int().min(1000).default(20_000),
      delayMs: z.number().int().min(0).default(0),
    })
    .prefault({}),

  generate: z
    .object({
      /** Max locators written into each Page Object (links are capped separately). */
      maxElementsPerPage: z.number().int().min(1).default(30),
      maxLinksPerPage: z.number().int().min(0).default(8),
    })
    .prefault({}),

  browser: z
    .object({
      headless: z.boolean().default(true),
      /** 'chrome' | 'msedge' | ... — use an installed browser instead of downloading Chromium. */
      channel: z.string().optional(),
      executablePath: z.string().optional(),
      args: z.array(z.string()).default([]),
      viewport: z
        .object({ width: z.number().int().default(1366), height: z.number().int().default(768) })
        .prefault({}),
    })
    .prefault({}),

  /** Reserved for phase 3 (OpenAPI → API tests). Parsed and validated, not used yet. */
  apis: z
    .object({
      openapi: z.string().optional(),
      baseUrl: z.string().optional(),
      token: z.string().optional(),
      headers: z.record(z.string(), z.string()).default({}),
    })
    .optional(),

  llm: z
    .object({
      provider: z.enum(['none', 'anthropic']).default('none'),
      model: z.string().default('claude-sonnet-5-5'),
      /** Falls back to the ANTHROPIC_API_KEY environment variable. */
      apiKey: z.string().optional(),
      maxTokens: z.number().int().min(256).default(8000),
      /** Cache responses on disk by prompt hash, so re-runs are free and deterministic. */
      cache: z.boolean().default(true),
    })
    .prefault({}),

  output: z
    .object({
      /** Folder for the generated suite. Default: ./generated/<app name> */
      dir: z.string().optional(),
    })
    .prefault({}),
});

export type Config = z.infer<typeof configSchema>;
export type AuthFormConfig = z.infer<typeof authForm>;

export interface ResolvedConfig extends Config {
  /** Slug used for folders and package names. */
  name: string;
  /** Absolute path of the generated suite. */
  outputDir: string;
  /** Absolute path of the folder that contains the config file. */
  configDir: string;
}
