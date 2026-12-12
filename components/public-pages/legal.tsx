'use client';

import PageHeading from '@/components/PageHeading';
import { useLang } from '@/contexts/LanguageContext';

function LegalPage({ doc }: { doc: 'terms' | 'privacy' }) {
  const { t } = useLang();
  const page = t.legal[doc];
  return (
    <article className="pb-20 pt-32 sm:pb-28 sm:pt-40">
      <div className="shell max-w-3xl">
        <PageHeading className="text-balance break-words text-[32px] font-bold tracking-tight text-neutral-950 sm:text-5xl">{page.title}</PageHeading>
        <p className="mt-4 text-sm text-neutral-400">{t.legal.updated}</p>
        <p className="mt-8 text-pretty text-lg leading-8 text-neutral-600">{page.lead}</p>
        <div className="mt-12 space-y-10">
          {page.sections.map((section, index) => (
            <section key={section.heading}>
              <h2 className="text-xl font-semibold text-neutral-950">{index + 1}. {section.heading}</h2>
              <p className="mt-3 whitespace-pre-line text-[16px] leading-7 text-neutral-600">{section.body}</p>
            </section>
          ))}
        </div>
      </div>
    </article>
  );
}

export function Terms() { return <LegalPage doc="terms" />; }
export function Privacy() { return <LegalPage doc="privacy" />; }
