import { TestMyAppError } from '../core/errors.js';
import type { JsonRequest, LlmProvider } from './types.js';

/** Used when llm.provider is "none": the deterministic pipeline works, LLM stages are skipped. */
export class NoneProvider implements LlmProvider {
  readonly id = 'none';
  async generateJson<T>(_req: JsonRequest<T>): Promise<T> {
    throw new TestMyAppError('This step needs an LLM, but llm.provider is "none".', 'Set llm.provider: anthropic in the config.');
  }
}
