import { notFound } from 'next/navigation';
import '@/app/globals.css';
import { LanguageProvider } from '@/contexts/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import StickyCallButton from '@/components/StickyCallButton';
import { isLanguage } from '@/lib/site';
import { loadCatalog, loadSite } from '@/lib/public-api';

export default async function PublicLayout({ children, params }: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLanguage(locale)) notFound();
  const [{ content, settings }, products] = await Promise.all([loadSite(locale), loadCatalog()]);
  const id = settings.analyticsID;
  return (
    <html lang={locale} className="scroll-smooth">
      <body>
        <LanguageProvider lang={locale} content={content} settings={settings} products={products}>
          <Header />
          <main>{children}</main>
          <Footer />
          <StickyCallButton />
        </LanguageProvider>
        {id && <img src={'https://mc.yandex.ru/watch/' + id} width={1} height={1} alt=""
          referrerPolicy="strict-origin-when-cross-origin" className="absolute h-px w-px opacity-0" />}
      </body>
    </html>
  );
}
