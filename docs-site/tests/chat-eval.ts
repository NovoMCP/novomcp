/**
 * Asks a model the questions in chat-questions.ts through the same request the site sends.
 *
 *   npm run test-chat -- --check                                      no model, checks the questions only
 *   npm run test-chat -- command-a-03-2025 command-r7b-12-2024
 *   npm run test-chat -- command-a-03-2025 --only='toxicity|compliance'   only the questions that match
 *
 * Needs a key, see .env.example. Every run is billed. On GitHub, run the docs-chat-test workflow.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { buildSections } from '../lib/chat.ts';
import { connect } from '../lib/chat-client.ts';
import type { CorpusPage } from '../lib/corpus.ts';
import { fixSectionLink, type Sections } from '../lib/section-links.ts';
import { questions as allQuestions, type Question } from './chat-questions.ts';

const read = (file: string) => JSON.parse(readFileSync(path.join(import.meta.dirname, '../content', file), 'utf8'));
const corpus: CorpusPage[] = read('corpus.json');
const sections: Sections = read('sections.json');
const addresses = new Set(corpus.map((p) => p.url));
const argv = process.argv.slice(2);
const only = argv.find((a) => a.startsWith('--only='))?.slice('--only='.length);
const args = argv.filter((a) => !a.startsWith('--only='));
const questions = only ? allQuestions.filter((q) => new RegExp(only, 'i').test(q.ask)) : allQuestions;
if (!questions.length) throw new Error(`No question matches ${only}`);

const unknown = allQuestions.flatMap((q) => [...(q.links ?? []), ...(q.page ? [q.page] : [])]).filter((url) => !addresses.has(url));
if (unknown.length) throw new Error(`Questions name pages that do not exist: ${unknown.join(', ')}`);
console.log(`${questions.length} questions, every page they name exists`);
const missed = questions.filter((q) => {
  const sent = buildSections(corpus, [{ role: 'user', content: q.ask }], corpus.find((p) => p.url === q.page));
  return q.links && !q.links.some((url) => sent.includes(`<page address="${url}"`));
});
if (missed.length) throw new Error(`The sections sent leave out the page that answers: ${missed.map((q) => q.ask).join(' | ')}`);
console.log('The sections sent include a page that answers each of them');

for (const [written, fixed] of [
  ['/#licensing/', '/#licensing'],
  ['/#licensing', '/#licensing'],
  ['https://docs.novomcp.com/#licensing/', 'https://docs.novomcp.com/#licensing'],
  ['https://docs.novomcp.com#licensing', 'https://docs.novomcp.com/#licensing'],
  ['/quickstart#no-such-section', '/quickstart/'],
  ['/quickstart/', '/quickstart/'],
  ['/no-such-page/#licensing', '/no-such-page/#licensing'],
  ['https://novomcp.com/#licensing/', 'https://novomcp.com/#licensing/'],
  ['https://github.com/NovoMCP/novomcp#license', 'https://github.com/NovoMCP/novomcp#license'],
]) {
  assert.equal(fixSectionLink(written, sections), fixed);
}
console.log('Section links in answers are repaired');
if (args.includes('--check')) process.exit(0);

function judge(q: Question, answer: string, stop: string) {
  const faults: string[] = [];
  if (stop !== 'end') faults.push(`stopped with ${stop}`);
  for (const r of q.says) if (!r.test(answer)) faults.push(`does not say ${r}`);
  for (const r of q.never ?? []) if (r.test(answer)) faults.push(`says ${r}`);
  const linked = [...answer.matchAll(/\]\((?:https:\/\/docs\.novomcp\.com)?(\/[^)#\s]*)/g)].map((m) => m[1]);
  if (q.links && !q.links.some((url) => linked.includes(url))) faults.push(`links to none of ${q.links.join(', ')}`);
  for (const url of linked) if (!addresses.has(url)) faults.push(`links to ${url}, which does not exist`);
  // The site repairs a slash after the section name. Any other wrong name loses the section.
  for (const [, url] of answer.matchAll(/\]\(((?:https:\/\/docs\.novomcp\.com)?\/[^)#\s]*#[^)\s]+)/g)) {
    if (!fixSectionLink(url, sections).includes('#')) faults.push(`links to ${url}, a section that does not exist`);
  }
  return faults;
}

let failed = false;
for (const model of args.length ? args : [undefined]) {
  const connection = connect(model);
  if (!connection) throw new Error('Set a provider and a key. See .env.example.');

  const used = { input: 0, cached: 0, output: 0 };
  let passed = 0;
  let stopped = false;
  const run = async (q: Question) => {
    let answer = '';
    let end = 'nothing';
    const messages = [{ role: 'user' as const, content: q.ask }];
    try {
      for await (const event of connection.ask({ corpus, messages, page: corpus.find((p) => p.url === q.page), retries: 8 })) {
        if ('text' in event) answer += event.text;
        if ('end' in event) end = event.end;
        if ('usage' in event) for (const key of ['input', 'cached', 'output'] as const) used[key] += event.usage[key];
      }
    } catch (error) {
      console.log(`\nERROR ${q.ask}\n  ${(error as Error).message}`);
      // A wrong key, model name or setting fails every question the same way.
      if ([400, 401, 403, 404].includes((error as { status: number }).status)) stopped = true;
      return;
    }
    const faults = judge(q, answer, end);
    if (faults.length) console.log(`\nFAIL ${q.ask}\n  ${faults.join('\n  ')}\n  ${answer.replaceAll('\n', '\n  ')}`);
    else passed++;
  };

  // The first question fills the prompt cache for the rest, where the provider has one.
  await run(questions[0]);
  const rest = questions.slice(1);
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let q = rest.shift(); q && !stopped; q = rest.shift()) await run(q);
    }),
  );
  console.log(`\n${connection.model}: ${passed} of ${questions.length} passed${stopped ? ', stopped early' : ''}. Tokens: ${JSON.stringify(used)}`);
  failed ||= passed < questions.length;
}
process.exit(failed ? 1 : 0);
