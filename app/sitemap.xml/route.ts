import { languages, siteURL } from '@/lib/site';
import { unavailableOnError, xml, xmlResponse } from '@/lib/sitemap';
import { loadSite } from '@/lib/public-api';
import { loadSEOSettings } from '@/lib/seo-settings';

export function GET() {
  return unavailableOnError(build);
}

async function build() {
  const [{ settings }, seo] = await Promise.all([loadSite('hy'), loadSEOSettings()]);
  const files = settings.siteIndexable ? [...languages, ...(seo.sitemapExtraURLs?.length ? ['extra'] : [])] : [];
  const entries = files.map((name) =>
    '<sitemap><loc>' + xml(new URL('/sitemaps/' + name + '.xml', siteURL).href) + '</loc></sitemap>',
  ).join('\n');
  return xmlResponse('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + entries + '</sitemapindex>');
}
