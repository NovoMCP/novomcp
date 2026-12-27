// Turns ../docs (MkDocs Markdown, still the source while docs.novomcp.com runs on
// MkDocs) into content/docs (MDX for the site), content/corpus.json (plain
// Markdown for the chat, llms.txt and the .md page addresses) and
// content/sections.json (the heading ids of each page, to check the chat's links).
// All of them are generated on every build and are not committed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(site, '..');
const docs = path.join(repo, 'docs');
const out = path.join(site, 'content/docs');
const nav = JSON.parse(fs.readFileSync(path.join(site, 'lib/nav.json'), 'utf8'));
const stories = JSON.parse(fs.readFileSync(path.join(site, 'lib/story-redirects.json'), 'utf8'));

const listed = new Set(nav.groups.flatMap((g) => g.pages));
const CALLOUTS = { note: 'info', info: 'info', tip: 'info', warning: 'warn', danger: 'error', success: 'success' };

/** Same ids as Python-Markdown's toc extension, so links to headings keep working. */
function createSlugger() {
  const used = new Set();
  const slug = (text) => {
    const base = text
      .normalize('NFKD')
      .replace(/[^\x00-\x7f]/g, '')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .toLowerCase()
      .replace(/[-\s]+/g, '-');
    let id = base;
    for (let n = 1; used.has(id) || !id; n++) id = `${base}_${n}`;
    used.add(id);
    return id;
  };
  return { slug, used };
}

const plain = (md) =>
  md
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/\*([^*]+)\*/g, '$1')
    .trim();

function resolveLink(target, file) {
  if (/^([a-z]+:|#|\/)/i.test(target)) return target;
  const [rel, hash] = target.split('#');
  const abs = path.posix.normalize(path.posix.join(path.posix.dirname(file), rel));
  const anchor = hash ? `#${hash}` : '';
  if (abs.startsWith('engineering-stories')) {
    const slug = path.posix.basename(abs, '.md');
    const url = stories[slug === 'README' || slug === 'engineering-stories' ? '' : slug];
    if (!url) throw new Error(`${file}: no redirect for story link ${target}`);
    return url;
  }
  if (abs.startsWith('..') || !abs.endsWith('.md')) {
    throw new Error(`${file}: link ${target} does not point at a docs page`);
  }
  const slug = abs.replace(/\.md$/, '').replace(/(^|\/)(README|index)$/, '');
  return (slug ? `/${slug}/` : '/') + anchor;
}

/** Applies fn to the parts of a line outside `code spans`. */
const outsideCode = (line, fn) =>
  line
    .split(/(`+[^`]+`+)/)
    .map((part, i) => (i % 2 ? part : fn(part)))
    .join('');

function rewriteLinks(line, file) {
  // Link targets never contain code, but link labels often do, so work on the whole line.
  return line.replace(/\]\(([^)\s]+)\)/g, (_, t) => `](${resolveLink(t, file)})`);
}

const escapeMdx = (line) =>
  outsideCode(line, (s) =>
    s
      .replace(/<(https?:\/\/[^>\s]+)>/g, '[$1]($1)')
      .replace(/[{}]/g, '\\$&')
      .replace(/<(?!br\s*\/?>)/g, '&lt;'),
  );

const attr = (s) => JSON.stringify(s).replace(/</g, '&lt;');
const attrText = (s) => `{${JSON.stringify(plain(s))}}`;

function dedentBlock(lines, i) {
  const body = [];
  while (i < lines.length && (/^( {4}|\t)/.test(lines[i]) || !lines[i].trim())) {
    body.push(lines[i].replace(/^( {4}|\t)/, ''));
    i++;
  }
  while (body.length && !body.at(-1).trim()) body.pop();
  while (body.length && !body[0].trim()) body.shift();
  return [body, i];
}

/** mode 'mdx' for the site, 'md' for plain Markdown readers. */
function render(lines, ctx, mode) {
  const res = [];
  const defined = new Set(lines.flatMap((l) => l.match(/^\[([^\]]+)\]: /)?.[1] ?? []));
  for (let i = 0; i < lines.length; ) {
    const line = lines[i];

    const fence = line.match(/^(\s*)(`{3,}|~{3,})(.*)$/);
    if (fence) {
      const close = new RegExp(`^\\s*${fence[2][0]}{${fence[2].length},}\\s*$`);
      const block = [line];
      i++;
      while (i < lines.length && !close.test(lines[i])) block.push(lines[i++]);
      if (i >= lines.length) throw new Error(`${ctx.file}: code block is never closed`);
      block.push(lines[i++]);
      if (mode === 'mdx' && fence[3].trim() === 'mermaid') {
        res.push(`<Mermaid chart={${JSON.stringify(block.slice(1, -1).join('\n'))}} />`);
      } else res.push(...block);
      continue;
    }

    const include = line.match(/^--8<-- "([^"]+)"$/);
    if (include) {
      const text = fs.readFileSync(path.join(repo, include[1]), 'utf8').replace(/^# .*\n/, '');
      res.push(...render(text.split('\n'), ctx, mode));
      i++;
      continue;
    }

    const callout = line.match(/^!!! (\w+)(?: "(.*)")?$/);
    if (callout) {
      const [body, next] = dedentBlock(lines, i + 1);
      i = next;
      const title = callout[2] ?? callout[1][0].toUpperCase() + callout[1].slice(1);
      const type = CALLOUTS[callout[1]];
      if (!type) throw new Error(`${ctx.file}: unknown callout type ${callout[1]}`);
      const inner = render(body, ctx, mode);
      if (mode === 'mdx') res.push(`<Callout type="${type}" title=${attrText(title)}>`, '', ...inner, '', '</Callout>', '');
      else res.push(`> **${title}**`, '>', ...inner.map((l) => `> ${l}`.trimEnd()), '');
      continue;
    }

    if (/^=== "/.test(line)) {
      const tabs = [];
      while (i < lines.length && /^=== "/.test(lines[i])) {
        const label = lines[i].match(/^=== "(.*)"$/)[1];
        const [body, next] = dedentBlock(lines, i + 1);
        i = next;
        tabs.push({ label, body: render(body, ctx, mode) });
      }
      if (mode === 'mdx') {
        res.push(`<Tabs items={${JSON.stringify(tabs.map((t) => t.label))}}>`, '');
        for (const t of tabs) res.push(`<Tab value=${attrText(t.label)}>`, '', ...t.body, '', '</Tab>', '');
        res.push('</Tabs>', '');
      } else for (const t of tabs) res.push(`**${t.label}**`, '', ...t.body, '');
      continue;
    }

    if (/^<div class="grid cards" markdown>$/.test(line)) {
      const end = lines.indexOf('</div>', i);
      const cards = lines
        .slice(i + 1, end)
        .join('\n')
        .split(/^- /m)
        .slice(1)
        .map((c) => {
          const title = c.match(/^__(?::[\w-]+: )?(.+?)__/)[1];
          const [, , target] = c.match(/\[(.+?)(?: :[\w-]+:)?\]\(([^)]+)\)/).map((s) => s.trim());
          const text = c.split('---')[1].split(/\[/)[0].trim();
          return { title, text, href: resolveLink(target, ctx.file) };
        });
      i = end + 1;
      if (mode === 'mdx') {
        res.push('<Cards>', ...cards.map((c) => `<Card title=${attr(c.title)} href=${attr(c.href)} description=${attr(c.text)} />`), '</Cards>');
      } else res.push(...cards.map((c) => `- [${c.title}](${c.href}): ${c.text}`));
      continue;
    }

    // A line holding nothing but `<span id="…" />` is a legacy anchor: the old
    // id of a heading that has since been renamed, kept so the address the
    // MkDocs site published still lands on its section (see
    // scripts/legacy-addresses.json). It goes to the site as written, and is
    // left out of the markdown the chat reads, where an empty span is noise.
    const legacyAnchor = line.match(/^<span id="[a-z0-9-]+"\s*\/>$/);
    if (legacyAnchor) {
      if (mode === 'mdx') res.push(line);
      i++;
      continue;
    }

    const heading = line.match(/^(#{2,6}) (.+?)\s*#*$/);
    let text = rewriteLinks(line, ctx.file);
    if (mode === 'mdx') {
      text = escapeMdx(text);
      if (heading) {
        // The site makes every heading a link to itself, and a link cannot hold another
        // one, so a version such as [1.2.0] in the changelog becomes plain text.
        text = text.replace(/\[([^\]]+)\](?!\()/g, (all, label) => (defined.has(label) ? label : all));
        text = `${text} [#${ctx.slug(plain(heading[2]))}]`;
      }
    }
    res.push(text);
    i++;
  }
  return res;
}

function describe(md) {
  const para = md
    .replace(/^```[\s\S]*?^```/gm, '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .find((p) => p && !/^(#|\||[-*] |\d+\.|>|!!!|<|\*\*[^*]+:\*\*|---|===)/.test(p));
  const text = plain((para ?? '').replace(/\s+/g, ' '));
  if (text.length <= 160) return text;
  const cut = text.slice(0, 160);
  const stop = cut.lastIndexOf('. ');
  return stop > 60 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

fs.rmSync(path.join(site, 'content'), { recursive: true, force: true });
const corpus = [];
const sections = {};
const found = fs
  .readdirSync(docs, { recursive: true })
  .map((f) => f.split(path.sep).join('/'))
  .filter((f) => f.endsWith('.md') && !f.startsWith('engineering-stories/'))
  .sort();

for (const file of found) {
  const key = file.replace(/\.md$/, '').replace(/(^|\/)README$/, '$1index');
  if (!listed.has(key)) throw new Error(`docs/${file} is not in docs-site/lib/nav.json`);
  const raw = fs.readFileSync(path.join(docs, file), 'utf8').replace(/\r\n/g, '\n');
  const h1 = raw.match(/^# (.+)$/m);
  if (!h1) throw new Error(`docs/${file} has no title`);
  const lines = raw.slice(h1.index + h1[0].length + 1).split('\n');
  const title = plain(h1[1]);
  const { slug, used } = createSlugger();
  const titleId = slug(title); // MkDocs gives the page title an id too
  const mdx = render(lines, { file, slug }, 'mdx').join('\n');
  const md = render(lines, { file, slug: null }, 'md').join('\n').trim();
  const bare = key.replace(/(^|\/)index$/, '');
  const front = { title, titleId, navTitle: nav.labels[key], description: describe(md), sourceFile: `docs/${file}` };
  const dest = path.join(out, `${key}.mdx`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(
    dest,
    `---\n${Object.entries(front).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n')}\n---\n\n${mdx}`,
  );
  const url = bare ? `/${bare}/` : '/';
  sections[url] = [...used];
  corpus.push({ key, url, title, description: front.description, markdown: `# ${title}\n\n${md}\n` });
}

for (const key of listed) {
  if (!corpus.some((p) => p.key === key)) throw new Error(`lib/nav.json lists ${key}, which has no file in docs/`);
}

// Menu order, so the chat prompt and llms.txt read in the same order as the site.
const order = [...listed];
corpus.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
fs.writeFileSync(path.join(site, 'content/corpus.json'), JSON.stringify(corpus));
fs.writeFileSync(path.join(site, 'content/sections.json'), JSON.stringify(sections));
fs.writeFileSync(
  path.join(out, 'meta.json'),
  JSON.stringify({ pages: nav.groups.flatMap((g) => [`---${g.title}---`, ...g.pages]) }, null, 2),
);
console.log(`docs-site: ${corpus.length} pages, ${corpus.reduce((n, p) => n + p.markdown.length, 0)} characters`);
