# docs-site

The site behind [docs.novomcp.com](https://docs.novomcp.com), with a chat that answers from the docs. It is built from `../docs` and deployed by Vercel; the MkDocs build it replaced was retired on 2026-12-26.

The Markdown in [`../docs`](../docs) stays the source for both. `scripts/sync.mjs` converts it into `content/` at every build, so edit pages in `../docs` and never in `content/`. A new page also needs a line in `lib/nav.json`; the build stops with a message if it is missing.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
```

Restart `npm run dev` after editing `../docs`. The chat is off by default, see [below](#the-chat).

| Command | What it does |
|---|---|
| `npm run build` | Converts the docs and builds the site |
| `npm run check-links` | Checks the build: every address and heading link of the old MkDocs site, and every internal link |
| `npm run type-check` | Checks the TypeScript |
| `npm run test-chat -- <model>` | Asks a model the 40 questions in `tests/chat-questions.ts` and checks the answers. Needs a key and is billed |

## The chat

The chat is off, and its button hidden, until both of these are set. Set them as environment variables, or in `.env.local` on your own machine (copy `.env.example`), then rebuild.

1. `DOCS_CHAT=on`
2. A provider and its key, from this table:

| Provider | Settings |
|---|---|
| Cohere | `DOCS_CHAT_PROVIDER=cohere` and `DOCS_CHAT_API_KEY`. The default model is `command-a-03-2025` |
| Anthropic (Claude) | `DOCS_CHAT_PROVIDER=anthropic` and `DOCS_CHAT_API_KEY`. The default model is `claude-sonnet-5-6` |
| OpenAI | `DOCS_CHAT_PROVIDER=openai`, `DOCS_CHAT_API_KEY` and `DOCS_CHAT_MODEL` |
| Any other server that speaks the OpenAI chat format, such as Ollama at `http://localhost:11434/v1` | `DOCS_CHAT_BASE_URL` and `DOCS_CHAT_MODEL`, and `DOCS_CHAT_API_KEY` if it needs one |

`DOCS_CHAT_MODEL` picks another model, by the provider's own name for it. Each question goes out with a list of all pages and the sections that match it best, about 8,000 tokens in all, so the model needs a context window larger than that. `lib/chat-context.ts` picks the sections by their words, without another service. If you run your own copy of the docs, use your own key.

The rules the model follows are in `lib/chat.ts`. Answers can only link to these docs, novomcp.com and the NovoMCP repositories. The site keeps no record of questions or answers, but the provider handles them under its own terms.

### Test a model

`npm run test-chat -- <model>` needs the provider settings but not `DOCS_CHAT=on`. To run it without a key on your machine, add `DOCS_CHAT_API_KEY` as a repository secret on GitHub and start the **docs-chat-test** workflow. Its log is public and shows the questions and any answers that failed.

## The feedback form

`/feedback/` asks people how setup went, without an account. The page and the links to it stay hidden until `DOCS_FEEDBACK_KEY` is set and the site is rebuilt.

1. On [web3forms.com](https://web3forms.com), create a form for the address that should get the answers, and copy its access key. The key is public by design and ends up in the page.
2. Set how long Web3Forms keeps a copy of the answers. The default is three years.
3. Set `DOCS_FEEDBACK_KEY` to the key and rebuild. In `.env.local`, use a form of your own, because every test sends a real email.

The questions are in `components/feedback-form.tsx`.

## Set it up on Vercel

1. Import the repository and set **Root Directory** to `docs-site`. Leave "Include files outside the root directory" on, because the build reads `../docs` and `../CHANGELOG.md`.
2. Add the chat's variables for the **Preview** environment only. Production serves a public address, so add them there when the chat is ready for the public. Changes apply from the next deployment.
3. Limit spending where the key comes from. When the money runs out, the chat says it is paused and the rest of the site keeps working.
4. In **Firewall**, add a rule with the condition "@vercel/firewall", the rate limit ID `docs-chat`, and a fixed window of 10 requests in 600 seconds per IP address. Until the rule exists, only the site's own backstop in `lib/rate-limit.ts` applies: the same limit, 40 questions a day per IP address and 500 a day in all, counted by each server instance for itself.
5. Turn on **Web Analytics** to count questions and ratings. Only the page and the rating are recorded, never the question or the answer.
