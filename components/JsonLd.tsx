import type { Lang, Locale } from '@/locales';
import { jsonLd, pageURL } from '@/lib/seo';
import type { Product, SEO, Settings } from '@/lib/site';

export default function JsonLd({ page, locale, content, settings, seo, products, product }: {
  page: string;
  locale: Lang;
  content: Locale;
  settings: Settings;
  seo?: SEO;
  products: Product[];
  product?: Product;
}) {
  const base = pageURL('home', 'hy');
  const business = {
    '@type': 'LocalBusiness',
    '@id': base + '#business',
    name: settings.businessName,
    description: content.hero.subtitle,
    url: base,
    telephone: settings.phone,
    image: new URL('/logo.jpg', base).href,
    address: { '@type': 'PostalAddress', addressLocality: settings.city, addressCountry: 'AM' },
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
  const graph: object[] = [business];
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
