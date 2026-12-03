import type { Lang, Locale } from '@/locales';
import { jsonLd, pageURL } from '@/lib/seo';
import type { Product, SEO, Settings } from '@/lib/site';
import type { SEOSettings } from '@/lib/seo-settings';
import { hasSchemaType } from '@/lib/structured-data';

export default function JsonLd({ page, locale, content, settings, seo, products, product, brand, pageName, crumbs: extraCrumbs = [], graph: extraGraph = [] }: {
  page: string;
  locale: Lang;
  content: Locale;
  settings: Settings;
  seo?: SEO;
  products: Product[];
  product?: Product;
  brand?: SEOSettings;
  /** The breadcrumb name of a page the site copy does not name, such as the blog. */
  pageName?: string;
  /** Breadcrumbs after the page itself, such as an article in the blog. */
  crumbs?: { name: string; url: string }[];
  /** More structured data for the page, such as an article. */
  graph?: object[];
}) {
  const base = pageURL('home', 'hy');
  const logo = new URL('/logo.jpg', base).href;
  const share = brand?.shareImage ? new URL(brand.shareImage, base).href : undefined;
  const business = {
    '@type': 'LocalBusiness',
    '@id': base + '#business',
    name: settings.businessName,
    description: content.hero.subtitle,
    url: base,
    telephone: settings.phone,
    image: share ? [share, logo] : logo,
    logo,
    address: {
      '@type': 'PostalAddress', addressLocality: settings.city, addressCountry: 'AM',
      ...(brand?.streetAddress ? { streetAddress: brand.streetAddress } : {}),
      ...(brand?.postalCode ? { postalCode: brand.postalCode } : {}),
    },
    ...(brand?.latitude && brand.longitude ? { geo: { '@type': 'GeoCoordinates', latitude: Number(brand.latitude), longitude: Number(brand.longitude) } } : {}),
    ...(brand?.openingHours?.length ? { openingHours: brand.openingHours } : {}),
    ...(brand?.priceRange ? { priceRange: brand.priceRange } : {}),
    ...(brand?.socialProfiles?.length ? { sameAs: brand.socialProfiles } : {}),
    areaServed: { '@type': 'City', name: settings.city },
    currenciesAccepted: 'AMD',
    contactPoint: { '@type': 'ContactPoint', telephone: settings.phone, availableLanguage: ['hy', 'ru', 'en'] },
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: content.nav.services,
      itemListElement: products.map(({ slug, translations }) => ({
        '@type': 'Offer',
        itemOffered: { '@type': 'Service', name: translations[locale].name, url: pageURL('services.' + slug, locale) },
      })),
    },
  };
  const website = {
    '@type': 'WebSite',
    '@id': base + '#website',
    url: base,
    name: settings.businessName,
    inLanguage: ['hy', 'ru', 'en'],
    publisher: { '@id': business['@id'] },
  };
  const graph: object[] = [business, website];
  if (page !== 'home') {
    const crumbs = [{ name: content.nav.home, url: pageURL('home', locale) }];
    if (page.startsWith('services')) crumbs.push({ name: content.nav.services, url: pageURL('services', locale) });
    if (product) crumbs.push({ name: product.translations[locale].name, url: pageURL(page, locale) });
    else if (page !== 'services') {
      const names: Record<string, string> = { pricing: content.nav.pricing, about: content.nav.about, contact: content.nav.contact };
      crumbs.push({ name: names[page] || pageName || page, url: pageURL(page, locale) });
    }
    crumbs.push(...extraCrumbs);
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((crumb, index) => ({ '@type': 'ListItem', position: index + 1, name: crumb.name, item: crumb.url })),
    });
  }
  graph.push(...extraGraph);
  if (product) graph.push({
    '@type': 'Service',
    name: product.translations[locale].name,
    description: product.translations[locale].description,
    url: pageURL(page, locale),
    provider: { '@id': business['@id'] },
    areaServed: business.areaServed,
  });
  // A FAQPage written by hand in the page's JSON-LD replaces the generated one, so search engines see a single FAQPage.
  if (seo?.faqs?.length && !hasSchemaType(seo.jsonLd, 'FAQPage')) graph.push({
    '@type': 'FAQPage',
    mainEntity: seo.faqs.map(({ question, answer }) => ({
      '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  });
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({ '@context': 'https://schema.org', '@graph': graph }) }} />
    {seo?.jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(seo.jsonLd) }} />}
  </>;
}
