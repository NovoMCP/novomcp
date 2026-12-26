import { corpus } from '@/lib/corpus';

// Serves /quickstart.md and the like, through the rewrite in next.config.mjs.
export const dynamic = 'force-static';
export const dynamicParams = false;

const pathOf = (url: string) => (url === '/' ? ['index'] : url.split('/').filter(Boolean));

export function generateStaticParams() {
  return corpus.map((p) => ({ path: pathOf(p.url) }));
}

export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const wanted = (await params).path.join('/');
  const page = corpus.find((p) => pathOf(p.url).join('/') === wanted);
  if (!page) return new Response('Not found', { status: 404 });
  return new Response(page.markdown, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'X-Robots-Tag': 'noindex' },
  });
}
