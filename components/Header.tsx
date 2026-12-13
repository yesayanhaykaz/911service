'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ChevronDown, Menu, Phone, X } from 'lucide-react';
import MenuLink, { serviceLabel } from './site/MenuLink';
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

  const nav = t.navigation;
  const links = nav.menu.filter(({ href }) => href !== 'services');
  const servicesItem = nav.menu.find(({ href }) => href === 'services');
  const active = (href: string) => pathname === localPath(href, lang);

  return (
    <header className={`fixed inset-x-0 top-0 z-50 border-b transition-colors duration-200 ${scrolled || open ? 'border-neutral-200/80 bg-white/90 backdrop-blur-xl' : 'border-transparent bg-white/0'}`}>
      <div className="shell flex h-[72px] items-center justify-between gap-6">
        <LocalizedLink href="/" className="flex shrink-0 items-center gap-2.5" aria-label={settings.businessName}>
          <Image src="/logo.jpg" alt="" width={40} height={40} className="h-10 w-10 rounded-full object-cover ring-1 ring-neutral-200" priority />
          <span className="text-[17px] font-bold tracking-tight text-neutral-950">911 Service</span>
        </LocalizedLink>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {nav.menu.map((item) => item.href === 'services' ? (
            <div key="services" ref={menuRef} className="relative">
              <button type="button" onClick={() => setServices((value) => !value)} aria-expanded={services}
                className="inline-flex items-center gap-1 rounded-full px-4 py-2 text-[15px] font-medium text-neutral-600 transition-colors hover:text-neutral-950">
                {item.label}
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
                      <span className="text-[15px] font-medium leading-snug text-neutral-900">{serviceLabel(t, product, lang)}</span>
                    </LocalizedLink>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <MenuLink key={item.href + item.label} href={item.href} aria-current={active(item.href) ? 'page' : undefined}
              className={`rounded-full px-4 py-2 text-[15px] font-medium transition-colors ${active(item.href) ? 'text-neutral-950' : 'text-neutral-600 hover:text-neutral-950'}`}>
              {item.label}
            </MenuLink>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <a href={'tel:' + settings.phone} className="hidden items-center gap-2 px-3 text-[15px] font-semibold text-neutral-900 xl:inline-flex">
            <Phone className="h-4 w-4 text-blue-600" aria-hidden />{settings.phoneLabel}
          </a>
          <MenuLink href={nav.request.href} className="btn-primary hidden !py-2.5 !text-sm sm:inline-flex">{nav.request.label}</MenuLink>
          <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label={open ? t.ui.actions.close : t.ui.actions.menu}
            className="flex h-10 w-10 items-center justify-center rounded-full text-neutral-900 hover:bg-neutral-100 lg:hidden">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="h-[calc(100dvh-72px)] overflow-y-auto border-t border-neutral-200 bg-white lg:hidden">
          <div className="shell space-y-8 py-6">
            {servicesItem && <div>
              <p className="eyebrow mb-3">{servicesItem.label}</p>
              <div className="space-y-1">
                {products.map((product) => (
                  <LocalizedLink key={product.slug} href={servicePath(product.slug)} className="flex items-center gap-3 rounded-2xl py-2.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                      <ServiceIcon slug={product.slug} className="h-5 w-5" />
                    </span>
                    <span className="text-base font-medium text-neutral-900">{serviceLabel(t, product, lang)}</span>
                  </LocalizedLink>
                ))}
              </div>
            </div>}
            <div className="space-y-1 border-t border-neutral-100 pt-6">
              {[{ href: '/', label: nav.home }, ...links].map(({ href, label }) => (
                <MenuLink key={href + label} href={href} className="block py-2.5 text-xl font-semibold text-neutral-950">{label}</MenuLink>
              ))}
            </div>
            <div className="grid gap-3">
              <MenuLink href={nav.request.href} className="btn-primary">{nav.request.label}</MenuLink>
              <a href={'tel:' + settings.phone} className="btn-light"><Phone className="h-4 w-4" aria-hidden />{settings.phoneLabel}</a>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
