import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { Button, IconButton, Sheet } from '../components/ui';
import { formatShort } from '../lib/dates';

export interface Series {
  key: string;
  name: string;
  color: string;
  dashed?: boolean;
  dot?: boolean;
}

export interface RefLine {
  y: number;
  label: string;
  color?: string;
}

const axis = { fontSize: 11, fill: 'var(--muted)' };

export function LineChartBox({ data, series, refs, height = 200, xKey = 'date', yDomain, unit = '' }: { data: Record<string, unknown>[]; series: Series[]; refs?: RefLine[]; height?: number; xKey?: string; yDomain?: [number | 'auto' | 'dataMin', number | 'auto' | 'dataMax']; unit?: string }) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey={xKey} tick={axis} tickFormatter={(v: string) => (typeof v === 'string' && v.length === 10 ? formatShort(v) : String(v))} minTickGap={24} />
          <YAxis tick={axis} domain={yDomain ?? ['dataMin - 1', 'dataMax + 1']} allowDecimals tickFormatter={(v: number) => String(Math.round(v * 10) / 10)} />
          <Tooltip
            contentStyle={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 10, color: 'var(--ink)' }}
            labelFormatter={(v) => (typeof v === 'string' && v.length === 10 ? formatShort(v) : String(v))}
            formatter={(v: number | string) => (typeof v === 'number' ? Math.round(v * 10) / 10 + unit : v)}
          />
          {refs?.map((r) => (
            <ReferenceLine key={r.label} y={r.y} stroke={r.color ?? 'var(--muted)'} strokeDasharray="4 4" label={{ value: r.label, position: 'insideTopRight', fontSize: 10, fill: 'var(--muted)' }} />
          ))}
          {series.map((s) => (
            <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? '5 4' : undefined} dot={s.dot ? { r: 2 } : false} connectNulls isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Enlarged chart with pinch-zoom (two fingers) and drag (native horizontal scroll). */
export function Enlarge({ title, children }: { title: string; children: (width: number) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const ref = useRef<HTMLDivElement>(null);
  const pinch = useRef<{ d: number; z: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const start = (e: TouchEvent) => {
      if (e.touches.length === 2) pinch.current = { d: dist(e.touches), z: zoom };
    };
    const move = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinch.current) {
        e.preventDefault();
        const z = Math.min(6, Math.max(1, (pinch.current.z * dist(e.touches)) / pinch.current.d));
        setZoom(Math.round(z * 10) / 10);
      }
    };
    const end = () => (pinch.current = null);
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
    };
  }, [open, zoom]);
  const w = Math.round(320 * zoom);
  return (
    <>
      <IconButton label={'Enlarge ' + title} icon={<Maximize2 size={18} />} onClick={() => setOpen(true)} />
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <div className="flex items-center justify-end gap-2">
          <IconButton label="Zoom out" icon={<Minus size={18} />} disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, z / 1.5))} />
          <span className="text-sm tabular-nums text-muted">{Math.round(zoom * 10) / 10 + '×'}</span>
          <IconButton label="Zoom in" icon={<Plus size={18} />} disabled={zoom >= 6} onClick={() => setZoom((z) => Math.min(6, z * 1.5))} />
          <Button small variant="ghost" onClick={() => setZoom(1)}>
            Reset
          </Button>
        </div>
        <div ref={ref} className="overflow-x-auto" style={{ touchAction: 'pan-x pan-y' }}>
          <div style={{ width: zoom === 1 ? '100%' : w * 1.1 + 'px', minWidth: '100%' }}>{children(w)}</div>
        </div>
      </Sheet>
    </>
  );
}
