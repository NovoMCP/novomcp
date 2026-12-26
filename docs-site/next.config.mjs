import { readFileSync } from 'node:fs';
import { createMDX } from 'fumadocs-mdx/next';

const stories = JSON.parse(readFileSync(new URL('./lib/story-redirects.json', import.meta.url), 'utf8'));

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
  // The MkDocs site ended every address with a slash. Keep it that way.
  trailingSlash: true,
  // The Markdown source sits one level up, in ../docs.
  turbopack: { root: import.meta.dirname },
  async redirects() {
    return [
      // The engineering stories live on the website now.
      ...Object.entries(stories).map(([slug, destination]) => ({
        source: slug ? `/engineering-stories/${slug}` : '/engineering-stories',
        destination,
        permanent: true,
      })),
      { source: '/assets/logo.png', destination: '/brand/novomcp-lockup-on-light.svg', permanent: true },
      { source: '/assets/favicon.png', destination: '/favicon.png', permanent: true },
    ];
  },
  async rewrites() {
    return [{ source: '/:path*.md', destination: '/md/:path*' }];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default createMDX()(config);
