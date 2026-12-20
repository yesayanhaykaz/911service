'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { useLang, useSetLanguage } from '@/contexts/LanguageContext';
import type { Lang } from '@/locales';

const langs: { code: Lang; short: string; native: string }[] = [
  { code: 'hy', short: 'ՀԱՅ', native: 'Հայերեն' },
  { code: 'ru', short: 'РУС', native: 'Русский' },
  { code: 'en', short: 'ENG', native: 'English' },
];

export default function LanguageSwitcher() {
  const { lang } = useLang();
  const setLang = useSetLanguage();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const current = langs.find((item) => item.code === lang)!;
  return (
    <div ref={ref} className="relative" data-lang-switch>
      <button type="button" onClick={() => setOpen((value) => !value)} aria-haspopup="listbox" aria-expanded={open}
        aria-label={current.native}
        className="inline-flex h-10 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-neutral-700 transition-colors hover:bg-neutral-100">
        {current.short}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && (
        <div role="listbox" className="absolute right-0 top-full z-50 mt-2 w-40 rounded-2xl border border-neutral-200 bg-white p-1.5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.25)]">
          {langs.map(({ code, native }) => (
            <button key={code} type="button" role="option" aria-selected={lang === code}
              onClick={() => { setLang(code); setOpen(false); }}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm ${lang === code ? 'font-semibold text-neutral-950' : 'text-neutral-600 hover:bg-neutral-50'}`}>
              <span lang={code}>{native}</span>
              {lang === code && <Check className="h-4 w-4 text-blue-600" aria-hidden />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
