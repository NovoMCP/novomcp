import Anthropic from '@anthropic-ai/sdk';
import { buildRequest, parseMessages } from '@/lib/chat';
import { chatEnabled, connect } from '@/lib/chat-client';
import { corpus } from '@/lib/corpus';
import { isRateLimited } from '@/lib/rate-limit';

export const maxDuration = 60;

// The reasons the panel knows how to explain.
type Problem = 'invalid' | 'busy' | 'limit' | 'paused' | 'unavailable';

const refuse = (problem: Problem, status: number) => Response.json({ problem }, { status });

function problemOf(error: unknown): [Problem, number] {
  if (error instanceof Anthropic.RateLimitError) return ['busy', 503];
  // The money has run out: AI Gateway answers 402, Anthropic 400 with one of these messages.
  if (error instanceof Anthropic.APIError && (error.status === 402 || /credit balance|usage limits/i.test(error.message))) {
    return ['paused', 503];
  }
  return ['unavailable', 503];
}

/** Never logs what was asked, only what went wrong. */
function report(error: unknown) {
  if (error instanceof Anthropic.APIError) console.error('docs chat failed', error.status, error.type ?? error.name);
  else console.error('docs chat failed', error instanceof Error ? error.name : 'unknown error');
}

export async function POST(request: Request) {
  if (!chatEnabled()) return refuse('unavailable', 404);

  // Browsers always send this header. It keeps other sites from using the chat through their visitors.
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return refuse('invalid', 403);

  const body = await request.json().catch(() => null);
  const messages = parseMessages(body?.messages);
  if (!messages) return refuse('invalid', 400);
  if (await isRateLimited(request)) return refuse('limit', 429);

  const connection = connect();
  if (!connection) return refuse('unavailable', 503);

  const page = corpus.find((p) => p.url === body.page);
  const stream = connection.client.messages.stream(buildRequest(corpus, connection.model, messages, page), {
    signal: request.signal,
  });
  const events = stream[Symbol.asyncIterator]();

  // Wait for the first event, so a refused request gets a proper status code.
  let first: IteratorResult<Anthropic.MessageStreamEvent>;
  try {
    first = await events.next();
  } catch (error) {
    report(error);
    return refuse(...problemOf(error));
  }

  const encoder = new TextEncoder();
  const lines = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (line: object) => controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      try {
        for (let next = first; !next.done; next = await events.next()) {
          const event = next.value;
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') send({ text: event.delta.text });
          if (event.type === 'message_delta' && event.delta.stop_reason) send({ end: event.delta.stop_reason });
        }
      } catch (error) {
        if (!request.signal.aborted) {
          report(error);
          send({ problem: problemOf(error)[0] });
        }
      }
      try {
        controller.close();
      } catch {
        // The visitor closed the page or pressed Stop.
      }
    },
    cancel() {
      stream.abort();
    },
  });

  return new Response(lines, {
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
