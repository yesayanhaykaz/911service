import Link from 'next/link';
import { ArrowRight, CalendarDays, Clock3, ExternalLink, Info, Phone, RefreshCw, UserRound } from 'lucide-react';
import type { Lang } from '@/locales';
import PostBody from './PostBody';
import PostCard, { Kicker, PostCover } from './PostCard';
import { formatDate, postLabels, postSegments, postText, tableOfContents, type Post } from '@/lib/posts';
import { localPath, servicePath, type Product, type Settings } from '@/lib/site';

/** Up to three posts to read next: the editor's picks, then the newest of the same category and kind. */
export function relatedPosts(post: Post, posts: Post[], locale: Lang) {
  const candidates = posts.filter((other) => other.id !== post.id && other.translations[locale]?.title);
  const picked = post.relatedIds.map((id) => candidates.find((other) => other.id === id)).filter((other): other is Post => !!other);
  const rest = candidates.filter((other) => !picked.includes(other)).sort((a, b) =>
    Number(b.categoryId === post.categoryId && !!post.categoryId) - Number(a.categoryId === post.categoryId && !!post.categoryId) ||
    Number(b.kind === post.kind) - Number(a.kind === post.kind) ||
    Date.parse(b.publishedAt || '') - Date.parse(a.publishedAt || ''));
  return [...picked, ...rest].slice(0, 3);
}

export default function PostView({ post, locale, posts, products, settings }: {
  post: Post; locale: Lang; posts: Post[]; products: Product[]; settings: Settings;
}) {
  const labels = postLabels[locale];
  const shown = postText(post, locale)!;
  const text = shown.text;
  const toc = tableOfContents(text.body);
  const listing = postSegments[post.kind];
  const services = post.productSlugs.map((slug) => products.find((product) => product.slug === slug)).filter((product): product is Product => !!product);
  const related = relatedPosts(post, posts, locale);
  const updated = post.publishedAt && Date.parse(post.updatedAt) - Date.parse(post.publishedAt) > 24 * 3600 * 1000;
  return <article className="pt-20" lang={shown.locale}>
    <header className="border-b border-gray-100 bg-white">
      <div className="mx-auto max-w-4xl px-4 pb-10 pt-12 sm:px-6 lg:pt-16">
        <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center gap-x-2 text-sm text-gray-500">
          <Link href={localPath('/', locale)} className="hover:text-blue-700">911 Service</Link><span>/</span>
          <Link href={localPath('/' + listing, locale)} className="hover:text-blue-700">{labels.listingTitles[listing]}</Link>
          {post.category && <><span>/</span>
            <Link href={localPath('/' + listing, locale) + '?category=' + encodeURIComponent(post.category.slug)} className="hover:text-blue-700">{post.category.names[locale]}</Link></>}
        </nav>
        {shown.locale !== locale && <p className="mb-6 flex items-start gap-2 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900" lang={locale}>
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{labels.notTranslated}</p>}
        <Kicker post={post} locale={locale} />
        <h1 className="mt-3 text-3xl font-black leading-tight tracking-tight text-gray-900 sm:text-4xl lg:text-5xl">{text.title}</h1>
        {text.excerpt && <p className="mt-5 text-lg leading-8 text-gray-600">{text.excerpt}</p>}
        <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-gray-500">
          {post.author && <li className="inline-flex items-center gap-1.5"><UserRound className="h-4 w-4" aria-hidden />{labels.by} {post.author}</li>}
          {post.publishedAt && <li className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4" aria-hidden />
            {labels.published} <time dateTime={post.publishedAt}>{formatDate(post.publishedAt, locale)}</time></li>}
          {updated && <li className="inline-flex items-center gap-1.5"><RefreshCw className="h-4 w-4" aria-hidden />
            {labels.updated} <time dateTime={post.updatedAt}>{formatDate(post.updatedAt, locale)}</time></li>}
          {!!text.readingMinutes && <li className="inline-flex items-center gap-1.5"><Clock3 className="h-4 w-4" aria-hidden />{labels.minutes(text.readingMinutes)}</li>}
        </ul>
      </div>
    </header>
    <div className="bg-white">
      <div className={'mx-auto grid gap-10 px-4 py-10 sm:px-6 lg:py-14 ' + (toc.length > 2 ? 'max-w-6xl lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-14' : 'max-w-4xl')}>
        {toc.length > 2 && <aside className="lg:sticky lg:top-28 lg:self-start">
          <details className="rounded-2xl border border-gray-100 bg-gray-50 p-5 lg:border-0 lg:bg-transparent lg:p-0" open>
            <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-gray-900 lg:pointer-events-none lg:list-none">{labels.contents}</summary>
            <ol className="mt-4 space-y-2.5 border-l border-gray-200 text-sm">
              {toc.map((item) => <li key={item.id} className={item.level === 3 ? 'pl-7' : 'pl-4'}>
                <a href={'#' + item.id} className="-ml-px block border-l-2 border-transparent pl-0 leading-snug text-gray-600 hover:text-blue-700">{item.text}</a>
              </li>)}
            </ol>
          </details>
        </aside>}
        <div className="min-w-0">
          {post.coverImage && <figure className="mb-10 overflow-hidden rounded-3xl border border-gray-100">
            <PostCover post={post} locale={locale} eager className="aspect-[16/9] w-full" />
          </figure>}
          <PostBody markdown={text.body} />
          {text.tags.length > 0 && <ul className="mt-10 flex flex-wrap gap-2">
            {text.tags.map((tag) => <li key={tag} className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700">#{tag}</li>)}
          </ul>}
          {post.sources.length > 0 && <section className="mt-12 rounded-2xl border border-gray-100 bg-gray-50 p-6" aria-labelledby="post-sources">
            <h2 id="post-sources" className="text-sm font-semibold uppercase tracking-wider text-gray-900">{labels.sources}</h2>
            <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-gray-700">
              {post.sources.map((source, index) => <li key={index}>{source.url ?
                <a href={source.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-blue-700 hover:underline">
                  {source.title || source.url}<ExternalLink className="h-3.5 w-3.5" aria-hidden /></a> : source.title}</li>)}
            </ol>
          </section>}
          {services.length > 0 && <section className="mt-12" aria-labelledby="post-services">
            <h2 id="post-services" className="text-lg font-bold text-gray-900">{labels.relatedServices}</h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {services.map((product) => <li key={product.slug}>
                <Link href={localPath(servicePath(product.slug), locale)} className="flex items-center justify-between gap-3 rounded-2xl border border-gray-200 p-4 font-semibold text-gray-900 transition hover:border-blue-300 hover:bg-blue-50">
                  {product.translations[locale].name}<ArrowRight className="h-4 w-4 text-blue-600" aria-hidden />
                </Link>
              </li>)}
            </ul>
          </section>}
          <aside className="mt-12 overflow-hidden rounded-3xl bg-blue-600 p-8 text-white sm:p-10">
            <h2 className="text-2xl font-black tracking-tight">{labels.ctaTitle}</h2>
            <p className="mt-3 max-w-xl text-white/80">{labels.ctaText}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href={localPath('/contact', locale)} className="rounded-xl bg-white px-5 py-3 text-sm font-semibold text-blue-700 hover:bg-blue-50">{labels.ctaButton}</Link>
              <a href={'tel:' + settings.phone} className="inline-flex items-center gap-2 rounded-xl border border-white/30 px-5 py-3 text-sm font-semibold hover:bg-white/10">
                <Phone className="h-4 w-4" aria-hidden />{settings.phoneLabel}</a>
            </div>
          </aside>
        </div>
      </div>
    </div>
    {related.length > 0 && <section className="bg-gray-50 py-14" aria-labelledby="related-posts">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 id="related-posts" className="mb-8 text-2xl font-black tracking-tight text-gray-900">{labels.related}</h2>
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {related.map((other) => <li key={other.id}><PostCard post={other} locale={locale} /></li>)}
        </ul>
      </div>
    </section>}
  </article>;
}

/** The newest posts in a language, for the home page and the service pages. */
export function PostStrip({ posts, locale, title, lead }: { posts: Post[]; locale: Lang; title: string; lead?: string }) {
  if (!posts.length) return null;
  const labels = postLabels[locale];
  const listing = postSegments[posts[0].kind];
  return <section className="bg-gray-50 py-20" aria-labelledby="post-strip">
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="post-strip" className="text-3xl font-black tracking-tight text-gray-900 sm:text-4xl">{title}</h2>
          {lead && <p className="mt-3 text-gray-600">{lead}</p>}
        </div>
        <Link href={localPath('/' + listing, locale)} className="inline-flex items-center gap-2 text-sm font-semibold text-blue-600 hover:text-blue-700">
          {labels.viewAll}<ArrowRight className="h-4 w-4" aria-hidden /></Link>
      </div>
      <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {posts.slice(0, 3).map((post) => <li key={post.id}><PostCard post={post} locale={locale} /></li>)}
      </ul>
    </div>
  </section>;
}
