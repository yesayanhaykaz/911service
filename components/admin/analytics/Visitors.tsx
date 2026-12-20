'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, Clock, Copy, FileText, Globe2, Laptop, MessageCircle, MousePointerClick, Phone, Search, Send, Smartphone, Tablet, TriangleAlert, Undo2 } from 'lucide-react';
import { api, displayDate, field, Notice, secondary } from '../shared';
import { BarList, Card, duration, Empty, num, series, Tile } from './charts';
import { channels, country, events as eventLabels, flag, kinds, label, locales, methods, zones } from './labels';
import { useLoad } from './Analytics';

type Visit = {
  id: string; known: boolean; is_returning: boolean; started_at: string; last_seen: string; duration: number; engaged_ms: number; pageviews: number; events: number;
  contacts: number; leads: number; booking_id: number | null; device: string; browser: string; os: string; country: string; city: string; channel: string;
  referrer_host: string; landing: string; exit_path: string; utm_source: string; utm_campaign: string; locale: string; visit_number: number; contact_types: string[];
};

const time = (v: string) => new Date(v).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Yerevan' });
const deviceIcon = (d: string) => d === 'mobile' ? Smartphone : d === 'tablet' ? Tablet : Laptop;
const source = (v: { channel: string; referrer_host?: string; utm_source?: string }) =>
  label(channels, v.channel) + (v.referrer_host ? ' · ' + v.referrer_host : v.utm_source ? ' · ' + v.utm_source : '');

function ContactBadges({ types, leads }: { types: string[]; leads: number }) {
  return <span className="flex flex-wrap gap-1">
    {types.includes('call') && <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-900"><Phone size={12} aria-hidden />Call</span>}
    {types.includes('whatsapp') && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-900"><MessageCircle size={12} aria-hidden />WhatsApp</span>}
    {types.filter((t) => t !== 'call' && t !== 'whatsapp').map((t) => <span key={t} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">{label(methods, t)}</span>)}
    {leads > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-900"><Send size={12} aria-hidden />Request</span>}
  </span>;
}

const filters = [
  { id: '', label: 'All visits' }, { id: 'converted', label: 'Contacted' }, { id: 'calls', label: 'Tapped a contact' }, { id: 'leads', label: 'Sent a request' },
  { id: 'returning', label: 'Returning' }, { id: 'engaged', label: 'Engaged' }, { id: 'bounced', label: 'Bounced' },
];

export function Visitors({ query, revision }: { query: string; revision: number }) {
  const [only, setOnly] = useState('');
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [pages, setPages] = useState<Visit[][]>([]);
  const [cursor, setCursor] = useState('');
  const [more, setMore] = useState({ busy: false, error: '' });
  const params = new URLSearchParams(query);
  if (only) params.set('only', only);
  if (term) params.set('q', term);
  const first = useLoad<Visit[]>('admin/analytics/sessions?' + params, revision);
  useEffect(() => { setPages([]); setCursor(''); }, [query, only, term, revision]);
  useEffect(() => { const t = setTimeout(() => setTerm(search.trim()), 350); return () => clearTimeout(t); }, [search]);
  const rows = [...(first.data || []), ...pages.flat()];
  const last = rows.at(-1);
  const canMore = (pages.at(-1) || first.data || []).length === 50 && cursor !== last?.started_at;

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      {filters.map((f) => <button key={f.id} type="button" onClick={() => setOnly(f.id)}
        className={'rounded-full px-3 py-1.5 text-sm font-medium ' + (only === f.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50')}>{f.label}</button>)}
      <label className="relative ml-auto w-full sm:w-72">
        <span className="sr-only">Search visits</span>
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
        <input className={field + ' py-2 pl-9'} placeholder="Page, website or campaign" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
    </div>
    {!first.data ? (first.error ? <Notice error={first.error} /> : <p role="status" className="text-sm text-slate-600">Loading visits…</p>) :
      <div className={'overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm ' + (first.loading ? 'opacity-60' : '')}>
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600"><tr>
            {['When', 'Came from', 'Pages', 'Active time', 'Device', 'Location', 'Result'].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-4 py-3 font-medium">{h}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((v) => {
              const Icon = deviceIcon(v.device);
              return <tr key={v.id} className="hover:bg-slate-50">
                <td className="whitespace-nowrap px-4 py-3">
                  <Link href={'/admin/analytics/visitors/' + v.id} className="font-semibold text-blue-800 hover:underline">{displayDate(v.started_at)}</Link>
                  <p className="text-xs text-slate-500">{v.visit_number > 1 ? 'Visit #' + v.visit_number : v.known ? 'First visit' : 'Anonymous'} · {duration(v.duration)} on site</p>
                </td>
                <td className="max-w-52 px-4 py-3"><p className="truncate">{source(v)}</p>{v.utm_campaign && <p className="truncate text-xs text-slate-500">{v.utm_campaign}</p>}</td>
                <td className="max-w-64 px-4 py-3"><p className="truncate" title={v.landing}>{v.landing || '—'}</p>
                  <p className="truncate text-xs text-slate-500">{num(v.pageviews)} page{v.pageviews === 1 ? '' : 's'}{v.exit_path && v.exit_path !== v.landing ? ' · left on ' + v.exit_path : ''}</p></td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums">{duration(v.engaged_ms / 1000)}</td>
                <td className="whitespace-nowrap px-4 py-3"><span className="flex items-center gap-1.5"><Icon size={15} className="text-slate-500" aria-label={v.device} />{v.browser}</span><p className="text-xs text-slate-500">{v.os} · {label(locales, v.locale || '?')}</p></td>
                <td className="whitespace-nowrap px-4 py-3">{flag(v.country)} {v.city || country(v.country)}</td>
                <td className="px-4 py-3"><ContactBadges types={v.contact_types} leads={v.leads} />
                  {v.booking_id && <Link href="/admin/bookings" className="mt-1 block text-xs font-medium text-blue-700 hover:underline">Request #{v.booking_id}</Link>}</td>
              </tr>;
            })}
            {!rows.length && <tr><td colSpan={7} className="p-6 text-center text-slate-600">No visits match this view.</td></tr>}
          </tbody>
        </table>
      </div>}
    {more.error && <Notice error={more.error} />}
    {first.data && canMore && last && <button type="button" className={secondary} disabled={more.busy} onClick={async () => {
      setMore({ busy: true, error: '' });
      try {
        const next = new URLSearchParams(params);
        next.set('before', last.started_at);
        const page = await api<Visit[]>('admin/analytics/sessions?' + next);
        setCursor(last.started_at);
        setPages((p) => [...p, page]);
        setMore({ busy: false, error: '' });
      } catch (e) { setMore({ busy: false, error: e instanceof Error ? e.message : 'Could not load more visits' }); }
    }}>{more.busy ? 'Loading…' : 'Load older visits'}</button>}
  </div>;
}

type JourneyEvent = { id: number; at: string; type: string; path: string; pv: string; title: string; label: string; target: string; zone: string; value: number | null; engaged_ms: number; scroll: number };
type JourneyData = {
  session: Visit & { referrer: string; utm_medium: string; utm_term: string; utm_content: string; click_id: string; timezone: string; browser_lang: string; screen: string };
  events: JourneyEvent[]; booking: { id: number; device: string; fault: string; status: string; created_at: string } | null;
  history: { id: string; started_at: string; pageviews: number; contacts: number; leads: number; channel: string; landing: string; engaged_ms: number }[];
};

function eventIcon(type: string) {
  switch (type) {
    case 'pageview': return FileText;
    case 'call': return Phone;
    case 'whatsapp': case 'viber': case 'telegram': return MessageCircle;
    case 'lead': case 'form_submit': return Send;
    case 'return': return Undo2;
    case 'copy': return Copy;
    case 'error': case 'form_error': case 'rage': return TriangleAlert;
    case 'outbound': case 'social': case 'map': return Globe2;
    default: return MousePointerClick;
  }
}

function describe(e: JourneyEvent): ReactNode {
  switch (e.type) {
    case 'pageview': return <><span className="font-semibold">{e.path}</span>{e.title && <span className="text-slate-500"> · {e.title}</span>}
      <span className="block text-xs text-slate-500">{label(kinds, e.label)} page · active {duration(e.engaged_ms / 1000)} · scrolled {e.scroll}%</span></>;
    case 'return': return <>{eventLabels.return} after {duration((e.value || 0) / 1000)} in {label(methods, e.label)}</>;
    case 'lead': return <>{eventLabels.lead} <span className="font-semibold">#{e.target}</span>{e.label && <span className="text-slate-500"> · {e.label}</span>}{!!e.value && <span className="text-slate-500"> · {e.value} photo{e.value > 1 ? 's' : ''}</span>}</>;
    case 'vital': return <>{e.label}: {e.label === 'CLS' ? e.value : Math.round(e.value || 0) + ' ms'}</>;
    case 'form_field': return <>{eventLabels.form_field}: <span className="font-semibold">{e.label}</span></>;
    case 'form_error': return <>{eventLabels.form_error}: <span className="font-semibold">{e.label}</span></>;
    case 'consent': return <>{eventLabels.consent}: {e.label.replace('_', ' ')}</>;
    default: return <>{label(eventLabels, e.type)}{e.label && <>: <span className="font-semibold">{e.label}</span></>}
      {e.zone && <span className="text-slate-500"> · {label(zones, e.zone)}</span>}
      {e.target && !e.target.startsWith('tel:') && <span className="block truncate text-xs text-slate-500">{e.target}</span>}</>;
  }
}

export function Journey({ id }: { id: string }) {
  const { data, error } = useLoad<JourneyData>('admin/analytics/sessions/' + id);
  const [details, setDetails] = useState(false);
  if (!data) return error ? <Notice error={error} /> : <p role="status" className="text-sm text-slate-600">Loading visit…</p>;
  const s = data.session;
  const start = new Date(s.started_at).getTime();
  const shown = data.events.filter((e) => details || !['vital', 'form_field', 'click'].includes(e.type) || (e.type === 'click' && e.label));
  const Icon = deviceIcon(s.device);
  const facts: [string, ReactNode][] = [
    ['Came from', source(s) + (s.referrer && s.referrer !== s.referrer_host ? ' (' + s.referrer + ')' : '')],
    ['Campaign', [s.utm_source, s.utm_medium, s.utm_campaign, s.utm_term].filter(Boolean).join(' / ') || '—'],
    ['Ad click', s.click_id || '—'],
    ['Device', <span key="d" className="inline-flex items-center gap-1.5"><Icon size={14} aria-hidden />{s.device} · {s.browser} · {s.os} · {s.screen || '?'}</span>],
    ['Location', flag(s.country) + ' ' + [s.city, country(s.country)].filter(Boolean).join(', ') + (s.timezone ? ' · ' + s.timezone : '')],
    ['Language', label(locales, s.locale || '?') + ' site · browser ' + (s.browser_lang || '?')],
    ['Visitor', s.visit_number > 1 ? 'Returning, visit #' + s.visit_number : s.known ? 'First visit' : 'Anonymous (no analytics consent)'],
  ];
  return <div className="space-y-5">
    <Link href="/admin/analytics/visitors" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"><ArrowLeft size={16} aria-hidden />All visits</Link>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
      <Tile label="Started" value={0} format={() => displayDate(s.started_at)} />
      <Tile label="Time on site" value={s.duration} format={duration} />
      <Tile label="Active time" value={s.engaged_ms / 1000} format={duration} />
      <Tile label="Pages" value={s.pageviews} />
      <Tile label="Contacts" value={s.contacts + s.leads} accent={s.contacts + s.leads ? series[1] : undefined} />
    </div>
    <div className="grid gap-5 lg:grid-cols-[1fr_2fr]">
      <div className="space-y-5">
        <Card title="About this visit">
          <dl className="space-y-3 text-sm">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="break-words text-slate-900">{v}</dd></div>)}</dl>
          {data.booking && <Link href="/admin/bookings" className="mt-4 block rounded-xl bg-orange-50 p-3 text-sm text-orange-950 hover:bg-orange-100">
            <span className="font-semibold">Repair request #{data.booking.id}</span> · {data.booking.device}{data.booking.fault ? ' · ' + data.booking.fault : ''}
            <span className="block text-xs">Status: {data.booking.status.replace('_', ' ')}</span>
          </Link>}
        </Card>
        <Card title="Other visits by this person" subtitle={s.known ? undefined : 'Only recognised after analytics consent'}>
          {data.history.length ? <ul className="space-y-2 text-sm">{data.history.map((h) => <li key={h.id}>
            <Link href={'/admin/analytics/visitors/' + h.id} className="font-medium text-blue-800 hover:underline">{displayDate(h.started_at)}</Link>
            <p className="text-xs text-slate-500">{label(channels, h.channel)} · {h.landing} · {h.pageviews} pages{h.contacts ? ' · contacted' : ''}{h.leads ? ' · request' : ''}</p>
          </li>)}</ul> : <Empty>No other visits recorded.</Empty>}
        </Card>
      </div>
      <Card title="Journey" subtitle="Everything this visitor did, in order" action={<label className="flex items-center gap-2 text-xs text-slate-600">
        <input type="checkbox" checked={details} onChange={(e) => setDetails(e.target.checked)} className="h-4 w-4 accent-blue-600" />Show all details</label>}>
        <ol className="relative space-y-0 border-l border-slate-200 pl-6">
          {shown.map((e) => {
            const I = eventIcon(e.type);
            const highlight = ['call', 'whatsapp', 'lead', 'viber', 'telegram'].includes(e.type);
            return <li key={e.id} className="relative pb-4">
              <span className={'absolute -left-[37px] flex h-7 w-7 items-center justify-center rounded-full ring-4 ring-white ' + (highlight ? 'bg-blue-600 text-white' : e.type === 'error' || e.type === 'rage' || e.type === 'form_error' ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600')}>
                <I size={14} aria-hidden />
              </span>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 text-sm text-slate-800">{describe(e)}</div>
                <span className="shrink-0 text-right text-xs tabular-nums text-slate-500"><Clock size={11} className="mr-1 inline" aria-hidden />+{duration((new Date(e.at).getTime() - start) / 1000)}<br />{time(e.at)}</span>
              </div>
            </li>;
          })}
          {!shown.length && <li className="text-sm text-slate-500">No events recorded.</li>}
        </ol>
      </Card>
    </div>
  </div>;
}

type LiveData = {
  active: number; last30: number;
  today: { visitors: number; sessions: number; pageviews: number; contacts: number; leads: number };
  pages: { k: string; n: number }[];
  minutes: { t: string; views: number; visitors: number }[];
  sessions: { id: string; current: string | null; device: string; browser: string; country: string; city: string; channel: string; referrer_host: string; started_at: string; last_seen: string; pageviews: number; contacts: number; leads: number; engaged_ms: number }[];
  events: { id: number; session_id: string; at: string; type: string; path: string; label: string; zone: string; value: number | null; device: string; country: string; city: string; channel: string }[];
};

export function Live({ revision }: { revision: number }) {
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 10_000); return () => clearInterval(t); }, []);
  const { data, error } = useLoad<LiveData>('admin/analytics/live', revision + tick);
  if (!data) return error ? <Notice error={error} /> : <p role="status" className="text-sm text-slate-600">Loading…</p>;
  const max = Math.max(1, ...data.minutes.map((m) => m.views));
  return <div className="space-y-5">
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <div className="col-span-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 md:col-span-1">
        <p className="flex items-center gap-2 text-xs font-medium text-emerald-900"><span className="relative flex h-2.5 w-2.5"><span className="absolute h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" /><span className="relative h-2.5 w-2.5 rounded-full bg-emerald-600" /></span>On the site now</p>
        <p className="mt-1.5 text-3xl font-semibold text-emerald-950">{num(data.active)}</p>
        <p className="text-xs text-emerald-900">active in the last 5 minutes</p>
      </div>
      <Tile label="Last 30 minutes" value={data.last30} />
      <Tile label="Visitors today" value={data.today.visitors} />
      <Tile label="Page views today" value={data.today.pageviews} />
      <Tile label="Contacts today" value={data.today.contacts} accent={series[0]} />
      <Tile label="Requests today" value={data.today.leads} accent={series[1]} />
    </div>
    <Card title="Page views per minute" subtitle="Last 30 minutes, refreshes every 10 seconds">
      <div className="flex h-28 items-end gap-[2px]">
        {data.minutes.map((m) => <div key={m.t} className="group relative flex h-full flex-1 items-end" tabIndex={0} aria-label={`${m.t}: ${m.views} page views`}>
          <div className="w-full rounded-t-[4px] bg-[#257de0] group-hover:bg-[#1757ac]" style={{ height: m.views ? Math.max(4, (m.views / max) * 100) + '%' : '2px', opacity: m.views ? 1 : 0.25 }} />
          <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs shadow group-hover:block group-focus:block">
            <span className="font-semibold">{m.views}</span> views · {m.visitors} visitors · {m.t}</span>
        </div>)}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-slate-500"><span>{data.minutes[0]?.t}</span><span>now</span></div>
    </Card>
    <div className="grid gap-5 xl:grid-cols-[3fr_2fr]">
      <Card title="Active visitors">
        {data.sessions.length ? <ul className="divide-y divide-slate-100">{data.sessions.map((v) => {
          const I = deviceIcon(v.device);
          return <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
            <div className="min-w-0">
              <Link href={'/admin/analytics/visitors/' + v.id} className="font-medium text-blue-800 hover:underline">{v.current || '—'}</Link>
              <p className="text-xs text-slate-500">{source(v)} · {num(v.pageviews)} pages · {duration((new Date(v.last_seen).getTime() - new Date(v.started_at).getTime()) / 1000)}</p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              {(v.contacts > 0 || v.leads > 0) && <span className="rounded-full bg-blue-50 px-2 py-0.5 font-medium text-blue-900">Contacted</span>}
              <span>{flag(v.country)} {v.city || country(v.country)}</span><I size={15} aria-label={v.device} /><span>{v.browser}</span>
            </div>
          </li>;
        })}</ul> : <Empty>No one is on the site right now.</Empty>}
      </Card>
      <div className="space-y-5">
        <Card title="Pages open now"><BarList rows={data.pages} empty="No open pages." /></Card>
        <Card title="Latest activity" subtitle="Last 2 hours">
          {data.events.length ? <ul className="max-h-[480px] space-y-2 overflow-y-auto pr-1 text-sm">{data.events.map((e) => {
            const I = eventIcon(e.type);
            return <li key={e.id} className="flex gap-3">
              <I size={15} className="mt-0.5 shrink-0 text-slate-500" aria-hidden />
              <div className="min-w-0 flex-1">
                <Link href={'/admin/analytics/visitors/' + e.session_id} className="text-slate-800 hover:underline">{label(eventLabels, e.type)}{e.type === 'return' ? ' after ' + duration((e.value || 0) / 1000) : e.label && e.type !== 'pageview' ? ': ' + e.label : ''}</Link>
                <p className="truncate text-xs text-slate-500">{e.path} · {flag(e.country)} {e.device}</p>
              </div>
              <span className="shrink-0 text-xs tabular-nums text-slate-500">{time(e.at)}</span>
            </li>;
          })}</ul> : <Empty>No activity in the last 2 hours.</Empty>}
        </Card>
      </div>
    </div>
  </div>;
}
