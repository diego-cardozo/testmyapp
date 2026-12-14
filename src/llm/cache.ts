import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { JsonRequest, LlmProvider } from './types.js';

/**
 * Wraps a provider with an on-disk cache keyed by (provider+model, prompts, schema).
 * Same page, same prompt → no new API call: cheaper, faster, and the generated tests stay stable
 * between runs unless the page (or the prompt) really changed.
 */
export class CachedProvider implements LlmProvider {
  constructor(
    private readonly inner: LlmProvider,
    private readonly dir: string,
  ) {}

  get id(): string {
    return this.inner.id;
  }

  async generateJson<T>(req: JsonRequest<T>): Promise<T> {
    const key = createHash('sha256')
      .update(JSON.stringify([this.inner.id, req.system, req.prompt, req.schemaName, z.toJSONSchema(req.schema)]))
      .digest('hex');
    const file = join(this.dir, `${key}.json`);

    if (existsSync(file)) {
      const hit = req.schema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
      if (hit.success) return hit.data;
    }
    const fresh = await this.inner.generateJson(req);
    mkdirSync(this.dir, { recursive: true });
    writeFileSync(file, JSON.stringify(fresh, null, 2), 'utf8');
    return fresh;
  }
}
