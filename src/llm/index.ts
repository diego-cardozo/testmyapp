import { join } from 'node:path';
import type { ResolvedConfig } from '../config/schema.js';
import { AnthropicProvider } from './anthropic.js';
import { CachedProvider } from './cache.js';
import { NoneProvider } from './none.js';
import type { LlmProvider } from './types.js';

export function createProvider(cfg: ResolvedConfig): LlmProvider {
  const { provider, model, maxTokens, apiKey, cache } = cfg.llm;
  let base: LlmProvider;
  switch (provider) {
    case 'anthropic':
      base = new AnthropicProvider({ model, maxTokens, apiKey });
      break;
    case 'none':
      return new NoneProvider();
  }
  return cache ? new CachedProvider(base, join(cfg.outputDir, '.testmyapp', 'cache', 'llm')) : base;
}

export type { LlmProvider, JsonRequest } from './types.js';
