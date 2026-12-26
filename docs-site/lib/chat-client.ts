import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { buildQuestion, buildRules, buildSections, type ChatMessage } from './chat.ts';
import type { CorpusPage } from './corpus.ts';

/** Why an answer ended. Anything but "end" is explained to the visitor. */
export type End = 'end' | 'max_tokens' | 'refusal';
export type ChatEvent = { text: string } | { end: End } | { usage: { input: number; cached: number; output: number } };

export interface Question {
  corpus: CorpusPage[];
  messages: ChatMessage[];
  /** The page the visitor is on. */
  page?: CorpusPage;
  signal?: AbortSignal;
  retries?: number;
}

export interface Connection {
  model: string;
  ask(question: Question): AsyncGenerator<ChatEvent>;
}

const TIMEOUT = 60_000;

// Where each provider lives, and the model used when DOCS_CHAT_MODEL is not set.
const PROVIDERS: Record<string, { baseURL?: string; model?: string; reportUsage?: boolean }> = {
  anthropic: { model: 'claude-sonnet-5-6' },
  cohere: { baseURL: 'https://api.cohere.ai/compatibility/v1', model: 'command-a-03-2025', reportUsage: true },
  openai: { reportUsage: true },
};

/**
 * Picks the AI provider from the environment. See "The chat" in README.md.
 * Returns null when the settings are incomplete.
 */
export function connect(chosenModel = process.env.DOCS_CHAT_MODEL): Connection | null {
  const { DOCS_CHAT_PROVIDER, DOCS_CHAT_API_KEY, DOCS_CHAT_BASE_URL } = process.env;

  // Any other server that speaks the OpenAI chat format. Local ones often need no key.
  if (DOCS_CHAT_BASE_URL) {
    return chosenModel ? openaiFormat(chosenModel, DOCS_CHAT_API_KEY || 'none', DOCS_CHAT_BASE_URL) : null;
  }

  const provider = PROVIDERS[DOCS_CHAT_PROVIDER ?? ''];
  const model = chosenModel || provider?.model;
  if (!provider || !model || !DOCS_CHAT_API_KEY) return null;
  return DOCS_CHAT_PROVIDER === 'anthropic'
    ? anthropic(model, DOCS_CHAT_API_KEY)
    : openaiFormat(model, DOCS_CHAT_API_KEY, provider.baseURL, provider.reportUsage);
}

/**
 * The chat is off until someone turns it on. A key alone is not enough, so that
 * adding one for a test cannot open the chat to the public.
 */
export function chatEnabled() {
  return process.env.DOCS_CHAT === 'on' && connect() !== null;
}

function anthropic(model: string, apiKey: string): Connection {
  const client = new Anthropic({ apiKey, authToken: null, timeout: TIMEOUT });
  return {
    model,
    async *ask({ corpus, messages, page, signal, retries = 1 }) {
      const stream = client.messages.stream(
        {
          model,
          max_tokens: 6000, // includes the model's thinking
          thinking: { type: 'adaptive' },
          output_config: { effort: 'low' },
          system: [
            // The same on every request, so it is cached.
            { type: 'text', text: buildRules(corpus), cache_control: { type: 'ephemeral' } },
            { type: 'text', text: buildSections(corpus, messages, page) },
          ],
          messages: buildQuestion(messages, page),
        },
        { signal, maxRetries: retries },
      );
      for await (const event of stream) {
        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') yield { text: event.delta.text };
      }
      const { stop_reason, usage } = await stream.finalMessage();
      yield { end: stop_reason === 'max_tokens' || stop_reason === 'refusal' ? stop_reason : 'end' };
      const cached = usage.cache_read_input_tokens ?? 0;
      yield { usage: { input: usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + cached, cached, output: usage.output_tokens } };
    },
  };
}

function openaiFormat(model: string, apiKey: string, baseURL?: string, reportUsage = false): Connection {
  const client = new OpenAI({ apiKey, baseURL, organization: null, project: null, timeout: TIMEOUT });
  return {
    model,
    async *ask({ corpus, messages, page, signal, retries = 1 }) {
      const stream = await client.chat.completions.create(
        {
          model,
          // OpenAI's newer models only know the first name, other servers only the second.
          // 4,000 is the most that Cohere's smaller models accept.
          ...(baseURL ? { max_tokens: 4000 } : { max_completion_tokens: 4000 }),
          messages: [
            { role: 'system', content: `${buildRules(corpus)}\n\n${buildSections(corpus, messages, page)}` },
            ...buildQuestion(messages, page),
          ],
          stream: true,
          // Not every compatible server accepts this setting.
          ...(reportUsage && { stream_options: { include_usage: true } }),
        },
        { signal, maxRetries: retries },
      );
      let finished = false;
      for await (const { choices, usage } of stream) {
        const choice = choices?.[0];
        if (choice?.delta?.content) yield { text: choice.delta.content };
        if (choice?.finish_reason) {
          finished = true;
          const reason = choice.finish_reason;
          yield { end: reason === 'length' ? 'max_tokens' : reason === 'content_filter' ? 'refusal' : 'end' };
        }
        if (usage) {
          yield {
            usage: {
              input: usage.prompt_tokens,
              cached: usage.prompt_tokens_details?.cached_tokens ?? 0,
              output: usage.completion_tokens,
            },
          };
        }
      }
      if (!finished) throw new Error('The answer stopped early');
    },
  };
}
