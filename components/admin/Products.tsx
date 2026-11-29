'use client';

import { useState } from 'react';
import { ArrowUpRight, Plus, Trash2 } from 'lucide-react';
import type { Lang } from '@/locales';
import { languages, type Product, type ProductTranslation } from '@/lib/site';
import { api, field, Label, Loading, Notice, panel, primary, secondary, useAction, useData } from './shared';
import { AssetSelect } from './SEOAssets';

type ProductDraft = Pick<Product, 'slug' | 'image' | 'price' | 'sortOrder' | 'published' | 'translations'>;
const emptyLocale = (): ProductTranslation => ({ name: '', description: '', heroTagline: '', waMsg: '', problems: [], repairTypes: [], brands: [] });
const emptyProduct = (): ProductDraft => ({
  slug: '', image: '', price: '', sortOrder: 100, published: false,
  translations: { hy: emptyLocale(), ru: emptyLocale(), en: emptyLocale() },
});

export function Products() {
  const { data, error, reload, update } = useData<Product[]>('admin/products');
  const [selected, setSelected] = useState<number | 'new' | null>(null);
  const [filter, setFilter] = useState('');
  const current = data?.find((product) => product.id === selected);
  const matches = data?.filter((item) => [item.slug, ...languages.map((locale) => item.translations[locale].name)]
    .some((value) => value.toLowerCase().includes(filter.trim().toLowerCase())));
  if (!data) return <Loading error={error} retry={reload} />;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <Label name="Search products"><input className={field} type="search" value={filter} onChange={(event) => setFilter(event.target.value)} /></Label>
      <button className={primary} onClick={() => setSelected('new')}><Plus size={16} /> Add product</button>
    </div>
    {(selected === 'new' || current) && (
      <ProductForm key={selected} product={current} onClose={() => setSelected(null)}
        onSave={(product) => {
          update((items) => [...items.filter(({ id }) => id !== product.id), product]
            .sort((a, b) => a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug)));
          setSelected(product.id);
        }}
        onDelete={(id) => { update((items) => items.filter((item) => item.id !== id)); setSelected(null); }}
      />
    )}
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full divide-y divide-slate-200 text-left text-sm">
        <thead className="bg-slate-50 text-slate-600"><tr>{['Product', 'Status', 'Price label', 'Order', 'Actions'].map((label) =>
          <th key={label} scope="col" className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">
          {matches?.map((item) => <tr key={item.id}>
            <td className="px-4 py-3"><div className="font-semibold">{item.translations.en.name}</div><div className="mt-1 text-xs text-slate-500">{item.slug}</div></td>
            <td className="px-4 py-3"><span className={'rounded-full px-2.5 py-1 text-xs font-semibold ' +
              (item.published ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900')}>{item.published ? 'Published' : 'Draft'}</span></td>
            <td className="px-4 py-3">{item.price || '—'}</td>
            <td className="px-4 py-3 tabular-nums">{item.sortOrder}</td>
            <td className="px-4 py-3"><button className={secondary} onClick={() => setSelected(item.id)} aria-label={'Edit ' + item.translations.en.name}>Edit</button></td>
          </tr>)}
          {!matches?.length && <tr><td className="p-5 text-slate-600" colSpan={5}>No matching products.</td></tr>}
        </tbody>
      </table>
    </div>
  </div>;
}

function ProductForm({ product, onClose, onSave, onDelete }: {
  product?: Product; onClose: () => void; onSave: (product: Product) => void; onDelete: (id: number) => void;
}) {
  const [draft, setDraft] = useState<ProductDraft>(() => product || emptyProduct());
  const [locale, setLocale] = useState<Lang>('en');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const action = useAction();
  const text = draft.translations[locale];
  const set = <K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) => setDraft((previous) => ({ ...previous, [key]: value }));
  const setText = (patch: Partial<ProductTranslation>) => setDraft((previous) => ({
    ...previous, translations: { ...previous.translations, [locale]: { ...previous.translations[locale], ...patch } },
  }));
  const split = (value: string) => value.split('\n');
  const path = product ? 'admin/products/' + product.id : 'admin/products';
  return <form className={panel + ' space-y-5'} onSubmit={(event) => {
    event.preventDefault();
    void action.run(async () => {
      const missing = languages.find((lang) => !draft.translations[lang].name.trim());
      if (missing) {
        setLocale(missing);
        throw new Error('Enter a product name for ' + missing.toUpperCase() + '.');
      }
      const translations = Object.fromEntries(languages.map((lang) => {
        const item = draft.translations[lang];
        return [lang, { ...item, brands: item.brands.map((entry) => entry.trim()).filter(Boolean),
          repairTypes: item.repairTypes.map((entry) => entry.trim()).filter(Boolean) }];
      }));
      const { slug, image, price, sortOrder, published } = draft;
      const saved = await api<Product>(path, { method: product ? 'PUT' : 'POST', data: { slug, image, price, sortOrder, published, translations } });
      setDraft(saved);
      onSave(saved);
    }, 'Product saved');
  }}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">{product ? 'Edit ' + product.translations.en.name : 'Add product'}</h2>
      <div className="flex gap-2">
        {product?.published && <a className={secondary} href={'/services/' + product.slug} target="_blank" rel="noreferrer">View product <ArrowUpRight size={14} /></a>}
        <button type="button" className={secondary} onClick={onClose}>Close</button>
      </div>
    </div>
    <fieldset className="space-y-5" disabled={action.busy}>
      <div className="grid gap-4 md:grid-cols-[2fr_2fr_1fr]">
        <Label name="URL slug"><input className={field} required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={100}
          value={draft.slug} readOnly={!!product} onChange={(e) => set('slug', e.target.value)} placeholder="steam-cleaner" /></Label>
        <Label name="Price label"><input className={field} value={draft.price || ''} maxLength={100}
          onChange={(e) => set('price', e.target.value)} placeholder="From 8,000 ֏" /></Label>
        <Label name="Sort order"><input className={field} type="number" min={0} max={100000} required
          value={draft.sortOrder} onChange={(e) => set('sortOrder', Number(e.target.value))} /></Label>
      </div>
      <div className="grid items-end gap-3 md:grid-cols-2">
        <Label name="Product image URL"><input className={field} value={draft.image} maxLength={1000} onChange={(e) => set('image', e.target.value)} /></Label>
        <AssetSelect onSelect={(url) => set('image', url)} />
      </div>
      <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={draft.published} onChange={(e) => set('published', e.target.checked)} /> Publish on the website</label>
      <div className="space-y-4 rounded-xl border border-slate-200 p-4">
        <div className="flex flex-wrap gap-2" aria-label="Product language">
          {languages.map((lang) => <button key={lang} type="button" aria-pressed={locale === lang} className={locale === lang ? primary : secondary}
            onClick={() => setLocale(lang)}>{lang.toUpperCase()} {draft.translations[lang].name ? '✓' : ''}</button>)}
        </div>
        <Label name="Product name"><input className={field} maxLength={120} value={text.name} onChange={(e) => setText({ name: e.target.value })} /></Label>
        <Label name="Tagline"><input className={field} maxLength={240} value={text.heroTagline} onChange={(e) => setText({ heroTagline: e.target.value })} /></Label>
        <Label name="Description"><textarea className={field} rows={3} maxLength={4000} value={text.description} onChange={(e) => setText({ description: e.target.value })} /></Label>
        <Label name="WhatsApp booking message"><input className={field} maxLength={600} value={text.waMsg} onChange={(e) => setText({ waMsg: e.target.value })} /></Label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Label name="Repair types (one per line)"><textarea className={field} rows={4} value={text.repairTypes.join('\n')} onChange={(e) => setText({ repairTypes: split(e.target.value) })} /></Label>
          <Label name="Brands (one per line)"><textarea className={field} rows={4} value={text.brands.join('\n')} onChange={(e) => setText({ brands: split(e.target.value) })} /></Label>
        </div>
        <details className="rounded-lg border border-slate-200 p-3">
          <summary className="cursor-pointer text-sm font-semibold">Common problems ({text.problems.length})</summary>
          <div className="mt-3 space-y-3">
            {text.problems.map((item, index) => <div key={index} className="grid items-end gap-2 sm:grid-cols-[1fr_2fr_auto]">
              <Label name={'Problem ' + (index + 1)}><input className={field} required maxLength={160} value={item.title}
                onChange={(e) => setText({ problems: text.problems.map((entry, i) => i === index ? { ...entry, title: e.target.value } : entry) })} /></Label>
              <Label name={'Description ' + (index + 1)}><input className={field} maxLength={800} value={item.desc}
                onChange={(e) => setText({ problems: text.problems.map((entry, i) => i === index ? { ...entry, desc: e.target.value } : entry) })} /></Label>
              <button type="button" className={secondary} aria-label={'Remove problem ' + (index + 1)}
                onClick={() => setText({ problems: text.problems.filter((_, i) => i !== index) })}><Trash2 size={16} /></button>
            </div>)}
            <button type="button" className={secondary} disabled={text.problems.length >= 40}
              onClick={() => setText({ problems: [...text.problems, { title: '', desc: '' }] })}><Plus size={16} /> Add problem</button>
          </div>
        </details>
      </div>
    </fieldset>
    <Notice error={action.error} done={action.done} />
    <div className="flex flex-wrap gap-3">
      <button className={primary} disabled={action.busy}>Save product</button>
      {product && <button type="button" className={secondary + ' text-red-700'} disabled={action.busy}
        onClick={() => setDeleteOpen(!deleteOpen)}><Trash2 size={16} /> Delete product</button>}
    </div>
    {deleteOpen && product && <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4">
      <p className="text-sm">Permanently delete this product, its public page, and its SEO overrides?</p>
      <button type="button" className={secondary + ' text-red-700'} disabled={action.busy}
        onClick={() => void action.run(async () => { await api(path, { method: 'DELETE' }); onDelete(product.id); })}>Confirm delete</button>
    </div>}
  </form>;
}
