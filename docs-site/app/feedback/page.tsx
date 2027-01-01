import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FeedbackForm } from '@/components/feedback-form';
import { feedbackKey } from '@/lib/feedback';

const title = 'Tell us how setup went';
const description = 'Six short questions about installing NovoMCP. It takes about a minute, and you need no account.';

export const metadata: Metadata = { title, description, alternates: { canonical: '/feedback/' } };

export default function FeedbackPage() {
  const accessKey = feedbackKey();
  if (!accessKey) notFound();

  return (
    <main className="[grid-area:main] mx-auto w-full max-w-xl px-6 py-12">
      <h1 className="text-3xl font-semibold">{title}</h1>
      <p className="mt-4 text-fd-muted-foreground">
        Six short questions, about a minute. Only the first needs an answer, and you need no account.
      </p>
      <FeedbackForm accessKey={accessKey} />
    </main>
  );
}
