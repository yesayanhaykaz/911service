'use client';

import { useState } from 'react';
import { api, displayDate, field, formData, Label, Loading, Notice, panel, primary, secondary, useAction, useData } from './shared';

const statuses = {
  new: 'New', confirmed: 'Confirmed', in_repair: 'In repair', completed: 'Completed', cancelled: 'Cancelled',
};
type Status = keyof typeof statuses;
type Booking = {
  id: number; name: string; phone: string; device: string; fault: string; address: string; problem: string; locale: string;
  status: Status; notes: string; created_at: string; version: string; photos: number[];
  visit?: { id: string; channel: string; referrer: string; source: string; campaign: string; landing: string; pageviews: number; engaged_ms: number; device: string; visits: number } | null;
};
const channelNames: Record<string, string> = {
  direct: 'Direct', organic: 'Organic search', paid_search: 'Paid search', social: 'Social', paid_social: 'Paid social', referral: 'Referral',
  email: 'Email', ai: 'AI assistant', maps: 'Maps', sms: 'SMS', qr: 'QR code', campaign: 'Campaign',
};
function visitSource(v: NonNullable<Booking['visit']>) {
  return (channelNames[v.channel] || v.channel) + (v.referrer ? ' · ' + v.referrer : v.source ? ' · ' + v.source : '') + (v.campaign ? ' · ' + v.campaign : '');
}
const style: Record<Status, string> = {
  new: 'bg-blue-100 text-blue-900', confirmed: 'bg-violet-100 text-violet-900',
  in_repair: 'bg-amber-100 text-amber-900', completed: 'bg-emerald-100 text-emerald-900',
  cancelled: 'bg-slate-100 text-slate-700',
};

export function Bookings() {
  const [filter, setFilter] = useState('');
  const [cursors, setCursors] = useState<number[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const params = new URLSearchParams();
  if (filter) params.set('status', filter);
  if (cursors.length) params.set('before', String(cursors.at(-1)));
  const { data, error, reload } = useData<Booking[]>('admin/bookings?' + params);
  const active = data?.find(({ id }) => id === selected);

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <Label name="Filter by status">
        <select className={field} value={filter} onChange={(event) => {
          setFilter(event.target.value); setCursors([]); setSelected(null);
        }}>
          <option value="">All requests</option>
          {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </Label>
      <button className={secondary} onClick={reload}>Refresh</button>
    </div>
    {!data ? <Loading error={error} retry={reload} /> : <>
      {active && <BookingDetail key={active.id + active.version} booking={active} onSave={reload} onClose={() => setSelected(null)} />}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-700">
            <tr>{['Request', 'Device and problem', 'Status', 'Received'].map((label) =>
              <th key={label} scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">{label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.map((row) => <tr key={row.id} className={active?.id === row.id ? 'bg-blue-50' : 'hover:bg-slate-50'}>
              <td className="px-4 py-3"><button type="button" className="text-left font-semibold text-blue-800 hover:underline"
                onClick={() => setSelected(row.id)}>#{row.id} · {row.name || row.phone}</button>
                <div className="mt-1 text-xs text-slate-600">{row.visit && <span title="Where this customer came from">{visitSource(row.visit)} · </span>}{row.locale.toUpperCase()}{row.photos?.length ? ' · ' + row.photos.length + ' photo' + (row.photos.length > 1 ? 's' : '') : ''}</div>
              </td>
              <td className="px-4 py-3">{row.device || '—'}{row.fault && <div className="mt-1 text-xs text-slate-600">{row.fault}</div>}</td>
              <td className="whitespace-nowrap px-4 py-3"><span className={'rounded-full px-2.5 py-1 text-xs font-medium ' + style[row.status]}>{statuses[row.status]}</span></td>
              <td className="whitespace-nowrap px-4 py-3 text-slate-600">{displayDate(row.created_at)}</td>
            </tr>)}
            {!data.length && <tr><td colSpan={4} className="p-6 text-center text-slate-600">No repair requests match this view.</td></tr>}
          </tbody>
        </table>
      </div>
      {!!(cursors.length || data.length === 50) && <div className="flex gap-3">
        <button className={secondary} disabled={!cursors.length} onClick={() => { setCursors(cursors.slice(0, -1)); setSelected(null); }}>Previous</button>
        <button className={secondary} disabled={data.length < 50} onClick={() => { setCursors([...cursors, data.at(-1)!.id]); setSelected(null); }}>Next</button>
      </div>}
    </>}
  </div>;
}

function BookingDetail({ booking, onSave, onClose }: { booking: Booking; onSave: () => void; onClose: () => void }) {
  const action = useAction();
  return <form className={panel + ' space-y-4'} onSubmit={(event) => {
    const data = formData(event);
    void action.run(async () => {
      await api('admin/bookings/' + booking.id, { method: 'PATCH', data: { ...Object.fromEntries(data), version: booking.version } });
      onSave();
    });
  }}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-lg font-bold">#{booking.id}{booking.name && ' · ' + booking.name}</h2>
        <a className="text-sm font-medium text-blue-800 hover:underline" href={'tel:' + booking.phone.replace(/[^+0-9]/g, '')}>{booking.phone}</a>
      </div>
      <button type="button" className={secondary} onClick={onClose}>Close request</button>
    </div>
    <dl className="grid gap-3 text-sm sm:grid-cols-3">
      <div><dt className="text-slate-500">Device</dt><dd className="font-semibold">{booking.device}</dd></div>
      <div><dt className="text-slate-500">Problem type</dt><dd className="font-semibold">{booking.fault || '—'}</dd></div>
      <div><dt className="text-slate-500">Address</dt><dd className="font-semibold">{booking.address || '—'}</dd></div>
    </dl>
    {booking.visit && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
      <span className="font-semibold">Came from {visitSource(booking.visit)}</span> · landed on {booking.visit.landing || '/'} · {booking.visit.pageviews} pages ·{' '}
      {Math.round(booking.visit.engaged_ms / 1000)}s active · {booking.visit.device}{booking.visit.visits > 1 ? ' · visit #' + booking.visit.visits : ''}
      {' '}<a className="font-medium text-blue-700 hover:underline" href={'/admin/analytics/visitors/' + booking.visit.id}>See the full visit</a>
    </p>}
    <p className="whitespace-pre-wrap text-sm text-slate-600">{booking.problem || 'No problem description provided.'}</p>
    {!!booking.photos?.length && <div className="flex flex-wrap gap-3">
      {booking.photos.map((photo) => {
        const src = '/api/admin/bookings/' + booking.id + '/photos/' + photo;
        return <a key={photo} href={src} target="_blank" rel="noreferrer" className="block h-28 w-28 overflow-hidden rounded-xl border border-slate-200">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={'Photo ' + photo + ' of request ' + booking.id} className="h-full w-full object-cover" />
        </a>;
      })}
    </div>}
    <Label name="Status">
      <select name="status" defaultValue={booking.status} className={field}>
        {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </Label>
    <Label name="Internal notes"><textarea name="notes" className={field} rows={3} maxLength={2000} defaultValue={booking.notes} /></Label>
    <Notice error={action.error} done={action.done} />
    <button disabled={action.busy} className={primary}>Save request</button>
  </form>;
}
