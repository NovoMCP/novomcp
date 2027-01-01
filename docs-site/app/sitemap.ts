import type { MetadataRoute } from 'next';
import { corpus } from '@/lib/corpus';
import { feedbackKey } from '@/lib/feedback';
import { SITE_URL } from '@/lib/site';

export default function sitemap(): MetadataRoute.Sitemap {
  const urls = corpus.map((p) => p.url);
  if (feedbackKey()) urls.push('/feedback/');
  return urls.map((url) => ({ url: `${SITE_URL}${url}` }));
}
