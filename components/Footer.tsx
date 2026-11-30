'use client';

import Link from '@/components/LocalizedLink';
import Image from 'next/image';
import { Phone, MessageCircle, MapPin, Clock } from 'lucide-react';
import { useLang, useWhatsApp } from '@/contexts/LanguageContext';
import { usePhoneProps } from '@/hooks/useIsMobile';
import { servicePath } from '@/lib/site';
import { postLabels } from '@/lib/posts';
import { CookieSettingsButton } from '@/components/Tracking';

export default function Footer() {
  const { t, lang, settings, products, postSections } = useLang();
  const wa = useWhatsApp();
  const phoneProps = usePhoneProps();

  const navLinks = [
    { href: '/', label: t.nav.home },
    { href: '/services', label: t.nav.services },
    { href: '/pricing', label: t.nav.pricing },
    ...postSections.map((page) => ({ href: '/' + page, label: postLabels[lang].listingTitles[page] })),
    { href: '/about', label: t.nav.about },
    { href: '/contact', label: t.nav.contact },
  ];

  const serviceLinks = products.map(({ slug, translations }) => ({
    href: servicePath(slug),
    label: translations[lang].name,
  }));

  return (
    <footer className="bg-[#080808] border-t border-white/5">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
          {/* Brand */}
          <div className="lg:col-span-1">
            <Link href="/" className="flex items-center gap-3 mb-4">
              <div className="relative w-10 h-10 shrink-0">
                <Image src="/logo.jpg" alt={settings.businessName} fill className="object-contain rounded-lg" />
              </div>
              <div>
                <span className="text-white font-bold text-base">{settings.businessName}</span>
                <span className="block text-blue-400 text-[10px] font-medium leading-none -mt-0.5">{settings.city}</span>
              </div>
            </Link>
            <p className="text-white/40 text-sm leading-relaxed mb-6">{t.footer.desc}</p>
            <div className="flex gap-3">
              <a {...phoneProps} className="w-10 h-10 rounded-xl bg-white/5 hover:bg-blue-600 flex items-center justify-center transition-colors duration-200">
                <Phone className="w-4 h-4 text-white/60" />
              </a>
              <a href={wa()} target="_blank" rel="noopener noreferrer" className="w-10 h-10 rounded-xl bg-white/5 hover:bg-green-600 flex items-center justify-center transition-colors duration-200">
                <MessageCircle className="w-4 h-4 text-white/60" />
              </a>
            </div>
          </div>

          {/* Nav */}
          <div>
            <h4 className="text-white font-semibold mb-5 text-sm">{t.footer.nav_title}</h4>
            <ul className="space-y-3">
              {navLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-white/40 hover:text-white text-sm transition-colors duration-200">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Services */}
          <div>
            <h4 className="text-white font-semibold mb-5 text-sm">{t.footer.services_title}</h4>
            <ul className="space-y-3">
              {serviceLinks.map((s) => (
                <li key={s.href}>
                  <Link href={s.href} className="text-white/40 hover:text-white text-sm transition-colors duration-200">
                    {s.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h4 className="text-white font-semibold mb-5 text-sm">{t.footer.contact_title}</h4>
            <ul className="space-y-4">
              <li className="flex items-start gap-3">
                <Phone className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
                <a {...phoneProps} className="text-white/70 hover:text-white text-sm transition-colors">{settings.phoneLabel}</a>
              </li>
              <li className="flex items-start gap-3">
                <MessageCircle className="w-4 h-4 text-green-400 mt-0.5 shrink-0" />
                <a href={wa()} target="_blank" rel="noopener noreferrer" className="text-white/70 hover:text-white text-sm transition-colors">WhatsApp</a>
              </li>
              <li className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-orange-400 mt-0.5 shrink-0" />
                <span className="text-white/50 text-sm">{t.footer.location}</span>
              </li>
              <li className="flex items-start gap-3">
                <Clock className="w-4 h-4 text-purple-400 mt-0.5 shrink-0" />
                <div className="text-white/50 text-sm">
                  <p>{t.footer.hours_weekday}: {t.footer.hours_range1}</p>
                  <p>{t.footer.hours_weekend}: {t.footer.hours_range2}</p>
                </div>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-16 pt-8 border-t border-white/5 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-white/25 text-sm">{t.footer.copyright}</p>
          <CookieSettingsButton className="text-white/40 text-sm hover:text-white/70 transition-colors" />
          <p className="text-white/20 text-xs">{t.footer.seo}</p>
        </div>
      </div>
    </footer>
  );
}
