import { corpus } from '@/lib/corpus';
import nav from '@/lib/nav.json';
import { SITE_DESCRIPTION, SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

export function GET() {
  const byKey = new Map(corpus.map((p) => [p.key, p]));
  const lines = ['# NovoMCP docs', '', `> ${SITE_DESCRIPTION}`, '', `Every page in one file: ${SITE_URL}/llms-full.txt`];
  for (const group of nav.groups) {
    lines.push('', `## ${group.title}`, '');
    for (const key of group.pages) {
      const page = byKey.get(key)!;
      const md = page.url === '/' ? '/index.md' : `${page.url.slice(0, -1)}.md`;
      lines.push(`- [${page.title}](${SITE_URL}${md}): ${page.description}`);
    }
  }
  return new Response(`${lines.join('\n')}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
