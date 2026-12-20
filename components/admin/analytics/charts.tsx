'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Download, Minus, Table2, LineChart as LineIcon } from 'lucide-react';

// Reference palette (dataviz skill): categorical slots in fixed order, a blue sequential ramp, status steps.
export const series = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
export const ramp = ['#cce3fd', '#b6d5f8', '#9dc8f7', '#84b9f3', '#6aabf1', '#519ced', '#338ced', '#257de0', '#2370cd', '#1b64be', '#1757ac', '#0f4a96', '#0e3d7e'];
export const ink = { primary: '#191919', secondary: '#666666', grid: '#e7e7e7', axis: '#c2c2c2', good: '#006c10', bad: '#b42324' };
export const status = { good: '#0aac23', warning: '#fbb315', serious: '#f18a59', critical: '#dc3c3d' };

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat('en');
export function num(value: number | null | undefined) {
  const v = Number(value || 0);
  return Math.abs(v) >= 10000 ? compact.format(v) : whole.format(Math.round(v * 10) / 10);
}
export function pct(value: number | null | undefined, digits = 1) {
  return (Number(value || 0)).toFixed(digits).replace(/\.0$/, '') + '%';
}
export function duration(seconds: number | null | undefined) {
  const s = Math.max(0, Math.round(Number(seconds || 0)));
  if (s < 60) return s + 's';
  if (s < 3600) return Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's';
  return Math.floor(s / 3600) + 'h ' + String(Math.floor((s % 3600) / 60)).padStart(2, '0') + 'm';
}
export function ratio(part: number, total: number) { return total ? (part / total) * 100 : 0; }

export function Card({ title, subtitle, children, action, className = '' }: { title: string; subtitle?: ReactNode; children: ReactNode; action?: ReactNode; className?: string }) {
  return <section className={'min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ' + className}>
    <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold text-slate-950">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs leading-5 text-slate-500">{subtitle}</p>}
      </div>
      {action}
    </div>
    {children}
  </section>;
}

export function Empty({ children = 'No data for this period yet.' }: { children?: ReactNode }) {
  return <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">{children}</p>;
}

/** Stat tile: label, value and the change against the previous period of the same length. */
export function Tile({ label, value, previous, format = num, upIsGood = true, hint, accent }: {
  label: string; value: number; previous?: number; format?: (v: number) => string; upIsGood?: boolean; hint?: string; accent?: string;
}) {
  let delta: ReactNode = null;
  if (previous !== undefined) {
    const change = previous ? ((value - previous) / previous) * 100 : value ? Infinity : 0;
    const up = change > 0.05, down = change < -0.05;
    const good = up ? upIsGood : down ? !upIsGood : null;
    const Icon = up ? ArrowUpRight : down ? ArrowDownRight : Minus;
    delta = <p className="mt-1 flex items-center gap-1 text-xs font-medium" style={{ color: good === null ? ink.secondary : good ? ink.good : ink.bad }}>
      <Icon size={14} aria-hidden />
      {change === Infinity ? 'new' : (up ? '+' : '') + change.toFixed(Math.abs(change) < 10 ? 1 : 0) + '%'}
      <span className="font-normal text-slate-500">vs previous {format(previous)}</span>
    </p>;
  }
  return <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" title={hint}>
    <p className="flex items-center gap-2 truncate text-xs font-medium text-slate-500">
      {accent && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: accent }} aria-hidden />}{label}
    </p>
    <p className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-950">{format(value)}</p>
    {delta}
  </div>;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function niceMax(value: number) {
  if (value <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) if (step * pow >= value) return step * pow;
  return 10 * pow;
}

export type Point = { t: string } & Record<string, number | string>;
export type Series = { key: string; label: string; color: string };

function tickLabel(t: string, hourly: boolean) {
  const d = new Date(t + ':00');
  return hourly ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
function fullLabel(t: string, hourly: boolean) {
  const d = new Date(t + ':00');
  return hourly ? d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) :
    d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

/** Line chart with an area wash on the first series, a snapping crosshair and a table view. */
export function TrendChart({ data, lines, hourly, height = 220 }: { data: Point[]; lines: Series[]; hourly: boolean; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const pad = { l: 40, r: 12, t: 10, b: 26 };
  const w = Math.max(width, 200), h = height;
  const max = niceMax(Math.max(1, ...data.flatMap((d) => lines.map((s) => Number(d[s.key]) || 0))));
  const x = (i: number) => pad.l + (data.length <= 1 ? (w - pad.l - pad.r) / 2 : (i * (w - pad.l - pad.r)) / (data.length - 1));
  const y = (v: number) => pad.t + (h - pad.t - pad.b) * (1 - v / max);
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max];
  const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor((w - pad.l) / 70))));
  const path = (key: string) => data.map((d, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(Number(d[key]) || 0).toFixed(1)).join(' ');
  const active = hover !== null ? data[hover] : null;

  return <div>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-4" aria-label="Legend">
        {lines.map((s) => <span key={s.key} className="flex items-center gap-2 text-xs text-slate-600">
          <span className="h-0.5 w-4 rounded" style={{ background: s.color }} aria-hidden />{s.label}
          <span className="font-semibold text-slate-900">{num(data.reduce((sum, d) => sum + (Number(d[s.key]) || 0), 0))}</span>
        </span>)}
      </div>
      <button type="button" onClick={() => setTable(!table)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100">
        {table ? <><LineIcon size={14} aria-hidden /> Chart</> : <><Table2 size={14} aria-hidden /> Table</>}
      </button>
    </div>
    {table ? <DataTable<Record<string, unknown>> name="trend" rows={data.map((d) => ({ ...d, t: fullLabel(d.t, hourly) }))} columns={[{ key: 't', label: hourly ? 'Hour' : 'Day' }, ...lines.map((s) => ({ key: s.key, label: s.label, numeric: true }))]} /> :
      <div ref={ref} className="relative" onPointerLeave={() => setHover(null)}>
        {width > 0 && <svg width={w} height={h} role="img" aria-label={lines.map((s) => s.label).join(', ') + ' over time'}
          onPointerMove={(event) => {
            const box = (event.currentTarget as SVGSVGElement).getBoundingClientRect();
            const px = event.clientX - box.left;
            const i = data.length <= 1 ? 0 : Math.round(((px - pad.l) / (w - pad.l - pad.r)) * (data.length - 1));
            setHover(Math.min(data.length - 1, Math.max(0, i)));
          }}>
          {ticks.map((v) => <g key={v}>
            <line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} stroke={v === 0 ? ink.axis : ink.grid} strokeWidth={1} />
            <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" fontSize={11} fill={ink.secondary} style={{ fontVariantNumeric: 'tabular-nums' }}>{num(v)}</text>
          </g>)}
          {data.map((d, i) => i % every === 0 && <text key={d.t} x={x(i)} y={h - 6} textAnchor={data.length > 1 && i === 0 ? 'start' : data.length > 1 && x(i) > w - pad.r - 30 ? 'end' : 'middle'} fontSize={11} fill={ink.secondary}>{tickLabel(d.t, hourly)}</text>)}
          {lines[0] && data.length > 1 && <path d={path(lines[0].key) + ` L${x(data.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z`} fill={lines[0].color} opacity={0.1} />}
          {lines.map((s) => <path key={s.key} d={path(s.key)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
          {data.length === 1 && lines.map((s) => <circle key={s.key} cx={x(0)} cy={y(Number(data[0][s.key]) || 0)} r={4} fill={s.color} stroke="#fff" strokeWidth={2} />)}
          {active && hover !== null && <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={h - pad.b} stroke={ink.axis} strokeWidth={1} />
            {lines.map((s) => <circle key={s.key} cx={x(hover)} cy={y(Number(active[s.key]) || 0)} r={4} fill={s.color} stroke="#fff" strokeWidth={2} />)}
          </g>}
        </svg>}
        {active && hover !== null && <div className="pointer-events-none absolute top-1 z-10 min-w-40 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
          style={{ left: Math.min(Math.max(0, x(hover) + 12), w - 180) }}>
          <p className="mb-1 text-slate-500">{fullLabel(active.t, hourly)}</p>
          {lines.map((s) => <p key={s.key} className="flex items-center gap-2">
            <span className="h-0.5 w-3 rounded" style={{ background: s.color }} aria-hidden />
            <span className="font-semibold text-slate-950">{num(Number(active[s.key]) || 0)}</span>
            <span className="text-slate-500">{s.label}</span>
          </p>)}
        </div>}
      </div>}
  </div>;
}

export type Column<T> = { key: keyof T & string; id?: string; label: string; numeric?: boolean; format?: (value: T[keyof T], row: T) => ReactNode; bar?: boolean; width?: string };

function csv<T extends Record<string, unknown>>(rows: T[], columns: Column<T>[], name: string) {
  const escape = (v: unknown) => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const text = [columns.map((c) => escape(c.label)).join(','), ...rows.map((r) => columns.map((c) => escape(r[c.key])).join(','))].join('\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = name + '.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * A ranked table. Columns flagged `bar` draw a horizontal bar behind the value, scaled to the column's maximum.
 * Sortable by clicking a numeric header; rows can be clickable for drill-down.
 */
export function DataTable<T extends Record<string, unknown>>({ rows, columns, onSelect, limit, name = 'export', empty, selectedKey }: {
  rows: T[]; columns: Column<T>[]; onSelect?: (row: T) => void; limit?: number; name?: string; empty?: ReactNode; selectedKey?: string;
}) {
  const [sort, setSort] = useState<{ key: string; desc: boolean } | null>(null);
  const [all, setAll] = useState(false);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    return [...rows].sort((a, b) => {
      const x = a[sort.key], y = b[sort.key];
      const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''));
      return sort.desc ? -r : r;
    });
  }, [rows, sort]);
  const max = useMemo(() => Object.fromEntries(columns.filter((c) => c.bar).map((c) => [c.key, Math.max(1, ...rows.map((r) => Number(r[c.key]) || 0))])), [rows, columns]);
  if (!rows.length) return <Empty>{empty}</Empty>;
  const shown = limit && !all ? sorted.slice(0, limit) : sorted;
  return <div>
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead><tr className="border-b border-slate-200 text-xs text-slate-500">
          {columns.map((c, i) => <th key={c.id || c.key} scope="col" style={{ width: c.width }} className={'whitespace-nowrap px-2 py-2 font-medium ' + (c.numeric ? 'text-right' : '') + (i === 0 ? ' pl-0' : '')}>
            {c.numeric ? <button type="button" className="hover:text-slate-900" onClick={() => setSort({ key: c.key, desc: sort?.key === c.key ? !sort.desc : true })}>
              {c.label}{sort?.key === c.key && !c.id ? (sort.desc ? ' ↓' : ' ↑') : ''}
            </button> : c.label}
          </th>)}
        </tr></thead>
        <tbody>
          {shown.map((row, index) => {
            const key = String(row[columns[0].key] ?? index);
            return <tr key={key + index} onClick={onSelect ? () => onSelect(row) : undefined}
              className={'border-b border-slate-100 last:border-0 ' + (onSelect ? 'cursor-pointer hover:bg-slate-50 ' : '') + (selectedKey === key ? 'bg-blue-50' : '')}>
              {columns.map((c, i) => {
                const value = row[c.key];
                const content = c.format ? c.format(value, row) : c.numeric ? num(value as number) : String(value ?? '') || '—';
                return <td key={c.id || c.key} className={'px-2 py-2 align-middle ' + (c.numeric ? 'text-right tabular-nums text-slate-900' : 'text-slate-800') + (i === 0 ? ' pl-0' : '')}>
                  {c.bar ? <div className="relative ml-auto flex min-w-20 items-center justify-end">
                    <span aria-hidden className="absolute inset-y-0 right-0 rounded-l-sm rounded-r-[4px] bg-blue-100" style={{ width: Math.max(2, ((Number(value) || 0) / max[c.key]) * 100) + '%' }} />
                    <span className="relative px-1.5">{content}</span>
                  </div> : content}
                </td>;
              })}
            </tr>;
          })}
        </tbody>
      </table>
    </div>
    <div className="mt-2 flex items-center justify-between gap-2">
      {limit && rows.length > limit ? <button type="button" onClick={() => setAll(!all)} className="text-xs font-medium text-blue-700 hover:underline">{all ? 'Show fewer' : `Show all ${rows.length}`}</button> : <span />}
      <button type="button" onClick={() => csv(sorted, columns, name)} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"><Download size={13} aria-hidden />CSV</button>
    </div>
  </div>;
}

/** Compact ranked list: label left, value right, with a bar behind the row. */
export function BarList({ rows, format = num, onSelect, color = '#dbeafe', limit = 8, empty }: {
  rows: { k: string; label?: ReactNode; n: number; extra?: ReactNode }[]; format?: (n: number) => string; onSelect?: (k: string) => void; color?: string; limit?: number; empty?: ReactNode;
}) {
  const [all, setAll] = useState(false);
  if (!rows.length) return <Empty>{empty}</Empty>;
  const max = Math.max(1, ...rows.map((r) => r.n));
  const shown = all ? rows : rows.slice(0, limit);
  return <div>
    <ul className="space-y-1">
      {shown.map((r) => <li key={r.k}>
        <button type="button" disabled={!onSelect} onClick={() => onSelect?.(r.k)} title={r.k}
          className="relative flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm enabled:hover:bg-slate-50">
          <span aria-hidden className="absolute inset-y-0 left-0 rounded-l-[2px] rounded-r-[4px]" style={{ width: Math.max(1, (r.n / max) * 100) + '%', background: color }} />
          <span className="relative min-w-0 truncate text-slate-800">{r.label ?? r.k}</span>
          <span className="relative flex shrink-0 items-center gap-2 tabular-nums">{r.extra}<span className="font-semibold text-slate-950">{format(r.n)}</span></span>
        </button>
      </li>)}
    </ul>
    {rows.length > limit && <button type="button" onClick={() => setAll(!all)} className="mt-2 text-xs font-medium text-blue-700 hover:underline">{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
  </div>;
}

/** Ordinal funnel: each step's bar is scaled to the first step, with the step-to-step rate. */
export function Funnel({ steps }: { steps: { label: string; n: number; hint?: string }[] }) {
  const first = Math.max(1, steps[0]?.n || 0);
  const shades = ['#1757ac', '#1b64be', '#2370cd', '#257de0', '#338ced', '#519ced'];
  return <ol className="space-y-3">
    {steps.map((s, i) => {
      const prev = i ? steps[i - 1].n : s.n;
      return <li key={s.label} title={s.hint}>
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
          <span className="font-medium text-slate-800">{i + 1}. {s.label}</span>
          <span className="tabular-nums text-slate-600"><span className="font-semibold text-slate-950">{num(s.n)}</span> · {pct(ratio(s.n, first))} of visits
            {i > 0 && <span className="text-slate-500"> · {pct(ratio(s.n, prev))} of previous step</span>}</span>
        </div>
        <div className="h-6 rounded-[4px] bg-slate-100">
          <div className="h-6 rounded-l-[2px] rounded-r-[4px]" style={{ width: Math.max(0.5, ratio(s.n, first)) + '%', background: shades[Math.min(i, shades.length - 1)] }} />
        </div>
      </li>;
    })}
  </ol>;
}

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** Weekday by hour grid on the blue sequential ramp, with a per-cell tooltip. */
export function WeekHeat({ cells, metric, label }: { cells: { d: number; h: number; views: number; contacts: number }[]; metric: 'views' | 'contacts'; label: string }) {
  const [hover, setHover] = useState<{ d: number; h: number; n: number } | null>(null);
  const grid = new Map(cells.map((c) => [c.d + ':' + c.h, c[metric]]));
  const max = Math.max(1, ...cells.map((c) => c[metric]));
  const color = (n: number) => n ? ramp[Math.min(ramp.length - 1, 2 + Math.floor((n / max) * (ramp.length - 3)))] : '#f1f5f9';
  return <div>
    <div className="overflow-x-auto">
      <div className="inline-grid min-w-full gap-[2px]" style={{ gridTemplateColumns: '36px repeat(24, minmax(14px, 1fr))' }} onPointerLeave={() => setHover(null)}>
        <span />
        {Array.from({ length: 24 }, (_, h) => <span key={h} className="text-center text-[10px] text-slate-500">{h % 3 === 0 ? h : ''}</span>)}
        {days.map((day, di) => <div key={day} className="contents">
          <span className="pr-1 text-right text-[11px] leading-[18px] text-slate-500">{day}</span>
          {Array.from({ length: 24 }, (_, h) => {
            const n = grid.get(di + 1 + ':' + h) || 0;
            return <span key={h} tabIndex={0} aria-label={`${day} ${h}:00, ${n} ${label}`} className="h-[18px] rounded-[3px] outline-offset-1 hover:outline hover:outline-2 hover:outline-slate-400"
              style={{ background: color(n) }} onPointerEnter={() => setHover({ d: di, h, n })} onFocus={() => setHover({ d: di, h, n })} />;
          })}
        </div>)}
      </div>
    </div>
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
      <span>{hover ? <><span className="font-semibold text-slate-900">{num(hover.n)}</span> {label} · {days[hover.d]} {String(hover.h).padStart(2, '0')}:00–{String(hover.h).padStart(2, '0')}:59</> : 'Yerevan time. Hover a cell for the count.'}</span>
      <span className="flex items-center gap-1">Fewer {[2, 5, 8, 12].map((i) => <span key={i} className="h-3 w-4 rounded-[2px]" style={{ background: ramp[i] }} />)} More</span>
    </div>
  </div>;
}

/** Share of a whole as one segmented bar with a legend; up to three segments plus "Other". */
export function ShareBar({ parts }: { parts: { label: string; n: number }[] }) {
  const total = parts.reduce((s, p) => s + p.n, 0);
  if (!total) return <Empty />;
  const top = parts.slice(0, 3);
  const rest = parts.slice(3).reduce((s, p) => s + p.n, 0);
  const all = rest ? [...top, { label: 'Other', n: rest }] : top;
  const colors = [series[0], series[1], series[2], '#c2c2c2'];
  return <div>
    <div className="flex h-3 gap-[2px] overflow-hidden rounded-[4px]">
      {all.map((p, i) => <span key={p.label} title={`${p.label}: ${pct(ratio(p.n, total))}`} style={{ width: ratio(p.n, total) + '%', background: colors[i] }} />)}
    </div>
    <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
      {all.map((p, i) => <li key={p.label} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: colors[i] }} />{p.label}
        <span className="font-semibold text-slate-900">{pct(ratio(p.n, total), 0)}</span></li>)}
    </ul>
  </div>;
}
