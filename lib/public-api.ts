import { cache } from 'react';
import type { Lang } from '@/locales';
import { siteURL, type Product, type SEO, type SiteData } from './site';
import type { Post, PostCategory, PostKind } from './posts';

async function read<T>(path: string, missing?: T): Promise<T> {
  const base = process.env.INTERNAL_API_URL || 'http://127.0.0.1:8080';
  const response = await fetch(new URL('/api/public/' + path, base), {
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 404 && missing !== undefined) return missing;
  if (!response.ok) throw new Error('Public content API returned ' + response.status);
  return response.json();
}

export const loadSite = cache((locale: Lang) => read<SiteData>('site/' + locale));
export const loadCatalog = cache(() => read<Product[]>('catalog'));
export const loadSEO = cache((page: string) => read<SEO[]>('seo?page=' + encodeURIComponent(page), []));
export const loadSEOIndex = cache(() => read<SEO[]>('seo?summary=1'));
export const loadRedirectSources = cache(async (): Promise<ReadonlySet<string>> =>
  new Set((await read<string[]>('redirects', [])).map((path) => new URL(path, siteURL).href)),
);
export const loadPosts = cache(() => read<Post[]>('posts'));
export const loadPost = cache((kind: PostKind, slug: string) => read<Post | null>('posts/' + kind + '/' + encodeURIComponent(slug), null));
export const loadPostCategories = cache(() => read<PostCategory[]>('post-categories', []));
/** Published posts, or none when the API cannot list them, so the rest of the site still renders. */
export const loadPostsSafe = cache(async () => {
  try { return await loadPosts(); }
  catch { return [] as Post[]; }
});
