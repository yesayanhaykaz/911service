'use client';

import { useState, type FormEvent } from 'react';
import { ArrowUpRight, Plus, Trash2 } from 'lucide-react';
import type { Lang } from '@/locales';
import { languages, localPath, type Settings, type SiteData } from '@/lib/site';
import { api, field, formData, humanize, Label, Loading, Notice, panel, primary, secondary, useAction, useData } from './shared';

const localeLabels: Record<Lang, string> = { hy: 'Armenian', ru: 'Russian', en: 'English' };

export function LanguageSelect({ value, onChange }: { value: Lang; onChange: (locale: Lang) => void }) {
  return <Label name="Language"><select className={field} value={value} onChange={(event) => onChange(event.target.value as Lang)}>
    {languages.map((lang) => <option key={lang} value={lang}>{localeLabels[lang]}</option>)}
  </select></Label>;
}

export function Content() {
  const [locale, setLocale] = useState<Lang>('hy');
  const [section, setSection] = useState('hero');
  const { data, error, reload, update } = useData<SiteData>('public/site/' + locale);
  const sections = Object.entries(data?.content || {}).filter(([key]) => !['lang', 'services_list'].includes(key));
  return <div className="space-y-5">
    <div className="flex flex-wrap items-end gap-4">
      <LanguageSelect value={locale} onChange={setLocale} />
      <Label name="Content section">
        <select className={field} disabled={!data} value={section} onChange={(e) => setSection(e.target.value)}>
          {sections.map(([key]) => <option key={key} value={key}>{key === 'servicePages' ? 'Shared repair page labels' : humanize(key)}</option>)}
        </select>
      </Label>
      <a href={localPath('/', locale)} target="_blank" rel="noreferrer" className={secondary}>Preview website <ArrowUpRight size={15} /></a>
    </div>
    {data ? <ContentEditor key={locale + section} locale={locale} section={section}
      value={(section === 'servicePages' ? data.content.servicePages.shared : sections.find(([key]) => key === section)?.[1]) as ContentValue}
      payload={(draft) => section === 'servicePages' ? { ...data.content.servicePages, shared: draft } : draft}
      onSave={(value) => update((site) => ({ ...site, content: { ...site.content, [section]: section === 'servicePages' ? { ...site.content.servicePages, shared: value } : value } }))} /> : <Loading error={error} retry={reload} />}
  </div>;
}

type ContentValue = string | number | boolean | ContentValue[] | { [key: string]: ContentValue };

function ContentEditor({ locale, section, value, payload, onSave }: { locale: Lang; section: string; value: ContentValue; payload: (draft: ContentValue) => unknown; onSave: (value: ContentValue) => void }) {
  const action = useAction();
  const [draft, setDraft] = useState(value);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      await api('admin/content/' + locale + '/' + section, { method: 'PUT', data: payload(draft) });
      onSave(draft);
    }, 'Content published');
  }
  return <form className={panel + ' max-w-4xl space-y-4'} onSubmit={submit}>
    <h2 className="text-lg font-semibold">{humanize(section)}</h2>
    <fieldset disabled={action.busy}>
      <ContentFields value={draft} path={section} name={humanize(section)} depth={0} onChange={setDraft} />
    </fieldset>
    <Notice error={action.error} done={action.done} />
    <button className={primary} disabled={action.busy}>Publish content</button>
  </form>;
}

type FieldProps = { value: ContentValue; path: string; name: string; depth: number; onChange: (value: ContentValue) => void };

function ContentFields({ value, path, name, depth, onChange }: FieldProps) {
  if (typeof value === 'string') {
    const device = path.startsWith('contact/devices/');
    const props = {
      value, className: field, maxLength: device ? 120 : 4000, required: device,
      readOnly: path.endsWith('/slug'),
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(event.target.value),
    };
    return <Label name={name}>{/desc|subtitle|footNote|text|answer|body/i.test(path) ?
      <textarea {...props} rows={3} /> : <input {...props} />}</Label>;
  }
  if (typeof value !== 'object' || value === null) return <p className="text-sm">{name} · {String(value)}</p>;
  const list = Array.isArray(value) ? value : null;
  const deviceOptions = path === 'contact/devices';
  const addRows = Boolean(list) && (deviceOptions || /^pricing\/categories\/\d+\/items$/.test(path));
  const fields = <>
    {Object.entries(value).map(([key, child]) => <div key={key} className="space-y-2">
      <ContentFields path={path + '/' + key} value={child} depth={depth + 1}
        name={list ? (typeof child === 'string' ? name + ' ' + (Number(key) + 1) : 'Item ' + (Number(key) + 1)) : humanize(key)}
        onChange={(edited) => onChange(list ? list.map((item, index) => index === Number(key) ? edited : item) : { ...value, [key]: edited })} />
      {list && addRows && <button type="button" disabled={list.length === 1} className={secondary}
        onClick={() => onChange(list.filter((_, index) => index !== Number(key)))}><Trash2 size={15} /> Remove {deviceOptions ? 'option' : 'row'} {Number(key) + 1}</button>}
    </div>)}
    {list && addRows && <button type="button" disabled={list.length >= 50} className={secondary}
      onClick={() => onChange([...list, deviceOptions ? '' : { service: '', price: '', note: '' }])}>
      <Plus size={15} /> Add {deviceOptions ? 'device option' : 'price row'}
    </button>}
  </>;
  return depth === 0 ? <div className="space-y-4">{fields}</div> :
    <details className="rounded-xl border border-slate-200">
      <summary className="cursor-pointer p-3 text-sm font-semibold">{name}</summary>
      <div className="space-y-4 border-t border-slate-200 p-4">{fields}</div>
    </details>;
}

export function SiteSettings() {
  const { data, error, reload } = useData<SiteData>('public/site/hy');
  return data ? <SettingsForm settings={data.settings} /> : <Loading error={error} retry={reload} />;
}

function SettingsForm({ settings }: { settings: Settings }) {
  const action = useAction();
  function submit(event: FormEvent<HTMLFormElement>) {
    const data = formData(event);
    const keys = ['businessName', 'city', 'phone', 'phoneLabel', 'whatsapp', 'mapURL', 'analyticsID'];
    void action.run(async () => {
      await api('admin/settings', { method: 'PUT', data: {
        ...Object.fromEntries(keys.map((key) => [key, data.get(key)])),
        bookingEnabled: data.has('bookingEnabled'),
      } });
    });
  }

  return <form className={panel + ' max-w-4xl space-y-5'} onSubmit={submit}>
    <div className="grid gap-4 sm:grid-cols-2">
      <Label name="Business name"><input name="businessName" className={field} defaultValue={settings.businessName} maxLength={100} required /></Label>
      <Label name="City"><input name="city" className={field} defaultValue={settings.city} maxLength={100} required /></Label>
      <Label name="Phone for calls (international)"><input name="phone" type="tel" className={field} defaultValue={settings.phone} maxLength={16} required /></Label>
      <Label name="Display phone"><input name="phoneLabel" className={field} defaultValue={settings.phoneLabel} maxLength={48} required /></Label>
      <Label name="WhatsApp number (digits only)"><input name="whatsapp" className={field} inputMode="numeric" defaultValue={settings.whatsapp} maxLength={15} required /></Label>
      <Label name="Yandex Metrika ID"><input name="analyticsID" className={field} inputMode="numeric" defaultValue={settings.analyticsID} maxLength={12} /></Label>
    </div>
    <Label name="Google Maps embed URL"><input name="mapURL" type="url" className={field} defaultValue={settings.mapURL} maxLength={2000} /></Label>
    <div className="flex flex-wrap gap-5">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="bookingEnabled" defaultChecked={settings.bookingEnabled} className="h-4 w-4 accent-blue-700" /> Accept online repair requests</label>
    </div>
    <Notice error={action.error} done={action.done} />
    <button className={primary} disabled={action.busy}>Save settings</button>
  </form>;
}
