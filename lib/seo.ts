import type { Metadata } from 'next';
import type { Lang, Locale } from '@/locales';
import { defaults } from './seo-defaults';
import type { SEOSettings } from './seo-settings';
import { languages, localPath, pages, servicePath, siteURL, type Product, type SEO, type Settings } from './site';

const ogLocales = { hy: 'hy_AM', ru: 'ru_RU', en: 'en_US' };

export function pageURL(page: string, locale: Lang) {
  const path = page.startsWith('services.') ? servicePath(page.slice('services.'.length)) : pages[page];
  return new URL(localPath(path, locale), siteURL).href;
}
export function pageSEO(rows: SEO[], page: string, locale: Lang) {
  return rows.find((row) => row.page === page && row.locale === locale);
}
export function isIndexable(row: SEO | undefined, settings: Settings) {
  return settings.siteIndexable && !row?.noindex;
}
function validURL(value?: string) {
  if (!value) return undefined;
  try { return new URL(value, siteURL).href; }
  catch { return undefined; }
}

export function canonicalURL(page: string, locale: Lang, row?: SEO) {
  return validURL(row?.canonical) || pageURL(page, locale);
}
export function alternates(page: string, rows: SEO[], settings: Settings, redirects: ReadonlySet<string>) {
  const urls: Record<string, string> = {};
  for (const locale of languages) {
    const row = pageSEO(rows, page, locale);
    const url = pageURL(page, locale);
    if (!redirects.has(url) && isIndexable(row, settings) && canonicalURL(page, locale, row) === url) {
      urls[locale] = url;
    }
  }
  if (urls.hy) urls['x-default'] = urls.hy;
  return urls;
}

/** The title and introduction a fixed page shows, used when its SEO fields are empty. */
export function pageCopy(page: string, t: Locale) {
  switch (page) {
    case 'about': return { title: t.aboutPage.title, description: t.aboutPage.lead, name: t.ui.nav.about };
    case 'contact': return { title: t.contactPage.title, description: t.contactPage.lead, name: t.ui.nav.contact };
    case 'terms': return { title: t.legal.terms.title, description: t.legal.terms.lead, name: t.legal.terms.title };
    case 'privacy': return { title: t.legal.privacy.title, description: t.legal.privacy.lead, name: t.legal.privacy.title };
    default: return { title: t.home.hero.title, description: t.home.hero.subtitle, name: t.ui.nav.home };
  }
}

export function metadataFor(page: string, locale: Lang, t: Locale, s: Settings, rows: SEO[], redirects: ReadonlySet<string>, product?: Product, brand?: SEOSettings,
  fallback?: { title: string; description: string }): Metadata {
  const row = pageSEO(rows, page, locale);
  const detail = product?.translations[locale];
  const copy = pageCopy(page, t);
  const localizedTitle = fallback ? fallback.title : detail ? detail.name : copy.title;
  const localizedDescription = fallback?.description || detail?.description || copy.description;
  const original = defaults[page];
  const title = row?.title || (!product && locale === 'en' && typeof original?.title === 'string' ?
    original.title : localizedTitle + ' | ' + s.businessName);
  const description = row?.description || (!product && locale === 'en' && original?.description) || localizedDescription;
  const canonical = canonicalURL(page, locale, row);
  const index = isIndexable(row, s);
  const alternateUrls = index && canonical === pageURL(page, locale) ? alternates(page, rows, s, redirects) : {};
  const previewTitle = row?.ogTitle || title;
  const previewDescription = row?.ogDescription || description;
  const shareImage = validURL(brand?.shareImage);
  const image = validURL(row?.ogImage) || validURL(product?.image) || shareImage || new URL('/logo.jpg', siteURL).href;
  // Library share images are checked to be 1200×630 or larger, so their size can be declared.
  const images = image === shareImage && brand?.shareImage.startsWith('/api/public/media/') ? [{ url: image, width: 1200, height: 630 }] : [image];
  return {
    metadataBase: new URL(siteURL),
    title: { absolute: title },
    description,
    keywords: original?.keywords,
    alternates: { canonical, languages: alternateUrls },
    robots: { index, follow: !row?.nofollow && index, googleBot: { index, follow: !row?.nofollow && index, 'max-image-preview': 'large' } },
    openGraph: { type: 'website', title: previewTitle, description: previewDescription, url: canonical, siteName: s.businessName,
      locale: ogLocales[locale], alternateLocale: languages.filter((other) => other !== locale && alternateUrls[other]).map((other) => ogLocales[other]),
      images },
    twitter: { card: 'summary_large_image', title: previewTitle, description: previewDescription, images: [image],
      site: brand?.twitterHandle || undefined },
    icons: { icon: '/logo.jpg', apple: '/logo.jpg' },
  };
}

export function jsonLd(value: object) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
