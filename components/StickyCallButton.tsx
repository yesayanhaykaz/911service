'use client';

import { MessageCircle, Phone, Send } from 'lucide-react';
import LocalizedLink from './LocalizedLink';
import { useLang, useWhatsApp } from '@/contexts/LanguageContext';

/** Call, WhatsApp and request buttons pinned to the bottom of the screen on phones. */
export default function StickyCallButton() {
  const { t, settings } = useLang();
  const wa = useWhatsApp();
  const item = 'flex flex-1 flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold';
  return (
    <nav aria-label="Quick contact" className="fixed inset-x-0 bottom-0 z-40 border-t border-neutral-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
      <div className="flex">
        <a href={'tel:' + settings.phone} className={item + ' text-neutral-800'}><Phone className="h-5 w-5" aria-hidden />{t.ui.actions.call}</a>
        <a href={wa()} target="_blank" rel="noopener noreferrer" className={item + ' text-[#128C4B]'}><MessageCircle className="h-5 w-5" aria-hidden />{t.ui.actions.whatsapp}</a>
        <LocalizedLink href="/contact#request" className={item + ' bg-blue-600 text-white'}><Send className="h-5 w-5" aria-hidden />{t.ui.actions.request}</LocalizedLink>
      </div>
    </nav>
  );
}
