import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AuthProvider } from "@/core/auth/provider";
import { QueryProvider } from "@/core/providers/QueryProvider";
import { ThemeProvider } from "@/core/providers/ThemeProvider";

// Fonts ship with the app (app/fonts, SIL Open Font License) rather than via
// next/font/google, so building and running need no call to Google: builds
// work offline and in CI, and a self-hosted install never reaches out for them.
const display = localFont({ src: "./fonts/SchibstedGrotesk-Variable.woff2", weight: "400 900", variable: "--ff-display" });
const text = localFont({ src: "./fonts/Inter-Variable.woff2", weight: "100 900", variable: "--ff-text" });
const mono = localFont({ src: "./fonts/JetBrainsMono-Variable.woff2", weight: "100 800", variable: "--ff-mono" });

// Deployment-configurable public URL for SEO/OpenGraph metadata.
// Local OSS builds default to localhost; hosted deployments set
// NEXT_PUBLIC_SITE_URL to their public origin.
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  title: "NovoMCP",
  description:
    "The computational chemistry engine for drug discovery and materials science.",
  metadataBase: new URL(SITE_URL),
  // The app is an authenticated, non-public surface — keep it out of search
  // indexes even if a URL leaks via a link (robots.txt blocks the crawl; this
  // emits <meta name="robots" content="noindex,nofollow"> as a backstop).
  robots: { index: false, follow: false },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-48.png", sizes: "48x48", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    title: "NovoMCP",
    description:
      "The computational chemistry engine for drug discovery and materials science.",
    siteName: "NovoMCP",
    type: "website",
    url: SITE_URL,
  },
  twitter: {
    card: "summary_large_image",
    title: "NovoMCP",
    description:
      "The computational chemistry engine for drug discovery and materials science.",
  },
};

export const viewport: Viewport = { themeColor: "#0A241C" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('novomcp-theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme:dark)').matches)){document.documentElement.classList.add('dark')}}catch(e){}})()`,
          }}
        />
      </head>
      <body className="antialiased">
        <ThemeProvider>
          <AuthProvider>
            <QueryProvider>
              {children}
            </QueryProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
