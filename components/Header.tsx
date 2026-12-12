'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ChevronDown, Menu, Phone, X } from 'lucide-react';
import LocalizedLink from './LocalizedLink';
import LanguageSwitcher from './LanguageSwitcher';
import ServiceIcon from './site/ServiceIcon';
import { useLang } from '@/contexts/LanguageContext';
import { localPath, servicePath } from '@/lib/site';

export default function Header() {
  const { t, lang, settings, products } = useLang();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [services, setServices] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => { setOpen(false); setServices(false); }, [pathname]);
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setServices(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const links = [
    { href: '/about', label: t.ui.nav.about },
    { href: '/blog', label: t.ui.nav.blog },
    { href: '/contact', label: t.ui.nav.contact },
  ];
  const active = (href: string) => pathname === localPath(href, lang);

  return (
    <header className={`fixed inset-x-0 top-0 z-50 border-b transition-colors duration-200 ${scrolled || open ? 'border-neutral-200/80 bg-white/90 backdrop-blur-xl' : 'border-transparent bg-white/0'}`}>
      <div className="shell flex h-[72px] items-center justify-between gap-6">
        <LocalizedLink href="/" className="flex shrink-0 items-center gap-2.5" aria-label={settings.businessName}>
          <Image src="/logo.jpg" alt="" width={40} height={40} className="h-10 w-10 rounded-full object-cover ring-1 ring-neutral-200" priority />
          <span className="text-[17px] font-bold tracking-tight text-neutral-950">911 Service</span>
        </LocalizedLink>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          <div ref={menuRef} className="relative">
            <button type="button" onClick={() => setServices((value) => !value)} aria-expanded={services}
              className="inline-flex items-center gap-1 rounded-full px-4 py-2 text-[15px] font-medium text-neutral-600 transition-colors hover:text-neutral-950">
              {t.ui.nav.services}
              <ChevronDown className={`h-4 w-4 transition-transform ${services ? 'rotate-180' : ''}`} aria-hidden />
            </button>
            {services && (
              <div className="absolute left-1/2 top-full mt-3 w-[380px] -translate-x-1/2 rounded-3xl border border-neutral-200 bg-white p-2 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.25)]">
                {products.map((product) => (
                  <LocalizedLink key={product.slug} href={servicePath(product.slug)}
                    className="flex items-center gap-3 rounded-2xl p-3 transition-colors hover:bg-neutral-50">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                      <ServiceIcon slug={product.slug} className="h-5 w-5" />
                    </span>
                    <span className="text-[15px] font-medium leading-snug text-neutral-900">{product.translations[lang].name}</span>
                  </LocalizedLink>
                ))}
              </div>
            )}
          </div>
          {links.map(({ href, label }) => (
            <LocalizedLink key={href} href={href} aria-current={active(href) ? 'page' : undefined}
              className={`rounded-full px-4 py-2 text-[15px] font-medium transition-colors ${active(href) ? 'text-neutral-950' : 'text-neutral-600 hover:text-neutral-950'}`}>
              {label}
            </LocalizedLink>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <a href={'tel:' + settings.phone} className="hidden items-center gap-2 px-3 text-[15px] font-semibold text-neutral-900 xl:inline-flex">
            <Phone className="h-4 w-4 text-blue-600" aria-hidden />{settings.phoneLabel}
          </a>
          <LocalizedLink href="/contact#request" className="btn-primary hidden !py-2.5 !text-sm sm:inline-flex">{t.ui.nav.request}</LocalizedLink>
          <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label={open ? t.ui.actions.close : t.ui.actions.menu}
            className="flex h-10 w-10 items-center justify-center rounded-full text-neutral-900 hover:bg-neutral-100 lg:hidden">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="h-[calc(100dvh-72px)] overflow-y-auto border-t border-neutral-200 bg-white lg:hidden">
          <div className="shell space-y-8 py-6">
            <div>
              <p className="eyebrow mb-3">{t.ui.nav.services}</p>
              <div className="space-y-1">
                {products.map((product) => (
                  <LocalizedLink key={product.slug} href={servicePath(product.slug)} className="flex items-center gap-3 rounded-2xl py-2.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                      <ServiceIcon slug={product.slug} className="h-5 w-5" />
                    </span>
                    <span className="text-base font-medium text-neutral-900">{product.translations[lang].name}</span>
                  </LocalizedLink>
                ))}
              </div>
            </div>
            <div className="space-y-1 border-t border-neutral-100 pt-6">
              {[{ href: '/', label: t.ui.nav.home }, ...links].map(({ href, label }) => (
                <LocalizedLink key={href} href={href} className="block py-2.5 text-xl font-semibold text-neutral-950">{label}</LocalizedLink>
              ))}
            </div>
            <div className="grid gap-3">
              <LocalizedLink href="/contact#request" className="btn-primary">{t.ui.nav.request}</LocalizedLink>
              <a href={'tel:' + settings.phone} className="btn-light"><Phone className="h-4 w-4" aria-hidden />{settings.phoneLabel}</a>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
