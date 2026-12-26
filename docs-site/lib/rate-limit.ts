import { checkRateLimit } from '@vercel/firewall';

const LIMIT = 10;
const WINDOW_MS = 10 * 60 * 1000;
const DAY_LIMIT = 40;
const DAY_LIMIT_FOR_ALL = 500;
const DAY_MS = 24 * 60 * 60 * 1000;

// Counted per server instance only, so these are a backstop and not the real limit.
let day = 0;
let total = 0;
let asked = new Map<string, number[]>();

function overLocalLimit(ip: string, now = Date.now()): 'limit' | 'day' | null {
  const today = Math.floor(now / DAY_MS);
  if (today !== day) {
    // Keep the last ten minutes, so that midnight does not lift the short limit.
    asked = new Map([...asked].map(([key, times]) => [key, times.filter((t) => now - t < WINDOW_MS)] as const).filter(([, times]) => times.length));
    day = today;
    total = 0;
  }
  const times = asked.get(ip) ?? [];
  if (total >= DAY_LIMIT_FOR_ALL || times.length >= DAY_LIMIT) return 'day';
  if (times.filter((t) => now - t < WINDOW_MS).length >= LIMIT) return 'limit';
  asked.set(ip, [...times, now]);
  total++;
  return null;
}

/**
 * Says which limit a request is over, if any: the short one, or the one for the day.
 * The real short limit is a Vercel Firewall rule with the ID "docs-chat". See README.md.
 */
export async function overLimit(request: Request): Promise<'limit' | 'day' | null> {
  const over = overLocalLimit(request.headers.get('x-real-ip') ?? 'local');
  if (over || !process.env.VERCEL) return over;
  try {
    const { rateLimited } = await checkRateLimit('docs-chat', { request, timeout: 1000 });
    return rateLimited ? 'limit' : null;
  } catch {
    // The budget still caps spending, so a failed check should not take the chat down.
    return null;
  }
}
