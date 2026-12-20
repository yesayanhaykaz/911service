import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import '@/app/globals.css';
import { LanguageProvider } from '@/contexts/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import StickyCallButton from '@/components/StickyCallButton';
import { ConsentProvider } from '@/components/Tracking';
import Analytics from '@/components/Analytics';
import { isLanguage } from '@/lib/site';
import { loadCatalog, loadPostsSafe, loadSite } from '@/lib/public-api';
import { kindOfSegment, listingPages } from '@/lib/posts';
import { consentDefaults, emptySEOSettings, ga4ScriptURL, ga4Snippet, loadSEOSettings, trackersForHost } from '@/lib/seo-settings';

async function seoSettings() {
  try { return await loadSEOSettings(); }
  catch { return emptySEOSettings; }
}

// Search-engine ownership tags from /admin/seo/settings.
export async function generateMetadata(): Promise<Metadata> {
  const s = await seoSettings();
  const other: Record<string, string | string[]> = {};
  const add = (name: string, value: string) => {
    if (!value) return;
    const current = other[name];
    other[name] = current === undefined ? value : ([] as string[]).concat(current, value);
  };
  add('msvalidate.01', s.bingVerification);
  add('p:domain_verify', s.pinterestVerification);
  add('facebook-domain-verification', s.facebookDomainVerification);
  for (const tag of s.otherMeta || []) add(tag.name, tag.content);
  return {
    verification: {
      google: s.googleVerification?.length ? s.googleVerification : undefined,
      yandex: s.yandexVerification || undefined,
      other,
    },
  };
}

export default async function PublicLayout({ children, params }: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLanguage(locale)) notFound();
  const [{ content, settings }, products, seo, posts] = await Promise.all([loadSite(locale), loadCatalog(), seoSettings(), loadPostsSafe()]);
  // Sections appear in the navigation once something is published in this language.
  const postSections = listingPages.filter((page) => posts.some((post) => post.kind === kindOfSegment(page) && post.translations[locale]?.title));
  const trackers = trackersForHost(seo, (await headers()).get('host'));
  return (
    // Smooth scrolling is for in-page links only; Next.js turns it off while changing pages, so a new page opens at the top.
    <html lang={locale} data-scroll-behavior="smooth">
      <head>
        {/* A boolean, not an empty string: text inside <head> breaks hydration and drops the page styles. */}
        {!!(trackers.ga4 || trackers.gtm) && <script dangerouslySetInnerHTML={{ __html: consentDefaults }} />}
        {!!trackers.ga4 && <script async src={ga4ScriptURL(trackers.ga4)} />}
        {!!trackers.ga4 && <script dangerouslySetInnerHTML={{ __html: ga4Snippet(trackers.ga4) }} />}
      </head>
      <body>
        <LanguageProvider lang={locale} content={content} settings={settings} products={products} postSections={postSections}>
          <ConsentProvider trackers={trackers} lang={locale}>
            <Header />
            <main>{children}</main>
            <Footer />
            <StickyCallButton />
            <Analytics lang={locale} />
          </ConsentProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
