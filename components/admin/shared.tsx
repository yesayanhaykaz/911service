'use client';

import { cloneElement, useEffect, useId, useState, type FormEvent, type ReactElement } from 'react';

export type Staff = { id: number; email: string; role: 'admin' | 'editor' | 'operator' | 'seo'; active: boolean };
export const roles: Record<Staff['role'], string> = { admin: 'Administrator', editor: 'Content editor', operator: 'Booking operator', seo: 'SEO Specialist' };
export const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-200 disabled:opacity-60';
export const primary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-blue-600 disabled:opacity-60';
export const secondary = 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-blue-600 disabled:opacity-60';
export const panel = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6';

export class APIError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(path: string, options?: { method: string; data?: unknown; file?: File; alt?: string }, signal?: AbortSignal): Promise<T> {
  const hasData = options?.data !== undefined;
  const response = await fetch('/api/' + path, {
    method: options?.method,
    headers: options?.file ? {
      'Content-Type': options.file.type || 'application/octet-stream',
      'X-Filename': encodeURIComponent(options.file.name),
      'X-Alt-Text': encodeURIComponent(options.alt || ''),
    } : hasData ? { 'Content-Type': 'application/json' } : undefined,
    body: options?.file || (hasData ? JSON.stringify(options.data) : undefined),
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
  });
  if (response.status === 401 && path !== 'auth/login' && path !== 'auth/me') {
    window.dispatchEvent(new Event('staff-session-expired'));
  }
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new APIError(response.status, error?.error || 'The request failed. Try again.');
  }
  return response.status === 204 ? undefined as T : response.json();
}

export function useData<T>(path: string) {
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>({ path });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    api<T>(path, undefined, abort.signal).then(
      (data) => setState({ path, data }),
      (error: Error) => { if (!abort.signal.aborted) setState({ path, error: error.message }); },
    );
    return () => abort.abort();
  }, [path, revision]);
  return { ...(state.path === path ? state : {}), update: (change: (data: T) => T) => {
    setState((current) => current.path === path && current.data !== undefined ?
      { path, data: change(current.data) } : current);
  }, reload: () => {
    setState({ path });
    setRevision((n) => n + 1);
  } };
}

export function useAction() {
  const [state, setState] = useState<{ busy?: boolean; error?: string; done?: string }>({});
  const run = async (action: () => Promise<void>, done = 'Changes saved') => {
    if (state.busy) return;
    setState({ busy: true });
    try {
      await action();
      setState({ done });
    } catch (error) {
      setState({ error: error instanceof Error ? error.message : 'The request failed. Try again.' });
    }
  };
  return { ...state, run };
}

export function formData(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}
export function Label({ name, children }: { name: string; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  return <div className="space-y-1.5">
    <label htmlFor={id} className="block text-sm font-medium text-slate-700">{name}</label>
    {cloneElement(children, { id })}
  </div>;
}
export function Notice({ error, done }: { error?: string; done?: string }) {
  if (error) return <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>;
  if (done) return <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{done}</p>;
  return null;
}
export function Loading({ error, retry }: { error?: string; retry?: () => void }) {
  return <div className={panel}>{error ? <>
    <Notice error={error} />
    {retry && <button className={secondary + ' mt-3'} onClick={retry}>Try again</button>}
  </> : <p role="status" className="text-sm text-slate-600">Loading…</p>}</div>;
}

export function displayDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Yerevan' }).format(new Date(value));
}

export function humanize(value: string) {
  return value.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').replace(/^./, (ch) => ch.toUpperCase());
}
