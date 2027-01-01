'use client';

import type { Root } from 'fumadocs-core/page-tree';
import { DocsLayout } from 'fumadocs-ui/layouts/notebook';
import { MessageCircle } from 'lucide-react';
import Image from 'next/image';
import { useCallback, useState, type ReactNode } from 'react';
import { ChatPanel } from './chat-panel';
import { REPO_URL } from '@/lib/site';

function AskButton({ open, onClick, className = '' }: { open: boolean; onClick: () => void; className?: string }) {
  return (
    <button type="button" aria-expanded={open} onClick={onClick} className={`ask-button ${className}`}>
      <MessageCircle aria-hidden className="size-4" />
      Ask the docs
    </button>
  );
}

interface ShellProps {
  tree: Root;
  chat: boolean;
  feedback: boolean;
  children: ReactNode;
}

export function DocsShell({ tree, chat, feedback, children }: ShellProps) {
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const close = useCallback(() => setOpen(false), []);

  return (
    <DocsLayout
      tree={tree}
      githubUrl={REPO_URL}
      nav={{
        mode: 'top',
        title: (
          <>
            <Image src="/brand/novomcp-lockup-on-forest.svg" alt="NovoMCP" width={132} height={26} priority />
            <span className="border-s border-fd-border ps-3 text-sm font-medium text-fd-muted-foreground">Docs</span>
          </>
        ),
      }}
      links={[
        { text: 'novomcp.com', url: 'https://novomcp.com', external: true },
        ...(feedback ? [{ text: 'Feedback', url: '/feedback/' }] : []),
        ...(chat ? [{ type: 'custom' as const, on: 'nav' as const, children: <AskButton open={open} onClick={toggle} /> }] : []),
      ]}
      sidebar={{ collapsible: false }}
      aiChat={chat ? { open, onOpenChange: setOpen, panel: <ChatPanel open={open} onClose={close} /> } : undefined}
    >
      {children}
      {chat && !open && <AskButton open={open} onClick={toggle} className="ask-button-floating" />}
    </DocsLayout>
  );
}
