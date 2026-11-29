'use client';

import { useState } from 'react';
import { api, displayDate, field, formData, humanize, Label, Loading, Notice, panel, primary, roles, secondary, useAction, useData, type Staff } from './shared';

function RoleSelect({ role = 'operator' }: { role?: Staff['role'] }) {
  return <Label name="Role"><select name="role" className={field} defaultValue={role}>
    {Object.entries(roles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
  </select></Label>;
}

export function StaffAccounts({ user }: { user: Staff }) {
  const { data, error, reload } = useData<Staff[]>('admin/users');
  const [selected, setSelected] = useState<number | null>(null);
  const action = useAction();
  const active = data?.find(({ id }) => id === selected);
  return <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
    <div className="space-y-5">
      {!data ? <Loading error={error} retry={reload} /> : <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50"><tr>{['Email', 'Role', 'Status'].map((label) =>
            <th scope="col" key={label} className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {data.map((staff) => <tr key={staff.id}>
              <td className="px-4 py-3">{staff.id === user.id ? <span>{staff.email} (you)</span> :
                <button className="font-semibold text-blue-800 hover:underline" onClick={() => setSelected(staff.id)}>{staff.email}</button>}</td>
              <td className="px-4 py-3">{roles[staff.role]}</td>
              <td className="px-4 py-3">{staff.active ? 'Active' : 'Disabled'}</td>
            </tr>)}
          </tbody>
        </table>
      </div>}
      {active && <EditStaff key={active.id} staff={active} onSave={reload} onClose={() => setSelected(null)} />}
    </div>
    <form className={panel + ' space-y-4'} onSubmit={(event) => {
      const form = event.currentTarget;
      const data = formData(event);
      void action.run(async () => {
        await api('admin/users', { method: 'POST', data: Object.fromEntries(data) });
        form.reset();
        reload();
      }, 'Staff account created');
    }}>
      <h2 className="text-lg font-semibold">Add staff member</h2>
      <Label name="Email address"><input name="email" type="email" autoComplete="off" maxLength={254} className={field} required /></Label>
      <RoleSelect />
      <Label name="Initial password"><input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} className={field} required /></Label>
      <Notice error={action.error} done={action.done} />
      <button className={primary} disabled={action.busy}>Create account</button>
    </form>
  </div>;
}

function EditStaff({ staff, onSave, onClose }: { staff: Staff; onSave: () => void; onClose: () => void }) {
  const action = useAction();
  return <form className={panel + ' space-y-4'} onSubmit={(event) => {
    const data = formData(event);
    void action.run(async () => {
      await api('admin/users/' + staff.id, { method: 'PATCH', data: {
        role: data.get('role'), active: data.has('active'), password: data.get('password'),
      } });
      onSave();
    });
  }}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">{staff.email}</h2>
      <button type="button" onClick={onClose} className={secondary}>Close</button>
    </div>
    <RoleSelect role={staff.role} />
    <label className="flex items-center gap-2 text-sm"><input name="active" type="checkbox" className="accent-blue-700" defaultChecked={staff.active} /> Account active</label>
    <Label name="Reset password (optional)"><input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} className={field} /></Label>
    <p className="text-sm text-slate-600">Saving account changes signs this staff member out.</p>
    <Notice error={action.error} done={action.done} />
    <button className={primary} disabled={action.busy}>Save account</button>
  </form>;
}

export function Audit() {
  const { data, error, reload } = useData<{ id: number; email: string; action: string; target: string; created_at: string }[]>('admin/audit');
  if (!data) return <Loading error={error} retry={reload} />;
  return <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
    <table className="w-full text-left text-sm">
      <caption className="px-4 py-3 text-left text-sm text-slate-600">Latest 100 staff actions</caption>
      <thead className="bg-slate-50"><tr>{['Action', 'Staff member', 'Record', 'Date'].map((label) =>
        <th scope="col" key={label} className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead>
      <tbody className="divide-y divide-slate-100">{data.map((entry) => <tr key={entry.id}>
        <td className="whitespace-nowrap px-4 py-3">{humanize(entry.action)}</td>
        <td className="px-4 py-3">{entry.email}</td>
        <td className="px-4 py-3">{entry.target}</td>
        <td className="whitespace-nowrap px-4 py-3">{displayDate(entry.created_at)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}
