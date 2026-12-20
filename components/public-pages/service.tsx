'use client';

import Image from 'next/image';
import { ArrowRight, Check, ChevronDown, MessageCircle, Phone } from 'lucide-react';
import LocalizedLink from '@/components/LocalizedLink';
import PageHeading from '@/components/PageHeading';
import ServiceIcon from '@/components/site/ServiceIcon';
import { RequestSection, SectionHeader, ServiceCard, StepsSection } from '@/components/site/sections';
import { useLang, useWhatsApp } from '@/contexts/LanguageContext';
import type { FAQ, Product } from '@/lib/site';

export default function ServicePage({ product, faqs }: { product: Product; faqs: FAQ[] }) {
  const { t, lang, settings, products } = useLang();
  const wa = useWhatsApp();
  const text = product.translations[lang];
  const p = t.servicePage;
  const others = products.filter(({ slug }) => slug !== product.slug);
  return (
    <>
      <section data-zone="hero" className="relative overflow-hidden pb-16 pt-28 sm:pb-24 sm:pt-36">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[480px] bg-[radial-gradient(55%_60%_at_80%_0%,rgba(37,99,235,0.10),transparent_70%)]" />
        <div className="shell">
          <nav aria-label="Breadcrumb" className="mb-8 flex items-center gap-2 text-sm text-neutral-500">
            <LocalizedLink href="/" className="hover:text-neutral-900">{t.navigation.home}</LocalizedLink>
            <span aria-hidden>/</span>
            <span className="truncate text-neutral-900">{text.name}</span>
          </nav>
          <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3.5 py-1.5 text-[13px] font-semibold text-blue-700">
                <ServiceIcon slug={product.slug} className="h-4 w-4" />{text.heroTagline}
              </span>
              <PageHeading className="mt-6 text-balance break-words text-[30px] font-bold leading-[1.12] tracking-tight text-neutral-950 sm:text-5xl">{text.name}</PageHeading>
              <p className="mt-6 text-pretty text-lg leading-8 text-neutral-500">{text.description}</p>
              <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                <a href="#request" className="btn-primary">{t.ui.actions.request}<ArrowRight className="h-4 w-4" aria-hidden /></a>
                <a href={wa(text.waMsg)} target="_blank" rel="noopener noreferrer" className="btn-light"><MessageCircle className="h-4 w-4 text-[#128C4B]" aria-hidden />WhatsApp</a>
                <a href={'tel:' + settings.phone} className="btn-light lg:hidden"><Phone className="h-4 w-4" aria-hidden />{settings.phoneLabel}</a>
              </div>
              {product.price && <p className="mt-6 text-sm text-neutral-500">{product.price}</p>}
            </div>
            <div className="relative aspect-[4/3] overflow-hidden rounded-[32px] bg-neutral-100">
              <Image src={product.image} alt={text.name} fill priority sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />
            </div>
          </div>
          <ul className="mt-14 grid gap-px overflow-hidden rounded-3xl border border-neutral-200 bg-neutral-200 sm:grid-cols-3">
            {p.perks.map((perk) => (
              <li key={perk.title} className="flex items-start gap-3 bg-white p-6">
                <Check className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" aria-hidden />
                <span><span className="block font-semibold text-neutral-950">{perk.title}</span><span className="mt-1 block text-sm text-neutral-500">{perk.desc}</span></span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {text.problems.length > 0 && (
        <section className="bg-neutral-50 py-20 sm:py-28">
          <div className="shell">
            <SectionHeader title={p.problemsTitle} lead={p.problemsSubtitle} />
            <ul className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {text.problems.map((problem, index) => (
                <li key={problem.title} className="rounded-3xl bg-white p-7">
                  <span className="text-sm font-semibold tabular-nums text-neutral-400">{String(index + 1).padStart(2, '0')}</span>
                  <h3 className="mt-4 text-lg font-semibold text-neutral-950">{problem.title}</h3>
                  {problem.desc && <p className="mt-2 text-[15px] leading-6 text-neutral-500">{problem.desc}</p>}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {(text.repairTypes.length > 0 || text.brands.length > 0) && (
        <section className="py-20 sm:py-28">
          <div className="shell grid gap-14 lg:grid-cols-2 lg:gap-20">
            {text.repairTypes.length > 0 && (
              <div>
                <h2 className="section-title">{p.workTitle}</h2>
                <ul className="mt-10 divide-y divide-neutral-200 border-y border-neutral-200">
                  {text.repairTypes.map((item) => (
                    <li key={item} className="flex items-start gap-3 py-4 text-[16px] text-neutral-800">
                      <Check className="mt-1 h-4 w-4 shrink-0 text-blue-600" aria-hidden />{item}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {text.brands.length > 0 && (
              <div>
                <h2 className="section-title">{p.brandsTitle}</h2>
                <ul className="mt-10 flex flex-wrap gap-2.5">
                  {text.brands.map((brand) => (
                    <li key={brand} className="rounded-full border border-neutral-200 px-4 py-2.5 text-[15px] font-medium text-neutral-800">{brand}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      <div className="bg-neutral-50"><StepsSection title={p.processTitle} /></div>

      {faqs.length > 0 && (
        <section className="py-20 sm:py-28">
          <div className="shell grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
            <SectionHeader title={p.faqTitle} />
            <div className="divide-y divide-neutral-200 border-y border-neutral-200">
              {faqs.map(({ question, answer }) => (
                <details key={question} className="group py-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-[17px] font-semibold text-neutral-950 [&::-webkit-details-marker]:hidden">
                    {question}<ChevronDown className="h-5 w-5 shrink-0 text-neutral-400 transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <p className="mt-3 whitespace-pre-line text-[16px] leading-7 text-neutral-500">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      <RequestSection title={p.requestTitle} lead={p.requestSubtitle} defaultService={product.slug} />

      {others.length > 0 && (
        <section className="border-t border-neutral-200 py-20 sm:py-28">
          <div className="shell">
            <SectionHeader title={p.otherServices} />
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {others.slice(0, 4).map((other) => <ServiceCard key={other.slug} product={other} />)}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
