import { defineConfig } from 'fumadocs-mdx/config';

// Code sits on the forest ground in both themes, so both use the dark palette.
export default defineConfig({
  mdxOptions: {
    rehypeCodeOptions: { themes: { light: 'github-dark', dark: 'github-dark' }, fallbackLanguage: 'text' },
  },
});
