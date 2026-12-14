import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { TestMyAppError } from '../core/errors.js';
import { LlmError, type JsonRequest, type LlmProvider } from './types.js';

export interface AnthropicOptions {
  model: string;
  maxTokens: number;
  /** Falls back to the ANTHROPIC_API_KEY environment variable. */
  apiKey?: string;
}

/**
 * Claude through the Messages API. Structured output is obtained by forcing a tool call whose
 * input schema is the JSON Schema of the zod schema; the result is then validated with zod again.
 * If validation fails, the error is sent back to the model once so it can correct itself.
 */
export class AnthropicProvider implements LlmProvider {
  readonly id: string;
  private readonly client: Anthropic;

  constructor(private readonly opts: AnthropicOptions) {
    const apiKey = opts.apiKey || process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      throw new TestMyAppError(
        'No Anthropic API key found.',
        'Set ANTHROPIC_API_KEY in .env (or llm.apiKey in the config).',
      );
    }
    this.client = new Anthropic({ apiKey });
    this.id = `anthropic:${opts.model}`;
  }

  async generateJson<T>(req: JsonRequest<T>): Promise<T> {
    const { $schema: _ignored, ...inputSchema } = z.toJSONSchema(req.schema) as Record<string, unknown>;
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content: req.prompt }];

    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await this.client.messages.create({
        model: this.opts.model,
        max_tokens: req.maxTokens ?? this.opts.maxTokens,
        system: req.system,
        messages,
        tools: [
          {
            name: req.schemaName,
            description: req.schemaDescription ?? 'Return the result in this exact structure.',
            input_schema: inputSchema as Anthropic.Tool.InputSchema,
          },
        ],
        tool_choice: { type: 'tool', name: req.schemaName },
      });

      const block = response.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
      if (!block) throw new LlmError('The model did not return a structured answer.');

      const parsed = req.schema.safeParse(block.input);
      if (parsed.success) return parsed.data;

      messages.push(
        { role: 'assistant', content: response.content },
        {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: block.id,
              is_error: true,
              content: `The input does not match the schema:\n${z.prettifyError(parsed.error)}\nCall the tool again with a corrected input.`,
            },
          ],
        },
      );
    }
    throw new LlmError('The model could not produce output that matches the schema after a retry.');
  }
}
