import { languages, siteURL } from '@/lib/site';
import { xml, xmlResponse } from '@/lib/sitemap';
import { loadSite } from '@/lib/public-api';

export async function GET() {
  const { settings } = await loadSite('hy');
  const entries = settings.siteIndexable ? languages.map((lang) =>
    '<sitemap><loc>' + xml(new URL('/sitemaps/' + lang + '.xml', siteURL).href) + '</loc></sitemap>',
  ).join('\n') : '';
  return xmlResponse('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + entries + '</sitemapindex>');
}
