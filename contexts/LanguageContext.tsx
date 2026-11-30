'use client';

import { createContext, useContext } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Lang, Locale } from '@/locales';
import { localPath, type Product, type Settings } from '@/lib/site';
import type { ListingPage } from '@/lib/posts';

type LanguageData = { lang: Lang; content: Locale; settings: Settings; products: Product[]; postSections?: ListingPage[] };
const LanguageContext = createContext<LanguageData | null>(null);

export function LanguageProvider({ children, ...data }: LanguageData & { children: React.ReactNode }) {
  return <LanguageContext.Provider value={data}>{children}</LanguageContext.Provider>;
}

export function useLang() {
  const data = useContext(LanguageContext);
  if (!data) throw new Error('LanguageProvider is required');
  return { lang: data.lang, t: data.content, settings: data.settings, products: data.products, postSections: data.postSections || [] };
}

export function useSetLanguage() {
  const pathname = usePathname();
  const router = useRouter();
  return (lang: Lang) => {
    router.push(localPath(pathname, lang) + window.location.search + window.location.hash);
  };
}

export function useWhatsApp() {
  const { settings } = useLang();
  return (message?: string) => 'https://wa.me/' + settings.whatsapp +
    (message ? '?text=' + encodeURIComponent(message) : '');
}
