import type { MetadataRoute } from 'next';
import { loadSite } from '@/lib/public-api';
import { siteURL } from '@/lib/site';

export default async function robots(): Promise<MetadataRoute.Robots> {
  const { settings } = await loadSite('hy');
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/admin'] },
    sitemap: settings.siteIndexable ? new URL('/sitemap.xml', siteURL).href : undefined,
  };
}
