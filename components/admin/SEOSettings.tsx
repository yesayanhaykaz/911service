'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowUpRight, KeyRound, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
import { AssetSelect } from './SEOAssets';
import { APIError, displayDate, field, Loading, Notice, panel, primary, secondary, useAction, useData } from './shared';

type Status = 'active' | 'env' | 'off';
type File = { path: string; content: string };
type Stored = {
  googleVerification: string[]; bingVerification: string; yandexVerification: string; pinterestVerification: string;
  facebookDomainVerification: string; openaiChallenge: string; otherMeta: { name: string; content: string }[]; files: File[];
  ga4: string; gtm: string; metaPixel: string; tiktokPixel: string; yandexMetrica: string; clarity: string; metaTestEventCode: string;
  shareImage: string; socialProfiles: string[]; twitterHandle: string; streetAddress: string; postalCode: string;
  latitude: string; longitude: string; priceRange: string; openingHours: string[];
  hideSite: boolean; blockAITraining: boolean; disallowPaths: string[]; customRobots: string;
  sitemapExtraURLs: string[]; sitemapExcludePaths: string[];
  indexNowKey: string; indexNowLast?: { at: string; count: number; status: number; message: string };
};
type View = { settings: Stored; status: Record<string, Status>; env: Record<string, string>; metaCapiTokenSet: boolean; updatedAt: string; origin: string };

type Draft = {
  googleVerification: string; bingVerification: string; yandexVerification: string; pinterestVerification: string;
  facebookDomainVerification: string; openaiChallenge: string; otherMeta: string; files: File[];
  ga4: string; gtm: string; metaPixel: string; tiktokPixel: string; yandexMetrica: string; clarity: string; metaTestEventCode: string;
  metaCapiToken: string; removeMetaCapiToken: boolean;
  shareImage: string; socialProfiles: string; twitterHandle: string; streetAddress: string; postalCode: string;
  latitude: string; longitude: string; priceRange: string; openingHours: string;
  hideSite: boolean; blockAITraining: boolean; disallowPaths: string; customRobots: string;
  sitemapExtraURLs: string; sitemapExcludePaths: string;
};

function toDraft(s: Stored): Draft {
  const join = (list?: string[] | null) => (list || []).join('\n');
  return {
    googleVerification: join(s.googleVerification), bingVerification: s.bingVerification, yandexVerification: s.yandexVerification,
    pinterestVerification: s.pinterestVerification, facebookDomainVerification: s.facebookDomainVerification,
    openaiChallenge: s.openaiChallenge, otherMeta: (s.otherMeta || []).map(({ name, content }) => name + ' = ' + content).join('\n'),
    files: (s.files || []).map((f) => ({ ...f })),
    ga4: s.ga4, gtm: s.gtm, metaPixel: s.metaPixel, tiktokPixel: s.tiktokPixel, yandexMetrica: s.yandexMetrica, clarity: s.clarity,
    metaTestEventCode: s.metaTestEventCode, metaCapiToken: '', removeMetaCapiToken: false,
    shareImage: s.shareImage, socialProfiles: join(s.socialProfiles), twitterHandle: s.twitterHandle, streetAddress: s.streetAddress,
    postalCode: s.postalCode, latitude: s.latitude, longitude: s.longitude, priceRange: s.priceRange, openingHours: join(s.openingHours),
    hideSite: s.hideSite, blockAITraining: s.blockAITraining, disallowPaths: join(s.disallowPaths), customRobots: s.customRobots,
    sitemapExtraURLs: join(s.sitemapExtraURLs), sitemapExcludePaths: join(s.sitemapExcludePaths),
  };
}

const sections = [
  ['verification', 'Search engine verification'],
  ['files', 'Verification files'],
  ['tracking', 'Analytics & ad pixels'],
  ['brand', 'Brand & social'],
  ['robots', 'robots.txt'],
  ['sitemap', 'Sitemap'],
  ['indexnow', 'IndexNow'],
] as const;

const badge: Record<Status, [string, string]> = {
  active: ['Active', 'bg-emerald-100 text-emerald-800'],
  env: ['From env', 'bg-amber-100 text-amber-800'],
  off: ['Off', 'bg-slate-100 text-slate-600'],
};

function Badge({ status }: { status?: Status }) {
  const [label, style] = badge[status || 'off'];
  return <span className={'rounded-full px-2 py-0.5 text-xs font-semibold ' + style}>{label}</span>;
}

export function SEOSettings() {
  const { data, error, reload, update } = useData<View>('admin/seo/settings');
  if (!data) return <Loading error={error} retry={reload} />;
  return <SettingsEditor key={data.updatedAt} view={data} onSaved={(view) => update(() => view)} />;
}

function SettingsEditor({ view, onSaved }: { view: View; onSaved: (view: View) => void }) {
  const initial = useMemo(() => toDraft(view.settings), [view]);
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<{ message: string; field?: string }>();
  const save = useAction();
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const submit = () => {
    setError(undefined);
    void save.run(async () => {
      try {
        const saved = await settingsApi<View>('admin/seo/settings', { method: 'PUT', data: draft });
        onSaved(saved);
      } catch (e) {
        const field = e instanceof FieldError ? e.field : undefined;
        setError({ message: e instanceof Error ? e.message : 'Saving failed', field });
        if (field) document.getElementById('seo-' + field)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        throw e;
      }
    }, 'SEO settings saved. The live site picks them up within about 15 seconds.');
  };

  const props = { draft, set, view, error: error?.field };
  return <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[220px_minmax(0,1fr)]">
    <nav aria-label="Settings sections" className={panel + ' hidden space-y-1 xl:sticky xl:top-6 xl:block'}>
      {sections.map(([id, title]) => <a key={id} href={'#' + id} className="block rounded-lg px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-100">{title}</a>)}
    </nav>
    <form className="min-w-0 space-y-6 pb-28" onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
      {draft.hideSite && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
        The whole site is hidden from search engines. Turn off “Hide whole site” in robots.txt to allow indexing again.
      </p>}
      <Verification {...props} />
      <Files {...props} />
      <Tracking {...props} />
      <Brand {...props} />
      <Robots {...props} />
      <Sitemap {...props} />
      <IndexNow view={view} onSaved={onSaved} dirty={dirty} />
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 px-5 py-3 backdrop-blur lg:left-[244px]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 sm:px-3">
          <button className={primary} disabled={save.busy || !dirty}>{save.busy ? 'Saving…' : 'Save settings'}</button>
          {dirty && <button type="button" className={secondary} onClick={() => { setDraft(initial); setError(undefined); }}>Discard changes</button>}
          <div className="min-w-0 flex-1">
            {error ? <p role="alert" className="text-sm font-medium text-red-700">{error.message}</p> :
              save.done && !dirty ? <p role="status" className="text-sm text-emerald-700">{save.done}</p> :
                <p className="text-sm text-slate-500">{dirty ? 'You have unsaved changes.' : 'Last saved ' + displayDate(view.updatedAt)}</p>}
          </div>
        </div>
      </div>
    </form>
  </div>;
}

class FieldError extends APIError {
  constructor(status: number, message: string, public field?: string) { super(status, message); }
}

// The shared api helper drops the field name, so settings requests read the error body themselves.
async function settingsApi<T>(path: string, options: { method: string; data?: unknown }): Promise<T> {
  const response = await fetch('/api/' + path, {
    method: options.method, headers: options.data === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: options.data === undefined ? undefined : JSON.stringify(options.data), cache: 'no-store', signal: AbortSignal.timeout(15000),
  });
  if (response.status === 401) window.dispatchEvent(new Event('staff-session-expired'));
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new FieldError(response.status, body?.error || 'The request failed. Try again.', body?.field);
  }
  return response.json();
}

type SectionProps = { draft: Draft; set: <K extends keyof Draft>(key: K, value: Draft[K]) => void; view: View; error?: string };

function Section({ id, title, intro, children, aside }: { id: string; title: string; intro?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return <section id={id} className={panel + ' scroll-mt-6 space-y-5'}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="max-w-3xl">
        <h2 className="text-lg font-semibold text-slate-950">{title}</h2>
        {intro && <div className="mt-1 text-sm leading-relaxed text-slate-600">{intro}</div>}
      </div>
      {aside}
    </div>
    {children}
  </section>;
}

function Input({ name, label, hint, error, status, multiline, rows = 3, envValue, ...rest }: {
  name: string; label: string; hint?: ReactNode; error?: string; status?: Status; multiline?: boolean; rows?: number; envValue?: string;
  value: string; onChange: (value: string) => void; placeholder?: string; type?: string; autoComplete?: string; mono?: boolean;
}) {
  const invalid = error === name;
  const { value, onChange, placeholder, type, autoComplete, mono } = rest;
  const className = field + (mono ? ' font-mono' : '') + (invalid ? ' border-red-500 ring-2 ring-red-200' : '');
  const shown = envValue && !value ? 'Using environment value: ' + envValue.replace(/\n/g, ', ') : placeholder;
  return <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-2">
      <label htmlFor={'seo-' + name} className="block text-sm font-medium text-slate-700">{label}</label>
      {status && <Badge status={status} />}
    </div>
    {multiline ?
      <textarea id={'seo-' + name} rows={rows} className={className} value={value} placeholder={shown} spellCheck={false}
        aria-invalid={invalid || undefined} onChange={(e) => onChange(e.target.value)} /> :
      <input id={'seo-' + name} type={type || 'text'} className={className} value={value} placeholder={shown} spellCheck={false}
        autoComplete={autoComplete || 'off'} aria-invalid={invalid || undefined} onChange={(e) => onChange(e.target.value)} />}
    {hint && <p className="text-xs leading-relaxed text-slate-500">{hint}</p>}
  </div>;
}

function Toggle({ id, checked, onChange, label, hint, danger }: { id: string; checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; danger?: boolean }) {
  return <label htmlFor={'seo-' + id} className={'flex items-start gap-3 rounded-xl border p-4 ' + (checked && danger ? 'border-red-300 bg-red-50' : 'border-slate-200')}>
    <input id={'seo-' + id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className={'mt-0.5 h-4 w-4 ' + (danger ? 'accent-red-600' : 'accent-blue-700')} />
    <span><span className="block text-sm font-semibold text-slate-900">{label}</span>{hint && <span className="mt-0.5 block text-xs leading-relaxed text-slate-600">{hint}</span>}</span>
  </label>;
}

const pasteHint = 'Paste the bare code or the whole <meta …> tag.';

function Verification({ draft, set, view, error }: SectionProps) {
  const s = view.status, env = view.env;
  return <Section id="verification" title="Search engine verification" intro="Ownership tags added to the <head> of every public page.">
    <div className="grid gap-5 lg:grid-cols-2">
      <Input name="googleVerification" label="Google Search Console / Merchant Center" multiline rows={3} mono
        value={draft.googleVerification} onChange={(v) => set('googleVerification', v)} error={error} status={s.googleVerification} envValue={env.googleVerification}
        hint={<>One code per line; add several for different Google accounts. {pasteHint}</>} />
      <div className="space-y-5">
        <Input name="bingVerification" label="Bing Webmaster Tools (msvalidate.01)" mono value={draft.bingVerification}
          onChange={(v) => set('bingVerification', v)} error={error} status={s.bingVerification} envValue={env.bingVerification} hint={pasteHint} />
        <Input name="yandexVerification" label="Yandex Webmaster" mono value={draft.yandexVerification}
          onChange={(v) => set('yandexVerification', v)} error={error} status={s.yandexVerification} envValue={env.yandexVerification} hint={pasteHint} />
      </div>
      <Input name="pinterestVerification" label="Pinterest (p:domain_verify)" mono value={draft.pinterestVerification}
        onChange={(v) => set('pinterestVerification', v)} error={error} status={s.pinterestVerification} envValue={env.pinterestVerification} hint={pasteHint} />
      <Input name="facebookDomainVerification" label="Facebook domain verification" mono value={draft.facebookDomainVerification}
        onChange={(v) => set('facebookDomainVerification', v)} error={error} status={s.facebookDomainVerification} envValue={env.facebookDomainVerification} hint={pasteHint} />
      <Input name="openaiChallenge" label="ChatGPT / OpenAI apps challenge token" mono value={draft.openaiChallenge}
        onChange={(v) => set('openaiChallenge', v)} error={error} status={s.openaiChallenge} envValue={env.openaiChallenge}
        hint={<>Served as plain text at <a className="underline" href="/.well-known/openai-apps-challenge" target="_blank" rel="noreferrer">/.well-known/openai-apps-challenge</a>. OpenAI organization and GPT builder domain verification uses a DNS TXT record instead—add that at your DNS provider (Cloudflare).</>} />
      <Input name="otherMeta" label="Other meta tags" multiline rows={4} mono value={draft.otherMeta}
        onChange={(v) => set('otherMeta', v)} error={error}
        placeholder={'ahrefs-site-verification = abc123\n<meta name="norton-safeweb-site-verification" content="xyz">'}
        hint="One per line: paste a <meta name=… content=…> tag or write name = content." />
    </div>
  </Section>;
}

const googleFile = /^\/?(google[A-Za-z0-9_-]{6,80})\.html$/;

function Files({ draft, set, error }: SectionProps) {
  const rows = draft.files;
  const change = (index: number, patch: Partial<File>) => set('files', rows.map((row, i) => {
    if (i !== index) return row;
    const next = { ...row, ...patch };
    // Google's HTML file always contains its own name, so fill it in.
    const match = patch.path !== undefined ? next.path.trim().match(googleFile) : null;
    if (match && (!row.content || row.content.startsWith('google-site-verification:'))) next.content = 'google-site-verification: ' + match[1] + '.html';
    return next;
  }));
  return <Section id="files" title="Verification files" intro={<>Files served at an exact path, such as <code>google123abc.html</code>, <code>BingSiteAuth.xml</code> or Apple <code>/.well-known/…</code> files. Paths under /admin, /api, /_next, robots.txt, sitemap.xml and site pages are blocked.</>}>
    <div id="seo-files" className={'space-y-3 rounded-xl ' + (error === 'files' ? 'ring-2 ring-red-300' : '')}>
      {rows.length === 0 && <p className="text-sm text-slate-500">No verification files.</p>}
      {rows.map((row, index) => <div key={index} className="grid gap-3 rounded-xl border border-slate-200 p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto]">
        <div className="space-y-1">
          <label className="text-xs font-medium text-slate-600" htmlFor={'file-path-' + index}>Path</label>
          <input id={'file-path-' + index} className={field + ' font-mono'} value={row.path} placeholder="/google1234567890abcdef.html"
            onChange={(e) => change(index, { path: e.target.value })} spellCheck={false} />
          {row.path.trim() && <a href={row.path.startsWith('/') ? row.path : '/' + row.path} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline">Open <ArrowUpRight size={12} /></a>}
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-slate-600" htmlFor={'file-content-' + index}>Content</label>
          <textarea id={'file-content-' + index} rows={2} className={field + ' font-mono text-xs'} value={row.content} spellCheck={false}
            onChange={(e) => change(index, { content: e.target.value })} />
        </div>
        <button type="button" className={secondary + ' self-end'} onClick={() => set('files', rows.filter((_, i) => i !== index))} aria-label={'Remove file ' + (index + 1)}><Trash2 size={15} /></button>
      </div>)}
      <button type="button" className={secondary} disabled={rows.length >= 20} onClick={() => set('files', [...rows, { path: '', content: '' }])}><Plus size={15} /> Add file</button>
    </div>
  </Section>;
}

const trackerFields = [
  { name: 'ga4', label: 'Google Analytics 4 measurement ID', placeholder: 'G-XXXXXXXXXX', kind: 'Analytics' },
  { name: 'gtm', label: 'Google Tag Manager container ID', placeholder: 'GTM-XXXXXXX', kind: 'Analytics + marketing' },
  { name: 'yandexMetrica', label: 'Yandex Metrica counter ID', placeholder: '12345678', kind: 'Analytics' },
  { name: 'clarity', label: 'Microsoft Clarity project ID', placeholder: 'abcd1234ef', kind: 'Analytics' },
  { name: 'metaPixel', label: 'Meta (Facebook) Pixel ID', placeholder: '123456789012345', kind: 'Marketing' },
  { name: 'tiktokPixel', label: 'TikTok Pixel ID', placeholder: 'CXXXXXXXXXXXXXXXXXXX', kind: 'Marketing' },
] as const;

function Tracking({ draft, set, view, error }: SectionProps) {
  const s = view.status, env = view.env;
  return <Section id="tracking" title="Analytics & ad pixels"
    intro="Google Analytics 4 is in the page source on 911service.am and sets no cookies until the visitor accepts analytics. Other tags load only after the visitor accepts the matching cookie category. Google Consent Mode v2 starts with everything denied. The cookie banner appears only when at least one tag is set, and each tag’s domains are added to the Content-Security-Policy automatically.">
    <div className="grid gap-5 md:grid-cols-2">
      {trackerFields.map(({ name, label, placeholder, kind }) => <Input key={name} name={name} label={label} mono placeholder={placeholder}
        value={draft[name]} onChange={(v) => set(name, v)} error={error} status={s[name]} envValue={env[name]} hint={'Consent category: ' + kind} />)}
    </div>
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">Meta Conversions API (server events)</h3>
        <Badge status={s.serverEvents} />
      </div>
      <p className="text-xs leading-relaxed text-slate-600">
        Repair requests (Lead) and phone or WhatsApp taps (Contact) are also sent from the server for visitors who accepted marketing cookies.
        Each server event uses the same event_id as the Pixel, so Meta keeps one copy. Requires the Pixel ID above.
      </p>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-2">
          <Input name="metaCapiToken" label="Access token" type="password" autoComplete="new-password" mono value={draft.metaCapiToken}
            onChange={(v) => set('metaCapiToken', v)} error={error} status={s.metaCapiToken}
            placeholder={view.metaCapiTokenSet ? '•••••••• saved — leave empty to keep' : s.metaCapiToken === 'env' ? 'Using META_CAPI_TOKEN from the environment' : 'Paste the token from Events Manager'}
            hint="Stored as a secret and never shown again." />
          {view.metaCapiTokenSet && <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={draft.removeMetaCapiToken} disabled={!!draft.metaCapiToken} onChange={(e) => set('removeMetaCapiToken', e.target.checked)} className="h-4 w-4 accent-red-600" />
            Remove the saved token
          </label>}
        </div>
        <Input name="metaTestEventCode" label="Test event code (optional)" mono placeholder="TEST12345" value={draft.metaTestEventCode}
          onChange={(v) => set('metaTestEventCode', v)} error={error} status={s.metaTestEventCode} envValue={env.metaTestEventCode}
          hint="Shows server events under Test events in Events Manager. Clear it after testing." />
      </div>
    </div>
  </Section>;
}

function Brand({ draft, set, error }: SectionProps) {
  return <Section id="brand" title="Brand & social" intro="Used for link previews and the business structured data (JSON-LD) search engines read.">
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
      <div className="space-y-3">
        <Input name="shareImage" label="Default share image (1200×630)" value={draft.shareImage} onChange={(v) => set('shareImage', v)} error={error}
          placeholder="/logo.jpg" hint="Used when a page has no social image of its own. Image-library images must be at least 1200×630 with a 1.91:1 shape." />
        <AssetSelect onSelect={(url) => set('shareImage', url)} />
      </div>
      <div className="flex aspect-[1.91/1] items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {draft.shareImage ? <img src={draft.shareImage} alt="Share image preview" className="h-full w-full object-cover" /> : <span className="text-xs text-slate-500">Falls back to the logo</span>}
      </div>
    </div>
    <div className="grid gap-5 lg:grid-cols-2">
      <Input name="socialProfiles" label="Social profile URLs" multiline rows={4} value={draft.socialProfiles} onChange={(v) => set('socialProfiles', v)} error={error}
        placeholder={'https://www.facebook.com/…\nhttps://www.instagram.com/…'} hint="One https:// URL per line. Published as sameAs so search engines link the profiles to the business." />
      <Input name="twitterHandle" label="X (Twitter) handle" value={draft.twitterHandle} onChange={(v) => set('twitterHandle', v)} error={error} placeholder="@service911" />
    </div>
    <h3 className="pt-2 text-sm font-semibold text-slate-900">Business details for local search</h3>
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
      <div className="md:col-span-2"><Input name="streetAddress" label="Street address" value={draft.streetAddress} onChange={(v) => set('streetAddress', v)} error={error} /></div>
      <Input name="postalCode" label="Postal code" value={draft.postalCode} onChange={(v) => set('postalCode', v)} error={error} placeholder="0010" />
      <Input name="priceRange" label="Price range" value={draft.priceRange} onChange={(v) => set('priceRange', v)} error={error} placeholder="֏֏" />
      <Input name="latitude" label="Latitude" value={draft.latitude} onChange={(v) => set('latitude', v)} error={error} placeholder="40.1811" />
      <Input name="longitude" label="Longitude" value={draft.longitude} onChange={(v) => set('longitude', v)} error={error} placeholder="44.5136" />
      <div className="md:col-span-2"><Input name="openingHours" label="Opening hours" multiline rows={2} mono value={draft.openingHours} onChange={(v) => set('openingHours', v)} error={error}
        placeholder={'Mo-Sa 09:00-21:00\nSu 10:00-18:00'} hint="One line per range, days Mo Tu We Th Fr Sa Su." /></div>
    </div>
  </Section>;
}

function Robots({ draft, set, error }: SectionProps) {
  return <Section id="robots" title="robots.txt" aside={<a href="/robots.txt" target="_blank" rel="noreferrer" className={secondary}>View robots.txt <ArrowUpRight size={14} /></a>}>
    <div className="grid gap-3 lg:grid-cols-2">
      <Toggle id="hideSite" danger checked={draft.hideSite} onChange={(v) => set('hideSite', v)} label="Hide whole site (emergency)"
        hint="Disallows all crawling, marks every page noindex and empties the sitemap. Applies immediately after saving." />
      <Toggle id="blockAITraining" checked={draft.blockAITraining} onChange={(v) => set('blockAITraining', v)} label="Block AI training crawlers"
        hint="Blocks GPTBot, ClaudeBot, Google-Extended, CCBot, Applebot-Extended, Bytespider and similar. AI search bots (OAI-SearchBot, ChatGPT-User, PerplexityBot, Claude-SearchBot) can still read the site." />
    </div>
    <div className="grid gap-5 lg:grid-cols-2">
      <Input name="disallowPaths" label="Extra disallowed paths" multiline rows={4} mono value={draft.disallowPaths} onChange={(v) => set('disallowPaths', v)} error={error}
        placeholder={'/private\n/*.pdf$'} hint="One path per line, added to the main User-agent: * group. /api/ and /admin are always blocked." />
      <Input name="customRobots" label="Custom rules" multiline rows={4} mono value={draft.customRobots} onChange={(v) => set('customRobots', v)} error={error}
        placeholder={'User-agent: Yandex\nCrawl-delay: 2'} hint="Appended as written. Supports User-agent, Allow, Disallow, Crawl-delay, Sitemap, Clean-param and # comments." />
    </div>
  </Section>;
}

function Sitemap({ draft, set, error }: SectionProps) {
  return <Section id="sitemap" title="Sitemap" intro="Built automatically from every published page and language, skipping noindex, redirected and canonicalized pages. Product pages include their image."
    aside={<a href="/sitemap.xml" target="_blank" rel="noreferrer" className={secondary}>View sitemap <ArrowUpRight size={14} /></a>}>
    <div className="grid gap-5 lg:grid-cols-2">
      <Input name="sitemapExtraURLs" label="Extra URLs" multiline rows={4} mono value={draft.sitemapExtraURLs} onChange={(v) => set('sitemapExtraURLs', v)} error={error}
        placeholder={'/landing-page\nhttps://911service.am/en/promo'} hint="Paths or full URLs on this site, one per line. Listed in /sitemaps/extra.xml." />
      <Input name="sitemapExcludePaths" label="Excluded paths" multiline rows={4} mono value={draft.sitemapExcludePaths} onChange={(v) => set('sitemapExcludePaths', v)} error={error}
        placeholder={'/terms\n/en/blog/*'} hint="Exact paths, or end with * to exclude everything under a prefix." />
    </div>
  </Section>;
}

async function sitemapURLs() {
  const parse = async (path: string) => {
    const response = await fetch(path, { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not read ' + path);
    const doc = new DOMParser().parseFromString(await response.text(), 'application/xml');
    return [...doc.getElementsByTagName('loc')].map((node) => node.textContent?.trim() || '').filter(Boolean);
  };
  const sitemaps = await parse('/sitemap.xml');
  const lists = await Promise.all(sitemaps.map((url) => parse(new URL(url).pathname)));
  return [...new Set(lists.flat())];
}

function IndexNow({ view, onSaved, dirty }: { view: View; onSaved: (view: View) => void; dirty: boolean }) {
  const key = useAction();
  const submit = useAction();
  const [urls, setURLs] = useState('');
  const [result, setResult] = useState(view.settings.indexNowLast);
  const status = view.status.indexNowKey;
  const effectiveKey = view.settings.indexNowKey || view.env.indexNowKey;
  const send = (list: () => Promise<string[]>, label: string) => void submit.run(async () => {
    const items = await list();
    if (!items.length) throw new Error('There are no URLs to submit.');
    try {
      const reply = await settingsApi<{ result: NonNullable<Stored['indexNowLast']> }>('admin/seo/indexnow', { method: 'POST', data: { urls: items } });
      setResult(reply.result);
    } catch (e) {
      if (e instanceof APIError && e.status === 502) setResult({ at: new Date().toISOString(), count: items.length, status: 0, message: e.message });
      throw e;
    }
  }, label);
  return <Section id="indexnow" title="IndexNow" aside={<Badge status={status} />}
    intro="Tell Bing, Yandex, Naver, Seznam and other IndexNow search engines about new or changed pages right away.">
    <div className="flex flex-wrap items-center gap-3">
      {effectiveKey ? <>
        <code className="rounded-lg bg-slate-100 px-3 py-2 text-sm">{effectiveKey}</code>
        <a href="/indexnow.txt" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-blue-700 hover:underline">/indexnow.txt <ArrowUpRight size={13} /></a>
      </> : <p className="text-sm text-slate-600">No key yet.</p>}
      <button type="button" className={secondary} disabled={key.busy || dirty} title={dirty ? 'Save or discard your changes first' : undefined}
        onClick={() => void key.run(async () => onSaved(await settingsApi<View>('admin/seo/indexnow/key', { method: 'POST' })), 'New key generated')}>
        {effectiveKey ? <RefreshCw size={15} /> : <KeyRound size={15} />} {view.settings.indexNowKey ? 'Regenerate key' : 'Generate key'}
      </button>
    </div>
    <Notice error={key.error} done={key.done} />
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
      <div className="space-y-1.5">
        <label htmlFor="seo-indexNowURLs" className="block text-sm font-medium text-slate-700">Specific URLs</label>
        <textarea id="seo-indexNowURLs" rows={3} className={field + ' font-mono'} value={urls} onChange={(e) => setURLs(e.target.value)}
          placeholder={'/kofei-aparatneri-veranorogum\n' + view.origin + '/en/about'} spellCheck={false} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={secondary} disabled={submit.busy || !effectiveKey || !urls.trim()}
          onClick={() => send(async () => urls.split(/\s+/).map((u) => u.trim()).filter(Boolean), 'URLs submitted')}><Send size={15} /> Submit URLs</button>
        <button type="button" className={primary} disabled={submit.busy || !effectiveKey}
          onClick={() => send(sitemapURLs, 'Sitemap submitted')}><Send size={15} /> Submit whole sitemap</button>
      </div>
    </div>
    <Notice error={submit.error} done={submit.done} />
    {result && <p className="text-xs text-slate-500">Last submission {displayDate(result.at)}: {result.count} URL{result.count === 1 ? '' : 's'} · {result.message}</p>}
  </Section>;
}
