/**
 * Checks a built site (run `npm run build` first):
 * - every address and heading link of the MkDocs site still works (legacy-addresses.json)
 * - every internal link and heading link on every page leads somewhere
 * - every section the chat may link to exists
 * - the engineering stories redirect to the website, permanently
 * Starts the site on a free port and stops it again.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const read = (file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const legacy = read('scripts/legacy-addresses.json');
const stories = read('lib/story-redirects.json');
const corpus = read('content/corpus.json');
const sections = read('content/sections.json');

const port = await new Promise((resolve) => {
  const probe = createServer().listen(0, () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});
const base = `http://localhost:${port}`;
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port)], {
  cwd: root,
  stdio: ['ignore', 'ignore', 'inherit'],
});
process.on('exit', () => server.kill());

for (let tries = 0; ; tries++) {
  if (await fetch(base).then((r) => r.ok, () => false)) break;
  if (tries > 60) throw new Error('The site did not start. Run npm run build first.');
  await new Promise((r) => setTimeout(r, 500));
}

const problems = [];
const seen = new Map();

/** Fetches an address once. Follows no redirects, so a moved page shows up. */
function get(address) {
  if (!seen.has(address)) {
    seen.set(
      address,
      (async () => {
        const response = await fetch(base + address, { redirect: 'manual' });
        const isPage = (response.headers.get('content-type') ?? '').includes('text/html');
        const body = isPage && response.ok ? await response.text() : '';
        // Next.js repeats the page as data in scripts; only the markup counts.
        const markup = body.replace(/<script\b[\s\S]*?<\/script>/g, '');
        return {
          status: response.status,
          location: response.headers.get('location'),
          ids: new Set([...markup.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])),
          links: [...markup.matchAll(/<a\s[^>]*?href="([^"]+)"/g)].map((m) => m[1].replaceAll('&amp;', '&')),
        };
      })(),
    );
  }
  return seen.get(address);
}

let anchors = 0;
for (const [address, ids] of Object.entries(legacy)) {
  const story = address.match(/^\/engineering-stories\/(?:([^/]+)\/)?$/);
  const page = await get(address);
  if (story) {
    const target = stories[story[1] ?? ''];
    if (page.status !== 308 || page.location !== target) problems.push(`${address} should redirect to ${target}, got ${page.status} ${page.location}`);
    continue;
  }
  if (page.status !== 200) problems.push(`${address} answered ${page.status}`);
  for (const id of ids) {
    anchors++;
    if (!page.ids.has(id)) problems.push(`${address}#${id} is gone`);
  }
}

const pages = corpus.map((p) => p.url);
let links = 0;
for (const from of pages) {
  const page = await get(from);
  if (page.status !== 200) problems.push(`${from} answered ${page.status}`);
  for (const id of sections[from]) if (!page.ids.has(id)) problems.push(`${from}#${id} is in content/sections.json but not on the page`);
  for (const href of new Set(page.links)) {
    if (/^(https?:|mailto:)/.test(href) && !href.startsWith('https://docs.novomcp.com')) continue;
    links++;
    const target = new URL(href, `https://docs.novomcp.com${from}`);
    const found = await get(target.pathname);
    if (found.status !== 200) problems.push(`${from} links to ${href}, which answered ${found.status}`);
    else if (target.hash && !found.ids.has(decodeURIComponent(target.hash.slice(1)))) problems.push(`${from} links to ${href}, but that heading does not exist`);
  }
}

console.log(`${Object.keys(legacy).length} old addresses, ${anchors} old heading links, ${links} links on ${pages.length} pages`);
if (problems.length) {
  console.error(`\n${problems.length} problems:\n${problems.join('\n')}`);
  process.exit(1);
}
console.log('All of them work.');
process.exit(0);
