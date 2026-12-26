import { checkRateLimit } from '@vercel/firewall';

const LIMIT = 10;
const WINDOW_MS = 10 * 60 * 1000;
const recent = new Map<string, number[]>();

/** Counts per server instance only, so it is a backstop and not the real limit. */
function overLocalLimit(ip: string, now = Date.now()) {
  if (recent.size > 5000) {
    for (const [key, times] of recent) if (now - times.at(-1)! > WINDOW_MS) recent.delete(key);
  }
  const times = (recent.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (times.length >= LIMIT) return true;
  recent.set(ip, [...times, now]);
  return false;
}

/** The real limit is a Vercel Firewall rule with the ID "docs-chat". See README.md. */
export async function isRateLimited(request: Request): Promise<boolean> {
  const ip = request.headers.get('x-real-ip') ?? 'local';
  if (overLocalLimit(ip)) return true;
  if (!process.env.VERCEL) return false;
  try {
    const { rateLimited } = await checkRateLimit('docs-chat', { request, timeout: 1000 });
    return rateLimited;
  } catch {
    // The budget still caps spending, so a failed check should not take the chat down.
    return false;
  }
}
