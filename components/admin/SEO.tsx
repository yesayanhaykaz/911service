'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { Lang } from '@/locales';
import { languages, localPath, pages, type FAQ, type SEO, type SiteData } from '@/lib/site';
import SEOTextBody from '@/components/SEOTextBody';
import { hasSchemaType } from '@/lib/structured-data';
import { LanguageSelect } from './Publishing';
import { AssetSelect, MediaLibrary, Redirects } from './SEOAssets';
import { NavigationEditor } from './Navigation';
import { api, field, humanize, Label, Loading, Notice, panel, primary, secondary, useAction, useData } from './shared';

const seoRoot = '/admin/cms/seo';
const tabs = [
  { path: seoRoot, title: 'Pages' },
  { path: seoRoot + '/media', title: 'Image library' },
  { path: seoRoot + '/redirects', title: 'Redirects' },
  { path: seoRoot + '/navigation', title: 'Navigation' },
];

export function SEOWorkspace({ canManageSettings }: { canManageSettings: boolean }) {
  const pathname = usePathname();
  return <div className="space-y-6">
    <nav aria-label="SEO workspace" className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
      {tabs.map(({ path, title }) => <Link key={path} href={path} className={pathname === path ? primary : secondary}
        aria-current={pathname === path ? 'page' : undefined}>{title}</Link>)}
      <Link href="/admin/cms/page-texts" className={secondary}>Page texts <ArrowUpRight size={14} /></Link>
      {canManageSettings && <Link href="/admin/seo/settings" className={secondary}>Search &amp; tracking settings <ArrowUpRight size={14} /></Link>}
    </nav>
    {pathname === seoRoot + '/media' ? <MediaLibrary /> :
      pathname === seoRoot + '/redirects' ? <Redirects /> :
        pathname === seoRoot + '/navigation' ? <NavigationEditor /> :
        <SEOPageEditor mode="metadata" />}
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
    // Draft products have no page on the site, so they are not listed.
    { name: 'Service pages', items: products.data.filter(({ published }) => published).map(({ slug, name, published }) => ({ key: 'services.' + slug, label: name, path: '/' + slug, published })) },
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
      {mode === 'metadata' && chosen.key.startsWith('services.') &&
        <PageAddress key={chosen.key} slug={chosen.key.slice('services.'.length)} onMoved={(slug) => {
          products.reload(); records.reload(); setPage('services.' + slug);
        }} />}
      {mode === 'metadata' ?
        <MetadataForm key={chosen.key + locale} page={chosen} locale={locale} row={row} onSave={onSave} /> :
        <PageTextForm key={chosen.key + locale} page={chosen} locale={locale} row={row} onSave={onSave} />}
    </div>
  </div>;
}

/** The address of a service page. Changing it keeps the page's SEO settings and redirects the old address permanently. */
function PageAddress({ slug, onMoved }: { slug: string; onMoved: (slug: string) => void }) {
  const action = useAction();
  const [value, setValue] = useState(slug);
  const clean = value.trim();
  const valid = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(clean) && clean.length <= 100;
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!window.confirm('Move this page from /' + slug + ' to /' + clean + '? The old address will redirect to the new one in every language.')) return;
    action.run(async () => {
      await api('admin/seo/pages/' + slug + '/address', { method: 'PUT', data: { slug: clean } });
      onMoved(clean);
    }, 'Address changed. The old address now redirects to the new one.');
  };
  return <form onSubmit={save} className={panel + ' space-y-3'}>
    <div>
      <h3 className="font-semibold">Page address</h3>
      <p className="text-sm text-slate-600">Lowercase Latin letters, numbers and hyphens. The Russian and English pages use the same address under /ru and /en.</p>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-slate-500">911service.am/</span>
      <input className={field + ' min-w-56 flex-1'} value={value} maxLength={100} spellCheck={false} onChange={(e) => setValue(e.target.value.toLowerCase())}
        aria-invalid={!valid} aria-label="Page address" />
      <button className={primary} disabled={!valid || clean === slug || action.busy}>Change address</button>
    </div>
    {!valid && <p className="text-sm text-amber-700">Use lowercase Latin letters, numbers and single hyphens.</p>}
    <Notice error={action.error} done={action.done} />
  </form>;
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
        <Label name={'Search title · ' + [...draft.title].length + ' characters (30–60 recommended, empty = default)'}><input className={field} value={draft.title} maxLength={180} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Label>
        <Label name={'Meta description · ' + [...draft.description].length + ' characters (70–160 recommended, empty = default)'}><textarea className={field} rows={3} value={draft.description} maxLength={400} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Label>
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
          {page.published && <a className={secondary} target="_blank" rel="noreferrer"
            href={'https://search.google.com/test/rich-results?url=' + encodeURIComponent(publicURL(page.path, locale))}>
            Google Rich Results test <ArrowUpRight size={14} /></a>}
        </div>
        {code.trim() && (structuredError(code) ?
          <p className="text-sm text-red-700">{structuredError(code)}</p> :
          <p className="text-sm text-emerald-700">Valid JSON-LD{hasFAQ(code) && row?.faqs?.length ?
            '. It contains a FAQPage, so it replaces the FAQ schema generated from this page\'s FAQs.' : ''}</p>)}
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
      <PageChecks draft={draft} row={row} code={code} />
    </aside>
  </form>;
}

const siteOrigin = 'https://911service.am';
function publicURL(path: string, locale: Lang) {
  return siteOrigin + localPath(path, locale);
}

function structuredError(code: string) {
  if (!code.trim()) return '';
  try {
    const value: unknown = JSON.parse(code);
    const items = Array.isArray(value) ? value : [value];
    if (!items.length || items.some((item) => !item || typeof item !== 'object' || Array.isArray(item))) return 'Structured data must be a JSON object or an array of objects.';
    if (code.length > 16384) return 'Structured data must be up to 16 KB.';
    return '';
  } catch (error) {
    return 'Invalid JSON: ' + (error instanceof Error ? error.message : 'check the syntax');
  }
}

function hasFAQ(code: string) {
  try { return hasSchemaType(JSON.parse(code), 'FAQPage'); }
  catch { return false; }
}

const plainText = (markdown: string) => markdown.replace(/```[\s\S]*?```/g, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#*_>`|~-]+/g, ' ');
const words = (text: string) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

type Check = { state: 'good' | 'warn' | 'info'; label: string };

/** On-page checks for the page's metadata and its page text, like Hamematir's SEO score. */
function PageChecks({ draft, row, code }: { draft: ReturnType<typeof metadata>; row?: SEO; code: string }) {
  const keyword = draft.focusKeyword.trim().toLowerCase();
  const body = row?.bodyMarkdown ?? row?.body ?? '';
  const h1 = row?.h1 || '';
  const intro = row?.intro || '';
  const text = plainText(intro + '\n' + body);
  const wordCount = words(text);
  const titleLength = [...draft.title].length;
  const descriptionLength = [...draft.description].length;
  const links = [...body.matchAll(/\]\((\/[^)\s]*|https:\/\/911service\.am[^)\s]*)\)/g)].length;
  const firstParagraph = (intro || body.split(/\n\s*\n/).find((part) => part.trim() && !part.trim().startsWith('#')) || '').toLowerCase();
  const checks: Check[] = [
    !draft.title ? { state: 'info', label: 'Search title uses the default' } :
      titleLength >= 30 && titleLength <= 60 ? { state: 'good', label: 'Search title length is good (' + titleLength + ')' } :
        { state: 'warn', label: 'Search title is ' + titleLength + ' characters; aim for 30–60' },
    !draft.description ? { state: 'info', label: 'Meta description uses the default' } :
      descriptionLength >= 70 && descriptionLength <= 160 ? { state: 'good', label: 'Meta description length is good (' + descriptionLength + ')' } :
        { state: 'warn', label: 'Meta description is ' + descriptionLength + ' characters; aim for 70–160' },
    h1 ? { state: 'good', label: 'Custom H1 is set (Page texts)' } : { state: 'info', label: 'H1 uses the page’s default heading' },
    wordCount >= 300 ? { state: 'good', label: 'Page text has ' + wordCount + ' words' } :
      { state: 'warn', label: 'Page text has ' + wordCount + ' words; 300+ helps search ranking' },
    /^##\s/m.test(body) ? { state: 'good', label: 'Page text has H2 subheadings' } : { state: 'warn', label: 'Add H2 subheadings (## Heading) to the page text' },
    links ? { state: 'good', label: links + ' internal link' + (links === 1 ? '' : 's') + ' in the page text' } :
      { state: 'warn', label: 'Add internal links to other pages in the page text' },
    draft.ogImage ? { state: 'good', label: 'Social image is set' } : { state: 'info', label: 'Social image uses the product image or default share image' },
    draft.noindex ? { state: 'warn', label: 'No index: this page is excluded from search' } : { state: 'good', label: 'Page indexing allowed' },
    draft.canonical ? { state: 'info', label: 'Canonical points to ' + draft.canonical } : { state: 'good', label: 'Canonical is the page itself' },
    structuredError(code) ? { state: 'warn', label: 'Structured data is not valid JSON' } :
      code.trim() ? { state: 'good', label: 'Custom structured data is valid' } : { state: 'info', label: 'Only the automatic structured data is used' },
  ];
  if (keyword) {
    // A field left at its default is not judged, since the default text is not known here.
    const keywordIn = (value: string, name: string): Check => !value ? { state: 'info', label: 'Focus keyword in the ' + name + ': set a custom ' + name + ' to check' } :
      value.toLowerCase().includes(keyword) ? { state: 'good', label: 'Focus keyword is in the ' + name } : { state: 'warn', label: 'Focus keyword is missing from the ' + name };
    const count = text.toLowerCase().split(keyword).length - 1;
    checks.push(
      keywordIn(draft.title, 'search title'),
      keywordIn(draft.description, 'meta description'),
      keywordIn(h1, 'H1'),
      firstParagraph.includes(keyword) ? { state: 'good', label: 'Focus keyword is in the first paragraph' } : { state: 'warn', label: 'Focus keyword is missing from the first paragraph' },
      count ? { state: 'good', label: 'Focus keyword appears ' + count + ' time' + (count === 1 ? '' : 's') + ' in the page text' } : { state: 'warn', label: 'Focus keyword does not appear in the page text' },
    );
  }
  const scored = checks.filter(({ state }) => state !== 'info');
  const score = scored.length ? Math.round(100 * scored.filter(({ state }) => state === 'good').length / scored.length) : 100;
  const colors = { good: 'bg-emerald-500', warn: 'bg-amber-500', info: 'bg-slate-300' };
  return <div className={panel + ' space-y-3 text-sm text-slate-600'}>
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-semibold text-slate-900">SEO checks</h3>
      <span className={'rounded-full px-2.5 py-0.5 text-xs font-bold ' + (score >= 80 ? 'bg-emerald-100 text-emerald-800' : score >= 50 ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800')}>{score}/100</span>
    </div>
    <ul className="space-y-1.5">
      {checks.map(({ state, label }) => <li key={label} className="flex gap-2">
        <span aria-hidden className={'mt-1.5 h-2 w-2 shrink-0 rounded-full ' + colors[state]} />
        <span><span className="sr-only">{state === 'good' ? 'Passed: ' : state === 'warn' ? 'Needs work: ' : 'Note: '}</span>{label}</span>
      </li>)}
    </ul>
    <p className="text-xs text-slate-500">Page-text checks use the published H1, introduction and text from Page texts.</p>
  </div>;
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

