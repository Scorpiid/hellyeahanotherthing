import { useMemo, useRef, useState } from 'react';
import type { ColorBy, Government, LayoutName, MP, Party } from '../types';
import { computeLayout } from '../lib/seatLayout';
import { leanColor, legible } from '../lib/util';

export const IND_COLOR = '#94a3b8';
const PAL = ['#6366f1', '#14b8a6', '#f59e0b', '#ec4899', '#22c55e', '#06b6d4', '#f97316', '#a855f7', '#84cc16', '#ef4444', '#0ea5e9', '#eab308'];

export interface Key { label: string; color: string; count: number; test: (m: MP) => boolean }

export function seatOrder(mps: MP[], parties: Party[]) {
  const lean = new Map(parties.map(p => [p.id, p.lean]));
  return [...mps].sort((a, b) => (lean.get(a.partyId ?? '') ?? 999) - (lean.get(b.partyId ?? '') ?? 999) || (a.partyId ?? '').localeCompare(b.partyId ?? '') || a.lean - b.lean);
}

export function buildKey(by: ColorBy, mps: MP[], parties: Party[], gov: Government | null): { colorOf: (m: MP) => string; keys: Key[] } {
  const P = new Map(parties.map(p => [p.id, p]));
  const mk = (label: string, color: string, test: (m: MP) => boolean): Key => ({ label, color, test, count: mps.filter(test).length });
  if (by === 'party') {
    const keys = [...parties.map(p => mk(p.name, p.color, m => m.partyId === p.id)), mk('Independent', IND_COLOR, m => !m.partyId)].filter(k => k.count);
    return { colorOf: m => P.get(m.partyId ?? '')?.color ?? IND_COLOR, keys };
  }
  if (by === 'government') {
    const inG = (m: MP) => !!m.partyId && !!gov?.partyIds.includes(m.partyId);
    return { colorOf: m => inG(m) ? '#3b82f6' : m.partyId ? '#f97316' : IND_COLOR, keys: [mk('Government', '#3b82f6', inG), mk('Opposition', '#f97316', m => !!m.partyId && !inG(m)), mk('Independent', IND_COLOR, m => !m.partyId)].filter(k => k.count) };
  }
  if (by === 'ideology') {
    const bands: [string, number, number][] = [['Far left', -101, -66], ['Left', -66, -33], ['Centre-left', -33, -10], ['Centre', -10, 10], ['Centre-right', 10, 33], ['Right', 33, 66], ['Far right', 66, 101]];
    return { colorOf: m => leanColor(m.lean), keys: bands.map(([l, a, b]) => mk(l, leanColor((a + b) / 2), m => m.lean >= a && m.lean < b)).filter(k => k.count) };
  }
  if (by === 'region') {
    const rs = [...new Set(mps.map(m => m.region))].sort(); const col = (r: string) => PAL[rs.indexOf(r) % PAL.length];
    return { colorOf: m => col(m.region), keys: rs.map(r => mk(r, col(r), m => m.region === r)) };
  }
  if (by === 'gender') {
    const c = { m: '#3b82f6', f: '#ec4899', x: '#a855f7' };
    return { colorOf: m => c[m.gender], keys: [mk('Men', c.m, m => m.gender === 'm'), mk('Women', c.f, m => m.gender === 'f'), mk('Other', c.x, m => m.gender === 'x')].filter(k => k.count) };
  }
  const ages: [string, number, number, string][] = [['Under 40', 0, 40, '#22d3ee'], ['40–49', 40, 50, '#34d399'], ['50–59', 50, 60, '#fbbf24'], ['60+', 60, 200, '#f87171']];
  return { colorOf: m => ages.find(a => m.age >= a[1] && m.age < a[2])![3], keys: ages.map(a => mk(a[0], a[3], m => m.age >= a[1] && m.age < a[2])) };
}

interface Props {
  mps: MP[]; parties: Party[]; layout: LayoutName; colorOf: (m: MP) => string;
  onSeat?: (m: MP) => void; dim?: (m: MP) => boolean; selectedId?: string | null; labels?: boolean;
  center?: React.ReactNode; maxScale?: number; showMedian?: boolean; svgRef?: React.RefObject<SVGSVGElement>; ring?: (m: MP) => string | null;
}
export default function Chamber({ mps, parties, layout, colorOf, onSeat, dim, selectedId, labels, center, maxScale = 1.3, showMedian = true, svgRef, ring }: Props) {
  const ordered = useMemo(() => seatOrder(mps, parties), [mps, parties]);
  const L = useMemo(() => computeLayout(layout, ordered.length), [layout, ordered.length]);
  const P = useMemo(() => new Map(parties.map(p => [p.id, p])), [parties]);
  const [tip, setTip] = useState<{ x: number; y: number; m: MP } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const vb = L.viewBox;
  const median = L.radial && ordered.length > 1 ? L.seats[Math.floor(ordered.length / 2)] : null;
  return (
    <div ref={box} className="relative w-full flex justify-center">
      <svg ref={svgRef} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} className="w-full h-auto" style={{ maxWidth: vb.w * maxScale }} role="img" aria-label="Parliament seating chart">
        {median && showMedian && (() => { const a = median.ang, r1 = L.innerR - 14, r2 = L.outerR + 14; return <line x1={L.cx + r1 * Math.cos(a)} y1={L.cy - r1 * Math.sin(a)} x2={L.cx + r2 * Math.cos(a)} y2={L.cy - r2 * Math.sin(a)} stroke="rgb(var(--mute))" strokeWidth={1.2} strokeDasharray="4 4" opacity={0.6} />; })()}
        {ordered.map((m, i) => {
          const s = L.seats[i]; if (!s) return null;
          const c = colorOf(m); const d = dim?.(m); const rg = ring?.(m);
          return <g key={m.id} onClick={() => onSeat?.(m)} onMouseMove={e => { const r = box.current!.getBoundingClientRect(); setTip({ x: e.clientX - r.left, y: e.clientY - r.top, m }); }} onMouseLeave={() => setTip(null)}>
            <circle className="seat" cx={s.x} cy={s.y} r={s.r} fill={c} opacity={d ? 0.15 : 1} stroke={selectedId === m.id ? 'rgb(var(--ink))' : rg ?? 'rgb(0 0 0 / .25)'} strokeWidth={selectedId === m.id || rg ? 2.5 : 1} />
            {labels && <text x={s.x} y={s.y} textAnchor="middle" dominantBaseline="central" fontSize={7} fill="#fff" pointerEvents="none">{i + 1}</text>}
          </g>;
        })}
</svg>
      {center && <div className="absolute pointer-events-none text-center leading-tight" style={{ left: '50%', top: `${((L.cy - vb.y) / vb.h) * 100}%`, transform: L.radial && L.innerR > 0 && (layout === 'hemicycle' || layout === 'horseshoe') ? 'translate(-50%, -105%)' : 'translate(-50%, -50%)' }}>{center}</div>}
      {tip && <div className="tip absolute z-20" style={{ left: Math.min(tip.x + 14, (box.current?.clientWidth ?? 400) - 200), top: tip.y + 14 }}>
        <div className="font-semibold">{tip.m.name}</div>
        <div style={{ color: P.get(tip.m.partyId ?? '')?.color ? legible('#ffffff') : '#cbd5e1' }}>{P.get(tip.m.partyId ?? '')?.name ?? 'Independent'}</div>
        <div className="text-slate-300">{tip.m.region} · {tip.m.age}</div>
      </div>}
    </div>
  );
}
