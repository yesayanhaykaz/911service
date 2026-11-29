'use client';

import Link from 'next/link';
import type { ComponentProps } from 'react';
import { useLang } from '@/contexts/LanguageContext';
import { localPath } from '@/lib/site';

export default function LocalizedLink({ href, ...props }: Omit<ComponentProps<typeof Link>, 'href'> & { href: string }) {
  const { lang } = useLang();
  return <Link href={href.startsWith('/') && !href.startsWith('//') ? localPath(href, lang) : href} {...props} />;
}
