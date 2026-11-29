import { loadCatalog, loadRedirectSources, loadSEOIndex, loadSite } from '@/lib/public-api';
import { alternates, canonicalURL, isIndexable, pageSEO, pageURL } from '@/lib/seo';
import { catalogPages, isLanguage } from '@/lib/site';
import { xml, xmlResponse } from '@/lib/sitemap';

export async function GET(_: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: filename } = await params;
  const locale = filename.slice(0, -4);
  if (!filename.endsWith('.xml') || !isLanguage(locale)) return new Response(null, { status: 404 });
  const [{ settings, updatedAt }, rows, products, redirects] = await Promise.all([loadSite(locale), loadSEOIndex(), loadCatalog(), loadRedirectSources()]);
  const productDates = new Map(products.map(({ slug, updatedAt }) => ['services.' + slug, Date.parse(updatedAt)]));
  const entries = Object.keys(catalogPages(products)).flatMap((page) => {
    const row = pageSEO(rows, page, locale);
    const url = pageURL(page, locale);
    if (redirects.has(url) || !isIndexable(row, settings) || canonicalURL(page, locale, row) !== url) return [];
    const lastModified = new Date(Math.max(Date.parse(updatedAt), productDates.get(page) ?? 0, row ? Date.parse(row.updatedAt) : 0)).toISOString();
    const links = Object.entries(alternates(page, rows, settings, redirects)).map(([lang, href]) =>
      '<xhtml:link rel="alternate" hreflang="' + lang + '" href="' + xml(href) + '"/>',
    ).join('');
    return '<url><loc>' + xml(url) + '</loc><lastmod>' + lastModified + '</lastmod>' + links + '</url>';
  });
  return xmlResponse('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">' + entries.join('\n') + '</urlset>');
}
