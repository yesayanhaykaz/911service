import type { Metadata } from 'next';
import type { Lang } from '@/locales';
import type { SEOSettings } from './seo-settings';
import { listingURL, postLabels, postLocales, postText, postURL, type ListingPage, type Post } from './posts';
import { languages, siteURL, type Settings } from './site';

const ogLocales = { hy: 'hy_AM', ru: 'ru_RU', en: 'en_US' };

function absolute(value?: string) {
  if (!value) return undefined;
  try { return new URL(value, siteURL).href; }
  catch { return undefined; }
}

/** Plain text of a Markdown body, for a description when the editor wrote none. */
export function summary(markdown: string, length = 160) {
  const text = markdown.replace(/```[\s\S]*?```/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '').replace(/[*_`>#|~-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (text.length <= length) return text;
  return text.slice(0, text.lastIndexOf(' ', length - 1) > 80 ? text.lastIndexOf(' ', length - 1) : length - 1).trim() + '…';
}

export function postDescription(post: Post, locale: Lang) {
  const text = postText(post, locale)?.text;
  return text ? text.seoDescription || text.excerpt || summary(text.body) : '';
}

/** Whether a post is indexed in a language: it is written in it, the site is visible and the editor did not hide it. */
export function postIndexable(post: Post, locale: Lang, settings: Settings) {
  return settings.siteIndexable && !post.noindex && !!post.translations[locale]?.title;
}

export function postAlternates(post: Post, settings: Settings, redirects: ReadonlySet<string>) {
  const urls: Record<string, string> = {};
  for (const locale of postLocales(post)) {
    const url = postURL(post, locale);
    if (postIndexable(post, locale, settings) && !redirects.has(url)) urls[locale] = url;
  }
  const fallback = urls.hy || urls.en || urls.ru;
  if (fallback && Object.keys(urls).length) urls['x-default'] = fallback;
  return urls;
}

export function postMetadata(post: Post, locale: Lang, settings: Settings, redirects: ReadonlySet<string>, brand?: SEOSettings): Metadata {
  const shown = postText(post, locale)!;
  const text = shown.text;
  const title = text.seoTitle || text.title + ' | ' + settings.businessName;
  const description = postDescription(post, locale);
  // A language without its own version points search engines at the version it shows.
  const canonical = postURL(post, shown.locale);
  const index = shown.locale === locale && postIndexable(post, locale, settings);
  const alternateUrls = index ? postAlternates(post, settings, redirects) : {};
  const image = absolute(post.coverImage) || absolute(brand?.shareImage) || new URL('/logo.jpg', siteURL).href;
  const tags = text.tags;
  return {
    metadataBase: new URL(siteURL),
    title: { absolute: title },
    description,
    keywords: tags.length ? tags : undefined,
    authors: post.author ? [{ name: post.author }] : undefined,
    alternates: { canonical, languages: alternateUrls },
    robots: { index, follow: true, googleBot: { index, follow: true, 'max-image-preview': 'large' } },
    openGraph: {
      type: 'article', title: text.seoTitle || text.title, description, url: canonical, siteName: settings.businessName,
      locale: ogLocales[shown.locale], alternateLocale: languages.filter((other) => other !== shown.locale && alternateUrls[other]).map((other) => ogLocales[other]),
      images: [{ url: image, alt: text.coverAlt || text.title }],
      publishedTime: post.publishedAt || undefined, modifiedTime: post.updatedAt,
      section: post.category?.names[shown.locale], tags: tags.length ? tags : undefined,
      authors: post.author ? [post.author] : undefined,
    },
    twitter: { card: 'summary_large_image', title: text.seoTitle || text.title, description, images: [image], site: brand?.twitterHandle || undefined },
    icons: { icon: '/logo.jpg', apple: '/logo.jpg' },
  };
}

/** Article structured data: a BlogPosting, a NewsArticle or, for a guide, an Article. */
export function postGraph(post: Post, locale: Lang, settings: Settings, home: string) {
  const shown = postText(post, locale)!;
  const url = postURL(post, shown.locale);
  const image = absolute(post.coverImage);
  return {
    '@type': post.kind === 'news' ? 'NewsArticle' : post.kind === 'blog' ? 'BlogPosting' : 'Article',
    '@id': url + '#article',
    headline: shown.text.title.slice(0, 110),
    description: postDescription(post, locale),
    inLanguage: shown.locale,
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    ...(image ? { image: [image] } : {}),
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
    author: post.author ? { '@type': 'Person', name: post.author } : { '@type': 'Organization', name: settings.businessName, url: home },
    publisher: { '@id': home + '#business' },
    ...(post.category ? { articleSection: post.category.names[shown.locale] } : {}),
    ...(shown.text.tags.length ? { keywords: shown.text.tags.join(', ') } : {}),
    ...(shown.text.readingMinutes ? { timeRequired: 'PT' + shown.text.readingMinutes + 'M' } : {}),
    ...(post.sources.length ? { citation: post.sources.map((source) => source.url || source.title) } : {}),
  };
}

/** The listing as a collection of its posts. */
export function listingGraph(page: ListingPage, locale: Lang, posts: Post[]) {
  const url = listingURL(page, locale);
  return {
    '@type': 'CollectionPage',
    '@id': url + '#collection',
    url,
    name: postLabels[locale].listingTitles[page],
    description: postLabels[locale].listingLeads[page],
    inLanguage: locale,
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: posts.slice(0, 30).map((post, index) => ({ '@type': 'ListItem', position: index + 1, url: postURL(post, locale), name: post.translations[locale]?.title })),
    },
  };
}
