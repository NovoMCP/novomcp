import type { MetadataRoute } from 'next';
import { corpus } from '@/lib/corpus';
import { SITE_URL } from '@/lib/site';

export default function sitemap(): MetadataRoute.Sitemap {
  return corpus.map((p) => ({ url: `${SITE_URL}${p.url}` }));
}
