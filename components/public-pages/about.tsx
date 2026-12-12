'use client';

import PageHeading from '@/components/PageHeading';
import { CtaBanner, SectionHeader, ServiceCard } from '@/components/site/sections';
import { useLang } from '@/contexts/LanguageContext';

export default function AboutPage() {
  const { t, products } = useLang();
  const a = t.aboutPage;
  return (
    <>
      <section className="pb-16 pt-32 sm:pb-24 sm:pt-40">
        <div className="shell">
          <p className="eyebrow">{a.eyebrow}</p>
          <PageHeading className="mt-4 max-w-4xl text-balance break-words text-[32px] font-bold leading-[1.1] tracking-tight text-neutral-950 sm:text-5xl lg:text-6xl">{a.title}</PageHeading>
          <p className="mt-6 max-w-2xl text-pretty text-lg leading-8 text-neutral-500">{a.lead}</p>
          <dl className="mt-16 grid grid-cols-2 gap-px overflow-hidden rounded-3xl border border-neutral-200 bg-neutral-200 lg:grid-cols-4">
            {a.stats.map((stat) => (
              <div key={stat.label} className="bg-white p-7">
                <dt className="sr-only">{stat.label}</dt>
                <dd className="text-3xl font-bold tracking-tight text-neutral-950 sm:text-4xl">{stat.value}</dd>
                <dd className="mt-2 text-sm text-neutral-500">{stat.label}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="pb-20 sm:pb-28">
        <div className="shell grid gap-10 lg:grid-cols-2 lg:gap-20">
          {a.story.map((paragraph, index) => (
            <p key={index} className={'text-pretty text-xl leading-9 ' + (index === 0 ? 'text-neutral-950' : 'text-neutral-500')}>{paragraph}</p>
          ))}
        </div>
      </section>

      <section className="bg-neutral-50 py-20 sm:py-28">
        <div className="shell">
          <SectionHeader title={a.valuesTitle} />
          <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {a.values.map((value) => (
              <li key={value.title} className="rounded-3xl bg-white p-7">
                <h3 className="text-lg font-semibold text-neutral-950">{value.title}</h3>
                <p className="mt-2 text-[15px] leading-6 text-neutral-500">{value.desc}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="py-20 sm:py-28">
        <div className="shell">
          <SectionHeader eyebrow={t.home.services.eyebrow} title={t.home.services.title} />
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => <ServiceCard key={product.slug} product={product} />)}
          </div>
        </div>
      </section>

      <CtaBanner />
    </>
  );
}
