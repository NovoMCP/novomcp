import type { CorpusPage } from './corpus.ts';

// Picks the parts of the docs to send with a question. Every question is paid for by
// length, and the whole of the docs is about ten times what one answer needs.

/** The most text to send, in characters. Four characters are about one token. */
const BUDGET = 20000;
/** The part of it that the page the visitor is on may take up. */
const PAGE_BUDGET = 6000;
/** What an earlier question in the same chat counts for, next to the latest one. */
const EARLIER = 0.4;

interface Section {
  page: CorpusPage;
  order: number;
  text: string;
  words: Map<string, number>;
  length: number;
}

const STOP = new Set(
  'a an and are as at be been but by can did do does for from had has have how i if in into is it its me my no not of on or our should so than that the their them then there these this those to up us use was we were what when where which who why will with work would you your novomcp engine'.split(' '),
);

// Words visitors use where the docs have another one.
const SYNONYMS: Record<string, string[]> = {
  quick: ['quickstart', 'install'],
  quickest: ['quickstart', 'install'],
  fastest: ['quickstart', 'install'],
  begin: ['quickstart', 'install'],
  licence: ['license'],
  commercially: ['commercial', 'license'],
  price: ['pricing', 'billed', 'paid'],
  cost: ['pricing', 'billed', 'paid'],
  secure: ['authentication', 'auth', 'public'],
  safe: ['authentication', 'auth', 'public'],
  upgrade: ['update', 'updating'],
  break: ['breaking', 'changed'],
  error: ['troubleshooting'],
  fail: ['troubleshooting'],
  hidden: ['show_hidden_tools'],
};

/** Cuts common endings, so that "installing" finds "install". */
const stem = (word: string) => (word.length > 4 ? word.replace(/(?:ations?|ing|ed|es|s|e)$/, '') : word);

function* wordsOf(text: string) {
  for (const [word] of text.toLowerCase().matchAll(/[\p{L}\p{N}_]+(?:\.\d+)*/gu)) {
    if (STOP.has(word)) continue;
    yield stem(word);
    // Names such as search_patents are also found by their parts.
    if (word.includes('_')) for (const part of word.split('_')) if (part && !STOP.has(part)) yield stem(part);
  }
}

/** Splits at second-level headings, but not at "## " comments inside code blocks. */
function split(markdown: string) {
  const parts: string[][] = [[]];
  let fence = false;
  for (const line of markdown.trim().split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (!fence && line.startsWith('## ')) parts.push([]);
    parts.at(-1)!.push(line);
  }
  return parts.map((lines) => lines.join('\n').trim()).filter(Boolean);
}

function indexOf(corpus: CorpusPage[]) {
  const sections: Section[] = [];
  const spread = new Map<string, number>();
  for (const page of corpus) {
    for (const text of split(page.markdown)) {
      const words = new Map<string, number>();
      const add = (from: string, weight: number) => {
        for (const word of wordsOf(from)) words.set(word, (words.get(word) ?? 0) + weight);
      };
      add(text, 1);
      add(text.split('\n', 1)[0], 3);
      add(`${page.title} ${page.description}`, 2);
      for (const word of words.keys()) spread.set(word, (spread.get(word) ?? 0) + 1);
      sections.push({ page, order: sections.length, text, words, length: text.length });
    }
  }
  const average = sections.reduce((sum, s) => sum + s.length, 0) / sections.length;
  return { sections, spread, average };
}

const indexes = new WeakMap<CorpusPage[], ReturnType<typeof indexOf>>();

/** The sections that fit the questions best, in menu order. Questions are oldest first. */
export function pickSections(corpus: CorpusPage[], questions: string[], page?: CorpusPage): { page: CorpusPage; text: string }[] {
  if (!indexes.has(corpus)) indexes.set(corpus, indexOf(corpus));
  const { sections, spread, average } = indexes.get(corpus)!;

  const wanted = new Map<string, number>();
  for (const [i, question] of questions.entries()) {
    const weight = i === questions.length - 1 ? 1 : EARLIER;
    const want = (word: string, w: number) => wanted.set(word, Math.max(wanted.get(word) ?? 0, w));
    for (const word of wordsOf(question)) want(word, weight);
    for (const word of question.toLowerCase().match(/\p{L}+/gu) ?? []) {
      const others = Object.hasOwn(SYNONYMS, word) ? SYNONYMS[word] : [];
      for (const other of others) want(stem(other), weight / 2);
    }
  }

  // BM25, the usual formula for ranking text by its words.
  const score = (s: Section) => {
    let total = 0;
    for (const [word, weight] of wanted) {
      const count = s.words.get(word);
      if (!count) continue;
      const seen = spread.get(word)!;
      const rare = Math.log(1 + (sections.length - seen + 0.5) / (seen + 0.5));
      total += (weight * rare * count * 2.2) / (count + 1.2 * (0.4 + 0.6 * (s.length / average)));
    }
    return total;
  };
  const ranked = sections.map((s) => ({ s, score: score(s) })).sort((a, b) => b.score - a.score || a.s.order - b.s.order);

  const picked = new Set<Section>();
  let left = BUDGET;
  const take = (s: Section, limit: number) => {
    if (picked.has(s) || s.length > limit) return 0;
    picked.add(s);
    left -= s.length;
    return s.length;
  };

  let pageLeft = PAGE_BUDGET;
  for (const { s } of ranked) if (s.page === page) pageLeft -= take(s, pageLeft);
  for (const r of ranked) if (r.score > 0) take(r.s, left);
  // Little or nothing matches, for example in another script: start with the first pages.
  if (left > BUDGET / 2) for (const s of sections) take(s, left);

  return [...picked].sort((a, b) => a.order - b.order);
}
