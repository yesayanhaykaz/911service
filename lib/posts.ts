import type { Lang } from '@/locales';
import { localPath, siteURL } from './site';

export const postKinds = ['guide', 'blog', 'news'] as const;
export type PostKind = typeof postKinds[number];

/** The URL segment, listing page key and detail prefix of each kind: /guides, /blog and /news. */
export const postSegments: Record<PostKind, 'guides' | 'blog' | 'news'> = { guide: 'guides', blog: 'blog', news: 'news' };
export const listingPages = ['guides', 'blog', 'news'] as const;
export type ListingPage = typeof listingPages[number];
export function kindOfSegment(segment: string): PostKind | undefined {
  return postKinds.find((kind) => postSegments[kind] === segment);
}

export type PostTranslation = {
  title: string;
  excerpt: string;
  body: string;
  seoTitle: string;
  seoDescription: string;
  coverAlt: string;
  tags: string[];
  readingMinutes?: number;
};

export type PostCategory = { id: number; slug: string; names: Record<Lang, string>; sortOrder: number; updatedAt: string };
export type PostSource = { title: string; url: string };
export type Post = {
  id: number;
  kind: PostKind;
  slug: string;
  status: 'draft' | 'published' | 'archived';
  publishedAt: string | null;
  categoryId: number | null;
  category: PostCategory | null;
  author: string;
  coverImage: string;
  featured: boolean;
  noindex: boolean;
  sources: PostSource[];
  relatedIds: number[];
  productSlugs: string[];
  translations: Partial<Record<Lang, PostTranslation>>;
  createdAt: string;
  updatedAt: string;
};

export function postPath(post: Pick<Post, 'kind' | 'slug'>) {
  return '/' + postSegments[post.kind] + '/' + post.slug;
}
export function postURL(post: Pick<Post, 'kind' | 'slug'>, locale: Lang) {
  return new URL(localPath(postPath(post), locale), siteURL).href;
}
export function listingURL(page: ListingPage, locale: Lang) {
  return new URL(localPath('/' + page, locale), siteURL).href;
}
export function postLocales(post: Pick<Post, 'translations'>) {
  return (['hy', 'ru', 'en'] as const).filter((locale) => post.translations[locale]?.title);
}
/** The text shown in a language: its own translation, otherwise Armenian, English, then Russian. */
export function postText(post: Pick<Post, 'translations'>, locale: Lang): { text: PostTranslation; locale: Lang } | undefined {
  for (const candidate of [locale, 'hy', 'en', 'ru'] as const) {
    const text = post.translations[candidate];
    if (text?.title) return { text, locale: candidate };
  }
  return undefined;
}

/** Images in an article may come from the image library, the site itself, or the approved photo hosts. */
export function allowedImage(src: string) {
  if (src.startsWith('/') && !src.startsWith('//')) return true;
  try {
    const url = new URL(src);
    return url.protocol === 'https:' && ['i.pinimg.com', 'images.unsplash.com'].includes(url.hostname);
  } catch { return false; }
}

/** A heading's anchor: lowercase letters and digits in any script, joined by hyphens. */
export function headingID(text: string) {
  return text.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'section';
}
/** The level-2 and level-3 headings of a Markdown body, outside code blocks, for the table of contents. */
export function tableOfContents(markdown: string) {
  const items: { id: string; text: string; level: 2 | 3 }[] = [];
  const seen = new Map<string, number>();
  let fenced = false;
  for (const line of markdown.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const match = !fenced && /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!match) continue;
    const text = match[2].replace(/[*_`~]|\[([^\]]*)\]\([^)]*\)/g, '$1').trim();
    const base = headingID(text);
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    items.push({ id: count ? base + '-' + count : base, text, level: match[1].length as 2 | 3 });
  }
  return items;
}

export function formatDate(value: string, locale: Lang) {
  const tag = { hy: 'hy-AM', ru: 'ru-RU', en: 'en-GB' }[locale];
  return new Intl.DateTimeFormat(tag, { dateStyle: 'long', timeZone: 'Asia/Yerevan' }).format(new Date(value));
}

type Labels = {
  kinds: Record<PostKind, string>;
  listingTitles: Record<ListingPage, string>;
  listingLeads: Record<ListingPage, string>;
  all: string;
  empty: string;
  readMore: string;
  minutes: (n: number) => string;
  by: string;
  published: string;
  updated: string;
  contents: string;
  sources: string;
  related: string;
  relatedServices: string;
  latest: string;
  latestLead: string;
  viewAll: string;
  notTranslated: string;
  previous: string;
  next: string;
  page: (page: number, pages: number) => string;
  ctaTitle: string;
  ctaText: string;
  ctaButton: string;
  categories: string;
  share: string;
  posts: (n: number) => string;
  articlesForService: string;
};

export const postLabels: Record<Lang, Labels> = {
  hy: {
    kinds: { guide: 'Ուղեցույց', blog: 'Բլոգ', news: 'Նորություն' },
    listingTitles: { guides: 'Ուղեցույցներ', blog: 'Բլոգ', news: 'Նորություններ' },
    listingLeads: {
      guides: 'Գործնական խորհուրդներ կենցաղային տեխնիկայի խնամքի, անսարքությունների և վերանորոգման մասին։',
      blog: 'Հոդվածներ սուրճի մեքենաների, կենցաղային տեխնիկայի և մեր վարպետների փորձի մասին։',
      news: '911 Service-ի նորություններն ու հայտարարությունները։',
    },
    all: 'Բոլորը', empty: 'Այս բաժնում դեռ հրապարակումներ չկան։', readMore: 'Կարդալ',
    minutes: (n) => n + ' րոպե ընթերցում', by: 'Հեղինակ՝', published: 'Հրապարակված է', updated: 'Թարմացված է',
    contents: 'Բովանդակություն', sources: 'Աղբյուրներ', related: 'Կարդացեք նաև', relatedServices: 'Կապված ծառայություններ',
    latest: 'Օգտակար հոդվածներ', latestLead: 'Խորհուրդներ և ուղեցույցներ մեր վարպետներից', viewAll: 'Բոլոր հրապարակումները',
    notTranslated: 'Այս հրապարակումը դեռ թարգմանված չէ ձեր ընտրած լեզվով։ Ցուցադրվում է բնօրինակը։',
    previous: 'Նախորդ', next: 'Հաջորդ', page: (p, n) => 'Էջ ' + p + ' / ' + n,
    ctaTitle: 'Տեխնիկան վերանորոգման կարի՞ք ունի', ctaText: 'Մենք կվերցնենք սարքը տնից, կվերանորոգենք և կվերադարձնենք երաշխիքով։', ctaButton: 'Գրանցվել վերանորոգման',
    categories: 'Կատեգորիաներ', share: 'Կիսվել', posts: (n) => n + ' հրապարակում', articlesForService: 'Օգտակար հոդվածներ այս ծառայության մասին',
  },
  ru: {
    kinds: { guide: 'Гид', blog: 'Блог', news: 'Новость' },
    listingTitles: { guides: 'Гиды', blog: 'Блог', news: 'Новости' },
    listingLeads: {
      guides: 'Практические советы по уходу за бытовой техникой, неисправностям и ремонту.',
      blog: 'Статьи о кофемашинах, бытовой технике и опыте наших мастеров.',
      news: 'Новости и объявления 911 Service.',
    },
    all: 'Все', empty: 'В этом разделе пока нет публикаций.', readMore: 'Читать',
    minutes: (n) => n + ' мин чтения', by: 'Автор:', published: 'Опубликовано', updated: 'Обновлено',
    contents: 'Содержание', sources: 'Источники', related: 'Читайте также', relatedServices: 'Связанные услуги',
    latest: 'Полезные статьи', latestLead: 'Советы и инструкции от наших мастеров', viewAll: 'Все публикации',
    notTranslated: 'Эта публикация ещё не переведена на выбранный язык. Показан оригинал.',
    previous: 'Назад', next: 'Далее', page: (p, n) => 'Страница ' + p + ' из ' + n,
    ctaTitle: 'Технике нужен ремонт?', ctaText: 'Заберём устройство из дома, отремонтируем и вернём с гарантией.', ctaButton: 'Записаться на ремонт',
    categories: 'Категории', share: 'Поделиться', posts: (n) => n + ' публикац.', articlesForService: 'Полезные статьи об этой услуге',
  },
  en: {
    kinds: { guide: 'Guide', blog: 'Blog', news: 'News' },
    listingTitles: { guides: 'Guides', blog: 'Blog', news: 'News' },
    listingLeads: {
      guides: 'Practical advice on caring for household appliances, common faults and repairs.',
      blog: 'Articles about coffee machines, home appliances and what our technicians learn on the job.',
      news: 'News and announcements from 911 Service.',
    },
    all: 'All', empty: 'Nothing has been published in this section yet.', readMore: 'Read',
    minutes: (n) => n + ' min read', by: 'By', published: 'Published', updated: 'Updated',
    contents: 'Contents', sources: 'Sources', related: 'Read next', relatedServices: 'Related services',
    latest: 'Helpful articles', latestLead: 'Tips and guides from our technicians', viewAll: 'All articles',
    notTranslated: 'This article is not yet available in your language. The original is shown.',
    previous: 'Previous', next: 'Next', page: (p, n) => 'Page ' + p + ' of ' + n,
    ctaTitle: 'Does your appliance need a repair?', ctaText: 'We pick it up from your home, repair it and bring it back with a warranty.', ctaButton: 'Book a repair',
    categories: 'Categories', share: 'Share', posts: (n) => n + (n === 1 ? ' post' : ' posts'), articlesForService: 'Helpful articles about this service',
  },
};
