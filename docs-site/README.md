# docs-site

The Next.js site meant to replace the MkDocs build of [docs.novomcp.com](https://docs.novomcp.com), with a chat that answers from the docs.

The Markdown in [`../docs`](../docs) stays the source for both. `scripts/sync.mjs` converts it into `content/` at every build, so edit pages in `../docs` and never in `content/`. A new page also needs a line in `lib/nav.json`; the build stops with a message if it is missing.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
```

Restart `npm run dev` after editing `../docs`. For the chat, copy `.env.example` to `.env.local` and set one key.

| Command | What it does |
|---|---|
| `npm run build` | Converts the docs and builds the site |
| `npm run check-links` | Checks the build: every address and heading link of the MkDocs site, and every internal link |
| `npm run type-check` | Checks the TypeScript |
| `npm run test-chat -- <model>` | Asks a model the 40 questions in `tests/chat-questions.ts` and checks the answers. Needs a key and is billed |

## Set it up on Vercel

1. Import the repository and set **Root Directory** to `docs-site`. Leave "Include files outside the root directory" on, because the build reads `../docs` and `../CHANGELOG.md`.
2. Add AI Gateway credits, and set a monthly budget for this project. When the budget runs out, the chat says it is paused and the rest of the site keeps working. On Vercel the chat signs in with the project's own identity, so there is no key to add.
3. In **Firewall**, add a rule with the condition "@vercel/firewall", the rate limit ID `docs-chat`, and a fixed window of 10 requests in 600 seconds per IP address. Until the rule exists, each server instance only counts for itself.
4. Turn on **Web Analytics** to count questions and ratings. Only the page and the rating are recorded, never the question or the answer.

`DOCS_CHAT_MODEL` changes the model. Run `npm run test-chat` against a model before switching to it.

## The chat

`app/api/chat/route.ts` sends the whole of the docs with each question, about 45,000 tokens, which the provider caches. The rules the model follows are in `lib/chat.ts`. Answers can only link to these docs, novomcp.com and the NovoMCP repositories.
