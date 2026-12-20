'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { Activity, Check, EyeOff, Eye, Flame, Gauge, Globe2, Layers, LayoutDashboard, MousePointerClick, Phone, RefreshCw, Share2, Users, X } from 'lucide-react';
import { api, field, Notice, secondary } from '../shared';
import { BarList, Card, DataTable, type Column, duration, Empty, Funnel, num, pct, ratio, series, ShareBar, Tile, TrendChart, WeekHeat, status as statusColor, type Point } from './charts';
import { channels, country, events as eventLabels, flag, kinds, label, language, locales, methods, zones } from './labels';
import { Heatmap } from './Heatmap';
import { Journey, Live, Visitors } from './Visitors';

type Dim = { k: string; sessions: number; visitors: number; converted: number; leads: number; engaged: number };
type Kpi = { cur: boolean; visitors: number; sessions: number; pageviews: number; avg_engaged: number; engaged_rate: number; pages_per_session: number;
  converted: number; contacts: number; leads: number; new_visitors: number; calls: number; whatsapp: number; form_starts: number };
export type Report = {
  kpis: Kpi[]; series: Point[];
  funnel: { visits: number; engaged: number; interested: number; intent: number; converted: number; leads: number } | null;
  methods: { k: string; n: number; sessions: number }[];
  contactZones: { type: string; zone: string; n: number }[];
  contactPages: { k: string; n: number; calls: number; whatsapp: number; other: number }[];
  contactButtons: { type: string; label: string; zone: string; n: number }[];
  callStats: { k: string; n: number; sessions: number; median_before: number; median_after: number; continued_rate: number; first_page_rate: number }[];
  returns: { k: string; n: number; median_away: number; avg_away: number; b30: number; b120: number; b300: number; b300plus: number }[];
  afterContact: { src: string; nxt: string; n: number }[];
  heat: { d: number; h: number; views: number; contacts: number }[];
  channels: Dim[]; referrers: Dim[]; devices: Dim[]; browsers: Dim[]; os: Dim[]; countries: Dim[]; cities: Dim[]; locales: Dim[];
  browserLangs: Dim[]; screens: Dim[]; timezones: Dim[]; visitorTypes: Dim[];
  campaigns: { source: string; medium: string; campaign: string; sessions: number; converted: number; leads: number }[];
  terms: { k: string; sessions: number; converted: number }[]; clickIds: { k: string; sessions: number }[];
  landings: { k: string; sessions: number; bounce: number; converted: number; engaged: number }[];
  pages: { path: string; views: number; uniq: number; engaged: number; scroll: number; title: string; kind: string; entries: number; exits: number; contacts: number; contact_rate: number }[];
  exits: { k: string; sessions: number }[];
  engagementBuckets: { k: number; sessions: number }[]; depthBuckets: { k: number; sessions: number }[]; scrollBuckets: { k: number; views: number }[];
  clicks: { type: string; label: string; zone: string; n: number; sessions: number }[];
  rage: { path: string; label: string; n: number }[]; outbound: { type: string; k: string; n: number }[]; copies: { k: string; n: number }[];
  form: { started: number; submitted: number; leads: number; errored: number; with_photos: number; median_seconds: number | null } | null;
  formFields: { k: string; sessions: number }[]; formErrors: { k: string; n: number }[];
  consent: { k: string; n: number }[]; langSwitch: { k: string; n: number }[];
  vitals: { k: string; device: string; n: number; p75: number; good: number; poor: number }[];
  slowPages: { k: string; n: number; p75: number }[];
  errors: { message: string; source: string; n: number; sessions: number; last: string; path: string }[];
  meta: { first_data: string | null; start: string; end: string; bucket: 'day' | 'hour'; events: number };
};

export type Filters = { preset: string; from: string; to: string; device: string; channel: string; locale: string; country: string; landing: string; source: string };

const day = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Yerevan' }).format(date);
function shift(base: string, days: number) {
  const d = new Date(base + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const presets: { id: string; label: string; range: () => [string, string] }[] = [
  { id: 'today', label: 'Today', range: () => { const t = day(new Date()); return [t, t]; } },
  { id: 'yesterday', label: 'Yesterday', range: () => { const t = shift(day(new Date()), -1); return [t, t]; } },
  { id: '7d', label: 'Last 7 days', range: () => { const t = day(new Date()); return [shift(t, -6), t]; } },
  { id: '30d', label: 'Last 30 days', range: () => { const t = day(new Date()); return [shift(t, -29), t]; } },
  { id: '90d', label: 'Last 90 days', range: () => { const t = day(new Date()); return [shift(t, -89), t]; } },
  { id: 'month', label: 'This month', range: () => { const t = day(new Date()); return [t.slice(0, 8) + '01', t]; } },
  { id: 'lastmonth', label: 'Last month', range: () => {
    const first = day(new Date()).slice(0, 8) + '01';
    const end = shift(first, -1);
    return [end.slice(0, 8) + '01', end];
  } },
  { id: '12m', label: 'Last 12 months', range: () => { const t = day(new Date()); return [shift(t, -364), t]; } },
];

export function useLoad<T>(path: string | null, revision = 0) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean; at?: Date }>({ loading: true });
  useEffect(() => {
    if (!path) return;
    const abort = new AbortController();
    setState((s) => ({ ...s, loading: true }));
    api<T>(path, undefined, abort.signal).then(
      (data) => setState({ data, loading: false, at: new Date() }),
      (e: Error) => { if (!abort.signal.aborted) setState((s) => ({ ...s, error: e.message, loading: false })); },
    );
    return () => abort.abort();
  }, [path, revision]);
  return state;
}

const tabs = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'contacts', label: 'Calls & contacts', icon: Phone },
  { id: 'acquisition', label: 'Traffic sources', icon: Share2 },
  { id: 'pages', label: 'Pages', icon: Layers },
  { id: 'audience', label: 'Audience', icon: Globe2 },
  { id: 'behavior', label: 'Clicks & heatmap', icon: MousePointerClick },
  { id: 'performance', label: 'Speed & errors', icon: Gauge },
  { id: 'visitors', label: 'Visitors', icon: Users },
  { id: 'live', label: 'Live', icon: Activity },
] as const;

export function Analytics() {
  const pathname = usePathname();
  const router = useRouter();
  const parts = pathname.replace(/^\/admin\/analytics\/?/, '').split('/').filter(Boolean);
  const tab = tabs.find((t) => t.id === parts[0])?.id || 'overview';
  const visit = tab === 'visitors' ? parts[1] : undefined;
  // Tabs are separate routes, so the chosen filters live in sessionStorage to survive switching tabs.
  const [filters, setFilters] = useState<Filters>(() => {
    const [from, to] = presets[2].range();
    const fallback: Filters = { preset: '7d', from, to, device: '', channel: '', locale: '', country: '', landing: '', source: '' };
    try {
      const saved = JSON.parse(sessionStorage.getItem('analytics-filters') || 'null') as Filters | null;
      if (!saved) return fallback;
      const preset = presets.find((p) => p.id === saved.preset);
      if (preset) { const [f, t] = preset.range(); return { ...fallback, ...saved, from: f, to: t }; }
      return { ...fallback, ...saved };
    } catch { return fallback; }
  });
  useEffect(() => { try { sessionStorage.setItem('analytics-filters', JSON.stringify(filters)); } catch { /* private mode */ } }, [filters]);
  const [revision, setRevision] = useState(0);
  const [heatPath, setHeatPathState] = useState(() => { try { return sessionStorage.getItem('analytics-heat-path') || '/'; } catch { return '/'; } });
  const setHeatPath = (p: string) => { setHeatPathState(p); try { sessionStorage.setItem('analytics-heat-path', p); } catch { /* private mode */ } };
  const query = useMemo(() => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v && k !== 'preset') p.set(k, v);
    return p.toString();
  }, [filters]);
  const needsReport = !['visitors', 'live'].includes(tab);
  const report = useLoad<Report>(needsReport ? 'admin/analytics/report?' + query : null, revision);
  const live = useLoad<{ active: number }>('admin/analytics/live', revision);
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  useEffect(() => { if (tick) setRevision((n) => n + 1); }, [tick]);

  const set = (change: Partial<Filters>) => setFilters((f) => ({ ...f, ...change }));
  const drill = (change: Partial<Filters>) => { set(change); if (tab === 'visitors' && visit) router.push('/admin/analytics/visitors'); };
  const openHeatmap = (path: string) => { setHeatPath(path); router.push('/admin/analytics/behavior'); };
  const chips = (['device', 'channel', 'locale', 'country', 'landing', 'source'] as const).filter((k) => filters[k]);
  const chipText = (k: typeof chips[number]) => {
    const v = filters[k];
    return k === 'channel' ? label(channels, v) : k === 'locale' ? label(locales, v) : k === 'country' ? flag(v) + ' ' + country(v) : k === 'device' ? v[0].toUpperCase() + v.slice(1) : v;
  };

  return <div className="space-y-5">
    <nav aria-label="Analytics sections" className="-mx-1 flex gap-1 overflow-x-auto pb-1">
      {tabs.map(({ id, label: text, icon: Icon }) => <Link key={id} href={'/admin/analytics' + (id === 'overview' ? '' : '/' + id)} aria-current={tab === id ? 'page' : undefined}
        className={'flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ' + (tab === id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white')}>
        <Icon size={16} aria-hidden />{text}
        {id === 'live' && live.data && <span className={'rounded-full px-1.5 text-xs ' + (tab === id ? 'bg-white/20' : 'bg-emerald-100 text-emerald-800')}>{live.data.active}</span>}
      </Link>)}
    </nav>

    {tab !== 'live' && !visit && <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <label className="text-xs font-medium text-slate-600">Period
        <select className={field + ' mt-1 py-2'} value={filters.preset} onChange={(e) => {
          const preset = presets.find((p) => p.id === e.target.value);
          if (preset) { const [from, to] = preset.range(); set({ preset: preset.id, from, to }); } else set({ preset: 'custom' });
        }}>
          {presets.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          <option value="custom">Custom range</option>
        </select>
      </label>
      {filters.preset === 'custom' && <>
        <label className="text-xs font-medium text-slate-600">From<input type="date" className={field + ' mt-1 py-2'} value={filters.from} max={filters.to} onChange={(e) => e.target.value && set({ from: e.target.value })} /></label>
        <label className="text-xs font-medium text-slate-600">To<input type="date" className={field + ' mt-1 py-2'} value={filters.to} min={filters.from} max={day(new Date())} onChange={(e) => e.target.value && set({ to: e.target.value })} /></label>
      </>}
      <label className="text-xs font-medium text-slate-600">Device
        <select className={field + ' mt-1 py-2'} value={filters.device} onChange={(e) => set({ device: e.target.value })}>
          <option value="">All devices</option><option value="mobile">Mobile</option><option value="desktop">Desktop</option><option value="tablet">Tablet</option>
        </select>
      </label>
      <label className="text-xs font-medium text-slate-600">Source
        <select className={field + ' mt-1 py-2'} value={filters.channel} onChange={(e) => set({ channel: e.target.value })}>
          <option value="">All sources</option>{Object.entries(channels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="text-xs font-medium text-slate-600">Site language
        <select className={field + ' mt-1 py-2'} value={filters.locale} onChange={(e) => set({ locale: e.target.value })}>
          <option value="">All languages</option><option value="hy">Armenian</option><option value="ru">Russian</option><option value="en">English</option>
        </select>
      </label>
      <div className="ml-auto flex items-center gap-2">
        <span className="hidden text-xs text-slate-500 sm:inline">{report.at ? 'Updated ' + report.at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''}</span>
        <button type="button" className={secondary + ' py-2'} onClick={() => setRevision((n) => n + 1)} aria-label="Refresh"><RefreshCw size={15} className={report.loading && needsReport ? 'animate-spin' : ''} aria-hidden /></button>
        <ExcludeBrowser />
      </div>
      {!!chips.length && <div className="flex w-full flex-wrap gap-2">
        {chips.map((k) => <button key={k} type="button" onClick={() => set({ [k]: '' })} className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-900 hover:bg-blue-100">
          <span className="text-blue-700">{k === 'source' ? 'Referrer' : k === 'landing' ? 'Landing page' : k[0].toUpperCase() + k.slice(1)}:</span>{chipText(k)}<X size={13} aria-label="Remove filter" />
        </button>)}
        <button type="button" className="text-xs font-medium text-slate-500 hover:text-slate-900" onClick={() => set({ device: '', channel: '', locale: '', country: '', landing: '', source: '' })}>Clear filters</button>
      </div>}
    </div>}

    {tab === 'live' ? <Live revision={revision} /> :
      tab === 'visitors' ? (visit ? <Journey id={visit} /> : <Visitors query={query} revision={revision} />) :
      tab === 'behavior' ? <Heatmap query={query} path={heatPath} setPath={setHeatPath} revision={revision} report={report.data} /> :
      !report.data ? (report.error ? <Notice error={report.error} /> : <p role="status" className="text-sm text-slate-600">Loading analytics…</p>) :
      <div className={report.loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
        {report.error && <Notice error={report.error} />}
        {tab === 'overview' && <Overview r={report.data} drill={drill} />}
        {tab === 'contacts' && <Contacts r={report.data} />}
        {tab === 'acquisition' && <Acquisition r={report.data} drill={drill} />}
        {tab === 'pages' && <Pages r={report.data} drill={drill} openHeatmap={openHeatmap} />}
        {tab === 'audience' && <Audience r={report.data} drill={drill} />}
        {tab === 'performance' && <Performance r={report.data} />}
      </div>}
  </div>;
}

function ExcludeBrowser() {
  const [off, setOff] = useState(false);
  useEffect(() => { setOff(localStorage.getItem('a_off') === '1'); }, []);
  return <button type="button" className={secondary + ' py-2'} title="Visits while you are signed in are never counted. This also stops counting this browser after you sign out."
    onClick={() => { const next = !off; if (next) localStorage.setItem('a_off', '1'); else localStorage.removeItem('a_off'); setOff(next); }}>
    {off ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}<span className="hidden md:inline">{off ? 'This browser excluded' : 'Exclude this browser'}</span>
  </button>;
}

function kpi(r: Report) {
  const zero: Kpi = { cur: true, visitors: 0, sessions: 0, pageviews: 0, avg_engaged: 0, engaged_rate: 0, pages_per_session: 0, converted: 0, contacts: 0, leads: 0, new_visitors: 0, calls: 0, whatsapp: 0, form_starts: 0 };
  const cur = r.kpis.find((k) => k.cur) || zero;
  const hasPrev = !!r.meta.first_data && new Date(r.meta.first_data) < new Date(r.meta.start);
  const prev = hasPrev ? r.kpis.find((k) => !k.cur) || { ...zero, cur: false } : undefined;
  return { cur, prev };
}

function Grid({ children, cols = 'lg:grid-cols-2' }: { children: ReactNode; cols?: string }) {
  return <div className={'grid gap-5 ' + cols}>{children}</div>;
}

function Overview({ r, drill }: { r: Report; drill: (f: Partial<Filters>) => void }) {
  const { cur, prev } = kpi(r);
  const hourly = r.meta.bucket === 'hour';
  const f = r.funnel;
  const convRate = ratio(cur.converted, cur.sessions);
  return <div className="space-y-5">
    {!r.meta.first_data && <Notice done="Analytics is collecting. Numbers appear here as soon as people visit the website." />}
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
      <Tile label="Visitors" value={cur.visitors} previous={prev?.visitors} hint="Unique people. Visitors who did not accept analytics cookies are counted once per day." />
      <Tile label="Visits" value={cur.sessions} previous={prev?.sessions} />
      <Tile label="Page views" value={cur.pageviews} previous={prev?.pageviews} />
      <Tile label="Avg. active time" value={cur.avg_engaged} previous={prev?.avg_engaged} format={duration} hint="Time the page was visible and the visitor was active, per visit." />
      <Tile label="Bounce rate" value={100 - cur.engaged_rate} previous={prev ? 100 - prev.engaged_rate : undefined} format={(v) => pct(v)} upIsGood={false} hint="Visits under 10 seconds on one page with no contact." />
      <Tile label="Call taps" value={cur.calls} previous={prev?.calls} accent={series[0]} />
      <Tile label="WhatsApp taps" value={cur.whatsapp} previous={prev?.whatsapp} accent={series[2]} />
      <Tile label="Repair requests" value={cur.leads} previous={prev?.leads} accent={series[1]} />
    </div>
    <Grid cols="xl:grid-cols-[2fr_1fr]">
      <Card title="Traffic" subtitle={hourly ? 'Per hour' : 'Per day'}>
        <TrendChart data={r.series} hourly={hourly} lines={[{ key: 'visitors', label: 'Visitors', color: series[0] }, { key: 'sessions', label: 'Visits', color: series[1] }]} />
      </Card>
      <Card title="Conversion" subtitle="Share of visits that called, wrote or sent a request">
        <p className="text-4xl font-semibold tracking-tight text-slate-950">{pct(convRate)}</p>
        <p className="mt-1 text-sm text-slate-600">{num(cur.converted)} of {num(cur.sessions)} visits contacted you{prev && <> · previous period {pct(ratio(prev.converted, prev.sessions))}</>}</p>
        <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
          <div><dt className="text-slate-500">Pages per visit</dt><dd className="text-lg font-semibold">{cur.pages_per_session}</dd></div>
          <div><dt className="text-slate-500">New visitors</dt><dd className="text-lg font-semibold">{num(cur.new_visitors)}</dd></div>
          <div><dt className="text-slate-500">Request forms started</dt><dd className="text-lg font-semibold">{num(cur.form_starts)}</dd></div>
          <div><dt className="text-slate-500">All contact taps</dt><dd className="text-lg font-semibold">{num(cur.contacts)}</dd></div>
        </dl>
      </Card>
    </Grid>
    <Grid>
      <Card title="Calls, WhatsApp and requests" subtitle={hourly ? 'Per hour' : 'Per day'}>
        <TrendChart data={r.series} hourly={hourly} lines={[{ key: 'calls', label: 'Call taps', color: series[0] }, { key: 'leads', label: 'Repair requests', color: series[1] }, { key: 'whatsapp', label: 'WhatsApp taps', color: series[2] }]} />
      </Card>
      <Card title="From visit to customer" subtitle="Each step counts visits that also reached the steps above it">
        {f && f.visits ? <Funnel steps={[
          { label: 'Visited the site', n: f.visits },
          { label: 'Stayed (10s+ or 2+ pages)', n: f.engaged },
          { label: 'Looked at a service or contacts', n: f.interested },
          { label: 'Showed intent (button, form or contact)', n: f.intent },
          { label: 'Called, wrote or sent a request', n: f.converted },
          { label: 'Sent a repair request', n: f.leads },
        ]} /> : <Empty />}
      </Card>
    </Grid>
    <Grid cols="lg:grid-cols-2 xl:grid-cols-4">
      <Card title="Traffic sources"><BarList rows={r.channels.map((d) => ({ k: d.k, label: label(channels, d.k), n: d.sessions }))} onSelect={(k) => drill({ channel: k })} /></Card>
      <Card title="Top pages"><BarList rows={r.pages.map((p) => ({ k: p.path, label: p.path, n: p.views }))} /></Card>
      <Card title="Devices"><ShareBar parts={r.devices.map((d) => ({ label: d.k[0].toUpperCase() + d.k.slice(1), n: d.sessions }))} />
        <div className="mt-4"><BarList rows={r.browsers.map((d) => ({ k: d.k, n: d.sessions }))} limit={5} /></div></Card>
      <Card title="Countries"><BarList rows={r.countries.map((d) => ({ k: d.k, label: flag(d.k) + ' ' + country(d.k), n: d.sessions }))} onSelect={(k) => k !== '??' && drill({ country: k })} /></Card>
    </Grid>
  </div>;
}

function Contacts({ r }: { r: Report }) {
  const { cur, prev } = kpi(r);
  const call = r.callStats.find((c) => c.k === 'call');
  const ret = r.returns.find((c) => c.k === 'call');
  const callers = r.methods.find((m) => m.k === 'call')?.sessions || 0;
  const zoneRows = Object.values(r.contactZones.reduce<Record<string, { zone: string; call: number; whatsapp: number; cta: number; other: number; n: number }>>((acc, z) => {
    const row = acc[z.zone] ||= { zone: z.zone, call: 0, whatsapp: 0, cta: 0, other: 0, n: 0 };
    if (z.type === 'call' || z.type === 'whatsapp' || z.type === 'cta') row[z.type] += z.n; else row.other += z.n;
    row.n += z.n;
    return acc;
  }, {})).sort((a, b) => b.n - a.n);
  const nextBy = (src: string) => r.afterContact.filter((a) => a.src === src).map((a) => ({ k: a.nxt, label: label(eventLabels, a.nxt), n: a.n }));
  const form = r.form;
  return <div className="space-y-5">
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Tile label="Call taps" value={cur.calls} previous={prev?.calls} accent={series[0]} />
      <Tile label="People who tapped Call" value={callers} hint="Visits with at least one call tap" />
      <Tile label="Time on site before calling" value={call?.median_before || 0} format={duration} hint="Median time from the start of the visit to the first call tap" />
      <Tile label="Estimated call length" value={ret?.median_away || 0} format={duration} hint="Median time visitors were away from the site after tapping Call and before coming back (phones only)" />
    </div>
    <Grid>
      <Card title="How people contact you" subtitle="Taps on each contact method">
        <BarList rows={r.methods.map((m) => ({ k: m.k, label: label(methods, m.k), n: m.n, extra: <span className="text-xs text-slate-500">{num(m.sessions)} visits</span> }))} />
      </Card>
      <Card title="Where on the page they tap" subtitle="Which part of the page the contact button was in">
        <DataTable name="contact-zones" rows={zoneRows} columns={[
          { key: 'zone', label: 'Place', format: (v) => label(zones, String(v)) },
          { key: 'call', label: 'Call', numeric: true }, { key: 'whatsapp', label: 'WhatsApp', numeric: true },
          { key: 'cta', label: 'Request button', numeric: true }, { key: 'other', label: 'Other', numeric: true }, { key: 'n', label: 'Total', numeric: true, bar: true },
        ]} />
      </Card>
    </Grid>
    <Card title="After the tap" subtitle="What visitors did around each contact. “Away” is the time between leaving the site for the phone or messenger app and coming back, so it approximates the call or chat length.">
      <DataTable name="contact-timing" rows={r.callStats.map((c) => ({ ...c, away: r.returns.find((x) => x.k === c.k)?.median_away ?? null, back: r.returns.find((x) => x.k === c.k)?.n ?? 0 }))} columns={[
        { key: 'k', label: 'Method', format: (v) => label(methods, String(v)) },
        { key: 'n', label: 'Taps', numeric: true },
        { key: 'median_before', label: 'Time before tap', numeric: true, format: (v) => duration(Number(v)) },
        { key: 'first_page_rate', label: 'From first page', numeric: true, format: (v) => pct(Number(v)) },
        { key: 'back', label: 'Came back', numeric: true },
        { key: 'away', label: 'Median away', numeric: true, format: (v) => v === null ? '—' : duration(Number(v)) },
        { key: 'median_after', label: 'Stayed after', numeric: true, format: (v) => duration(Number(v)) },
        { key: 'continued_rate', label: 'Kept browsing', numeric: true, format: (v) => pct(Number(v)) },
      ]} empty="No contact taps in this period." />
    </Card>
    <Grid cols="lg:grid-cols-3">
      <Card title="Estimated call length" subtitle="Time away after tapping Call">
        {ret ? <BarList rows={[{ k: '<30s', label: 'Under 30 seconds', n: ret.b30 }, { k: '30s-2m', label: '30 seconds – 2 minutes', n: ret.b120 }, { k: '2-5m', label: '2 – 5 minutes', n: ret.b300 }, { k: '5m+', label: 'Over 5 minutes', n: ret.b300plus }]} /> :
          <Empty>Appears when callers return to the site after a call.</Empty>}
      </Card>
      <Card title="Next step after a call tap"><BarList rows={nextBy('call')} empty="No call taps in this period." /></Card>
      <Card title="Next step after WhatsApp"><BarList rows={nextBy('whatsapp')} empty="No WhatsApp taps in this period." /></Card>
    </Grid>
    <Grid>
      <Card title="Buttons that bring contacts">
        <DataTable name="contact-buttons" limit={10} rows={r.contactButtons} columns={[
          { key: 'label', label: 'Button', format: (v) => <span className="line-clamp-1">{String(v) || '—'}</span> },
          { key: 'type', label: 'Action', format: (v) => label(methods, String(v)) },
          { key: 'zone', label: 'Place', format: (v) => label(zones, String(v)) },
          { key: 'n', label: 'Taps', numeric: true, bar: true },
        ]} />
      </Card>
      <Card title="Pages that bring contacts">
        <DataTable name="contact-pages" limit={10} rows={r.contactPages} columns={[
          { key: 'k', label: 'Page' }, { key: 'calls', label: 'Calls', numeric: true }, { key: 'whatsapp', label: 'WhatsApp', numeric: true },
          { key: 'other', label: 'Other', numeric: true }, { key: 'n', label: 'Total', numeric: true, bar: true },
        ]} />
      </Card>
    </Grid>
    <Grid>
      <Card title="When people contact you" subtitle="Calls, chats and requests by weekday and hour"><WeekHeat cells={r.heat} metric="contacts" label="contacts" /></Card>
      <Card title="When people visit" subtitle="Page views by weekday and hour"><WeekHeat cells={r.heat} metric="views" label="page views" /></Card>
    </Grid>
    <Grid>
      <Card title="Repair request form" subtitle={form?.median_seconds ? 'Median time to fill: ' + duration(form.median_seconds) : undefined}>
        {form && form.started ? <Funnel steps={[{ label: 'Started the form', n: form.started }, { label: 'Pressed Send', n: form.submitted }, { label: 'Request sent', n: form.leads }]} /> : <Empty>No one started the form in this period.</Empty>}
        {!!form?.started && <p className="mt-4 text-sm text-slate-600">{num(form.started - form.leads)} abandoned · {num(form.errored)} saw an error · {num(form.with_photos)} added photos</p>}
      </Card>
      <Card title="Form fields and errors">
        <div className="grid gap-5 sm:grid-cols-2">
          <div><h3 className="mb-2 text-xs font-medium text-slate-500">Fields filled (visits)</h3><BarList rows={r.formFields.map((x) => ({ k: x.k, n: x.sessions }))} /></div>
          <div><h3 className="mb-2 text-xs font-medium text-slate-500">Errors</h3><BarList color="#fde2e2" rows={r.formErrors.map((x) => ({ k: x.k, n: x.n }))} empty="No form errors." /></div>
        </div>
      </Card>
    </Grid>
    <Grid>
      <Card title="Contacts by traffic source">
        <DataTable name="contacts-by-source" rows={r.channels} columns={[
          { key: 'k', label: 'Source', format: (v) => label(channels, String(v)) }, { key: 'sessions', label: 'Visits', numeric: true },
          { key: 'converted', label: 'Contacted', numeric: true, bar: true }, { key: 'leads', label: 'Requests', numeric: true },
          { key: 'converted', id: 'rate', label: 'Rate', numeric: true, format: (_, row) => pct(ratio(row.converted, row.sessions)) },
        ]} />
      </Card>
      <Card title="Contacts by device">
        <DataTable name="contacts-by-device" rows={r.devices} columns={[
          { key: 'k', label: 'Device', format: (v) => String(v)[0].toUpperCase() + String(v).slice(1) }, { key: 'sessions', label: 'Visits', numeric: true },
          { key: 'converted', label: 'Contacted', numeric: true, bar: true }, { key: 'leads', label: 'Requests', numeric: true },
          { key: 'converted', id: 'rate', label: 'Rate', numeric: true, format: (_, row) => pct(ratio(row.converted, row.sessions)) },
        ]} />
      </Card>
    </Grid>
  </div>;
}

function dimColumns(name: string, format: (k: string) => ReactNode = (k) => k, compact = false): Column<Dim>[] {
  const all: Column<Dim>[] = [
    { key: 'k', label: name, format: (v) => format(String(v)) },
    { key: 'visitors', label: 'Visitors', numeric: true },
    { key: 'sessions', label: 'Visits', numeric: true, bar: true },
    { key: 'engaged', label: 'Avg. time', numeric: true, format: (v) => duration(Number(v)) },
    { key: 'converted', label: 'Contacted', numeric: true },
    { key: 'leads', label: 'Requests', numeric: true },
    { key: 'leads', id: 'rate', label: 'Conv. rate', numeric: true, format: (_, row) => pct(ratio(row.converted, row.sessions)) },
  ];
  return compact ? all.filter((c) => c.key !== 'visitors' && c.key !== 'engaged') : all;
}

function Acquisition({ r, drill }: { r: Report; drill: (f: Partial<Filters>) => void }) {
  return <div className="space-y-5">
    <Card title="Traffic sources" subtitle="Click a row to filter every report by it">
      <DataTable name="channels" rows={r.channels} onSelect={(row) => drill({ channel: row.k })} columns={dimColumns('Source', (k) => label(channels, k))} />
    </Card>
    <Grid>
      <Card title="Referring websites" subtitle="Click a row to filter">
        <DataTable name="referrers" limit={12} rows={r.referrers} onSelect={(row) => row.k !== '(none)' && drill({ source: row.k })} columns={dimColumns('Website', undefined, true)} />
      </Card>
      <Card title="Landing pages" subtitle="The first page of each visit. Click a row to filter">
        <DataTable name="landing-pages" limit={12} rows={r.landings} onSelect={(row) => drill({ landing: row.k })} columns={[
          { key: 'k', label: 'Page' }, { key: 'sessions', label: 'Visits', numeric: true, bar: true },
          { key: 'bounce', label: 'Bounce', numeric: true, format: (v) => pct(Number(v)) },
          { key: 'engaged', label: 'Avg. time', numeric: true, format: (v) => duration(Number(v)) },
          { key: 'converted', label: 'Contacted', numeric: true },
        ]} />
      </Card>
    </Grid>
    <Card title="Campaigns" subtitle="Links tagged with utm_source, utm_medium and utm_campaign">
      <DataTable name="campaigns" rows={r.campaigns} empty="No tagged campaign links in this period. Add utm_source, utm_medium and utm_campaign to ad and social links to see them here." columns={[
        { key: 'source', label: 'Source' }, { key: 'medium', label: 'Medium' }, { key: 'campaign', label: 'Campaign' },
        { key: 'sessions', label: 'Visits', numeric: true, bar: true }, { key: 'converted', label: 'Contacted', numeric: true }, { key: 'leads', label: 'Requests', numeric: true },
      ]} />
    </Card>
    <Grid>
      <Card title="Ad keywords" subtitle="From utm_term"><BarList rows={r.terms.map((t) => ({ k: t.k, n: t.sessions, extra: <span className="text-xs text-slate-500">{num(t.converted)} contacted</span> }))} empty="No keywords in this period." /></Card>
      <Card title="Ad clicks" subtitle="Visits that arrived with an ad click id">
        <BarList rows={r.clickIds.map((c) => ({ k: c.k, label: ({ gclid: 'Google Ads', gbraid: 'Google Ads (iOS)', wbraid: 'Google Ads (web-to-app)', msclkid: 'Microsoft Ads', yclid: 'Yandex Direct', ttclid: 'TikTok Ads', fbclid: 'Facebook / Instagram', twclid: 'X Ads', li_fat_id: 'LinkedIn Ads' } as Record<string, string>)[c.k] || c.k, n: c.sessions }))} empty="No ad clicks in this period." />
      </Card>
    </Grid>
  </div>;
}

function Pages({ r, drill, openHeatmap }: { r: Report; drill: (f: Partial<Filters>) => void; openHeatmap: (path: string) => void }) {
  const total = r.scrollBuckets.reduce((s, b) => s + b.views, 0);
  return <div className="space-y-5">
    <Card title="All pages" subtitle="Active time counts only while the page is visible and the visitor is active. Scroll is how far down the page people got on average.">
      <DataTable name="pages" rows={r.pages} columns={[
        { key: 'path', label: 'Page', format: (v, row) => <div className="min-w-48 max-w-md">
          <p className="truncate font-medium">{String(v)}</p>
          <p className="truncate text-xs text-slate-500">{label(kinds, row.kind)}{row.title ? ' · ' + row.title : ''}</p>
        </div> },
        { key: 'views', label: 'Views', numeric: true, bar: true }, { key: 'uniq', label: 'Visits', numeric: true },
        { key: 'engaged', label: 'Avg. time', numeric: true, format: (v) => duration(Number(v)) },
        { key: 'scroll', label: 'Scroll', numeric: true, format: (v) => pct(Number(v), 0) },
        { key: 'entries', label: 'Entries', numeric: true }, { key: 'exits', label: 'Exits', numeric: true },
        { key: 'contacts', label: 'Contacts', numeric: true }, { key: 'contact_rate', label: 'Contact rate', numeric: true, format: (v) => pct(Number(v)) },
        { key: 'title', label: '', format: (_, row) => <span className="flex gap-2 whitespace-nowrap">
          <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline" onClick={(e) => { e.stopPropagation(); openHeatmap(row.path); }}><Flame size={13} aria-hidden />Heatmap</button>
          <button type="button" className="text-xs font-medium text-blue-700 hover:underline" onClick={(e) => { e.stopPropagation(); drill({ landing: row.path }); }}>Filter</button>
        </span> },
      ]} />
    </Card>
    <Grid cols="lg:grid-cols-3">
      <Card title="Exit pages" subtitle="The last page people saw"><BarList rows={r.exits.map((x) => ({ k: x.k, n: x.sessions }))} /></Card>
      <Card title="How far people scroll" subtitle="Share of page views by deepest point reached">
        <BarList format={(n) => pct(ratio(n, total), 0)} rows={r.scrollBuckets.map((b) => ({ k: String(b.k), label: b.k === 100 ? 'Whole page' : b.k + '–' + (b.k + 24) + '%', n: b.views }))} />
      </Card>
      <Card title="Page types"><BarList rows={Object.entries(r.pages.reduce<Record<string, number>>((a, p) => { a[p.kind] = (a[p.kind] || 0) + p.views; return a; }, {}))
        .sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ k, label: label(kinds, k), n }))} /></Card>
    </Grid>
  </div>;
}

function Audience({ r, drill }: { r: Report; drill: (f: Partial<Filters>) => void }) {
  const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s;
  const engagement = ['Under 10s', '10–30s', '30s–1m', '1–3m', '3–10m', 'Over 10m'];
  return <div className="space-y-5">
    <Grid cols="lg:grid-cols-3">
      <Card title="Devices"><ShareBar parts={r.devices.map((d) => ({ label: cap(d.k), n: d.sessions }))} />
        <div className="mt-4"><BarList rows={r.devices.map((d) => ({ k: d.k, label: cap(d.k), n: d.sessions }))} onSelect={(k) => drill({ device: k })} /></div></Card>
      <Card title="New and returning" subtitle="Returning visitors are recognised only after they accept analytics cookies">
        <BarList rows={r.visitorTypes.map((d) => ({ k: d.k, label: ({ returning: 'Returning', new: 'New (consented)', anonymous: 'Anonymous (no consent)' } as Record<string, string>)[d.k] || d.k, n: d.sessions }))} />
      </Card>
      <Card title="Site language"><BarList rows={r.locales.map((d) => ({ k: d.k, label: label(locales, d.k), n: d.sessions }))} onSelect={(k) => k !== '?' && drill({ locale: k })} /></Card>
    </Grid>
    <Grid>
      <Card title="Countries" subtitle="From Cloudflare"><DataTable name="countries" limit={10} rows={r.countries} onSelect={(row) => row.k !== '??' && drill({ country: row.k })} columns={dimColumns('Country', (k) => flag(k) + ' ' + country(k), true)} /></Card>
      <Card title="Cities" subtitle="Shown when Cloudflare adds visitor location headers"><DataTable name="cities" limit={10} rows={r.cities} columns={dimColumns('City', undefined, true)} /></Card>
    </Grid>
    <Grid cols="lg:grid-cols-3">
      <Card title="Browsers"><BarList rows={r.browsers.map((d) => ({ k: d.k, n: d.sessions }))} /></Card>
      <Card title="Operating systems"><BarList rows={r.os.map((d) => ({ k: d.k, n: d.sessions }))} /></Card>
      <Card title="Browser language"><BarList rows={r.browserLangs.map((d) => ({ k: d.k, label: language(d.k), n: d.sessions }))} /></Card>
      <Card title="Screen sizes"><BarList rows={r.screens.map((d) => ({ k: d.k, n: d.sessions }))} /></Card>
      <Card title="Time zones"><BarList rows={r.timezones.map((d) => ({ k: d.k, n: d.sessions }))} /></Card>
      <Card title="Active time per visit"><BarList rows={r.engagementBuckets.map((b) => ({ k: String(b.k), label: engagement[b.k - 1], n: b.sessions }))} /></Card>
      <Card title="Pages per visit"><BarList rows={r.depthBuckets.map((b) => ({ k: String(b.k), label: b.k >= 6 ? '6 or more pages' : b.k + (b.k === 1 ? ' page' : ' pages'), n: b.sessions }))} /></Card>
      <Card title="Cookie choices"><BarList rows={r.consent.map((c) => ({ k: c.k, label: ({ accept_all: 'Accepted all', reject_all: 'Rejected', custom: 'Custom choice' } as Record<string, string>)[c.k] || c.k, n: c.n }))} empty="No cookie choices in this period." /></Card>
      <Card title="Language switches"><BarList rows={r.langSwitch.map((c) => ({ k: c.k, n: c.n }))} empty="No one switched language." /></Card>
    </Grid>
  </div>;
}

const vitalInfo: Record<string, { name: string; unit: string; good: number; poor: number; text: string }> = {
  LCP: { name: 'Largest Contentful Paint', unit: 'ms', good: 2500, poor: 4000, text: 'How fast the main content appears' },
  INP: { name: 'Interaction to Next Paint', unit: 'ms', good: 200, poor: 500, text: 'How quickly the page responds to taps' },
  CLS: { name: 'Cumulative Layout Shift', unit: '', good: 0.1, poor: 0.25, text: 'How much the layout jumps while loading' },
  FCP: { name: 'First Contentful Paint', unit: 'ms', good: 1800, poor: 3000, text: 'When the first content appears' },
  TTFB: { name: 'Time to First Byte', unit: 'ms', good: 800, poor: 1800, text: 'Server response time' },
};
function vitalValue(k: string, v: number) { return k === 'CLS' ? v.toFixed(3) : v >= 1000 ? (v / 1000).toFixed(2) + ' s' : Math.round(v) + ' ms'; }

function Performance({ r }: { r: Report }) {
  return <div className="space-y-5">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {Object.entries(vitalInfo).map(([k, info]) => {
        const all = r.vitals.find((v) => v.k === k && v.device === 'all');
        const rating = !all ? null : all.p75 <= info.good ? 'good' : all.p75 <= info.poor ? 'warning' : 'critical';
        return <div key={k} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500" title={info.name}>{k} · {info.text}</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-950">{all ? vitalValue(k, all.p75) : '—'}</p>
          {rating && all && <>
            <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <span className="h-2 w-2 rounded-full" style={{ background: statusColor[rating] }} aria-hidden />
              {rating === 'good' ? 'Good' : rating === 'warning' ? 'Needs improvement' : 'Poor'} · 75th percentile of {num(all.n)}
            </p>
            <div className="mt-3 flex h-2 gap-[2px] overflow-hidden rounded-[4px]" title={`${pct(all.good)} good, ${pct(all.poor)} poor`}>
              <span style={{ width: all.good + '%', background: statusColor.good }} />
              <span style={{ width: Math.max(0, 100 - all.good - all.poor) + '%', background: statusColor.warning }} />
              <span style={{ width: all.poor + '%', background: statusColor.critical }} />
            </div>
            <p className="mt-1 text-[11px] text-slate-500">{pct(all.good, 0)} good · {pct(all.poor, 0)} poor</p>
          </>}
        </div>;
      })}
    </div>
    <Grid>
      <Card title="Speed by device" subtitle="75th percentile, measured in visitors' browsers">
        <DataTable name="vitals" rows={r.vitals.filter((v) => v.device !== 'all')} columns={[
          { key: 'device', label: 'Device' }, { key: 'k', label: 'Metric' },
          { key: 'p75', label: 'p75', numeric: true, format: (v, row) => vitalValue(row.k, Number(v)) },
          { key: 'good', label: 'Good', numeric: true, format: (v) => pct(Number(v), 0) }, { key: 'n', label: 'Samples', numeric: true },
        ]} empty="Speed data appears after the first visits." />
      </Card>
      <Card title="Slowest pages" subtitle="Largest Contentful Paint, 75th percentile">
        <DataTable name="slow-pages" rows={r.slowPages} columns={[{ key: 'k', label: 'Page' }, { key: 'p75', label: 'LCP p75', numeric: true, bar: true, format: (v) => vitalValue('LCP', Number(v)) }, { key: 'n', label: 'Samples', numeric: true }]} />
      </Card>
    </Grid>
    <Card title="JavaScript errors" subtitle="Errors visitors' browsers reported on the website">
      <DataTable name="errors" rows={r.errors} empty="No errors reported in this period." columns={[
        { key: 'message', label: 'Error', format: (v, row) => <div className="max-w-xl"><p className="break-words font-mono text-xs">{String(v)}</p><p className="mt-0.5 truncate text-xs text-slate-500">{row.source} · {row.path}</p></div> },
        { key: 'n', label: 'Times', numeric: true, bar: true }, { key: 'sessions', label: 'Visits', numeric: true },
        { key: 'last', label: 'Last seen', format: (v) => new Date(String(v)).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Yerevan' }) },
      ]} />
    </Card>
  </div>;
}

export function CheckMark() { return <Check size={16} strokeWidth={3} aria-hidden />; }
