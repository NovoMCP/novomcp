import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Analytics } from '@vercel/analytics/next';
import { RootProvider } from 'fumadocs-ui/provider/next';
import { DocsShell } from '@/components/docs-shell';
import { chatEnabled } from '@/lib/chat-client';
import { feedbackKey } from '@/lib/feedback';
import { display, mono, text } from '@/lib/fonts';
import { SITE_DESCRIPTION, SITE_URL } from '@/lib/site';
import { source } from '@/lib/source';
import './global.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'NovoMCP docs', template: '%s | NovoMCP docs' },
  description: SITE_DESCRIPTION,
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon-16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-48.png', sizes: '48x48', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
};

export const viewport: Viewport = { themeColor: '#0A241C' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable} ${mono.variable}`} suppressHydrationWarning>
      <body className="flex min-h-screen flex-col">
        <RootProvider>
          <DocsShell tree={source.getPageTree()} chat={chatEnabled()} feedback={feedbackKey() !== undefined}>
            {children}
          </DocsShell>
        </RootProvider>
        <Analytics />
      </body>
    </html>
  );
}
