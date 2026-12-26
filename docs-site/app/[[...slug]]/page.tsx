import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DocsBody, DocsPage, DocsTitle, EditOnGitHub, MarkdownCopyButton } from 'fumadocs-ui/layouts/notebook/page';
import { mdxComponents } from '@/components/mdx';
import { REPO_URL } from '@/lib/site';
import { source } from '@/lib/source';

interface Props {
  params: Promise<{ slug?: string[] }>;
}

export const dynamicParams = false;

const withSlash = (url: string) => (url.endsWith('/') ? url : `${url}/`);

export default async function Page({ params }: Props) {
  const page = source.getPage((await params).slug);
  if (!page) notFound();
  const { body: Body, toc } = await page.data.load();

  return (
    <DocsPage toc={toc}>
      <DocsTitle id={page.data.titleId}>{page.data.title}</DocsTitle>
      <div className="flex flex-wrap items-center gap-2 border-b pb-5">
        <MarkdownCopyButton markdownUrl={page.url === '/' ? '/index.md' : `${page.url}.md`} />
        <EditOnGitHub href={`${REPO_URL}/edit/main/${page.data.sourceFile}`} />
      </div>
      <DocsBody>
        <Body components={mdxComponents} />
      </DocsBody>
    </DocsPage>
  );
}

export function generateStaticParams() {
  return source.generateParams();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = source.getPage((await params).slug);
  if (!page) notFound();
  const { title, description } = page.data;
  const url = withSlash(page.url);
  const home = page.url === '/';
  return {
    title: home ? { absolute: 'NovoMCP docs' } : title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title: home ? 'NovoMCP docs' : title,
      description,
      url,
      siteName: 'NovoMCP docs',
      type: 'website',
      images: [{ url: '/og.png', width: 1200, height: 630, alt: 'NovoMCP' }],
    },
    twitter: { card: 'summary_large_image' },
  };
}
