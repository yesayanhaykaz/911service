import type { ComponentProps } from 'react';
import LocalizedLink from '@/components/LocalizedLink';
import type { Locale } from '@/locales';
import type { Product } from '@/lib/site';
import type { Lang } from '@/locales';

type Props = Omit<ComponentProps<'a'>, 'href'> & { href: string };

/** A menu link from Admin → SEO → Navigation: a page of this site in the current language, or another website. */
export default function MenuLink({ href, ...props }: Props) {
  if (/^https:\/\//.test(href)) return <a href={href} target="_blank" rel="noopener noreferrer" {...props} />;
  return <LocalizedLink href={href} {...props} />;
}

/** The menu name of a service: the one set in the navigation editor, or else its page name. */
export function serviceLabel(t: Locale, product: Product, lang: Lang) {
  return t.navigation.serviceLabels.find(({ slug }) => slug === product.slug)?.label || product.translations[lang].name;
}
