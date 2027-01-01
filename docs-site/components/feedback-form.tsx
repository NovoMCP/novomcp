'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { REPO_URL } from '@/lib/site';

const ENDPOINT = 'https://api.web3forms.com/submit';
const MAX_TEXT = 2000;

const RESULTS = [
  'Yes, I got a result',
  'It started, but something did not work',
  'No, I could not get it running',
  'I have not tried yet',
];
const ROUTES = ['uvx or pip', 'Docker', 'From source', 'novomcp-lite', 'Novo Station (DGX Spark)', 'Something else, or not sure'];
const COMPUTERS = ['macOS', 'Windows', 'Windows with WSL', 'Linux', 'A cloud machine', 'Something else'];

function Choice({ name, label, options }: { name: string; label: string; options: string[] }) {
  return (
    <div>
      <label htmlFor={`feedback-${name}`} className="feedback-label">
        {label}
      </label>
      <select id={`feedback-${name}`} name={name} defaultValue="" className="feedback-field">
        <option value="">Choose one</option>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </div>
  );
}

function LongAnswer({ name, label, rows }: { name: string; label: string; rows: number }) {
  return (
    <div>
      <label htmlFor={`feedback-${name}`} className="feedback-label">
        {label}
      </label>
      <textarea id={`feedback-${name}`} name={name} rows={rows} maxLength={MAX_TEXT} className="feedback-field" />
    </div>
  );
}

export function FeedbackForm({ accessKey }: { accessKey: string }) {
  const [state, setState] = useState<'open' | 'sending' | 'failed' | 'sent'>('open');
  const thanks = useRef<HTMLParagraphElement>(null);

  // The form is gone once it is sent, so move the focus to what replaced it.
  useEffect(() => {
    if (state === 'sent') thanks.current?.focus();
  }, [state]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === 'sending') return;
    const answers = Object.fromEntries(
      [...new FormData(event.currentTarget)].flatMap(([name, value]) => {
        const text = String(value).trim();
        return text ? [[name, text]] : [];
      }),
    );
    if (answers.botcheck) return setState('sent');
    // The docs page that the reader came from, when they followed the link at its foot.
    const page = new URLSearchParams(window.location.search).get('page');
    if (page && /^\/[\w/-]{0,120}$/.test(page)) answers.docs_page = page;

    setState('sending');
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ access_key: accessKey, subject: 'Setup feedback - NovoMCP docs', ...answers }),
        signal: AbortSignal.timeout(20_000),
      });
      const reply = await response.json().catch(() => null);
      setState(response.ok && reply?.success ? 'sent' : 'failed');
    } catch {
      setState('failed');
    }
  }

  if (state === 'sent') {
    return (
      <p ref={thanks} tabIndex={-1} role="status" className="mt-8 font-medium">
        Thank you. Your answers are on their way to the NovoMCP team.
      </p>
    );
  }

  return (
    <form onSubmit={send} className="mt-8 space-y-7">
      <fieldset>
        <legend className="feedback-label">1. Did you get NovoMCP working? (required)</legend>
        {RESULTS.map((option) => (
          <label key={option} className="feedback-option">
            <input type="radio" name="result" value={option} required />
            {option}
          </label>
        ))}
      </fieldset>
      <Choice name="install_route" label="2. How did you install it?" options={ROUTES} />
      <Choice name="computer" label="3. Which computer did you use?" options={COMPUTERS} />
      <LongAnswer name="what_got_in_the_way" label="4. What got in your way, or would have made it easier?" rows={4} />
      <LongAnswer name="wants_to_use_it_for" label="5. What would you like to use NovoMCP for?" rows={3} />
      <div>
        <label htmlFor="feedback-email" className="feedback-label">
          6. Your email, if you would like a reply
        </label>
        <input id="feedback-email" name="email" type="email" autoComplete="email" maxLength={200} className="feedback-field" />
      </div>
      {/* People never see this box, so only a bot ticks it, and then nothing is sent. */}
      <input type="checkbox" name="botcheck" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ display: 'none' }} />

      <div>
        {state === 'failed' && (
          <p role="alert" className="mb-4 text-sm">
            Your answers were not sent, and they are still here. Try again in a minute, or{' '}
            <a href={`${REPO_URL}/issues`} target="_blank" rel="noopener noreferrer" className="text-fd-primary underline underline-offset-3">
              tell us on GitHub
            </a>
            .
          </p>
        )}
        <button type="submit" aria-disabled={state === 'sending'} className="ask-button feedback-send">
          {state === 'sending' ? 'Sending…' : 'Send feedback'}
        </button>
        <p className="mt-4 text-[13px] leading-[18px] text-fd-muted-foreground">
          Your answers reach the NovoMCP team by email through Web3Forms, which keeps a copy. Leave out confidential
          structures, keys and passwords.
        </p>
      </div>
    </form>
  );
}
