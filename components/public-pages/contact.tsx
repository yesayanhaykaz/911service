'use client';

import { Clock, MapPin, MessageCircle, Phone } from 'lucide-react';
import PageHeading from '@/components/PageHeading';
import RequestForm from '@/components/site/RequestForm';
import { useLang, useWhatsApp } from '@/contexts/LanguageContext';

export default function ContactPage() {
  const { t, settings } = useLang();
  const wa = useWhatsApp();
  const c = t.contactPage;
  const items = [
    { icon: Phone, label: c.phoneLabel, value: settings.phoneLabel, href: 'tel:' + settings.phone, tone: 'bg-blue-50 text-blue-600' },
    { icon: MessageCircle, label: c.whatsappLabel, value: settings.phoneLabel, href: wa(), tone: 'bg-emerald-50 text-[#128C4B]', external: true },
    { icon: Clock, label: c.hoursLabel, value: c.hoursValue, tone: 'bg-neutral-100 text-neutral-600' },
    { icon: MapPin, label: c.areaLabel, value: c.areaValue, tone: 'bg-neutral-100 text-neutral-600' },
  ];
  return (
    <section className="pb-20 pt-32 sm:pb-28 sm:pt-40">
      <div className="shell grid gap-14 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <PageHeading className="mt-4 text-balance break-words text-[32px] font-bold leading-[1.1] tracking-tight text-neutral-950 sm:text-5xl">{c.title}</PageHeading>
          <p className="mt-6 text-pretty text-lg leading-8 text-neutral-500">{c.lead}</p>
          <ul className="mt-10 space-y-3">
            {items.map(({ icon: Icon, label, value, href, tone, external }) => {
              const body = <>
                <span className={'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ' + tone}><Icon className="h-5 w-5" aria-hidden /></span>
                <span><span className="block text-sm text-neutral-500">{label}</span><span className="block font-semibold text-neutral-950">{value}</span></span>
              </>;
              return <li key={label}>
                {href ? <a href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  className="flex items-center gap-4 rounded-2xl border border-neutral-200 p-4 transition-colors hover:border-neutral-300">{body}</a>
                  : <div className="flex items-center gap-4 rounded-2xl border border-neutral-200 p-4">{body}</div>}
              </li>;
            })}
          </ul>
          {settings.mapURL && (
            <div className="mt-6 aspect-[4/3] overflow-hidden rounded-3xl border border-neutral-200">
              <iframe src={settings.mapURL} title={c.areaLabel} className="h-full w-full" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
            </div>
          )}
        </div>
        <div id="request" className="scroll-mt-24">
          <div className="card p-6 shadow-[0_30px_80px_-40px_rgba(15,23,42,0.25)] sm:p-10">
            <h2 className="text-2xl font-bold tracking-tight text-neutral-950">{t.requestForm.title}</h2>
            <p className="mb-8 mt-2 text-[15px] text-neutral-500">{t.requestForm.subtitle}</p>
            <RequestForm />
          </div>
        </div>
      </div>
    </section>
  );
}
