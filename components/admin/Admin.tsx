'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, BarChart3, ClipboardList, FileText, Globe, KeyRound, LogOut, Newspaper, Package, Radar, ScanSearch, Search, Settings as SettingsIcon, Shield, Users } from 'lucide-react';
import { APIError, api, field, formData, Label, Loading, Notice, panel, primary, roles, secondary, useAction, type Staff } from './shared';
import { Bookings } from './Bookings';
import { Analytics } from './analytics/Analytics';
import { Content, SiteSettings } from './Publishing';
import { Posts } from './Posts';
import { Products } from './Products';
import { SEOPageEditor, SEOWorkspace } from './SEO';
import { SEOSettings } from './SEOSettings';
import { StaffAccounts, Audit } from './Staff';

const sections = [
  { id: 'analytics', path: '/admin/analytics', group: 'Insights', label: 'Analytics', icon: BarChart3, access: ['admin', 'seo'] },
  { id: 'products', path: '/admin/products', group: 'Operations', label: 'Products', icon: Package, access: ['admin'] },
  { id: 'bookings', path: '/admin/bookings', group: 'Operations', label: 'Repair requests', icon: ClipboardList, access: ['admin', 'operator'] },
  { id: 'content', path: '/admin/content', group: 'Content', label: 'Site content', icon: FileText, access: ['admin', 'editor'] },
  { id: 'posts', path: '/admin/cms/posts', group: 'Content', label: 'Guides, blog & news', icon: Newspaper, access: ['admin', 'editor', 'seo'] },
  { id: 'seo', path: '/admin/cms/seo', group: 'SEO', label: 'SEO workspace', icon: Search, access: ['admin', 'editor', 'seo'] },
  { id: 'texts', path: '/admin/cms/page-texts', group: 'SEO', label: 'Page texts', icon: ScanSearch, access: ['admin', 'editor', 'seo'] },
  { id: 'seoSettings', path: '/admin/seo/settings', group: 'SEO', label: 'Search & tracking', icon: Radar, access: ['admin', 'seo'] },
  { id: 'settings', path: '/admin/settings', group: 'Administration', label: 'Business settings', icon: SettingsIcon, access: ['admin', 'editor'] },
  { id: 'staff', path: '/admin/users', group: 'Administration', label: 'Staff accounts', icon: Users, access: ['admin'] },
  { id: 'audit', path: '/admin/audit', group: 'Administration', label: 'Activity log', icon: Shield, access: ['admin'] },
  { id: 'account', path: '/admin/account', group: 'Administration', label: 'My account', icon: KeyRound, access: ['admin', 'editor', 'operator', 'seo'] },
] as const;

export default function Admin() {
  const [user, setUser] = useState<Staff | null>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    const expired = () => setUser(null);
    window.addEventListener('staff-session-expired', expired);
    api<Staff>('auth/me', undefined, abort.signal).then(setUser, (e: unknown) => {
      if (abort.signal.aborted) return;
      if (e instanceof APIError && e.status === 401) setUser(null);
      else setError(e instanceof Error ? e.message : 'Unable to reach the server');
    });
    return () => {
      abort.abort();
      window.removeEventListener('staff-session-expired', expired);
    };
  }, [retry]);
  if (user === undefined) return <main className="mx-auto mt-16 max-w-sm"><Loading error={error} retry={() => { setError(''); setRetry(retry + 1); }} /></main>;
  if (user === null) return <Login onLogin={setUser} />;
  return <Console user={user} onLogout={() => setUser(null)} />;
}

function Login({ onLogin }: { onLogin: (staff: Staff) => void }) {
  const action = useAction();
  function submit(event: FormEvent<HTMLFormElement>) {
    const data = formData(event);
    void action.run(async () => onLogin(await api('auth/login', { method: 'POST', data: Object.fromEntries(data) })));
  }
  return <main className="grid min-h-screen bg-slate-100 px-5 py-12 place-items-center">
    <div className="w-full max-w-md">
      <div className="mb-7 flex items-center gap-3 text-slate-950">
        <span className="rounded-xl bg-blue-700 px-3 py-2 text-xl font-black tracking-tight text-white">911</span>
        <span className="text-lg font-bold">911 Service</span>
      </div>
      <form className={panel + ' space-y-5'} onSubmit={submit}>
        <div>
          <h1 className="text-2xl font-bold text-slate-950">Staff sign-in</h1>
          <p className="mt-2 text-sm text-slate-600">Manage repair requests and the 911 Service website.</p>
        </div>
        <Label name="Email address"><input name="email" type="email" autoComplete="username" required maxLength={254} className={field} /></Label>
        <Label name="Password"><input name="password" type="password" autoComplete="current-password" required maxLength={128} className={field} /></Label>
        <Notice error={action.error} />
        <button type="submit" disabled={action.busy} className={primary + ' w-full'}>{action.busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <a href="/" className="mt-5 inline-flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-blue-700">Visit website <ArrowUpRight size={15} /></a>
    </div>
  </main>;
}

function Console({ user, onLogout }: { user: Staff; onLogout: () => void }) {
  const navigation = sections.filter((item) => item.access.some((role) => role === user.role));
  const pathname = usePathname();
  const current = sections.find(({ path }) => pathname === path || pathname.startsWith(path + '/')) ||
    (pathname === '/admin' && user.role === 'seo' ? sections.find(({ id }) => id === 'seo') : undefined) ||
    navigation[0];
  const section = current.id;
  const hasAccess = navigation.some(({ id }) => id === section);
  const logout = useAction();
  const views = {
    analytics: <Analytics />, products: <Products />, bookings: <Bookings />, content: <Content />, posts: <Posts />, seo: <SEOWorkspace canManageSettings={user.role === 'admin' || user.role === 'seo'} />,
    texts: <SEOPageEditor mode="texts" />, seoSettings: <SEOSettings />, settings: <SiteSettings />,
    staff: <StaffAccounts user={user} />, audit: <Audit />, account: <Account user={user} onLogout={onLogout} />,
  };
  return <div className="min-h-screen bg-slate-100 text-slate-900 lg:grid lg:grid-cols-[244px_minmax(0,1fr)]">
    <aside className="bg-[#101c30] px-4 py-5 text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto lg:px-5">
      <a href="/" className="mb-5 flex items-center gap-3 rounded-lg px-2 lg:mb-9">
        <span className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-xl font-black">911</span>
        <span className="text-sm font-bold">Service Admin</span>
      </a>
      <nav aria-label="Administration" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        {[...new Set(navigation.map(({ group }) => group))].map((group) => <div key={group}>
          <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{group}</p>
          <div className="space-y-1">
            {navigation.filter((item) => item.group === group).map(({ id, path, label, icon: Icon }) => (
              <Link key={id} href={path} aria-current={section === id ? 'page' : undefined}
                className={'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ' +
                  (id === section ? 'bg-blue-700 text-white' : 'text-slate-300 hover:bg-white/10')}>
                <Icon size={17} aria-hidden />{label}
              </Link>
            ))}
          </div>
        </div>)}
      </nav>
      <div className="mt-5 border-t border-white/10 pt-4 lg:mt-auto">
        <p className="truncate px-2 text-sm font-medium" title={user.email}>{user.email}</p>
        <p className="mt-1 px-2 text-xs text-slate-400">{roles[user.role]}</p>
        <button disabled={logout.busy} onClick={() => void logout.run(async () => {
          await api('auth/logout', { method: 'POST' });
          onLogout();
        })} className="mt-2 flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-slate-300 hover:bg-white/10">
          <LogOut size={16} aria-hidden /> Sign out
        </button>
        <Notice error={logout.error} />
      </div>
    </aside>
    <main className="min-w-0">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-6 sm:px-8">
          <h1 className="text-2xl font-bold tracking-tight">{current.label}</h1>
          <a href="/" className={secondary}><Globe size={16} aria-hidden /> View website <ArrowUpRight size={14} aria-hidden /></a>
        </div>
      </header>
      <div className="mx-auto max-w-7xl p-5 sm:p-8">{hasAccess ? views[section] : <Notice error="You do not have access to this section." />}</div>
    </main>
  </div>;
}

function Account({ user, onLogout }: { user: Staff; onLogout: () => void }) {
  const action = useAction();
  return <form className={panel + ' max-w-lg space-y-4'} onSubmit={(event) => {
    const data = formData(event);
    void action.run(async () => {
      if (data.get('password') !== data.get('confirm')) throw new Error('Passwords do not match.');
      await api('auth/password', { method: 'PUT', data: { current: data.get('current'), password: data.get('password') } });
      onLogout();
    });
  }}>
    <h2 className="text-lg font-semibold">Change password</h2>
    <p className="text-sm text-slate-600">{user.email}. Changing your password signs out all active sessions.</p>
    <Label name="Current password"><input name="current" autoComplete="current-password" type="password" maxLength={128} className={field} required /></Label>
    <Label name="New password"><input name="password" autoComplete="new-password" type="password" minLength={12} maxLength={128} className={field} required /></Label>
    <Label name="Confirm new password"><input name="confirm" autoComplete="new-password" type="password" minLength={12} maxLength={128} className={field} required /></Label>
    <Notice error={action.error} />
    <button className={primary} disabled={action.busy}>Change password</button>
  </form>;
}
