import type { Lang, Locale } from '@/locales';

export const languages = ['hy', 'ru', 'en'] as const;
export const siteURL = process.env.PUBLIC_ORIGIN || 'https://911service.am';

export const pages = {
  home: '/',
  about: '/about',
  contact: '/contact',
  terms: '/terms',
  privacy: '/privacy',
  guides: '/guides',
  blog: '/blog',
  news: '/news',
} as Record<string, string>;

export type ProductTranslation = {
  name: string;
  description: string;
  heroTagline: string;
  waMsg: string;
  problems: { title: string; desc: string }[];
  repairTypes: string[];
  brands: string[];
};

export type Product = {
  id: number;
  slug: string;
  legacyKey?: string | null;
  image: string;
  price: string;
  sortOrder: number;
  published: boolean;
  translations: Record<Lang, ProductTranslation>;
  updatedAt: string;
};

/** Service pages live at the top level of the site, such as /kofei-aparatneri-veranorogum. */
export function servicePath(slug: string) {
  return '/' + slug;
}

export function catalogPages(products: Product[]) {
  return {
    ...pages,
    ...Object.fromEntries(products.map(({ slug }) => ['services.' + slug, servicePath(slug)])),
  };
}

export function isLanguage(value: string): value is Lang {
  return languages.some((language) => language === value);
}

export function localPath(path: string, locale: Lang) {
  const base = path.replace(/^\/(?:hy|ru|en)(?=\/|$)/, '') || '/';
  return locale === 'hy' ? base : '/' + locale + (base === '/' ? '' : base);
}

export type Settings = {
  phone: string;
  phoneLabel: string;
  whatsapp: string;
  businessName: string;
  city: string;
  mapURL: string;
  siteIndexable: boolean;
  bookingEnabled: boolean;
  analyticsID: string;
  serviceImages: Record<string, string>;
};

export type SiteData = { content: Locale; settings: Settings; updatedAt: string };
export type FAQ = { question: string; answer: string };
export type SEO = {
  page: string;
  locale: Lang;
  updatedAt: string;
  title?: string;
  description?: string;
  canonical?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  noindex?: boolean;
  nofollow?: boolean;
  h1?: string;
  intro?: string;
  body?: string;
  bodyMarkdown?: string | null;
  focusKeyword?: string;
  jsonLd?: object | null;
  faqs?: FAQ[] | null;
};
