'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { Lang } from '@/locales';
import type { Trackers } from '@/lib/seo-settings';
import { track } from '@/components/Analytics';

type Consent = { analytics: boolean; marketing: boolean };
type Fn = ((...args: unknown[]) => void) & Record<string, unknown>;
type TrackWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  fbq?: Fn;
  _fbq?: Fn;
  ttq?: Fn & { load?: (id: string) => void; page?: () => void; track?: (...args: unknown[]) => void };
  TiktokAnalyticsObject?: string;
  ym?: Fn;
  clarity?: Fn;
};

const COOKIE = 'site_consent';
const text = {
  en: {
    title: 'Cookies', body: 'We use analytics and advertising cookies only if you allow them. Necessary cookies keep the site working.',
    accept: 'Accept all', reject: 'Reject', settings: 'Settings', save: 'Save choices', necessary: 'Necessary', always: 'Always on',
    analytics: 'Analytics', analyticsDesc: 'Visit statistics that help us improve the site.',
    marketing: 'Marketing', marketingDesc: 'Measuring how our ads perform.', link: 'Cookie settings',
  },
  ru: {
    title: 'Файлы cookie', body: 'Мы используем cookie для аналитики и рекламы только с вашего согласия. Необходимые cookie обеспечивают работу сайта.',
    accept: 'Принять все', reject: 'Отклонить', settings: 'Настроить', save: 'Сохранить выбор', necessary: 'Необходимые', always: 'Всегда включены',
    analytics: 'Аналитика', analyticsDesc: 'Статистика посещений, которая помогает улучшать сайт.',
    marketing: 'Маркетинг', marketingDesc: 'Измерение эффективности нашей рекламы.', link: 'Настройки cookie',
  },
  hy: {
    title: 'Քուքիներ', body: 'Վերլուծական և գովազդային քուքիներ օգտագործում ենք միայն ձեր համաձայնությամբ։ Անհրաժեշտ քուքիներն ապահովում են կայքի աշխատանքը։',
    accept: 'Ընդունել բոլորը', reject: 'Մերժել', settings: 'Կարգավորել', save: 'Պահպանել ընտրությունը', necessary: 'Անհրաժեշտ', always: 'Միշտ միացված',
    analytics: 'Վերլուծություն', analyticsDesc: 'Այցելությունների վիճակագրություն՝ կայքը բարելավելու համար։',
    marketing: 'Մարքեթինգ', marketingDesc: 'Մեր գովազդի արդյունավետության չափում։', link: 'Քուքիների կարգավորումներ',
  },
} satisfies Record<Lang, Record<string, string>>;

// Shared with code outside React (the booking form) through these module variables.
let active: { trackers: Trackers; consent: Consent } | undefined;
const loaded = new Set<string>();

function readConsent(): Consent | null {
  const match = document.cookie.match(/(?:^|; )site_consent=a([01])\.m([01])(?:;|$)/);
  return match ? { analytics: match[1] === '1', marketing: match[2] === '1' } : null;
}

function writeConsent(consent: Consent) {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = COOKIE + '=a' + Number(consent.analytics) + '.m' + Number(consent.marketing) + '; Max-Age=15552000; Path=/; SameSite=Lax' + secure;
}

function clearTrackingCookies() {
  const host = location.hostname;
  const domains = ['', host, '.' + host, '.' + host.split('.').slice(-2).join('.')];
  for (const cookie of document.cookie.split('; ')) {
    const name = cookie.split('=')[0];
    if (!/^(_ga|_gid|_gat|_gcl|_fbp|_fbc|_ttp|_tt_|_ym|_clck|_clsk|CLID|MUID)/.test(name)) continue;
    for (const domain of domains) document.cookie = name + '=; Max-Age=0; Path=/' + (domain ? '; Domain=' + domain : '');
  }
}

function script(src: string) {
  const el = document.createElement('script');
  el.async = true;
  el.src = src;
  document.head.appendChild(el);
}

function w() { return window as TrackWindow; }

function gtag(...args: unknown[]) {
  const win = w();
  win.dataLayer = win.dataLayer || [];
  if (!win.gtag) win.gtag = function () { win.dataLayer!.push(arguments); };
  win.gtag(...args);
}

function consentUpdate(consent: Consent) {
  const v = (granted: boolean) => (granted ? 'granted' : 'denied');
  gtag('consent', 'update', {
    analytics_storage: v(consent.analytics), ad_storage: v(consent.marketing),
    ad_user_data: v(consent.marketing), ad_personalization: v(consent.marketing),
  });
}

function once(key: string, load: () => void) {
  if (loaded.has(key)) return;
  loaded.add(key);
  load();
}

function inline(code: string) {
  const el = document.createElement('script');
  el.textContent = code;
  document.head.appendChild(el);
}

// GA4 is rendered in <head> by the public layout and follows Consent Mode; other vendor snippets are injected only after consent. IDs are validated by the API and JSON-encoded here.
function loadTags(t: Trackers, consent: Consent) {
  const id = (value: string) => JSON.stringify(value);
  if (t.ga4 || t.gtm) consentUpdate(consent);
  if (t.gtm && (consent.analytics || consent.marketing)) once('gtm', () => {
    const win = w();
    win.dataLayer = win.dataLayer || [];
    win.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
    script('https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(t.gtm));
  });
  if (t.yandexMetrica && consent.analytics) once('ym', () => inline(
    '(function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};m[i].l=1*new Date();' +
    'k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)})' +
    '(window,document,"script","https://mc.yandex.ru/metrika/tag.js?id=' + Number(t.yandexMetrica) + '","ym");' +
    // Options from the counter's own install code: Webvisor session replay and e-commerce from the GTM dataLayer.
    'ym(' + Number(t.yandexMetrica) + ',"init",{ssr:true,webvisor:true,clickmap:true,ecommerce:"dataLayer",' +
    'referrer:document.referrer,url:location.href,accurateTrackBounce:true,trackLinks:true});'));
  if (t.clarity && consent.analytics) once('clarity', () => inline(
    '(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};' +
    't=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})' +
    '(window,document,"clarity","script",' + id(t.clarity) + ');' +
    'clarity("consentv2",{ad_Storage:' + id(consent.marketing ? 'granted' : 'denied') + ',analytics_Storage:"granted"});'));
  if (t.metaPixel && consent.marketing) once('fbq', () => inline(
    '!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};' +
    'if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version="2.0";n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;' +
    's=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,"script","https://connect.facebook.net/en_US/fbevents.js");' +
    'fbq("init",' + id(t.metaPixel) + ');fbq("track","PageView",{},{eventID:' + id(eventId()) + '});'));
  if (t.tiktokPixel && consent.marketing) once('ttq', () => inline(
    '!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"];' +
    'ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};' +
    'for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);' +
    'ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};' +
    'ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js",o=n&&n.partner;ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};' +
    'n=d.createElement("script");n.type="text/javascript",n.async=!0,n.src=r+"?sdkid="+e+"&lib="+t;e=d.getElementsByTagName("script")[0];e.parentNode.insertBefore(n,e)};' +
    'ttq.load(' + id(t.tiktokPixel) + ');ttq.page();}(window,document,"ttq");'));
}

export function eventId() {
  return typeof crypto.randomUUID === 'function' ? crypto.randomUUID().replace(/-/g, '') : String(Date.now()) + Math.random().toString(16).slice(2);
}

function cookie(name: string) {
  return document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'))?.[1] || '';
}

// Browser data for the Meta Conversions API. Returned only with marketing consent.
export function serverTracking(id: string) {
  if (!active?.consent.marketing || !active.trackers.serverEvents || !active.trackers.metaPixel) return undefined;
  return { eventId: id, url: location.href, fbp: cookie('_fbp'), fbc: cookie('_fbc') };
}

function fire(name: 'Lead' | 'Contact', id: string, method?: string) {
  if (!active) return;
  const { trackers: t, consent } = active;
  const win = w();
  if (consent.analytics || consent.marketing) {
    if (t.ga4 || t.gtm) gtag('event', name === 'Lead' ? 'generate_lead' : 'contact', method ? { method } : {});
  }
  if (consent.analytics && t.yandexMetrica && win.ym) win.ym(Number(t.yandexMetrica), 'reachGoal', name === 'Lead' ? 'lead' : 'contact_' + (method || 'click'));
  if (consent.marketing && t.metaPixel && win.fbq) win.fbq('track', name, method ? { content_name: method } : {}, { eventID: id });
  if (consent.marketing && t.tiktokPixel && win.ttq?.track) win.ttq.track(name === 'Lead' ? 'SubmitForm' : 'Contact', {}, { event_id: id });
}

// Call after the repair request is saved, with the id sent to the API.
export function trackLead(id: string) { fire('Lead', id); }

function trackContact(method: string) {
  const id = eventId();
  fire('Contact', id, method);
  const tracking = serverTracking(id);
  if (tracking) {
    void fetch('/api/public/events', {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'Contact', ...tracking }),
    }).catch(() => undefined);
  }
}

type ConsentContext = { enabled: boolean; open: () => void; label: string };
const Context = createContext<ConsentContext | null>(null);
export function useConsentSettings() { return useContext(Context); }

export function ConsentProvider({ trackers, lang, children }: { trackers: Trackers; lang: Lang; children: React.ReactNode }) {
  const t = text[lang];
  const analyticsTags = Boolean(trackers.ga4 || trackers.gtm || trackers.yandexMetrica || trackers.clarity);
  const marketingTags = Boolean(trackers.gtm || trackers.metaPixel || trackers.tiktokPixel);
  const enabled = analyticsTags || marketingTags;
  const [consent, setConsent] = useState<Consent | null | undefined>(undefined);
  const [showBanner, setShowBanner] = useState(false);
  const [details, setDetails] = useState(false);
  const [draft, setDraft] = useState<Consent>({ analytics: false, marketing: false });
  const pathname = usePathname();
  const firstPath = useRef(true);

  useEffect(() => {
    if (!enabled) return;
    const saved = readConsent();
    setConsent(saved);
    if (saved) setDraft(saved);
    else setShowBanner(true);
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !consent) return;
    active = { trackers, consent };
    loadTags(trackers, consent);
  }, [enabled, consent, trackers]);

  // Client-side navigation: report page views to tags that do not detect them on their own.
  useEffect(() => {
    if (firstPath.current) { firstPath.current = false; return; }
    if (!active) return;
    const win = w();
    const { trackers: tr, consent: c } = active;
    if (c.marketing && tr.metaPixel && win.fbq) win.fbq('track', 'PageView', {}, { eventID: eventId() });
    if (c.marketing && tr.tiktokPixel && win.ttq?.page) win.ttq.page();
    if (c.analytics && tr.yandexMetrica && win.ym) win.ym(Number(tr.yandexMetrica), 'hit', location.href);
  }, [pathname]);

  useEffect(() => {
    if (!enabled) return;
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a');
      const href = link?.getAttribute('href') || '';
      if (href.startsWith('tel:') || href.endsWith('.vcf')) trackContact('phone');
      else if (/^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//.test(href)) trackContact('whatsapp');
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [enabled]);

  const save = useCallback((next: Consent) => {
    const effective = { analytics: next.analytics && analyticsTags, marketing: next.marketing && marketingTags };
    const revoked = consent && ((consent.analytics && !effective.analytics) || (consent.marketing && !effective.marketing));
    writeConsent(effective);
    track('consent', { l: effective.analytics && effective.marketing ? 'accept_all' : !effective.analytics && !effective.marketing ? 'reject_all' : 'custom' });
    setShowBanner(false);
    setDetails(false);
    if (revoked) {
      // Loaded tags cannot be unloaded, so remove their cookies and start a clean page.
      clearTrackingCookies();
      location.reload();
      return;
    }
    setConsent(effective);
    setDraft(effective);
  }, [consent, analyticsTags, marketingTags]);

  const open = useCallback(() => { setDetails(true); setShowBanner(true); }, []);

  return <Context.Provider value={{ enabled, open, label: t.link }}>
    {children}
    {enabled && showBanner && (
      <div role="dialog" aria-live="polite" aria-label={t.title}
        className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-lg rounded-2xl border border-white/10 bg-[#111]/95 p-5 text-white shadow-2xl backdrop-blur sm:inset-x-auto sm:left-5 sm:bottom-5">
        <p className="text-base font-bold">{t.title}</p>
        <p className="mt-2 text-sm leading-relaxed text-white/70">{t.body}</p>
        {details && <div className="mt-4 space-y-3 text-sm">
          <label className="flex items-start gap-3 opacity-70">
            <input type="checkbox" checked disabled className="mt-1 h-4 w-4 accent-blue-500" />
            <span><span className="font-semibold">{t.necessary}</span><span className="block text-white/60">{t.always}</span></span>
          </label>
          {analyticsTags && <label className="flex items-start gap-3">
            <input type="checkbox" checked={draft.analytics} onChange={(e) => setDraft({ ...draft, analytics: e.target.checked })} className="mt-1 h-4 w-4 accent-blue-500" />
            <span><span className="font-semibold">{t.analytics}</span><span className="block text-white/60">{t.analyticsDesc}</span></span>
          </label>}
          {marketingTags && <label className="flex items-start gap-3">
            <input type="checkbox" checked={draft.marketing} onChange={(e) => setDraft({ ...draft, marketing: e.target.checked })} className="mt-1 h-4 w-4 accent-blue-500" />
            <span><span className="font-semibold">{t.marketing}</span><span className="block text-white/60">{t.marketingDesc}</span></span>
          </label>}
        </div>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => save({ analytics: true, marketing: true })}
            className="rounded-full bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500">{t.accept}</button>
          <button type="button" onClick={() => save({ analytics: false, marketing: false })}
            className="rounded-full border border-white/20 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10">{t.reject}</button>
          {details ?
            <button type="button" onClick={() => save(draft)} className="rounded-full border border-white/20 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10">{t.save}</button> :
            <button type="button" onClick={() => setDetails(true)} className="px-2 py-2 text-sm font-semibold text-white/70 underline-offset-4 hover:underline">{t.settings}</button>}
        </div>
      </div>
    )}
  </Context.Provider>;
}

export function CookieSettingsButton({ className }: { className?: string }) {
  const settings = useConsentSettings();
  if (!settings?.enabled) return null;
  return <button type="button" onClick={settings.open} className={className}>{settings.label}</button>;
}
