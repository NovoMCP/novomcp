import type { ReactNode } from 'react';
import { Check, Minus, TriangleAlert, X, type LucideIcon } from 'lucide-react';

// A status label: always an icon and a word, never color alone.
export type StatusTone = 'success' | 'warning' | 'danger' | 'neutral';

const TONES: Record<StatusTone, { icon: LucideIcon; className: string }> = {
  success: { icon: Check, className: 'bg-success-bg text-success' },
  warning: { icon: TriangleAlert, className: 'bg-warning-bg text-warning' },
  danger: { icon: X, className: 'bg-danger-bg text-danger' },
  neutral: { icon: Minus, className: 'bg-surface text-ink-muted' },
};

export function Status({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  const { icon: Icon, className } = TONES[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${className}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {children}
    </span>
  );
}

export function Tag({ accent, title, children }: { accent?: boolean; title?: string; children: ReactNode }) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${
        accent ? 'bg-accent-bg text-accent' : 'bg-surface text-ink-muted'
      }`}
    >
      {children}
    </span>
  );
}

// Marks one tool call as succeeded or failed, for lists where a label would crowd out the call.
export function CallMark({ failed }: { failed: boolean }) {
  const Icon = failed ? X : Check;
  return (
    <Icon
      role="img"
      aria-label={failed ? 'Failed' : 'Succeeded'}
      className={`inline-block h-4 w-4 shrink-0 ${failed ? 'text-danger' : 'text-success'}`}
    />
  );
}
