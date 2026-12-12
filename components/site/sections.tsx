'use client';

import Image from 'next/image';
import { ArrowRight, ArrowUpRight, BadgeCheck, Clock, MessageCircle, Phone, ShieldCheck, Timer, Wallet } from 'lucide-react';
import LocalizedLink from '@/components/LocalizedLink';
import ServiceIcon from './ServiceIcon';
import RequestForm from './RequestForm';
import { useLang, useWhatsApp } from '@/contexts/LanguageContext';
import { servicePath, type Product } from '@/lib/site';

export function SectionHeader({ eyebrow, title, lead, center = false }: { eyebrow?: string; title: string; lead?: string; center?: boolean }) {
  return (
    <div className={center ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl'}>
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h2 className="section-title mt-3">{title}</h2>
      {lead && <p className={'section-lead' + (center ? ' mx-auto' : '')}>{lead}</p>}
    </div>
  );
}

/** A photo card for one of the main services. */
export function ServiceCard({ product, large = false }: { product: Product; large?: boolean }) {
  const { lang, t } = useLang();
  const text = product.translations[lang];
  return (
    <LocalizedLink href={servicePath(product.slug)}
      className="group relative flex flex-col overflow-hidden rounded-3xl border border-neutral-200/80 bg-white transition-shadow duration-300 hover:shadow-[0_30px_60px_-30px_rgba(0,0,0,0.3)]">
      <div className={'relative overflow-hidden bg-neutral-100 ' + (large ? 'aspect-[16/10]' : 'aspect-[4/3]')}>
        <Image src={product.image} alt={text.name} fill sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
          className="object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
        <span className="absolute left-4 top-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-white/95 text-blue-600 shadow-sm backdrop-blur">
          <ServiceIcon slug={product.slug} className="h-5 w-5" />
        </span>
      </div>
      <div className="flex flex-1 flex-col p-6">
        <h3 className="text-lg font-semibold leading-snug tracking-tight text-neutral-950">{text.name}</h3>
        <p className="mt-2 flex-1 text-[15px] leading-6 text-neutral-500">{text.heroTagline}</p>
        <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600">
          {t.ui.actions.details}<ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
        </span>
      </div>
    </LocalizedLink>
  );
}

export function StepsSection({ title }: { title?: string }) {
  const { t } = useLang();
  const steps = t.home.steps;
  return (
    <section className="py-20 sm:py-28">
      <div className="shell">
        <SectionHeader eyebrow={steps.eyebrow} title={title || steps.title} />
        <ol className="mt-14 grid gap-px overflow-hidden rounded-3xl border border-neutral-200 bg-neutral-200 sm:grid-cols-2 lg:grid-cols-4">
          {steps.items.map((step, index) => (
            <li key={step.title} className="bg-white p-7">
              <span className="text-sm font-semibold tabular-nums text-blue-600">0{index + 1}</span>
              <h3 className="mt-6 text-lg font-semibold text-neutral-950">{step.title}</h3>
              <p className="mt-2 text-[15px] leading-6 text-neutral-500">{step.desc}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const whyIcons = [Timer, Wallet, BadgeCheck, ShieldCheck];

export function WhySection() {
  const { t } = useLang();
  const why = t.home.why;
  return (
    <section className="bg-neutral-50 py-20 sm:py-28">
      <div className="shell grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
        <SectionHeader eyebrow={why.eyebrow} title={why.title} />
        <ul className="grid gap-x-10 gap-y-10 sm:grid-cols-2">
          {why.items.map((item, index) => {
            const Icon = whyIcons[index % whyIcons.length];
            return (
              <li key={item.title}>
                <Icon className="h-6 w-6 text-blue-600" aria-hidden strokeWidth={1.75} />
                <h3 className="mt-4 text-lg font-semibold text-neutral-950">{item.title}</h3>
                <p className="mt-2 text-[15px] leading-6 text-neutral-500">{item.desc}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/** The request form beside the phone, WhatsApp and opening hours. */
export function RequestSection({ title, lead, defaultService }: { title?: string; lead?: string; defaultService?: string }) {
  const { t, settings } = useLang();
  const wa = useWhatsApp();
  const c = t.contactPage;
  return (
    <section id="request" className="scroll-mt-24 py-20 sm:py-28">
      <div className="shell grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <div>
          <SectionHeader eyebrow={t.ui.nav.request} title={title || t.requestForm.title} lead={lead || t.requestForm.subtitle} />
          <ul className="mt-10 space-y-3">
            <li>
              <a href={'tel:' + settings.phone} className="flex items-center gap-4 rounded-2xl border border-neutral-200 p-4 transition-colors hover:border-neutral-300">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><Phone className="h-5 w-5" aria-hidden /></span>
                <span><span className="block text-sm text-neutral-500">{c.phoneLabel}</span><span className="block font-semibold text-neutral-950">{settings.phoneLabel}</span></span>
              </a>
            </li>
            <li>
              <a href={wa()} target="_blank" rel="noopener noreferrer" className="flex items-center gap-4 rounded-2xl border border-neutral-200 p-4 transition-colors hover:border-neutral-300">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-[#128C4B]"><MessageCircle className="h-5 w-5" aria-hidden /></span>
                <span><span className="block text-sm text-neutral-500">{c.whatsappLabel}</span><span className="block font-semibold text-neutral-950">{settings.phoneLabel}</span></span>
              </a>
            </li>
            <li className="flex items-center gap-4 rounded-2xl border border-neutral-200 p-4">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-neutral-100 text-neutral-600"><Clock className="h-5 w-5" aria-hidden /></span>
              <span><span className="block text-sm text-neutral-500">{c.hoursLabel}</span><span className="block font-semibold text-neutral-950">{c.hoursValue}</span></span>
            </li>
          </ul>
        </div>
        <div className="card p-6 shadow-[0_30px_80px_-40px_rgba(15,23,42,0.25)] sm:p-10">
          <RequestForm defaultService={defaultService} />
        </div>
      </div>
    </section>
  );
}

export function CtaBanner() {
  const { t, settings } = useLang();
  const cta = t.home.cta;
  return (
    <section className="pb-20 sm:pb-28">
      <div className="shell">
        <div className="relative overflow-hidden rounded-[32px] bg-[#0b1626] px-6 py-14 text-center sm:px-12 sm:py-20">
          <div aria-hidden className="pointer-events-none absolute -top-24 left-1/2 h-64 w-[640px] -translate-x-1/2 rounded-full bg-blue-600/30 blur-3xl" />
          <h2 className="relative text-balance text-3xl font-bold tracking-tight text-white sm:text-4xl">{cta.title}</h2>
          <p className="relative mx-auto mt-4 max-w-xl text-lg leading-8 text-neutral-300">{cta.subtitle}</p>
          <div className="relative mt-9 flex flex-col justify-center gap-3 sm:flex-row">
            <LocalizedLink href="/contact#request" className="btn-primary">{t.ui.actions.request}<ArrowRight className="h-4 w-4" aria-hidden /></LocalizedLink>
            <a href={'tel:' + settings.phone} className="btn border border-white/15 text-white hover:bg-white/10"><Phone className="h-4 w-4" aria-hidden />{settings.phoneLabel}</a>
          </div>
        </div>
      </div>
    </section>
  );
}
