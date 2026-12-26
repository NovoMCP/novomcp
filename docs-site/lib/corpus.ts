import pages from '@/content/corpus.json';

export interface CorpusPage {
  key: string;
  url: string;
  title: string;
  description: string;
  markdown: string;
}

/** Every docs page as plain Markdown, in menu order. Written by scripts/sync.mjs. */
export const corpus: CorpusPage[] = pages;
