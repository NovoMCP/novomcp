import { loader } from 'fumadocs-core/source';
import { metaSchema, pageSchema } from 'fumadocs-core/source/schema';
import { defineDocs } from 'fumadocs-mdx/macro';
import { z } from 'zod';

const docs = defineDocs({
  dir: 'content/docs',
  docs: { schema: pageSchema.extend({ titleId: z.string(), navTitle: z.string(), sourceFile: z.string() }) },
  meta: { schema: metaSchema },
});

const files = docs.toFumadocsSource();
const navTitles = new Map(
  files.files.flatMap((f) => (f.type === 'page' ? [[f.path, f.data.navTitle] as const] : [])),
);

export const source = loader(files, {
  baseUrl: '/',
  pageTree: {
    transformers: [
      {
        file(node, filePath) {
          const name = filePath && navTitles.get(filePath);
          return name ? { ...node, name } : node;
        },
      },
    ],
  },
});
