'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Laptop, Smartphone, Tablet } from 'lucide-react';
import { field, Notice } from '../shared';
import { BarList, Card, DataTable, duration, num, pct, ratio, Tile } from './charts';
import { events as eventLabels, label, methods, zones } from './labels';
import { useLoad, type Report } from './Analytics';

type HeatData = {
  pages: { k: string; n: number }[]; views: number; engaged: number | null;
  points: [number, number, number | null, number | null, string][];
  elements: { type: string; label: string; zone: string; n: number }[];
  scroll: { k: number; n: number }[];
};

const widths = {
  desktop: { width: 1280, min: 1024, max: 100000, icon: Laptop, label: 'Desktop' },
  tablet: { width: 820, min: 600, max: 1023, icon: Tablet, label: 'Tablet' },
  mobile: { width: 390, min: 0, max: 599, icon: Smartphone, label: 'Mobile' },
} as const;
type Width = keyof typeof widths;
const CONTACT = new Set(['call', 'whatsapp', 'viber', 'telegram', 'email', 'vcard', 'cta']);

// Single-hue sequential ramp (light orange to deep red) for click density.
function heatColor(t: number): [number, number, number] {
  const from = [253, 226, 196], to = [180, 35, 36];
  return [0, 1, 2].map((i) => Math.round(from[i] + (to[i] - from[i]) * t)) as [number, number, number];
}

function draw(frame: HTMLIFrameElement | null, points: HeatData['points'], range: { min: number; max: number }, mode: 'heat' | 'dots') {
  const doc = frame?.contentDocument;
  if (!doc?.body) return 0;
  let canvas = doc.getElementById('__analytics_heat') as HTMLCanvasElement | null;
  if (!canvas) {
    canvas = doc.createElement('canvas');
    canvas.id = '__analytics_heat';
    Object.assign(canvas.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none', zIndex: '2147483647' });
    doc.body.appendChild(canvas);
  }
  const W = doc.documentElement.clientWidth;
  const H = Math.min(doc.documentElement.scrollHeight, 30000);
  canvas.width = W; canvas.height = H;
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  const ctx = canvas.getContext('2d');
  if (!ctx) return 0;
  ctx.clearRect(0, 0, W, H);
  const shown = points.filter(([, , , vw]) => vw === null || (vw >= range.min && vw <= range.max));
  const xy = shown.map(([x, y, dh, , type]) => ({ x: x * W, y: dh ? (y / dh) * H : y, type }));
  if (mode === 'dots') {
    for (const p of xy) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = CONTACT.has(p.type) ? '#257de0' : '#f47230';
      ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    }
    return shown.length;
  }
  const radius = 28;
  for (const p of xy) {
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
    g.addColorStop(0, 'rgba(0,0,0,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(p.x - radius, p.y - radius, radius * 2, radius * 2);
  }
  if (!xy.length) return 0;
  const image = ctx.getImageData(0, 0, W, H);
  const data = image.data;
  let peak = 1;
  for (let i = 3; i < data.length; i += 4) if (data[i] > peak) peak = data[i];
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (!a) continue;
    const t = a / peak;
    const [r, g, b] = heatColor(t);
    data[i] = r; data[i + 1] = g; data[i + 2] = b;
    data[i + 3] = Math.round(255 * (0.25 + 0.6 * t));
  }
  ctx.putImageData(image, 0, 0);
  return shown.length;
}

export function Heatmap({ query, path, setPath, revision, report }: { query: string; path: string; setPath: (p: string) => void; revision: number; report?: Report }) {
  const [width, setWidth] = useState<Width>('desktop');
  const [mode, setMode] = useState<'heat' | 'dots'>('heat');
  const [count, setCount] = useState(0);
  const [box, setBox] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const params = new URLSearchParams(query);
  params.set('path', path);
  const { data, error, loading } = useLoad<HeatData>('admin/analytics/heatmap?' + params, revision);
  const w = widths[width];

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setBox(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const redraw = useCallback(() => { if (data) setCount(draw(frame.current, data.points, w, mode)); }, [data, w, mode]);
  useEffect(() => {
    redraw();
    const timers = [400, 1500, 4000].map((ms) => setTimeout(redraw, ms));
    return () => timers.forEach(clearTimeout);
  }, [redraw]);

  const onLoad = () => {
    const win = frame.current?.contentWindow;
    try {
      const current = win?.location.pathname;
      if (current && current !== path) { setPath(current); return; }
      const doc = frame.current?.contentDocument;
      if (doc?.body) new ResizeObserver(() => redraw()).observe(doc.body);
    } catch { /* not same-origin */ }
    redraw();
  };

  const scale = box ? Math.min(1, box / w.width) : 1;
  const height = 760;
  const views = data?.views || 0;
  const clicks = report?.clicks || [];
  return <div className="space-y-5">
    <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <label className="min-w-60 flex-1 text-xs font-medium text-slate-600">Page
        <select className={field + ' mt-1 py-2'} value={path} onChange={(e) => setPath(e.target.value)}>
          {!data?.pages.some((p) => p.k === path) && <option value={path}>{path}</option>}
          {data?.pages.map((p) => <option key={p.k} value={p.k}>{p.k} · {num(p.n)} views</option>)}
        </select>
      </label>
      <div role="radiogroup" aria-label="Screen size" className="flex rounded-lg bg-slate-100 p-1">
        {(Object.keys(widths) as Width[]).map((k) => { const I = widths[k].icon; return <button key={k} type="button" role="radio" aria-checked={width === k} onClick={() => setWidth(k)}
          className={'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ' + (width === k ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600')}><I size={15} aria-hidden />{widths[k].label}</button>; })}
      </div>
      <div role="radiogroup" aria-label="Display" className="flex rounded-lg bg-slate-100 p-1">
        {(['heat', 'dots'] as const).map((k) => <button key={k} type="button" role="radio" aria-checked={mode === k} onClick={() => setMode(k)}
          className={'rounded-md px-3 py-1.5 text-sm font-medium ' + (mode === k ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600')}>{k === 'heat' ? 'Heatmap' : 'Click dots'}</button>)}
      </div>
      <a href={path} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2 py-2 text-sm font-medium text-blue-700 hover:underline">Open page <ExternalLink size={14} aria-hidden /></a>
    </div>
    {error && <Notice error={error} />}
    <div className="grid gap-3 sm:grid-cols-4">
      <Tile label="Page views" value={views} />
      <Tile label={`Clicks shown (${w.label.toLowerCase()})`} value={count} />
      <Tile label="Avg. active time" value={data?.engaged || 0} format={duration} />
      <Tile label="Reached the bottom" value={ratio(data?.scroll.find((s) => s.k === 100)?.n || 0, views)} format={(v) => pct(v)} />
    </div>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Card title="Click heatmap" subtitle={<>Clicks recorded on {w.label.toLowerCase()} screens, drawn on the live page. Click positions are scaled to the current page height, so long pages that changed since may be slightly off.
        {mode === 'dots' && <span className="mt-1 flex gap-4"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#257de0]" />Contact or request</span><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#f47230]" />Other click</span></span>}</>}>
        <div ref={holder} className={'relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50 ' + (loading ? 'opacity-70' : '')} style={{ height }}>
          <iframe ref={frame} key={path + width} src={path} title={'Preview of ' + path} onLoad={onLoad}
            style={{ width: w.width, height: height / scale, transform: `scale(${scale})`, transformOrigin: '0 0', border: 0, display: 'block', margin: scale === 1 ? '0 auto' : undefined }} />
        </div>
      </Card>
      <div className="space-y-5">
        <Card title="How far people scroll" subtitle="Share of views that reached each depth">
          <BarList limit={10} format={(n) => pct(ratio(n, views), 0)} rows={(data?.scroll || []).map((s) => ({ k: String(s.k), label: s.k + '% of the page', n: s.n }))} />
        </Card>
        <Card title="Clicked on this page">
          <DataTable name="page-clicks" limit={10} rows={data?.elements || []} columns={[
            { key: 'label', label: 'Element', format: (v, row) => <div className="max-w-48"><p className="truncate">{String(v)}</p><p className="text-xs text-slate-500">{label(methods, row.type) === row.type ? label(eventLabels, row.type) : label(methods, row.type)} · {label(zones, row.zone)}</p></div> },
            { key: 'n', label: 'Clicks', numeric: true, bar: true },
          ]} />
        </Card>
      </div>
    </div>
    {report && <div className="grid gap-5 lg:grid-cols-2">
      <Card title="Most clicked across the site">
        <DataTable name="clicks" limit={12} rows={clicks} columns={[
          { key: 'label', label: 'Element', format: (v) => <span className="line-clamp-1 max-w-64">{String(v)}</span> },
          { key: 'type', label: 'Type', format: (v) => label(methods, String(v)) === String(v) ? label(eventLabels, String(v)) : label(methods, String(v)) },
          { key: 'zone', label: 'Place', format: (v) => label(zones, String(v)) },
          { key: 'n', label: 'Clicks', numeric: true, bar: true }, { key: 'sessions', label: 'Visits', numeric: true },
        ]} />
      </Card>
      <div className="space-y-5">
        <Card title="Rage clicks" subtitle="Three quick clicks on the same spot usually mean something looks clickable but is not, or is slow">
          <DataTable name="rage" rows={report.rage} empty="No rage clicks. 🎉" columns={[{ key: 'label', label: 'Element' }, { key: 'path', label: 'Page' }, { key: 'n', label: 'Times', numeric: true, bar: true }]} />
        </Card>
        <Card title="Links to other sites">
          <BarList rows={report.outbound.map((o) => ({ k: o.k, label: o.k.replace(/^https?:\/\//, ''), n: o.n }))} empty="No outbound clicks." />
        </Card>
        <Card title="Copied text"><BarList rows={report.copies} empty="Nothing copied in this period." /></Card>
      </div>
    </div>}
  </div>;
}
