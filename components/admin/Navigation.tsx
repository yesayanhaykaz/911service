'use client';

import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { Lang, Locale } from '@/locales';
import type { Product, SiteData } from '@/lib/site';
import { LanguageSelect } from './Publishing';
import { api, field, Label, Loading, Notice, panel, primary, secondary, useAction, useData } from './shared';

type Nav = Locale['navigation'];
type Link = { label: string; href: string };

/** Header and footer menus for each language, as Hamematir's SEO specialists set them. */
export function NavigationEditor() {
  const [locale, setLocale] = useState<Lang>('hy');
  const site = useData<SiteData>('public/site/' + locale);
  const products = useData<Product[]>('public/catalog');
  if (!site.data || !products.data) return <Loading error={site.error || products.error} retry={() => { site.reload(); products.reload(); }} />;
  return <div className="space-y-4">
    <div className={panel + ' flex flex-wrap items-end justify-between gap-4'}>
      <div>
        <h2 className="text-xl font-semibold">Navigation menus</h2>
        <p className="text-sm text-slate-600">Names and links of the header menu, the request button, service names in menus and the footer columns.</p>
      </div>
      <LanguageSelect value={locale} onChange={setLocale} />
    </div>
    <NavigationForm key={locale} locale={locale} initial={site.data.content.navigation}
      services={products.data.map(({ slug, translations }) => ({ slug, name: translations[locale].name }))} onSaved={site.reload} />
  </div>;
}

function NavigationForm({ locale, initial, services, onSaved }: { locale: Lang; initial: Nav; services: { slug: string; name: string }[]; onSaved: () => void }) {
  const action = useAction();
  const [nav, setNav] = useState<Nav>(() => structuredClone(initial));
  const set = (change: (draft: Nav) => void) => setNav((current) => { const next = structuredClone(current); change(next); return next; });
  const label = (slug: string) => nav.serviceLabels.find((item) => item.slug === slug)?.label || '';
  const setLabel = (slug: string, value: string) => set((draft) => {
    draft.serviceLabels = draft.serviceLabels.filter((item) => item.slug !== slug);
    if (value.trim()) draft.serviceLabels.push({ slug, label: value });
  });
  const save = (event: FormEvent) => {
    event.preventDefault();
    action.run(async () => {
      await api('admin/navigation/' + locale, { method: 'PUT', data: nav });
      onSaved();
    }, 'Menus saved. The website shows them now.');
  };
  return <form onSubmit={save} className="space-y-4">
    <section className={panel + ' space-y-4'}>
      <div>
        <h3 className="font-semibold">Header menu</h3>
        <p className="text-sm text-slate-600">Up to 8 items, in this order. Use the link <code>services</code> for the item that opens the list of services.</p>
      </div>
      <LinkList links={nav.menu} max={8} services onChange={(menu) => set((draft) => { draft.menu = menu; })} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Label name="Home link name (phone menu and breadcrumbs)"><input className={field} value={nav.home} maxLength={80} required
          onChange={(e) => set((draft) => { draft.home = e.target.value; })} /></Label>
        <Label name="Request button name"><input className={field} value={nav.request.label} maxLength={80} required
          onChange={(e) => set((draft) => { draft.request.label = e.target.value; })} /></Label>
        <Label name="Request button link"><input className={field} value={nav.request.href} maxLength={500} required
          onChange={(e) => set((draft) => { draft.request.href = e.target.value; })} /></Label>
      </div>
    </section>
    <section className={panel + ' space-y-4'}>
      <div>
        <h3 className="font-semibold">Service names in menus</h3>
        <p className="text-sm text-slate-600">A shorter name for the header and footer menus. Leave empty to show the page name.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {services.map(({ slug, name }) => <Label key={slug} name={'/' + slug}>
          <input className={field} value={label(slug)} maxLength={80} placeholder={name} onChange={(e) => setLabel(slug, e.target.value)} />
        </Label>)}
      </div>
    </section>
    <section className={panel + ' space-y-4'}>
      <h3 className="font-semibold">Footer</h3>
      <div className="grid gap-3 sm:grid-cols-3">
        {(['servicesTitle', 'companyTitle', 'contactTitle'] as const).map((key) => <Label key={key}
          name={{ servicesTitle: 'Services column title', companyTitle: 'Links column title', contactTitle: 'Contact column title' }[key]}>
          <input className={field} value={nav.footer[key]} maxLength={80} required onChange={(e) => set((draft) => { draft.footer[key] = e.target.value; })} />
        </Label>)}
      </div>
      <p className="text-sm text-slate-600">Links column, up to 12 items.</p>
      <LinkList links={nav.footer.links} max={12} onChange={(links) => set((draft) => { draft.footer.links = links; })} />
    </section>
    <div className="flex flex-wrap items-center gap-3">
      <button className={primary} disabled={action.busy}>Save menus</button>
      <Notice error={action.error} done={action.done} />
    </div>
  </form>;
}

function LinkList({ links, max, services, onChange }: { links: Link[]; max: number; services?: boolean; onChange: (links: Link[]) => void }) {
  const edit = (index: number, change: Partial<Link>) => onChange(links.map((link, i) => i === index ? { ...link, ...change } : link));
  const move = (index: number, by: number) => {
    const next = [...links];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange(next);
  };
  return <div className="space-y-2">
    {links.map((link, index) => <div key={index} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
      <Label name={'Name ' + (index + 1)}><input className={field} value={link.label} maxLength={80} required onChange={(e) => edit(index, { label: e.target.value })} /></Label>
      <Label name="Link"><input className={field} value={link.href} maxLength={500} required placeholder={services ? '/about, https://… or services' : '/about or https://…'}
        onChange={(e) => edit(index, { href: e.target.value.trim() })} /></Label>
      <div className="flex gap-1">
        <button type="button" className={secondary} aria-label="Move up" disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={15} /></button>
        <button type="button" className={secondary} aria-label="Move down" disabled={index === links.length - 1} onClick={() => move(index, 1)}><ArrowDown size={15} /></button>
        <button type="button" className={secondary} aria-label="Remove" disabled={services && links.length === 1} onClick={() => onChange(links.filter((_, i) => i !== index))}><Trash2 size={15} /></button>
      </div>
    </div>)}
    {links.length < max && <button type="button" className={secondary} onClick={() => onChange([...links, { label: '', href: '/' }])}><Plus size={15} /> Add link</button>}
  </div>;
}
