import Anthropic from '@anthropic-ai/sdk';
import { getVercelOidcToken } from '@vercel/oidc';
import { DEFAULT_MODEL } from './chat.ts';

/**
 * On Vercel the chat signs in to AI Gateway with the deployment's own identity, so
 * its spending counts against the project's budget and there is no key to keep.
 * On a developer's machine, set AI_GATEWAY_API_KEY or ANTHROPIC_API_KEY.
 * Returns null when there is no way to sign in.
 */
export async function connect(): Promise<{ client: Anthropic; model: string } | null> {
  const model = process.env.DOCS_CHAT_MODEL || DEFAULT_MODEL;
  const options = { maxRetries: 1, timeout: 60_000 };

  if (process.env.ANTHROPIC_API_KEY && !process.env.VERCEL) {
    // Anthropic's own names have no prefix and use dashes: claude-sonnet-5-6.
    return { client: new Anthropic(options), model: model.replace(/^anthropic\//, '').replaceAll('.', '-') };
  }

  const token = process.env.AI_GATEWAY_API_KEY || (await getVercelOidcToken().catch(() => null));
  if (!token) return null;
  return {
    client: new Anthropic({ ...options, apiKey: null, authToken: token, baseURL: 'https://ai-gateway.vercel.sh' }),
    model,
  };
}
