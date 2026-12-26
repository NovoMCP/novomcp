import { corpus } from '@/lib/corpus';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

export function GET() {
  const text = corpus.map((p) => `Source: ${SITE_URL}${p.url}\n\n${p.markdown}`).join('\n---\n\n');
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
