import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ReactNode } from 'react';
import { allowedImage, headingID } from '@/lib/posts';
import { siteURL } from '@/lib/site';

function plain(children: ReactNode): string {
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  if (Array.isArray(children)) return children.map(plain).join('');
  if (children && typeof children === 'object' && 'props' in children) return plain((children as { props: { children?: ReactNode } }).props.children);
  return '';
}

function external(href?: string) {
  if (!href) return false;
  try { return new URL(href, siteURL).origin !== new URL(siteURL).origin; }
  catch { return false; }
}

/**
 * An article body written in Markdown. Raw HTML is dropped, headings get anchors for the table of contents,
 * images load only from the image library, the site or the approved photo hosts, and outside links open safely.
 */
export default function PostBody({ markdown }: { markdown: string }) {
  const seen = new Map<string, number>();
  const anchor = (children: ReactNode) => {
    const base = headingID(plain(children));
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count ? base + '-' + count : base;
  };
  const components: Components = {
    h2: ({ children }) => <h2 id={anchor(children)} className="scroll-mt-28">{children}</h2>,
    h3: ({ children }) => <h3 id={anchor(children)} className="scroll-mt-28">{children}</h3>,
    a: ({ href, children }) => external(href) ?
      <a href={href} target="_blank" rel="noopener noreferrer nofollow">{children}</a> : <a href={href}>{children}</a>,
    img: ({ src, alt }) => typeof src === 'string' && allowedImage(src) ?
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={alt || ''} loading="lazy" decoding="async" className="my-6 w-full rounded-2xl border border-gray-100" /> : null,
    table: ({ children }) => <div className="my-6 overflow-x-auto"><table>{children}</table></div>,
  };
  return <div className="post-prose">
    <Markdown skipHtml disallowedElements={['h1']} unwrapDisallowed remarkPlugins={[remarkGfm]} components={components}>{markdown}</Markdown>
  </div>;
}
