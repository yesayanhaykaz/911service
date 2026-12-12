'use client';

import Image from 'next/image';
import { Clock, MapPin, MessageCircle, Phone } from 'lucide-react';
import LocalizedLink from './LocalizedLink';
import { useLang, useWhatsApp } from '@/contexts/LanguageContext';
import { CookieSettingsButton } from '@/components/Tracking';
import { servicePath } from '@/lib/site';

export default function Footer() {
  const { t, lang, settings, products } = useLang();
  const wa = useWhatsApp();
  const f = t.ui.footer;
  const company = [
    { href: '/about', label: t.ui.nav.about },
    { href: '/blog', label: t.ui.nav.blog },
    { href: '/contact', label: t.ui.nav.contact },
    { href: '/terms', label: f.terms },
    { href: '/privacy', label: f.privacy },
  ];
  return (
    <footer className="bg-[#0b1626] pb-28 pt-16 text-neutral-400 lg:pb-12">
      <div className="shell">
        <div className="grid gap-12 lg:grid-cols-[1.3fr_1fr_0.8fr_1fr]">
          <div>
            <LocalizedLink href="/" className="inline-flex items-center gap-3">
              <Image src="/logo.jpg" alt="" width={44} height={44} className="h-11 w-11 rounded-full object-cover" />
              <span className="text-lg font-bold text-white">911 Service</span>
            </LocalizedLink>
            <p className="mt-5 max-w-xs text-[15px] leading-7">{f.tagline}</p>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">{f.servicesTitle}</h2>
            <ul className="mt-4 space-y-3 text-[15px]">
              {products.map((product) => (
                <li key={product.slug}>
                  <LocalizedLink href={servicePath(product.slug)} className="transition-colors hover:text-white">{product.translations[lang].name}</LocalizedLink>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">{f.companyTitle}</h2>
            <ul className="mt-4 space-y-3 text-[15px]">
              {company.map(({ href, label }) => (
                <li key={href}><LocalizedLink href={href} className="transition-colors hover:text-white">{label}</LocalizedLink></li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">{f.contactTitle}</h2>
            <ul className="mt-4 space-y-3 text-[15px]">
              <li><a href={'tel:' + settings.phone} className="inline-flex items-center gap-2.5 font-semibold text-white hover:text-blue-300">
                <Phone className="h-4 w-4" aria-hidden />{settings.phoneLabel}</a></li>
              <li><a href={wa()} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2.5 hover:text-white">
                <MessageCircle className="h-4 w-4" aria-hidden />WhatsApp</a></li>
              <li className="flex items-start gap-2.5"><Clock className="mt-1 h-4 w-4 shrink-0" aria-hidden />{f.hours}</li>
              <li className="flex items-center gap-2.5"><MapPin className="h-4 w-4 shrink-0" aria-hidden />{f.location}</li>
            </ul>
          </div>
        </div>
        <div className="mt-14 flex flex-col gap-2 border-t border-white/10 pt-6 text-sm sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} {settings.businessName}. {f.rights}</p>
          <CookieSettingsButton className="text-left transition-colors hover:text-white" />
        </div>
      </div>
    </footer>
  );
}
