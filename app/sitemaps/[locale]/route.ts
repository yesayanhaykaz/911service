import { loadCatalog, loadPostsSafe, loadRedirectSources, loadSEOIndex, loadSite } from '@/lib/public-api';
import { postAlternates, postIndexable } from '@/lib/post-seo';
import { kindOfSegment, listingPages, postURL } from '@/lib/posts';
import { alternates, canonicalURL, isIndexable, pageSEO, pageURL } from '@/lib/seo';
import { excludedFromSitemap, loadSEOSettings } from '@/lib/seo-settings';
import { catalogPages, isLanguage, siteURL } from '@/lib/site';
import { unavailableOnError, xml, xmlResponse } from '@/lib/sitemap';

const namespaces = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"';

function absolute(value: string) {
  try { return new URL(value, siteURL).href; }
  catch { return undefined; }
}

export async function GET(_: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: filename } = await params;
  return unavailableOnError(() => build(filename));
}

async function build(filename: string) {
  const name = filename.slice(0, -4);
  if (!filename.endsWith('.xml')) return new Response(null, { status: 404 });
  if (name === 'extra') return extraSitemap();
  if (!isLanguage(name)) return new Response(null, { status: 404 });
  const locale = name;
  const [{ settings, updatedAt }, rows, products, redirects, seo, posts] = await Promise.all([loadSite(locale), loadSEOIndex(), loadCatalog(), loadRedirectSources(), loadSEOSettings(), loadPostsSafe()]);
  const localPosts = posts.filter((post) => post.translations[locale]?.title);
  const listingFor = (page: string) => listingPages.find((listing) => listing === page);
  const productBySlug = new Map(products.map((product) => ['services.' + product.slug, product]));
  const entries = Object.keys(catalogPages(products)).flatMap((page) => {
    const row = pageSEO(rows, page, locale);
    const url = pageURL(page, locale);
    if (redirects.has(url) || !isIndexable(row, settings) || canonicalURL(page, locale, row) !== url) return [];
    if (excludedFromSitemap(url, seo.sitemapExcludePaths)) return [];
    const listing = listingFor(page);
    const listed = listing ? localPosts.filter((post) => post.kind === kindOfSegment(listing)) : [];
    if (listing && !listed.length) return [];
    const product = productBySlug.get(page);
    const lastModified = new Date(Math.max(Date.parse(updatedAt), product ? Date.parse(product.updatedAt) : 0, row ? Date.parse(row.updatedAt) : 0,
      ...listed.map((post) => Date.parse(post.updatedAt)))).toISOString();
    // A section is offered in the languages it has posts in.
    const filled = (lang: string) => !listing || posts.some((post) => post.kind === kindOfSegment(listing) &&
      post.translations[(lang === 'x-default' ? 'hy' : lang) as typeof locale]?.title);
    const links = Object.entries(alternates(page, rows, settings, redirects))
      .filter(([lang, href]) => filled(lang) && !excludedFromSitemap(href, seo.sitemapExcludePaths))
      .map(([lang, href]) => '<xhtml:link rel="alternate" hreflang="' + lang + '" href="' + xml(href) + '"/>').join('');
    const image = product && absolute(product.image);
    const imageTag = image ? '<image:image><image:loc>' + xml(image) + '</image:loc></image:image>' : '';
    return '<url><loc>' + xml(url) + '</loc><lastmod>' + lastModified + '</lastmod>' + links + imageTag + '</url>';
  });
  for (const post of localPosts) {
    const url = postURL(post, locale);
    if (!postIndexable(post, locale, settings) || redirects.has(url) || excludedFromSitemap(url, seo.sitemapExcludePaths)) continue;
    const links = Object.entries(postAlternates(post, settings, redirects))
      .filter(([, href]) => !excludedFromSitemap(href, seo.sitemapExcludePaths))
      .map(([lang, href]) => '<xhtml:link rel="alternate" hreflang="' + lang + '" href="' + xml(href) + '"/>').join('');
    const image = post.coverImage && absolute(post.coverImage);
    const imageTag = image ? '<image:image><image:loc>' + xml(image) + '</image:loc></image:image>' : '';
    entries.push('<url><loc>' + xml(url) + '</loc><lastmod>' + new Date(post.updatedAt).toISOString() + '</lastmod>' + links + imageTag + '</url>');
  }
  return xmlResponse('<urlset ' + namespaces + '>' + entries.join('\n') + '</urlset>');
}

async function extraSitemap() {
  const [{ settings }, seo] = await Promise.all([loadSite('hy'), loadSEOSettings()]);
  const urls = settings.siteIndexable ? (seo.sitemapExtraURLs || []).filter((url) => !excludedFromSitemap(url, seo.sitemapExcludePaths)) : [];
  return xmlResponse('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    urls.map((url) => '<url><loc>' + xml(url) + '</loc></url>').join('\n') + '</urlset>');
}
