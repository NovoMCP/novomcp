/**
 * Asks a model the questions in chat-questions.ts through the same request the site sends.
 *
 *   npm run test-chat -- --check                                      no model, checks the questions only
 *   npm run test-chat -- anthropic/claude-haiku-5.5 anthropic/claude-sonnet-5.6
 *
 * Needs AI_GATEWAY_API_KEY or ANTHROPIC_API_KEY. Every run is billed.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { buildRequest, DEFAULT_MODEL } from '../lib/chat.ts';
import { connect } from '../lib/chat-client.ts';
import type { CorpusPage } from '../lib/corpus.ts';
import { questions, type Question } from './chat-questions.ts';

const corpus: CorpusPage[] = JSON.parse(readFileSync(path.join(import.meta.dirname, '../content/corpus.json'), 'utf8'));
const addresses = new Set(corpus.map((p) => p.url));
const args = process.argv.slice(2);

const unknown = questions.flatMap((q) => [...(q.links ?? []), ...(q.page ? [q.page] : [])]).filter((url) => !addresses.has(url));
if (unknown.length) throw new Error(`Questions name pages that do not exist: ${unknown.join(', ')}`);
console.log(`${questions.length} questions, every page they name exists`);
if (args.includes('--check')) process.exit(0);

function judge(q: Question, answer: string, stop: string | null) {
  const faults: string[] = [];
  if (stop !== 'end_turn') faults.push(`stopped with ${stop}`);
  for (const r of q.says) if (!r.test(answer)) faults.push(`does not say ${r}`);
  for (const r of q.never ?? []) if (r.test(answer)) faults.push(`says ${r}`);
  const linked = [...answer.matchAll(/\]\((?:https:\/\/docs\.novomcp\.com)?(\/[^)#\s]*)/g)].map((m) => m[1]);
  if (q.links && !q.links.some((url) => linked.includes(url))) faults.push(`links to none of ${q.links.join(', ')}`);
  for (const url of linked) if (!addresses.has(url)) faults.push(`links to ${url}, which does not exist`);
  return faults;
}

let failed = false;
for (const model of args.length ? args : [process.env.DOCS_CHAT_MODEL || DEFAULT_MODEL]) {
  process.env.DOCS_CHAT_MODEL = model;
  const connection = await connect();
  if (!connection) throw new Error('Set AI_GATEWAY_API_KEY or ANTHROPIC_API_KEY.');

  const used = { input: 0, cached: 0, written: 0, output: 0 };
  let passed = 0;
  const run = async (q: Question) => {
    const request = buildRequest(corpus, connection.model, [{ role: 'user', content: q.ask }], corpus.find((p) => p.url === q.page));
    const message = await connection.client.messages.stream(request).finalMessage();
    used.input += message.usage.input_tokens;
    used.cached += message.usage.cache_read_input_tokens ?? 0;
    used.written += message.usage.cache_creation_input_tokens ?? 0;
    used.output += message.usage.output_tokens;
    const answer = message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');
    const faults = judge(q, answer, message.stop_reason);
    if (faults.length) console.log(`\nFAIL ${q.ask}\n  ${faults.join('\n  ')}\n  ${answer.replaceAll('\n', '\n  ')}`);
    else passed++;
  };

  // The first question fills the prompt cache for the rest.
  await run(questions[0]);
  const rest = questions.slice(1);
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let q = rest.shift(); q; q = rest.shift()) await run(q);
    }),
  );
  console.log(`\n${model}: ${passed} of ${questions.length} passed. Tokens: ${JSON.stringify(used)}`);
  failed ||= passed < questions.length;
}
process.exit(failed ? 1 : 0);
