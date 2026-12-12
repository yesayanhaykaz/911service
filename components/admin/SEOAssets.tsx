'use client';

import { useState } from 'react';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import { api, field, formData, Label, Loading, Notice, panel, primary, secondary, useAction, useData } from './shared';

type Asset = { id: number; name: string; alt: string; url: string; contentType: string; size: number; width: number; height: number };

export function AssetSelect({ onSelect }: { onSelect: (url: string) => void }) {
  const [open, setOpen] = useState(false);
  return open ? <AssetOptions onSelect={(url) => { onSelect(url); setOpen(false); }} /> :
    <button type="button" className={secondary} onClick={() => setOpen(true)}><ImagePlus size={16} /> Choose library image</button>;
}

function AssetOptions({ onSelect }: { onSelect: (url: string) => void }) {
  const { data, error } = useData<Asset[]>('admin/seo/media');
  return <>
    <Notice error={error} />
    <Label name="Library image"><select className={field} value="" disabled={!data?.length} onChange={(e) => onSelect(e.target.value)}>
      <option value="">{data ? data.length ? 'Choose an image' : 'Library is empty' : 'Loading images…'}</option>
      {data?.map((item) => <option key={item.id} value={item.url}>{item.name}</option>)}
    </select></Label>
  </>;
}

export function MediaLibrary() {
  const { data, error, reload, update } = useData<Asset[]>('admin/seo/media');
  const add = useAction();
  return <div className="space-y-5">
    <form className={panel + ' space-y-4'} onSubmit={(event) => {
      const form = event.currentTarget;
      const fields = formData(event);
      const file = fields.get('image');
      void add.run(async () => {
        if (!(file instanceof File) || !file.size || file.size > 3 * 1024 * 1024) throw new Error('Choose an image up to 3 MB.');
        const created = await api<Asset>('admin/seo/media', { method: 'POST', file, alt: String(fields.get('alt') || '') });
        update((items) => [created, ...items]);
        form.reset();
      }, 'Image uploaded');
    }}>
      <h2 className="text-lg font-semibold">Image library</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Label name="Image file (up to 3 MB)"><input className={field} type="file" name="image" accept="image/png,image/jpeg,image/gif,image/webp" required /></Label>
        <Label name="Alt text"><input className={field} name="alt" maxLength={240} /></Label>
      </div>
      <button className={primary} disabled={add.busy}><ImagePlus size={16} /> Upload image</button>
      <Notice error={add.error} done={add.done} />
    </form>
    {!data ? <Loading error={error} retry={reload} /> :
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {data.map((asset) => <AssetCard key={asset.id} asset={asset}
          onUpdate={(next) => update((items) => items.map((item) => item.id === next.id ? next : item))}
          onDelete={() => update((items) => items.filter((item) => item.id !== asset.id))} />)}
        {!data.length && <p className="text-sm text-slate-600">The image library is empty.</p>}
      </div>}
  </div>;
}

function AssetCard({ asset, onUpdate, onDelete }: { asset: Asset; onUpdate: (item: Asset) => void; onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const action = useAction();
  const path = 'admin/seo/media/' + asset.id;
  return <form className={panel + ' min-w-0 space-y-3'} onSubmit={(event) => {
    const fields = formData(event);
    void action.run(async () => {
      const labels = { name: String(fields.get('name') || '').trim(), alt: String(fields.get('alt') || '').trim() };
      await api(path, { method: 'PUT', data: labels });
      onUpdate({ ...asset, ...labels });
    });
  }}>
    <img src={asset.url} alt={asset.alt || ''} className="h-36 w-full rounded-lg bg-slate-100 object-contain" loading="lazy" />
    <p className="text-xs text-slate-600">{asset.width} × {asset.height} · {Math.ceil(asset.size / 1024)} KB</p>
    <Label name="Image name"><input name="name" className={field} required maxLength={180} defaultValue={asset.name} /></Label>
    <Label name="Alt text"><input name="alt" className={field} maxLength={240} defaultValue={asset.alt} /></Label>
    <Label name="Image URL"><input className={field} readOnly value={asset.url} onFocus={(event) => event.target.select()} /></Label>
    <Notice error={action.error} done={action.done} />
    <div className="flex flex-wrap gap-2">
      <button className={primary} disabled={action.busy}>Save image</button>
      <button type="button" className={secondary} disabled={action.busy} onClick={() => setConfirm(!confirm)}><Trash2 size={16} /> Delete</button>
    </div>
    {confirm && <button type="button" className={secondary + ' text-red-700'} disabled={action.busy}
      onClick={() => void action.run(async () => { await api(path, { method: 'DELETE' }); onDelete(); })}>Confirm image deletion</button>}
  </form>;
}

type Redirect = { id: number; fromPath: string; toPath: string; statusCode: number; enabled: boolean; hits: number };

export function Redirects() {
  const { data, error, reload, update } = useData<Redirect[]>('admin/seo/redirects');
  const [open, setOpen] = useState<number | 'new' | null>(null);
  const [search, setSearch] = useState('');
  if (!data) return <Loading error={error} retry={reload} />;
  const selected = data.find(({ id }) => id === open);
  const query = search.trim().toLowerCase();
  const shown = query ? data.filter(({ fromPath, toPath }) => (fromPath + ' ' + toPath).toLowerCase().includes(query)) : data;
  return <div className="space-y-4">
    <div className="flex items-center justify-between gap-3">
      <p className="text-sm text-slate-600">Send visitors from an old URL to its new location. {data.length} redirect{data.length === 1 ? '' : 's'},
        {' '}{data.reduce((sum, { hits }) => sum + hits, 0)} hits in total.</p>
      <button className={primary} onClick={() => setOpen('new')}><Plus size={16} /> Add redirect</button>
    </div>
    {(open === 'new' || selected) && <RedirectForm key={open} selected={selected} onClose={() => setOpen(null)}
      onSave={(next) => { update((items) => [next, ...items.filter((item) => item.id !== next.id)]); setOpen(null); }}
      onDelete={(id) => { update((items) => items.filter((item) => item.id !== id)); setOpen(null); }} />}
    {data.length > 0 && <Label name="Search redirects"><input type="search" className={field + ' max-w-md'} value={search}
      placeholder="/old-path" onChange={(e) => setSearch(e.target.value)} /></Label>}
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50"><tr>{['From', 'To', 'Code', 'Status', 'Hits', 'Actions'].map((name) =>
          <th scope="col" key={name} className="px-4 py-3">{name}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">
          {shown.map((row) => <tr key={row.id}>
            <td className="px-4 py-3 font-mono">{row.fromPath}</td><td className="px-4 py-3 font-mono">{row.toPath}</td>
            <td className="px-4 py-3">{row.statusCode}</td><td className="px-4 py-3">{row.enabled ? 'Enabled' : 'Disabled'}</td>
            <td className="px-4 py-3">{row.hits}</td><td className="px-4 py-3"><button className={secondary} onClick={() => setOpen(row.id)}>Edit</button></td>
          </tr>)}
          {!shown.length && <tr><td className="p-5 text-slate-600" colSpan={6}>{data.length ? 'No redirects match the search.' : 'No redirects configured.'}</td></tr>}
        </tbody>
      </table>
    </div>
  </div>;
}

function RedirectForm({ selected, onSave, onClose, onDelete }: {
  selected?: Redirect; onSave: (item: Redirect) => void; onClose: () => void; onDelete: (id: number) => void;
}) {
  const action = useAction();
  const [confirm, setConfirm] = useState(false);
  const path = selected ? 'admin/seo/redirects/' + selected.id : 'admin/seo/redirects';
  return <form className={panel + ' max-w-3xl space-y-4'} onSubmit={(event) => {
    const input = formData(event);
    void action.run(async () => {
      const data = { fromPath: input.get('fromPath'), toPath: input.get('toPath'), statusCode: Number(input.get('statusCode')), enabled: input.has('enabled') };
      onSave(await api<Redirect>(path, { method: selected ? 'PUT' : 'POST', data }));
    });
  }}>
    <h2 className="text-lg font-semibold">{selected ? 'Edit redirect' : 'Add redirect'}</h2>
    <div className="grid gap-4 sm:grid-cols-2">
      <Label name="Old path"><input name="fromPath" required className={field} placeholder="/old-service" defaultValue={selected?.fromPath} /></Label>
      <Label name="Destination path"><input name="toPath" required className={field} placeholder="/kofei-aparatneri-veranorogum" defaultValue={selected?.toPath} /></Label>
    </div>
    <Label name="Redirect type"><select name="statusCode" className={field} defaultValue={selected?.statusCode || 301}>
      <option value={301}>301 Permanent</option><option value={302}>302 Temporary</option>
      <option value={307}>307 Temporary</option><option value={308}>308 Permanent</option>
    </select></Label>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={selected?.enabled ?? true} /> Enable redirect</label>
    <Notice error={action.error} done={action.done} />
    <div className="flex flex-wrap gap-2">
      <button className={primary} disabled={action.busy}>Save redirect</button>
      <button type="button" className={secondary} onClick={onClose}>Close</button>
      {selected && <button type="button" className={secondary} disabled={action.busy} onClick={() => setConfirm(!confirm)}>Delete redirect</button>}
      {confirm && selected && <button type="button" className={secondary + ' text-red-700'} disabled={action.busy}
        onClick={() => void action.run(async () => { await api(path, { method: 'DELETE' }); onDelete(selected.id); })}>Confirm redirect deletion</button>}
    </div>
  </form>;
}
