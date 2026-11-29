'use client';

import { useState } from 'react';
import { api, displayDate, field, formData, Label, Loading, Notice, panel, primary, secondary, useAction, useData } from './shared';

const statuses = {
  new: 'New', confirmed: 'Confirmed', in_repair: 'In repair', completed: 'Completed', cancelled: 'Cancelled',
};
type Status = keyof typeof statuses;
type Booking = {
  id: number; name: string; phone: string; device: string; problem: string; locale: string;
  status: Status; notes: string; created_at: string; version: string;
};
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
            <tr>{['Request', 'Device', 'Status', 'Received'].map((label) =>
              <th key={label} scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">{label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.map((row) => <tr key={row.id} className={active?.id === row.id ? 'bg-blue-50' : 'hover:bg-slate-50'}>
              <td className="px-4 py-3"><button type="button" className="text-left font-semibold text-blue-800 hover:underline"
                onClick={() => setSelected(row.id)}>#{row.id} · {row.name}</button>
                <div className="mt-1 text-xs text-slate-600">{row.locale.toUpperCase()}</div>
              </td>
              <td className="px-4 py-3">{row.device || '—'}</td>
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
        <h2 className="text-lg font-bold">#{booking.id} · {booking.name}</h2>
        <a className="text-sm font-medium text-blue-800 hover:underline" href={'tel:' + booking.phone.replace(/[^+0-9]/g, '')}>{booking.phone}</a>
      </div>
      <button type="button" className={secondary} onClick={onClose}>Close request</button>
    </div>
    <div>
      <p className="text-sm font-semibold">{booking.device}</p>
      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{booking.problem || 'No problem description provided.'}</p>
    </div>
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
