'use client';

import Image from 'next/image';
import { ArrowRight, MessageCircle, Wrench } from 'lucide-react';
import LocalizedLink from '@/components/LocalizedLink';
import PageHeading from '@/components/PageHeading';
import { RequestSection, SectionHeader, ServiceCard, StepsSection, WhySection } from '@/components/site/sections';
import { useLang, useWhatsApp } from '@/contexts/LanguageContext';
import { servicePath } from '@/lib/site';

function Hero() {
  const { t, lang, products } = useLang();
  const wa = useWhatsApp();
  const hero = t.home.hero;
  const shown = products.slice(0, 3);
  return (
    <section data-zone="hero" className="relative overflow-hidden pb-16 pt-32 sm:pb-24 sm:pt-40">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_60%_at_70%_0%,rgba(37,99,235,0.10),transparent_70%)]" />
      <div className="shell grid items-center gap-14 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-3.5 py-1.5 text-[13px] font-medium text-neutral-600">
            <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" /></span>
            {hero.eyebrow}
          </p>
          <PageHeading className="mt-6 text-balance break-words text-[32px] font-bold leading-[1.1] tracking-tight text-neutral-950 sm:text-5xl lg:text-[56px]">{hero.title}</PageHeading>
          <p className="mt-6 max-w-xl text-pretty text-lg leading-8 text-neutral-500">{hero.subtitle}</p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <LocalizedLink href="/contact#request" className="btn-primary">{hero.primary}<ArrowRight className="h-4 w-4" aria-hidden /></LocalizedLink>
            <a href={wa()} target="_blank" rel="noopener noreferrer" className="btn-light"><MessageCircle className="h-4 w-4 text-[#128C4B]" aria-hidden />{hero.secondary}</a>
          </div>
          <dl className="mt-12 grid max-w-md grid-cols-3 gap-6 border-t border-neutral-200 pt-8">
            {hero.stats.map((stat) => (
              <div key={stat.label}>
                <dt className="sr-only">{stat.label}</dt>
                <dd className="text-2xl font-bold tracking-tight text-neutral-950 sm:text-3xl">{stat.value}</dd>
                <dd className="mt-1 text-sm text-neutral-500">{stat.label}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {shown.map((product, index) => (
            <LocalizedLink key={product.slug} href={servicePath(product.slug)}
              className={'group relative overflow-hidden rounded-3xl bg-neutral-100 ' + (index === 0 ? 'col-span-2 aspect-[16/9]' : 'aspect-square')}>
              <Image src={product.image} alt={product.translations[lang].name} fill priority={index === 0}
                sizes={index === 0 ? '(min-width: 1024px) 45vw, 100vw' : '(min-width: 1024px) 22vw, 50vw'}
                className="object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
              <span className="absolute inset-x-3 bottom-3 rounded-2xl bg-white/90 px-3.5 py-2.5 text-[13px] font-semibold leading-snug text-neutral-900 backdrop-blur sm:text-sm">
                {product.translations[lang].name}
              </span>
            </LocalizedLink>
          ))}
        </div>
      </div>
    </section>
  );
}

function Services() {
  const { t, products } = useLang();
  const s = t.home.services;
  return (
    <section id="services" data-zone="services" className="scroll-mt-24 py-20 sm:py-28">
      <div className="shell">
        <SectionHeader eyebrow={s.eyebrow} title={s.title} lead={s.subtitle} />
        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-6">
          {products.map((product, index) => (
            <div key={product.slug} className={index < 2 ? 'lg:col-span-3' : 'lg:col-span-2'}>
              <ServiceCard product={product} large={index < 2} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Appliances() {
  const { t } = useLang();
  const wa = useWhatsApp();
  const a = t.home.appliances;
  return (
    <section className="pb-20 sm:pb-28">
      <div className="shell">
        <div className="grid gap-10 rounded-[32px] border border-neutral-200 p-7 sm:p-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div>
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-neutral-950 text-white"><Wrench className="h-5 w-5" aria-hidden /></span>
            <p className="eyebrow mt-6">{a.eyebrow}</p>
            <h2 className="section-title mt-3">{a.title}</h2>
            <p className="section-lead">{a.subtitle}</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <LocalizedLink href="/contact#request" className="btn-dark">{t.ui.actions.request}</LocalizedLink>
              <a href={wa()} target="_blank" rel="noopener noreferrer" className="btn-light"><MessageCircle className="h-4 w-4 text-[#128C4B]" aria-hidden />{t.ui.actions.whatsapp}</a>
            </div>
          </div>
          <ul className="flex flex-wrap gap-2.5">
            {a.items.map((item) => (
              <li key={item} className="rounded-full border border-neutral-200 bg-neutral-50 px-4 py-2.5 text-[15px] font-medium text-neutral-800">{item}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export default function HomePage() {
  return (
    <>
      <Hero />
      <Services />
      <Appliances />
      <WhySection />
      <StepsSection />
      <RequestSection />
    </>
  );
}
