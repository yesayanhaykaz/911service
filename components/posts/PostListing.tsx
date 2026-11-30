import Link from 'next/link';
import type { Lang } from '@/locales';
import PageHeading from '@/components/PageHeading';
import PostCard, { FeaturedPostCard } from './PostCard';
import { kindOfSegment, listingPages, postLabels, type ListingPage, type Post } from '@/lib/posts';
import { localPath } from '@/lib/site';

export const pageSize = 12;

/** The posts listed on a page in one language: translated into it, featured first, then newest first. */
export function listedPosts(posts: Post[], page: ListingPage, locale: Lang) {
  const kind = kindOfSegment(page);
  return posts.filter((post) => post.kind === kind && post.translations[locale]?.title)
    .sort((a, b) => Number(b.featured) - Number(a.featured) || Date.parse(b.publishedAt || '') - Date.parse(a.publishedAt || ''));
}

export function listingState(posts: Post[], page: ListingPage, locale: Lang, query: { category?: string; page?: string }) {
  const all = listedPosts(posts, page, locale);
  const categories = new Map<string, { name: string; count: number; order: number }>();
  for (const post of all) {
    if (!post.category) continue;
    const current = categories.get(post.category.slug);
    categories.set(post.category.slug, { name: post.category.names[locale], count: (current?.count || 0) + 1, order: post.category.sortOrder });
  }
  const category = query.category && categories.has(query.category) ? query.category : undefined;
  const filtered = category ? all.filter((post) => post.category?.slug === category) : all;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const requested = Number.parseInt(query.page || '1', 10);
  const current = Number.isFinite(requested) && requested >= 1 && requested <= pages ? requested : 1;
  return {
    all, filtered, category, pages, current,
    categories: [...categories].sort(([, a], [, b]) => a.order - b.order || a.name.localeCompare(b.name)),
    shown: filtered.slice((current - 1) * pageSize, current * pageSize),
    // A filter or a page number that does not exist is not a page of its own.
    variant: !!query.category || (!!query.page && query.page !== '1'),
    invalid: (!!query.category && !category) || (!!query.page && String(current) !== query.page),
  };
}

export default function PostListing({ page, locale, posts, query }: {
  page: ListingPage; locale: Lang; posts: Post[]; query: { category?: string; page?: string };
}) {
  const labels = postLabels[locale];
  const state = listingState(posts, page, locale, query);
  const base = localPath('/' + page, locale);
  const href = (params: { category?: string; page?: number }) => {
    const search = new URLSearchParams();
    if (params.category) search.set('category', params.category);
    if (params.page && params.page > 1) search.set('page', String(params.page));
    const value = search.toString();
    return base + (value ? '?' + value : '');
  };
  // Other sections appear as tabs once they have something published in this language.
  const sections = listingPages.filter((other) => other === page || posts.some((post) => post.kind === kindOfSegment(other) && post.translations[locale]?.title));
  const [first, ...rest] = state.shown;
  const showFeatured = state.current === 1 && !!first;
  const chip = 'inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors';
  return <div className="pt-20">
    <section className="relative overflow-hidden bg-[#080808] py-20">
      <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:60px_60px]" />
      <div className="absolute bottom-0 left-1/3 h-96 w-96 rounded-full bg-blue-600/10 blur-3xl" />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <nav aria-label="Breadcrumb" className="mb-6 text-sm text-white/50">
          <Link href={localPath('/', locale)} className="hover:text-white">911 Service</Link>
          <span className="mx-2">/</span><span className="text-white/80">{labels.listingTitles[page]}</span>
        </nav>
        <PageHeading className="mb-5 text-4xl font-black leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl">{labels.listingTitles[page]}</PageHeading>
        <p className="max-w-2xl text-lg leading-relaxed text-white/60">{labels.listingLeads[page]}</p>
        {sections.length > 1 && <div className="mt-8 flex flex-wrap gap-2">
          {sections.map((other) => <Link key={other} href={localPath('/' + other, locale)} aria-current={other === page ? 'page' : undefined}
            className={'rounded-xl px-4 py-2 text-sm font-semibold transition-colors ' + (other === page ? 'bg-blue-600 text-white' : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white')}>
            {labels.listingTitles[other]}
          </Link>)}
        </div>}
      </div>
    </section>
    <section className="bg-gray-50 py-12 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {state.categories.length > 0 && <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <ul className="flex flex-wrap gap-2" aria-label={labels.categories}>
            <li><Link href={href({})} scroll={false} aria-current={state.category ? undefined : 'page'}
              className={chip + ' ' + (state.category ? 'border-gray-200 bg-white text-gray-700 hover:border-blue-300' : 'border-blue-600 bg-blue-600 text-white')}>
              {labels.all}<span className="text-xs opacity-70">{state.all.length}</span></Link></li>
            {state.categories.map(([slug, category]) => <li key={slug}>
              <Link href={href({ category: slug })} scroll={false} aria-current={state.category === slug ? 'page' : undefined}
                className={chip + ' ' + (state.category === slug ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-blue-300')}>
                {category.name}<span className="text-xs opacity-70">{category.count}</span></Link>
            </li>)}
          </ul>
          <p className="text-sm text-gray-500">{labels.posts(state.filtered.length)}</p>
        </div>}
        {!first ? <p className="rounded-3xl border border-dashed border-gray-300 bg-white p-10 text-center text-gray-600">{labels.empty}</p> : <>
          {showFeatured && <FeaturedPostCard post={first} locale={locale} />}
          {(showFeatured ? rest : state.shown).length > 0 && <ul className={'grid gap-6 sm:grid-cols-2 lg:grid-cols-3 ' + (showFeatured ? 'mt-8' : '')}>
            {(showFeatured ? rest : state.shown).map((post) => <li key={post.id}><PostCard post={post} locale={locale} heading="h2" /></li>)}
          </ul>}
        </>}
        {state.pages > 1 && <nav className="mt-12 flex items-center justify-between gap-3 text-sm font-semibold" aria-label={labels.page(state.current, state.pages)}>
          {state.current > 1 ? <Link href={href({ category: state.category, page: state.current - 1 })} rel="prev" className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-gray-700 hover:border-blue-300">← {labels.previous}</Link> : <span />}
          <span className="font-normal text-gray-500">{labels.page(state.current, state.pages)}</span>
          {state.current < state.pages ? <Link href={href({ category: state.category, page: state.current + 1 })} rel="next" className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-gray-700 hover:border-blue-300">{labels.next} →</Link> : <span />}
        </nav>}
      </div>
    </section>
  </div>;
}
