import type { z } from 'zod';

export interface JsonRequest<T> {
  /** Instructions that stay the same between calls (role, rules, output contract). */
  system: string;
  /** The task and the data to work on. */
  prompt: string;
  /** What the answer must look like. The model is forced to produce it and we validate it again. */
  schema: z.ZodType<T>;
  /** Tool/function name shown to the model, e.g. "report_flows". */
  schemaName: string;
  schemaDescription?: string;
  maxTokens?: number;
}

/**
 * The only thing the rest of the tool knows about LLMs. Adding OpenAI, Gemini or Ollama means
 * writing one class that implements this interface — nothing else changes.
 */
export interface LlmProvider {
  /** e.g. "anthropic:claude-sonnet-5-5" — part of the cache key. */
  readonly id: string;
  generateJson<T>(req: JsonRequest<T>): Promise<T>;
}

export class LlmError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LlmError';
  }
}
