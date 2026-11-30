import Link from 'next/link';
import { CalendarDays, Clock3, Newspaper, BookOpen, Lightbulb } from 'lucide-react';
import type { Lang } from '@/locales';
import { formatDate, postLabels, postPath, postText, type Post, type PostKind } from '@/lib/posts';
import { localPath } from '@/lib/site';

const kindIcons: Record<PostKind, typeof Newspaper> = { guide: Lightbulb, blog: BookOpen, news: Newspaper };

export function PostCover({ post, locale, className = '', eager = false }: { post: Post; locale: Lang; className?: string; eager?: boolean }) {
  const shown = postText(post, locale);
  const Icon = kindIcons[post.kind];
  if (!post.coverImage) {
    return <div className={'flex items-center justify-center bg-gradient-to-br from-blue-600 to-blue-900 ' + className} aria-hidden>
      <Icon className="h-12 w-12 text-white/70" strokeWidth={1.4} />
    </div>;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={post.coverImage} alt={shown?.text.coverAlt || shown?.text.title || ''} loading={eager ? 'eager' : 'lazy'}
    fetchPriority={eager ? 'high' : undefined} decoding="async" className={'object-cover ' + className} />;
}

export function PostMeta({ post, locale, className = '' }: { post: Post; locale: Lang; className?: string }) {
  const labels = postLabels[locale];
  const minutes = postText(post, locale)?.text.readingMinutes;
  return <p className={'flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 ' + className}>
    {post.publishedAt && <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" aria-hidden />
      <time dateTime={post.publishedAt}>{formatDate(post.publishedAt, locale)}</time></span>}
    {!!minutes && <span className="inline-flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5" aria-hidden />{labels.minutes(minutes)}</span>}
  </p>;
}

export function Kicker({ post, locale }: { post: Post; locale: Lang }) {
  const labels = postLabels[locale];
  return <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
    {[labels.kinds[post.kind], post.category?.names[locale]].filter(Boolean).join(' · ')}
  </p>;
}

export default function PostCard({ post, locale, heading: Heading = 'h3' }: { post: Post; locale: Lang; heading?: 'h2' | 'h3' }) {
  const shown = postText(post, locale);
  if (!shown) return null;
  return <article className="group relative flex h-full flex-col overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl hover:shadow-gray-200/70">
    <PostCover post={post} locale={locale} className="aspect-[16/9] w-full" />
    <div className="flex flex-1 flex-col gap-3 p-6">
      <Kicker post={post} locale={locale} />
      <Heading className="text-lg font-bold leading-snug text-gray-900 group-hover:text-blue-700">
        <Link href={localPath(postPath(post), locale)} className="after:absolute after:inset-0">{shown.text.title}</Link>
      </Heading>
      {shown.text.excerpt && <p className="line-clamp-3 text-sm leading-6 text-gray-600">{shown.text.excerpt}</p>}
      <PostMeta post={post} locale={locale} className="mt-auto pt-2" />
    </div>
  </article>;
}

export function FeaturedPostCard({ post, locale }: { post: Post; locale: Lang }) {
  const shown = postText(post, locale);
  if (!shown) return null;
  const labels = postLabels[locale];
  return <article className="group relative grid overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm transition hover:shadow-xl hover:shadow-gray-200/70 lg:grid-cols-2">
    <PostCover post={post} locale={locale} eager className="aspect-[16/9] h-full w-full lg:aspect-auto lg:min-h-[340px]" />
    <div className="flex flex-col justify-center gap-4 p-6 sm:p-10">
      <Kicker post={post} locale={locale} />
      <h2 className="text-2xl font-black leading-tight tracking-tight text-gray-900 group-hover:text-blue-700 sm:text-3xl">
        <Link href={localPath(postPath(post), locale)} className="after:absolute after:inset-0">{shown.text.title}</Link>
      </h2>
      {shown.text.excerpt && <p className="text-base leading-7 text-gray-600">{shown.text.excerpt}</p>}
      <PostMeta post={post} locale={locale} />
      <span className="text-sm font-semibold text-blue-600">{labels.readMore} →</span>
    </div>
  </article>;
}
