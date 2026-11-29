'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { Lang } from '@/locales';
import { languages, localPath, pages, type FAQ, type SEO, type SiteData } from '@/lib/site';
import SEOTextBody from '@/components/SEOTextBody';
import { LanguageSelect } from './Publishing';
import { AssetSelect, MediaLibrary, Redirects } from './SEOAssets';
import { api, field, humanize, Label, Loading, Notice, panel, primary, secondary, useAction, useData } from './shared';

const seoRoot = '/admin/cms/seo';
const tabs = [
  { path: seoRoot, title: 'Pages' },
  { path: seoRoot + '/media', title: 'Image library' },
  { path: seoRoot + '/redirects', title: 'Redirects' },
  { path: seoRoot + '/indexing', title: 'Indexing' },
];

export function SEOWorkspace() {
  const pathname = usePathname();
  return <div className="space-y-6">
    <nav aria-label="SEO workspace" className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
      {tabs.map(({ path, title }) => <Link key={path} href={path} className={pathname === path ? primary : secondary}
        aria-current={pathname === path ? 'page' : undefined}>{title}</Link>)}
      <Link href="/admin/cms/page-texts" className={secondary}>Page texts <ArrowUpRight size={14} /></Link>
    </nav>
    {pathname === seoRoot + '/media' ? <MediaLibrary /> :
      pathname === seoRoot + '/redirects' ? <Redirects /> :
        pathname === seoRoot + '/indexing' ? <Indexing /> : <SEOPageEditor mode="metadata" />}
  </div>;
}

type ProductPage = { slug: string; name: string; published: boolean };
type PageChoice = { key: string; label: string; path: string; published: boolean };

export function SEOPageEditor({ mode }: { mode: 'metadata' | 'texts' }) {
  const [locale, setLocale] = useState<Lang>('hy');
  const [page, setPage] = useState('home');
  const [search, setSearch] = useState('');
  const records = useData<SEO[]>('admin/seo/overrides');
  const products = useData<ProductPage[]>('admin/seo/pages');
  if (!records.data || !products.data) return <Loading error={records.error || products.error}
    retry={() => { records.reload(); products.reload(); }} />;
  const groups = [
    { name: 'Main pages', items: Object.entries(pages).map(([key, path]) => ({ key, label: humanize(key), path, published: true })) },
    { name: 'Product pages', items: products.data.map(({ slug, name, published }) => ({ key: 'services.' + slug, label: name, path: '/services/' + slug, published })) },
  ];
  const chosen = groups.flatMap(({ items }) => items).find(({ key }) => key === page) || groups[0].items[0];
  const row = records.data.find(({ page: key, locale: lang }) => key === chosen.key && lang === locale);
  const onSave = (edited: Partial<SEO>) => records.update((rows) => {
    const previous = rows.find(({ page: key, locale: lang }) => key === chosen.key && lang === locale);
    return [...rows.filter(({ page: key, locale: lang }) => key !== chosen.key || lang !== locale),
      { ...previous, ...edited, page: chosen.key, locale, updatedAt: new Date().toISOString() }];
  });

  return <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
    <aside className={panel + ' space-y-4'}>
      <Label name="Find page"><input type="search" className={field} value={search} onChange={(e) => setSearch(e.target.value)} /></Label>
      <nav aria-label="Pages" className="max-h-[65vh] space-y-4 overflow-y-auto">
        {groups.map(({ name, items }) => {
          const matches = items.filter(({ label, path }) => (label + ' ' + path).toLowerCase().includes(search.trim().toLowerCase()));
          return matches.length > 0 && <div key={name} className="space-y-1">
            <h2 className="px-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{name}</h2>
            {matches.map((item) => <button type="button" key={item.key} onClick={() => setPage(item.key)}
              aria-current={page === item.key ? 'page' : undefined}
              className={'block w-full rounded-lg px-2 py-2 text-left text-sm ' + (page === item.key ? 'bg-blue-100 font-semibold text-blue-950' : 'hover:bg-slate-100')}>
              <span>{item.label}{!item.published && ' · Draft'}</span>
              <span className="mt-1 flex gap-1 text-[10px] font-semibold tracking-wide">
                {languages.map((language) => {
                  const record = records.data?.find((r) => r.page === item.key && r.locale === language);
                  const ready = mode === 'metadata' ? record?.title : record?.h1 || record?.body || record?.bodyMarkdown || record?.intro || record?.faqs?.length;
                  return <span key={language} title={language.toUpperCase() + (ready ? ' configured' : ' uses defaults')}
                    className={'rounded px-1.5 py-0.5 ' + (ready ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600')}>{language.toUpperCase()}</span>;
                })}
              </span>
            </button>)}
          </div>;
        })}
      </nav>
    </aside>
    <div className="min-w-0 space-y-4">
      <div className={panel + ' flex flex-wrap items-end justify-between gap-4'}>
        <div><h2 className="text-xl font-semibold">{chosen.label}</h2><p className="break-all text-sm text-slate-600">{localPath(chosen.path, locale)}</p></div>
        <div className="flex flex-wrap items-end gap-3">
          <LanguageSelect value={locale} onChange={setLocale} />
          {chosen.published && <a href={localPath(chosen.path, locale)} className={secondary} target="_blank" rel="noreferrer">View page <ArrowUpRight size={14} /></a>}
        </div>
      </div>
      {mode === 'metadata' ?
        <MetadataForm key={chosen.key + locale} page={chosen} locale={locale} row={row} onSave={onSave} /> :
        <PageTextForm key={chosen.key + locale} page={chosen} locale={locale} row={row} onSave={onSave} />}
    </div>
  </div>;
}

type EditorProps = { page: PageChoice; locale: Lang; row?: SEO; onSave: (edited: Partial<SEO>) => void };

function metadata(row?: SEO) {
  return {
    title: row?.title || '', description: row?.description || '', canonical: row?.canonical || '',
    ogTitle: row?.ogTitle || '', ogDescription: row?.ogDescription || '', ogImage: row?.ogImage || '',
    focusKeyword: row?.focusKeyword || '', noindex: !!row?.noindex, nofollow: !!row?.nofollow,
  };
}

function MetadataForm({ page, locale, row, onSave }: EditorProps) {
  const action = useAction();
  const [draft, setDraft] = useState(() => metadata(row));
  const [code, setCode] = useState(() => row?.jsonLd ? JSON.stringify(row.jsonLd, null, 2) : '');
  const [confirm, setConfirm] = useState(false);
  const path = 'admin/seo/' + page.key + '/' + locale;
  const publish = async (values: ReturnType<typeof metadata>, structured: string) => {
    let jsonLd: object | null = null;
    try { jsonLd = structured.trim() ? JSON.parse(structured) : null; }
    catch { throw new Error('Structured data must be valid JSON.'); }
    const edited = { ...values, jsonLd };
    await api(path, { method: 'PATCH', data: edited });
    onSave(edited);
  };
  const addSchema = (kind: 'breadcrumb' | 'faq') => {
    const root = window.location.origin;
    const url = new URL(localPath(page.path, locale), root).href;
    const value = kind === 'faq'
      ? { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: '', acceptedAnswer: { '@type': 'Answer', text: '' } }] }
      : { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: '911 Service', item: root + localPath('/', locale) },
        { '@type': 'ListItem', position: 2, name: draft.title || page.label, item: url },
      ] };
    setCode(JSON.stringify(value, null, 2));
  };
  const keyword = draft.focusKeyword.trim().toLowerCase();
  const title = draft.title || page.label;
  return <form className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_260px]" onSubmit={(event) => {
    event.preventDefault();
    void action.run(() => publish(draft, code), 'Metadata published');
  }}>
    <div className={panel + ' space-y-5'}>
      <div className="space-y-4">
        <h3 className="font-semibold">Search metadata</h3>
        <Label name="Search title"><input className={field} value={draft.title} maxLength={180} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Label>
        <Label name="Meta description"><textarea className={field} rows={3} value={draft.description} maxLength={400} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Label>
        <Label name="Canonical URL"><input className={field} type="url" value={draft.canonical} maxLength={2000} onChange={(e) => setDraft({ ...draft, canonical: e.target.value })} /></Label>
        <Label name="Focus keyword"><input className={field} value={draft.focusKeyword} maxLength={180} onChange={(e) => setDraft({ ...draft, focusKeyword: e.target.value })} /></Label>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={draft.noindex} onChange={(e) => setDraft({ ...draft, noindex: e.target.checked })} /> No index</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={draft.nofollow} onChange={(e) => setDraft({ ...draft, nofollow: e.target.checked })} /> No follow</label>
        </div>
      </div>
      <details open className="space-y-4 rounded-xl border border-slate-200 p-4">
        <summary className="cursor-pointer text-sm font-semibold">Open Graph and social sharing</summary>
        <Label name="Social title"><input className={field} value={draft.ogTitle} maxLength={180} onChange={(e) => setDraft({ ...draft, ogTitle: e.target.value })} /></Label>
        <Label name="Social description"><textarea className={field} rows={2} value={draft.ogDescription} maxLength={400} onChange={(e) => setDraft({ ...draft, ogDescription: e.target.value })} /></Label>
        <Label name="Social image URL"><input className={field} value={draft.ogImage} maxLength={2000} onChange={(e) => setDraft({ ...draft, ogImage: e.target.value })} /></Label>
        <AssetSelect onSelect={(url) => setDraft({ ...draft, ogImage: url })} />
      </details>
      <details open className="space-y-4 rounded-xl border border-slate-200 p-4">
        <summary className="cursor-pointer text-sm font-semibold">Structured data</summary>
        <Label name="JSON-LD"><textarea className={field + ' font-mono'} rows={6} maxLength={16384} value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} /></Label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={secondary} disabled={!!code.trim()} onClick={() => addSchema('breadcrumb')}>Breadcrumb template</button>
          <button type="button" className={secondary} disabled={!!code.trim()} onClick={() => addSchema('faq')}>FAQ template</button>
        </div>
      </details>
      <Notice error={action.error} done={action.done} />
      <div className="flex flex-wrap gap-3">
        <button className={primary} disabled={action.busy}>Publish metadata</button>
        {row && <button type="button" className={secondary} onClick={() => setConfirm(!confirm)}>Reset metadata</button>}
        {confirm && <button type="button" className={secondary + ' text-red-700'} disabled={action.busy} onClick={() =>
          void action.run(async () => {
            await publish(metadata(), ''); setDraft(metadata()); setCode(''); setConfirm(false);
          }, 'Metadata defaults restored')}>Confirm metadata reset</button>}
      </div>
    </div>
    <aside className="space-y-4">
      <div className={panel + ' space-y-2'}>
        <h3 className="text-sm font-semibold">Search preview</h3>
        <p className="break-all text-xs text-slate-500">911service.am{localPath(page.path, locale)}</p>
        <p className="break-words font-semibold text-blue-800">{title}</p>
        <p className="break-words text-sm text-slate-600">{draft.description || 'Page description'}</p>
      </div>
      <div className={panel + ' space-y-2'}>
        <h3 className="text-sm font-semibold">Social preview</h3>
        {draft.ogImage.startsWith('/') && !draft.ogImage.startsWith('//') &&
          <img src={draft.ogImage} alt="" className="aspect-video w-full rounded-lg bg-slate-100 object-cover" />}
        <p className="break-words text-sm font-semibold text-slate-900">{draft.ogTitle || title}</p>
        <p className="break-words text-sm text-slate-600">{draft.ogDescription || draft.description || 'Social description'}</p>
      </div>
      <div className={panel + ' space-y-2 text-sm text-slate-600'}>
        <h3 className="font-semibold text-slate-900">Page checks</h3>
        <p>Search title · {draft.title.length} characters</p>
        <p>Description · {draft.description.length} characters</p>
        <p>{draft.noindex ? 'Excluded from search' : 'Page indexing allowed'}</p>
        {keyword && <p>{[draft.title, draft.description].some((text) => text.toLowerCase().includes(keyword)) ?
          'Focus keyword appears in search metadata' : 'Focus keyword is missing from search metadata'}</p>}
      </div>
    </aside>
  </form>;
}

function PageTextForm({ page, locale, row, onSave }: EditorProps) {
  const action = useAction();
  const [draft, setDraft] = useState({ h1: row?.h1 || '', intro: row?.intro || '', bodyMarkdown: row?.bodyMarkdown ?? row?.body ?? '' });
  const [faqs, setFAQs] = useState<FAQ[]>(row?.faqs || []);
  const [preview, setPreview] = useState(false);
  const [reset, setReset] = useState(false);
  const publish = async (text: typeof draft, entries: FAQ[]) => {
    const edited = { ...text, body: '', faqs: entries };
    await api('admin/seo/' + page.key + '/' + locale, { method: 'PATCH', data: edited });
    onSave(edited);
  };
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(() => publish(draft, faqs), 'Page text published');
  }
  return <form className={panel + ' space-y-5'} onSubmit={save}>
    <h3 className="font-semibold">Heading and introduction</h3>
    <Label name="Page heading (H1)"><input className={field} maxLength={180} value={draft.h1} onChange={(e) => setDraft({ ...draft, h1: e.target.value })} /></Label>
    <Label name="Introduction"><textarea className={field} maxLength={1000} rows={3} value={draft.intro} onChange={(e) => setDraft({ ...draft, intro: e.target.value })} /></Label>
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Page content</h3>
        <button className={secondary} type="button" onClick={() => setPreview(!preview)}>{preview ? 'Edit Markdown' : 'Preview Markdown'}</button>
      </div>
      {preview ? <SEOTextBody markdown={draft.bodyMarkdown} /> :
        <Label name="Page text (Markdown)"><textarea className={field + ' font-mono'} maxLength={8000} rows={8} value={draft.bodyMarkdown}
          placeholder="## Heading" onChange={(e) => setDraft({ ...draft, bodyMarkdown: e.target.value })} /></Label>}
    </div>
    <div className="space-y-3">
      <h3 className="font-semibold">Frequently asked questions</h3>
      {faqs.map((item, index) => <div key={index} className="space-y-3 rounded-xl border border-slate-200 p-4">
        <Label name={'Question ' + (index + 1)}><input required maxLength={240} className={field} value={item.question}
          onChange={(e) => setFAQs(faqs.map((faq, i) => i === index ? { ...faq, question: e.target.value } : faq))} /></Label>
        <Label name={'Answer ' + (index + 1)}><textarea required maxLength={1500} className={field} value={item.answer}
          onChange={(e) => setFAQs(faqs.map((faq, i) => i === index ? { ...faq, answer: e.target.value } : faq))} /></Label>
        <button className={secondary} type="button" onClick={() => setFAQs(faqs.filter((_, i) => i !== index))}><Trash2 size={16} /> Remove FAQ</button>
      </div>)}
      <button className={secondary} disabled={faqs.length >= 20} type="button"
        onClick={() => setFAQs([...faqs, { question: '', answer: '' }])}><Plus size={16} /> Add FAQ</button>
    </div>
    <Notice error={action.error} done={action.done} />
    <div className="flex flex-wrap gap-3">
      <button className={primary} disabled={action.busy}>Publish page text</button>
      {row && <button className={secondary} type="button" onClick={() => setReset(!reset)}>Reset page text</button>}
      {reset && <button className={secondary + ' text-red-700'} type="button" disabled={action.busy} onClick={() =>
        void action.run(async () => {
          const cleared = { h1: '', intro: '', bodyMarkdown: '' };
          await publish(cleared, []); setDraft(cleared); setFAQs([]); setReset(false);
        }, 'Page text defaults restored')}>Confirm page text reset</button>}
    </div>
  </form>;
}

function Indexing() {
  const { data, error, reload } = useData<SiteData>('public/site/hy');
  const action = useAction();
  if (!data) return <Loading error={error} retry={reload} />;
  return <form className={panel + ' max-w-2xl space-y-4'} onSubmit={(event) => {
    event.preventDefault();
    const siteIndexable = new FormData(event.currentTarget).has('siteIndexable');
    void action.run(async () => { await api('admin/seo/indexing', { method: 'PUT', data: { siteIndexable } }); });
  }}>
    <h2 className="text-lg font-semibold">Site indexing</h2>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="siteIndexable" defaultChecked={data.settings.siteIndexable} /> Allow search engines to index public pages</label>
    <div className="flex flex-wrap gap-2">
      <a href="/robots.txt" className={secondary} target="_blank" rel="noreferrer">robots.txt <ArrowUpRight size={14} /></a>
      <a href="/sitemap.xml" className={secondary} target="_blank" rel="noreferrer">XML sitemap <ArrowUpRight size={14} /></a>
    </div>
    <Notice error={action.error} done={action.done} />
    <button className={primary} disabled={action.busy}>Save indexing</button>
  </form>;
}
