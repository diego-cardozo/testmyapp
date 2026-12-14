import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AnthropicProvider } from '../src/llm/anthropic.js';
import { CachedProvider } from '../src/llm/cache.js';
import { NoneProvider } from '../src/llm/none.js';
import type { JsonRequest, LlmProvider } from '../src/llm/types.js';

const schema = z.object({ flows: z.array(z.object({ name: z.string(), pages: z.array(z.string()) })) });
const request: JsonRequest<z.infer<typeof schema>> = {
  system: 'sys',
  prompt: 'find flows',
  schema,
  schemaName: 'report_flows',
};

describe('AnthropicProvider', () => {
  const toolUse = (input: unknown, id = 't1') => ({ content: [{ type: 'tool_use', id, name: 'report_flows', input }] });

  function providerWith(create: ReturnType<typeof vi.fn>) {
    const provider = new AnthropicProvider({ apiKey: 'test-key', model: 'some-model', maxTokens: 500 });
    (provider as unknown as { client: unknown }).client = { messages: { create } };
    return provider;
  }

  it('forces the tool call and returns validated data', async () => {
    const create = vi.fn().mockResolvedValue(toolUse({ flows: [{ name: 'Checkout', pages: ['/cart'] }] }));
    const result = await providerWith(create).generateJson(request);

    expect(result.flows[0]?.name).toBe('Checkout');
    const args = create.mock.calls[0]![0];
    expect(args.model).toBe('some-model');
    expect(args.max_tokens).toBe(500);
    expect(args.tool_choice).toEqual({ type: 'tool', name: 'report_flows' });
    expect(args.tools[0].input_schema.type).toBe('object');
    expect(args.tools[0].input_schema.$schema).toBeUndefined();
  });

  it('sends schema errors back to the model once, then accepts the corrected answer', async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce(toolUse({ flows: 'oops' }))
      .mockResolvedValueOnce(toolUse({ flows: [] }, 't2'));
    const result = await providerWith(create).generateJson(request);

    expect(result.flows).toEqual([]);
    expect(create).toHaveBeenCalledTimes(2);
    const retryMessages = create.mock.calls[1]![0].messages;
    expect(JSON.stringify(retryMessages.at(-1))).toContain('is_error');
  });

  it('gives up after one failed retry', async () => {
    const create = vi.fn().mockResolvedValue(toolUse({ nope: true }));
    await expect(providerWith(create).generateJson(request)).rejects.toThrow(/schema/);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('fails early with a helpful message when there is no API key', () => {
    const saved = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    try {
      expect(() => new AnthropicProvider({ model: 'm', maxTokens: 10 })).toThrow(/API key/);
    } finally {
      if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved;
    }
  });
});

describe('CachedProvider', () => {
  let dir: string;
  beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'testmyapp-llm-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('calls the inner provider once per distinct prompt', async () => {
    const generateJson = vi.fn().mockResolvedValue({ flows: [] });
    const inner = { id: 'fake:1', generateJson } as unknown as LlmProvider;
    const cached = new CachedProvider(inner, dir);

    await cached.generateJson(request);
    await cached.generateJson(request);
    expect(generateJson).toHaveBeenCalledTimes(1);

    await cached.generateJson({ ...request, prompt: 'a different page' });
    expect(generateJson).toHaveBeenCalledTimes(2);
  });

  it('does not share entries between models', async () => {
    const a = vi.fn().mockResolvedValue({ flows: [] });
    const b = vi.fn().mockResolvedValue({ flows: [] });
    await new CachedProvider({ id: 'x:model-a', generateJson: a } as unknown as LlmProvider, dir).generateJson(request);
    await new CachedProvider({ id: 'x:model-b', generateJson: b } as unknown as LlmProvider, dir).generateJson(request);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });
});

describe('NoneProvider', () => {
  it('explains how to enable an LLM', async () => {
    await expect(new NoneProvider().generateJson(request)).rejects.toThrow(/llm\.provider/);
  });
});
