import { notFound } from 'next/navigation';
import SEOTextBody from '@/components/SEOTextBody';
import Home from '@/components/public-pages/home';
import Services from '@/components/public-pages/services';
import Pricing from '@/components/public-pages/pricing';
import About from '@/components/public-pages/about';
import Contact from '@/components/public-pages/contact';
import ServicePageTemplate from '@/components/ServicePageTemplate';
import JsonLd from '@/components/JsonLd';
import { HeadingProvider } from '@/components/PageHeading';
import PostListing, { listedPosts, listingState } from '@/components/posts/PostListing';
import PostView, { PostStrip } from '@/components/posts/PostView';
import { loadCatalog, loadPost, loadPostsSafe, loadRedirectSources, loadSEO, loadSite } from '@/lib/public-api';
import { metadataFor, pageSEO, pageURL } from '@/lib/seo';
import { listingGraph, postGraph, postMetadata } from '@/lib/post-seo';
import { kindOfSegment, listingPages, postLabels, postLocales, postText, postURL, type ListingPage } from '@/lib/posts';
import { isLanguage, pages } from '@/lib/site';
import { emptySEOSettings, loadSEOSettings } from '@/lib/seo-settings';

const views = { home: Home, services: Services, pricing: Pricing, about: About, contact: Contact };
type Props = { params: Promise<{ locale: string; segments?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const isListing = (page: string): page is ListingPage => listingPages.some((listing) => listing === page);
const one = (value: string | string[] | undefined) => typeof value === 'string' ? value : undefined;

async function pageData({ params, searchParams }: Props) {
  const { locale, segments = [] } = await params;
  if (!isLanguage(locale)) notFound();
  const [products, posts] = await Promise.all([loadCatalog(), loadPostsSafe()]);
  const product = segments.length === 2 && segments[0] === 'services' ?
    products.find(({ slug }) => slug === segments[1]) : undefined;
  const kind = segments.length === 2 ? kindOfSegment(segments[0]) : undefined;
  const post = kind && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(segments[1]) ? await loadPost(kind, segments[1]) : undefined;
  if (kind && !post) notFound();
  const path = '/' + segments.join('/');
  const page = product ? 'services.' + product.slug : post ? segments[0] : Object.keys(pages).find((key) => pages[key] === path);
  if (!page) notFound();
  const query = await searchParams;
  const listingQuery = { category: one(query.category), page: one(query.page) };
  const [site, rows, brand] = await Promise.all([loadSite(locale), loadSEO(page), loadSEOSettings().catch(() => emptySEOSettings)]);
  return { locale, page, ...site, products, product, posts, post: post || undefined, listingQuery, rows, brand, seo: post ? undefined : pageSEO(rows, page, locale) };
}

export async function generateMetadata(props: Props) {
  const [data, redirects] = await Promise.all([pageData(props), loadRedirectSources()]);
  const { locale, page, content, settings, rows, product, brand, post, posts, listingQuery } = data;
  if (post) return postMetadata(post, locale, settings, redirects, brand);
  if (!isListing(page)) return metadataFor(page, locale, content, settings, rows, redirects, product, brand);
  const labels = postLabels[locale];
  const metadata = metadataFor(page, locale, content, settings, rows, redirects, undefined, brand,
    { title: labels.listingTitles[page], description: labels.listingLeads[page] });
  // A section is indexed in the languages it has posts in; filtered and later pages are followed but not indexed.
  const state = listingState(posts, page, locale, listingQuery);
  const filled = (other: typeof locale) => listedPosts(posts, page, other).length > 0;
  const languages = Object.fromEntries(Object.entries(metadata.alternates?.languages || {}).filter(([lang]) => lang === 'x-default' ? filled('hy') : isLanguage(lang) && filled(lang)));
  if (!filled('hy')) {
    const first = (['en', 'ru'] as const).find((lang) => languages[lang]);
    if (first) languages['x-default'] = languages[first];
  }
  const robots = metadata.robots && typeof metadata.robots === 'object' ? metadata.robots : {};
  const index = robots.index !== false && state.all.length > 0 && !state.variant;
  return {
    ...metadata,
    alternates: { ...metadata.alternates, languages: index ? languages : {} },
    robots: { ...robots, index, follow: robots.follow !== false, googleBot: { index, follow: robots.follow !== false, 'max-image-preview': 'large' as const } },
  };
}

export default async function PublicPage(props: Props) {
  const { locale, page, content, settings, seo, products, product, brand, post, posts, listingQuery } = await pageData(props);
  const labels = postLabels[locale];
  if (post) {
    const shown = postText(post, locale)!;
    const listing = page as ListingPage;
    return <>
      <PostView post={post} locale={locale} posts={posts} products={products} settings={settings} />
      <JsonLd page={listing} locale={locale} content={content} settings={settings} products={products} brand={brand}
        pageName={labels.listingTitles[listing]}
        crumbs={[{ name: shown.text.title, url: postURL(post, postLocales(post).includes(locale) ? locale : shown.locale) }]}
        graph={[postGraph(post, locale, settings, pageURL('home', 'hy'))]} />
    </>;
  }
  const listing = isListing(page) ? page : undefined;
  if (listing && listingState(posts, listing, locale, listingQuery).invalid && listingQuery.page && listingQuery.page !== '1') notFound();
  const View = views[page as keyof typeof views];
  const body = seo?.bodyMarkdown ?? seo?.body;
  const localPosts = posts.filter((item) => item.translations[locale]?.title);
  const servicePosts = product ? localPosts.filter((item) => item.productSlugs.includes(product.slug)) : [];
  return <>
    <HeadingProvider heading={seo?.h1}>
      {listing ? <PostListing page={listing} locale={locale} posts={posts} query={listingQuery} /> :
        product ? <ServicePageTemplate product={product} /> : <View />}
    </HeadingProvider>
    {page === 'home' && <PostStrip posts={localPosts} locale={locale} title={labels.latest} lead={labels.latestLead} />}
    {servicePosts.length > 0 && <PostStrip posts={servicePosts} locale={locale} title={labels.articlesForService} />}
    {seo && (seo.intro || body || !!seo.faqs?.length) && (
      <section className="mx-auto max-w-4xl space-y-5 px-6 py-12 text-gray-700">
        {seo.intro && <p className="text-lg font-medium">{seo.intro}</p>}
        {body && (seo.bodyMarkdown == null ? <p className="whitespace-pre-line">{body}</p> :
          <SEOTextBody markdown={body} />
        )}
        {seo.faqs?.map(({ question, answer }, index) => (
          <details key={index} className="rounded-xl border border-gray-200 p-4">
            <summary className="cursor-pointer font-semibold text-gray-900">{question}</summary>
            <p className="mt-3 whitespace-pre-line">{answer}</p>
          </details>
        ))}
      </section>
    )}
    <JsonLd page={page} locale={locale} content={content} settings={settings} seo={seo} products={products} product={product} brand={brand}
      pageName={listing ? labels.listingTitles[listing] : undefined}
      graph={listing ? [listingGraph(listing, locale, listedPosts(posts, listing, locale))] : []} />
  </>;
}
