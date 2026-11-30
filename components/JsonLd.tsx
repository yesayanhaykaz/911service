import type { Lang, Locale } from '@/locales';
import { jsonLd, pageURL } from '@/lib/seo';
import type { Product, SEO, Settings } from '@/lib/site';
import type { SEOSettings } from '@/lib/seo-settings';

export default function JsonLd({ page, locale, content, settings, seo, products, product, brand }: {
  page: string;
  locale: Lang;
  content: Locale;
  settings: Settings;
  seo?: SEO;
  products: Product[];
  product?: Product;
  brand?: SEOSettings;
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
      crumbs.push({ name: names[page] || page, url: pageURL(page, locale) });
    }
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((crumb, index) => ({ '@type': 'ListItem', position: index + 1, name: crumb.name, item: crumb.url })),
    });
  }
  if (product) graph.push({
    '@type': 'Service',
    name: product.translations[locale].name,
    description: product.translations[locale].description,
    url: pageURL(page, locale),
    provider: { '@id': business['@id'] },
    areaServed: business.areaServed,
  });
  if (seo?.faqs?.length) graph.push({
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
