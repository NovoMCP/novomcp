'use client';

import { track } from '@vercel/analytics';
import { ArrowUp, RotateCcw, Square, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import sections from '@/content/sections.json';
import { MAX_QUESTION, MAX_TURNS, type ChatMessage } from '@/lib/chat';
import { fixSectionLink } from '@/lib/section-links';
import { REPO_URL } from '@/lib/site';

const EXAMPLES = [
  'How do I install the engine on my laptop?',
  'Which tools work without any setup?',
  'How do I connect Claude Desktop?',
];

const PROBLEMS: Record<string, string> = {
  invalid: 'That question could not be sent. Shorten it, or start a new chat.',
  busy: 'The chat is busy. Try again in a minute.',
  limit: 'You have reached the limit of 10 questions in 10 minutes. Try again shortly.',
  day: 'The chat has reached its limit for today. Search still works on every page.',
  paused: 'The chat is paused because its budget has run out. Search still works on every page.',
  unavailable: 'The chat is not available right now. Search still works on every page.',
  refusal: 'The model declined to answer that. Try asking about the NovoMCP tool or setting you need.',
  max_tokens: 'The answer was cut short. Ask for the part you still need.',
  connection: 'The connection dropped. Check your network, then ask again.',
};

/** Answers may only link to these docs, the website and the NovoMCP repositories. */
function AnswerLink({ href: written = '', children }: { href?: string; children?: ReactNode }) {
  const href = fixSectionLink(written, sections);
  if (/^\/(?!\/)/.test(href)) return <Link href={href}>{children}</Link>;
  if (/^https:\/\/((docs\.|www\.)?novomcp\.com|github\.com\/NovoMCP)(\/|$)/.test(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  }
  return <span>{children}</span>;
}

function Feedback({ page }: { page: string }) {
  const [sent, setSent] = useState(false);
  if (sent) return <p className="mt-2 text-[13px] text-fd-muted-foreground">Thanks. Your rating was recorded.</p>;
  const rate = (rating: 'up' | 'down') => {
    track('docs_chat_rating', { rating, page });
    setSent(true);
  };
  return (
    <div className="-ms-2 mt-1 flex">
      <button type="button" className="chat-icon" aria-label="This answer helped" onClick={() => rate('up')}>
        <ThumbsUp aria-hidden className="size-4" />
      </button>
      <button type="button" className="chat-icon" aria-label="This answer did not help" onClick={() => rate('down')}>
        <ThumbsDown aria-hidden className="size-4" />
      </button>
    </div>
  );
}

export function ChatPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController>(null);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Bring a new question to the top, then let the answer grow below it without moving the text being read.
  useEffect(() => {
    if (busy) [...(log.current?.querySelectorAll('[data-question]') ?? [])].at(-1)?.scrollIntoView({ block: 'start' });
  }, [busy]);

  const full = messages.length >= MAX_TURNS * 2;

  async function ask(question: string) {
    const content = question.trim();
    if (!content || busy || full) return;
    const history: ChatMessage[] = [...messages, { role: 'user', content }];
    const controller = new AbortController();
    request.current = controller;
    setMessages(history);
    setDraft('');
    setProblem(undefined);
    setBusy(true);
    track('docs_chat_question', { page: pathname });

    let answer = '';
    let issue: string | undefined;
    try {
      const response = await fetch('/api/chat/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history, page: pathname.endsWith('/') ? pathname : `${pathname}/` }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        issue = (await response.json().catch(() => null))?.problem ?? 'unavailable';
      } else {
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let pending = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const lines = (pending + value).split('\n');
          pending = lines.pop()!;
          for (const line of lines) {
            const event = JSON.parse(line);
            if (event.text) {
              answer += event.text;
              setMessages([...history, { role: 'assistant', content: answer }]);
            }
            if (event.problem) issue = event.problem;
            if (event.end && event.end !== 'end') issue = event.end;
          }
        }
      }
    } catch {
      if (!controller.signal.aborted) issue = 'connection';
    }
    if (request.current !== controller) return; // a new chat was started meanwhile
    if (!answer.trim()) {
      // Give the question back, so nothing has to be typed again.
      setMessages(messages);
      setDraft(content);
      if (!issue && !controller.signal.aborted) issue = 'unavailable';
    }
    setProblem(issue && (PROBLEMS[issue] ?? PROBLEMS.unavailable));
    setBusy(false);
  }

  function reset() {
    request.current?.abort();
    request.current = null;
    setMessages([]);
    setProblem(undefined);
    setBusy(false);
    input.current?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void ask(draft);
    }
  }

  return (
    <section aria-label="Ask the docs" className="chat flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-1 border-b px-4 py-2">
        <h2 className="flex-1 text-[17px] font-semibold">Ask the docs</h2>
        {messages.length > 0 && (
          <button type="button" className="chat-icon" onClick={reset} aria-label="Start a new chat">
            <RotateCcw aria-hidden className="size-4" />
          </button>
        )}
        <button type="button" className="chat-icon -me-2" onClick={onClose} aria-label="Close the chat">
          <X aria-hidden className="size-4.5" />
        </button>
      </header>

      <div ref={log} className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
        {messages.length === 0 && (
          <>
            <p className="text-sm text-fd-muted-foreground">
              Ask about installing or using NovoMCP. Answers come from an AI model that reads these docs, with links to the
              pages it used.
            </p>
            <ul className="mt-5 space-y-2">
              {EXAMPLES.map((example) => (
                <li key={example}>
                  <button type="button" className="chat-example" onClick={() => void ask(example)}>
                    {example}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {messages.map((message, i) =>
          message.role === 'user' ? (
            <p key={i} data-question className="chat-question">
              <span className="sr-only">You asked: </span>
              {message.content}
            </p>
          ) : (
            <div key={i} className="mb-8">
              <div className="chat-answer">
                <ReactMarkdown remarkPlugins={[remarkGfm]} disallowedElements={['img']} components={{ a: AnswerLink }}>
                  {message.content}
                </ReactMarkdown>
              </div>
              {!(busy && i === messages.length - 1) && <Feedback page={pathname} />}
            </div>
          ),
        )}
        {busy && messages.at(-1)?.role === 'user' && <p className="chat-wait text-sm text-fd-muted-foreground">Reading the docs…</p>}
        <p role="status" className="sr-only">
          {busy ? 'Answering' : messages.at(-1)?.role === 'assistant' ? 'Answer ready' : ''}
        </p>
      </div>

      <form
        className="border-t px-4 pt-3 pb-3"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(draft);
        }}
      >
        {problem && (
          <p role="alert" className="mb-3 text-sm text-fd-foreground">
            {problem}{' '}
            <a href={`${REPO_URL}/issues`} target="_blank" rel="noopener noreferrer" className="text-fd-primary underline underline-offset-3">
              Ask on GitHub
            </a>
          </p>
        )}
        {full && !busy ? (
          <p className="mb-2 text-sm">
            This chat is full.{' '}
            <button type="button" onClick={reset} className="text-fd-primary underline underline-offset-3">
              Start a new chat
            </button>
          </p>
        ) : (
          <div className="chat-field">
            <label htmlFor="docs-chat-question" className="sr-only">
              Your question
            </label>
            <textarea
              ref={input}
              id="docs-chat-question"
              rows={2}
              maxLength={MAX_QUESTION}
              value={draft}
              placeholder="Ask a question"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
            />
            {busy ? (
              <button type="button" className="chat-send" aria-label="Stop answering" onClick={() => request.current?.abort()}>
                <Square aria-hidden className="size-3.5 fill-current" />
              </button>
            ) : (
              <button type="submit" className="chat-send" aria-label="Send question" disabled={!draft.trim()}>
                <ArrowUp aria-hidden className="size-4.5" />
              </button>
            )}
          </div>
        )}
        <p className="mt-2 text-[13px] leading-[18px] text-fd-muted-foreground">
          Answers can be wrong, so check the linked page. Questions go to an AI provider and are not stored by NovoMCP. Leave
          out confidential structures and keys.
        </p>
      </form>
    </section>
  );
}
