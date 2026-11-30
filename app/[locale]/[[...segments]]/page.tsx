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
import { loadCatalog, loadRedirectSources, loadSEO, loadSite } from '@/lib/public-api';
import { metadataFor, pageSEO } from '@/lib/seo';
import { isLanguage, pages } from '@/lib/site';
import { emptySEOSettings, loadSEOSettings } from '@/lib/seo-settings';

const views = { home: Home, services: Services, pricing: Pricing, about: About, contact: Contact };
type Props = { params: Promise<{ locale: string; segments?: string[] }> };

async function pageData({ params }: Props) {
  const { locale, segments = [] } = await params;
  if (!isLanguage(locale)) notFound();
  const products = await loadCatalog();
  const product = segments.length === 2 && segments[0] === 'services' ?
    products.find(({ slug }) => slug === segments[1]) : undefined;
  const path = '/' + segments.join('/');
  const page = product ? 'services.' + product.slug : Object.keys(pages).find((key) => pages[key] === path);
  if (!page) notFound();
  const [site, rows, brand] = await Promise.all([loadSite(locale), loadSEO(page), loadSEOSettings().catch(() => emptySEOSettings)]);
  return { locale, page, ...site, products, product, rows, brand, seo: pageSEO(rows, page, locale) };
}

export async function generateMetadata(props: Props) {
  const [{ locale, page, content, settings, rows, product, brand }, redirects] = await Promise.all([pageData(props), loadRedirectSources()]);
  return metadataFor(page, locale, content, settings, rows, redirects, product, brand);
}

export default async function PublicPage(props: Props) {
  const { locale, page, content, settings, seo, products, product, brand } = await pageData(props);
  const View = views[page as keyof typeof views];
  const body = seo?.bodyMarkdown ?? seo?.body;
  return <>
    <HeadingProvider heading={seo?.h1}>
      {product ? <ServicePageTemplate product={product} /> : <View />}
    </HeadingProvider>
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
    <JsonLd page={page} locale={locale} content={content} settings={settings} seo={seo} products={products} product={product} brand={brand} />
  </>;
}
