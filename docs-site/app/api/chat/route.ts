import { parseMessages } from '@/lib/chat';
import { chatEnabled, connect, type ChatEvent } from '@/lib/chat-client';
import { corpus } from '@/lib/corpus';
import { overLimit } from '@/lib/rate-limit';

export const maxDuration = 60;

// The reasons the panel knows how to explain.
type Problem = 'invalid' | 'busy' | 'limit' | 'day' | 'paused' | 'unavailable';

const refuse = (problem: Problem, status: number) => Response.json({ problem }, { status });

const statusOf = (error: unknown) => (error as { status?: number }).status;

function problemOf(error: unknown): [Problem, number] {
  // Providers word it differently when the money or the monthly allowance has run out.
  const spent = /credit balance|usage limits|insufficient_quota|exceeded your current quota|calls \/ month/i;
  if (statusOf(error) === 402 || (error instanceof Error && spent.test(error.message))) return ['paused', 503];
  return [statusOf(error) === 429 ? 'busy' : 'unavailable', 503];
}

/** Never logs what was asked, only what went wrong. */
function report(error: unknown) {
  console.error('docs chat failed', statusOf(error) ?? '', error instanceof Error ? error.name : 'unknown error');
}

export async function POST(request: Request) {
  if (!chatEnabled()) return refuse('unavailable', 404);

  // Browsers always send this header. It keeps other sites from using the chat through their visitors.
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return refuse('invalid', 403);

  const body = await request.json().catch(() => null);
  const messages = parseMessages(body?.messages);
  if (!messages) return refuse('invalid', 400);
  const over = await overLimit(request);
  if (over) return refuse(over, 429);

  const connection = connect();
  if (!connection) return refuse('unavailable', 503);

  const page = corpus.find((p) => p.url === body.page);
  const stop = new AbortController();
  const signal = AbortSignal.any([request.signal, stop.signal]);
  const events = connection.ask({ corpus, messages, page, signal });

  // Wait for the first event, so a refused request gets a proper status code.
  let first: IteratorResult<ChatEvent>;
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
          if (!('usage' in next.value)) send(next.value);
        }
      } catch (error) {
        if (!signal.aborted) {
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
      stop.abort();
    },
  });

  return new Response(lines, {
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
