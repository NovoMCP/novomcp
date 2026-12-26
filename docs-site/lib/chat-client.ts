import Anthropic from '@anthropic-ai/sdk';
import { DEFAULT_MODEL } from './chat.ts';

/**
 * Picks the AI provider from the environment. See "The chat" in README.md.
 * Returns null when there is no key that can serve the model.
 */
export function connect(model = process.env.DOCS_CHAT_MODEL || DEFAULT_MODEL): { client: Anthropic; model: string } | null {
  const { DOCS_CHAT_BASE_URL, DOCS_CHAT_API_KEY, ANTHROPIC_API_KEY, AI_GATEWAY_API_KEY } = process.env;
  const options = { maxRetries: 1, timeout: 60_000 };
  const at = (baseURL: string, token: string) => ({
    client: new Anthropic({ ...options, apiKey: null, authToken: token, baseURL }),
    model,
  });

  // Any server that speaks the Anthropic Messages API. Local ones often need no key.
  if (DOCS_CHAT_BASE_URL) return at(DOCS_CHAT_BASE_URL, DOCS_CHAT_API_KEY || 'none');

  if (ANTHROPIC_API_KEY && /^(anthropic\/)?claude-/.test(model)) {
    // Anthropic's own names have no prefix and use dashes: claude-sonnet-5-6.
    return {
      client: new Anthropic({ ...options, apiKey: ANTHROPIC_API_KEY, authToken: null }),
      model: model.replace(/^anthropic\//, '').replaceAll('.', '-'),
    };
  }

  return AI_GATEWAY_API_KEY ? at('https://ai-gateway.vercel.sh', AI_GATEWAY_API_KEY) : null;
}

/**
 * The chat is off until someone turns it on. A key alone is not enough, so that
 * adding one for a test cannot open the chat to the public.
 */
export function chatEnabled() {
  return process.env.DOCS_CHAT === 'on' && connect() !== null;
}
