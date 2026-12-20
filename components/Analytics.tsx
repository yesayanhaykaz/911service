'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import type { Lang } from '@/locales';

/*
 * First-party visitor analytics for /admin/analytics. No cookies: a visit id lives in
 * sessionStorage for the tab, and a visitor id is kept in localStorage only after the
 * visitor accepts analytics cookies. Events are batched to /api/public/collect.
 */

type Hit = {
  t: string; ts?: number; p?: string; pv?: string; ti?: string; l?: string; g?: string; z?: string;
  v?: number; x?: number; y?: number; vw?: number; dh?: number; ms?: number; s?: number;
};

const ENDPOINT = '/api/public/collect';
const IDLE = 30_000;
const SESSION_GAP = 30 * 60_000;
const URGENT = new Set(['call', 'whatsapp', 'viber', 'telegram', 'email', 'vcard', 'lead', 'form_submit', 'return', 'consent', 'cta']);
const CONTACT = new Set(['call', 'whatsapp', 'viber', 'telegram']);

const queue: Hit[] = [];
let enabled = false;
let sid = '';
let ctxSent = false;
let lang = '';
let freshLoad = true;
let pv = '';
let path = '';
let active = 0;
let reported = 0;
let maxScroll = 0;
let reportedScroll = 0;
let lastTick = 0;
let lastInput = 0;
let errors = 0;
let vitalsStarted = false;
let pending: { type: string; at: number; hidden?: number } | null = null;
let flushTimer: ReturnType<typeof setTimeout> | undefined;
const fieldsSeen = new Set<string>();
const formsStarted = new Set<string>();
let recentClicks: { t: number; x: number; y: number }[] = [];

function rid(n = 22) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b & 63]).join('');
}

function store(kind: 'session' | 'local') {
  try { return kind === 'session' ? window.sessionStorage : window.localStorage; } catch { return null; }
}

function session() {
  const s = store('session');
  const now = Date.now();
  if (!s) return sid || (sid = rid());
  let id = s.getItem('a_sid') || '';
  const last = Number(s.getItem('a_last') || 0);
  if (!id || now - last > SESSION_GAP) {
    id = rid();
    s.setItem('a_sid', id);
    s.removeItem('a_ctx');
  }
  s.setItem('a_last', String(now));
  ctxSent = s.getItem('a_ctx') === id;
  return id;
}

// A lasting visitor id only with analytics consent, so returning visitors can be counted.
function visitor() {
  const l = store('local');
  if (!l) return '';
  const consent = /(?:^|; )site_consent=a1\./.test(document.cookie);
  if (!consent) { l.removeItem('a_vid'); return ''; }
  let id = l.getItem('a_vid') || '';
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(id)) { id = rid(); l.setItem('a_vid', id); }
  return id;
}

export function pageKind(pathname: string) {
  if (typeof document !== 'undefined' && /^404\b/.test(document.title)) return 'not_found';
  const parts = pathname.replace(/^\/(ru|en|hy)(?=\/|$)/, '').split('/').filter(Boolean);
  if (!parts.length) return 'home';
  const [first] = parts;
  if (first === 'contact') return 'contact';
  if (first === 'about') return 'about';
  if (first === 'terms' || first === 'privacy') return 'legal';
  if (first === 'guides' || first === 'blog' || first === 'news') return parts.length > 1 ? 'post' : 'listing';
  return parts.length === 1 ? 'service' : 'other';
}

function send() {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = undefined; }
  if (!enabled || !queue.length) return;
  sid = session();
  while (queue.length) {
    const events = queue.splice(0, 50);
    const body: Record<string, unknown> = { sid, now: Date.now(), e: events };
    const vid = visitor();
    if (vid) body.vid = vid;
    if (!ctxSent) {
      body.ctx = {
        url: location.href, ref: freshLoad ? document.referrer : '', lang,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '', bl: navigator.language || '',
        sw: screen.width, sh: screen.height,
      };
      ctxSent = true;
      store('session')?.setItem('a_ctx', sid);
    }
    const json = JSON.stringify(body);
    void fetch(ENDPOINT, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: json,
      keepalive: json.length < 60_000, credentials: 'same-origin',
    }).catch(() => undefined);
  }
}

function schedule(urgent: boolean) {
  if (urgent) { send(); return; }
  if (!flushTimer) flushTimer = setTimeout(send, 4000);
}

/** Record an event on the current page. */
export function track(t: string, data: Omit<Hit, 't'> = {}) {
  if (!enabled) return;
  queue.push({ t, ts: Date.now(), p: path, pv, ...data });
  schedule(URGENT.has(t));
}

function engagement() {
  const ms = Math.round(active - reported);
  if (!pv || (ms < 300 && maxScroll <= reportedScroll)) return;
  queue.push({ t: 'engage', pv, ms: Math.max(0, ms), s: maxScroll });
  reported = active;
  reportedScroll = maxScroll;
}

function measureScroll() {
  const doc = document.documentElement;
  const height = Math.max(doc.scrollHeight, 1);
  const seen = Math.min(100, Math.round(((window.scrollY + window.innerHeight) / height) * 100));
  if (seen > maxScroll) maxScroll = seen;
}

function tick() {
  const now = Date.now();
  if (document.visibilityState === 'visible' && now - lastInput < IDLE) active += Math.min(now - lastTick, 2000);
  lastTick = now;
}

function text(el: Element | null, n = 80) {
  if (!el) return '';
  const h = el as HTMLElement;
  const value = h.getAttribute('aria-label') || h.getAttribute('title') || h.innerText || h.getAttribute('alt') || '';
  return value.replace(/\s+/g, ' ').trim().slice(0, n);
}

function fieldName(el: Element) {
  const input = el as HTMLInputElement;
  const fromId = (input.id || '').match(/([a-z]+)$/i)?.[1];
  return (input.name || fromId || text(input.labels?.[0] || null, 40) || input.type || el.tagName).toLowerCase().slice(0, 40);
}

function zone(el: Element) {
  if (el.closest('nav[aria-label="Quick contact"]')) return 'sticky';
  if (el.closest('header')) return 'header';
  if (el.closest('footer')) return 'footer';
  const marked = el.closest<HTMLElement>('[data-zone]');
  if (marked) return marked.dataset.zone || '';
  if (el.closest('form, #request')) return 'form';
  if (el.closest('[role="dialog"]')) return 'dialog';
  return '';
}

function linkKind(href: string, el: Element) {
  if (el.closest('[data-lang-switch]')) return 'lang';
  if (!href) return 'click';
  if (href.startsWith('tel:')) return 'call';
  if (/^(https?:\/\/(wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com)\/|whatsapp:)/i.test(href)) return 'whatsapp';
  if (/^viber:/i.test(href)) return 'viber';
  if (/^(tg:|https?:\/\/(t\.me|telegram\.me)\/)/i.test(href)) return 'telegram';
  if (href.startsWith('mailto:')) return 'email';
  if (/\.vcf(\?|$)/i.test(href)) return 'vcard';
  if (/^https?:\/\/([^/]*\.)?(maps\.google\.|google\.[a-z.]+\/maps|goo\.gl\/maps|maps\.app\.goo\.gl|yandex\.[a-z.]+\/maps|2gis\.|waze\.com|maps\.apple\.com)/i.test(href)) return 'map';
  if (/^https?:\/\/([^/]*\.)?(facebook|instagram|tiktok|youtube|linkedin|twitter|x|vk|ok|pinterest|threads)\.(com|ru|net)\//i.test(href)) return 'social';
  try {
    const url = new URL(href, location.href);
    if (url.origin !== location.origin) return 'outbound';
    if (url.hash === '#request' || /\/contact\/?$/.test(url.pathname)) return 'cta';
  } catch { /* relative or invalid */ }
  return 'click';
}

function onClick(event: MouseEvent) {
  const target = event.target as Element | null;
  if (!target?.closest) return;
  const el = target.closest('a,button,[role="button"],[role="option"],summary,input,select,textarea,label,[data-track]');
  const doc = document.documentElement;
  const position = event.detail > 0 && doc.clientWidth ? {
    x: Math.round((event.pageX / doc.clientWidth) * 10000) / 10000, y: Math.round(event.pageY),
    vw: window.innerWidth, dh: doc.scrollHeight,
  } : {};
  const href = el?.closest('a')?.getAttribute('href') || '';
  const kind = el ? linkKind(href, el) : 'click';
  const isField = !!el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
  const label = !el ? '' : isField ? fieldName(el) : (el as HTMLElement).dataset.track || text(el);
  track(kind, { l: label, g: href.slice(0, 300), z: el ? zone(el) : zone(target), ...position });
  if (CONTACT.has(kind)) pending = { type: kind, at: Date.now() };

  if (position.x !== undefined && !isField) {
    const now = Date.now();
    recentClicks = recentClicks.filter((c) => now - c.t < 800 && Math.abs(c.x - event.pageX) < 40 && Math.abs(c.y - event.pageY) < 40);
    recentClicks.push({ t: now, x: event.pageX, y: event.pageY });
    if (recentClicks.length === 3) track('rage', { l: label || text(target, 60), z: zone(target), ...position });
  }
}

function onVisibility() {
  const now = Date.now();
  if (document.visibilityState === 'hidden') {
    tick();
    engagement();
    if (pending && !pending.hidden && now - pending.at < 15_000) pending.hidden = now;
    send();
  } else {
    lastTick = lastInput = now;
    if (pending?.hidden) {
      // Back on the site after the phone or messenger app: roughly how long the call or chat took.
      queue.push({ t: 'return', ts: now, p: path, pv, l: pending.type, v: now - pending.hidden });
      send();
    }
    pending = null;
  }
}

function formOf(el: Element) {
  const form = el.closest('form');
  return form ? (form.dataset.form || form.id || 'form') : '';
}

function onFocus(event: FocusEvent) {
  const el = event.target as Element | null;
  if (!el?.closest || !/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
  const form = formOf(el);
  if (form && !formsStarted.has(pv + form)) {
    formsStarted.add(pv + form);
    track('form_start', { l: form, z: zone(el) });
  }
}

function onChange(event: Event) {
  const el = event.target as Element | null;
  if (!el?.closest || !/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || (el as HTMLInputElement).type === 'file') return;
  const form = formOf(el);
  const name = fieldName(el);
  if (!form || fieldsSeen.has(pv + name)) return;
  fieldsSeen.add(pv + name);
  track('form_field', { l: name, g: form });
}

function onSubmit(event: SubmitEvent) {
  const form = event.target as HTMLFormElement | null;
  if (form?.tagName === 'FORM') track('form_submit', { l: form.dataset.form || form.id || 'form' });
}

function onCopy() {
  const active = document.activeElement;
  if (active && /^(INPUT|TEXTAREA)$/.test(active.tagName)) return;
  const selected = (window.getSelection()?.toString() || '').trim();
  if (!selected) return;
  track('copy', { l: /\+?\d[\d\s()-]{6,}/.test(selected) ? 'phone number' : 'text: ' + selected.replace(/\s+/g, ' ').slice(0, 40) });
}

function onError(event: ErrorEvent) {
  if (errors++ >= 5) return;
  track('error', { l: String(event.message || 'Error').slice(0, 200), g: ((event.filename || '').replace(location.origin, '') + ':' + (event.lineno || 0)).slice(0, 200) });
}

function onRejection(event: PromiseRejectionEvent) {
  if (errors++ >= 5) return;
  const reason = event.reason as { message?: string } | string | undefined;
  track('error', { l: ('Unhandled rejection: ' + (typeof reason === 'string' ? reason : reason?.message || '')).slice(0, 200), g: 'promise' });
}

function input() { lastInput = Date.now(); }

// Core Web Vitals for the first page of a visit.
function vitals() {
  if (vitalsStarted) return;
  vitalsStarted = true;
  const vital = (name: string, value: number, digits = 0) => {
    if (!Number.isFinite(value) || value < 0) return;
    const f = 10 ** digits;
    queue.push({ t: 'vital', ts: Date.now(), p: path || location.pathname, pv, l: name, v: Math.round(value * f) / f });
  };
  const observe = (type: string, cb: (entries: PerformanceEntryList) => void, extra: Record<string, unknown> = {}) => {
    try { new PerformanceObserver((list) => cb(list.getEntries())).observe({ type, buffered: true, ...extra } as PerformanceObserverInit); } catch { /* unsupported */ }
  };
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (nav) vital('TTFB', nav.responseStart);
  observe('paint', (entries) => entries.forEach((e) => { if (e.name === 'first-contentful-paint') vital('FCP', e.startTime); }));
  let lcp = 0, cls = 0, inp = 0, done = false;
  observe('largest-contentful-paint', (entries) => { const last = entries[entries.length - 1]; if (last) lcp = last.startTime; });
  observe('layout-shift', (entries) => entries.forEach((e) => {
    const shift = e as PerformanceEntry & { value: number; hadRecentInput: boolean };
    if (!shift.hadRecentInput) cls += shift.value;
  }));
  observe('event', (entries) => entries.forEach((e) => {
    const timing = e as PerformanceEntry & { interactionId?: number };
    if (timing.interactionId) inp = Math.max(inp, e.duration);
  }), { durationThreshold: 40 });
  const report = () => {
    if (done || document.visibilityState !== 'hidden') return;
    done = true;
    if (lcp) vital('LCP', lcp);
    vital('CLS', cls, 4);
    if (inp) vital('INP', inp);
  };
  document.addEventListener('visibilitychange', report, true);
}

function startPage(pathname: string) {
  tick();
  engagement();
  pv = rid(10);
  path = pathname;
  active = reported = 0;
  maxScroll = reportedScroll = 0;
  lastTick = lastInput = Date.now();
  const id = pv;
  // The title updates after navigation, so read it a moment later.
  setTimeout(() => {
    if (pv !== id) return;
    measureScroll();
    queue.push({ t: 'pageview', ts: Date.now(), p: path, pv, ti: document.title.slice(0, 200), l: pageKind(path) });
    schedule(true);
  }, 350);
}

export default function Analytics({ lang: locale }: { lang: Lang }) {
  const pathname = usePathname();
  const lastPath = useRef('');
  lang = locale;

  useEffect(() => {
    const blocked = window.self !== window.top || navigator.webdriver || store('local')?.getItem('a_off') === '1';
    if (blocked) return;
    enabled = true;
    sid = session();
    const timer = setInterval(() => { tick(); measureScroll(); }, 1000);
    const heartbeat = setInterval(() => { tick(); engagement(); send(); }, 20_000);
    const listeners: [EventTarget, string, EventListener, boolean | AddEventListenerOptions][] = [
      [document, 'click', onClick as EventListener, true],
      [document, 'visibilitychange', onVisibility, true],
      [document, 'focusin', onFocus as EventListener, true],
      [document, 'change', onChange, true],
      [document, 'submit', onSubmit as EventListener, true],
      [document, 'copy', onCopy, true],
      [window, 'error', onError as EventListener, false],
      [window, 'unhandledrejection', onRejection as EventListener, false],
      [window, 'pagehide', () => { tick(); engagement(); send(); }, false],
      ...(['scroll', 'mousemove', 'keydown', 'touchstart', 'pointerdown', 'wheel'] as const).map((type) =>
        [window, type, input, { passive: true }] as [EventTarget, string, EventListener, AddEventListenerOptions]),
    ];
    for (const [target, type, fn, options] of listeners) target.addEventListener(type, fn, options);
    vitals();
    return () => {
      clearInterval(timer);
      clearInterval(heartbeat);
      for (const [target, type, fn, options] of listeners) target.removeEventListener(type, fn, options);
      enabled = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled || lastPath.current === pathname) return;
    if (lastPath.current) freshLoad = false;
    lastPath.current = pathname;
    startPage(pathname);
  }, [pathname]);

  return null;
}
