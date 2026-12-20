import { useRef, useState } from 'react';
import { Download, UserRound } from 'lucide-react';
import { useParliament } from '../store/hooks';
import { useStore } from '../store/store';
import { Card, PageHead, Tabs, Btn, PartyTag, Badge, Field } from '../ui/kit';
import Chamber, { buildKey } from '../ui/Chamber';
import type { ColorBy, LayoutName, MP } from '../types';
import { download, leanLabel, legible } from '../lib/util';
import { toast, confirmAction } from '../ui/kit';

export default function ChamberPage() {
  const P = useParliament(); const { patchSettings, defect, removeMP } = useStore();
  const { mps, parties, gov, settings, total, need } = P;
  const [sel, setSel] = useState<MP | null>(null); const [hov, setHov] = useState<string | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const { colorOf, keys } = buildKey(settings.colorBy, mps, parties, gov);
  const hovKey = keys.find(k => k.label === hov);
  const cur = sel && mps.find(m => m.id === sel.id);
  const exportSvg = () => { if (!svg.current) return; const s = new XMLSerializer().serializeToString(svg.current); download('parliament.svg', s.includes('xmlns=') ? s : s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'), 'image/svg+xml'); };
  const exportPng = () => {
    if (!svg.current) return;
    const el = svg.current.cloneNode(true) as SVGSVGElement; el.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const vb = svg.current.viewBox.baseVal; const k = 3; el.setAttribute('width', String(vb.width * k)); el.setAttribute('height', String(vb.height * k));
    el.querySelectorAll('foreignObject').forEach(f => f.remove());
    const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = vb.width * k; c.height = vb.height * k; const x = c.getContext('2d')!; x.fillStyle = settings.theme === 'dark' ? '#0b0e16' : '#ffffff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0); c.toBlob(b => b && download('parliament.png', b)); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(el));
  };
  return <>
    <PageHead title="Chamber" sub={`${total} seats · ${need} for a majority · dashed line marks the median seat`}>
      <Tabs<LayoutName> value={settings.layout} set={v => patchSettings({ layout: v })} items={[{ id: 'hemicycle', label: 'Hemicycle' }, { id: 'horseshoe', label: 'Horseshoe' }, { id: 'circular', label: 'Circular' }, { id: 'rectangular', label: 'Rows' }]} />
      <select aria-label="Colour by" value={settings.colorBy} onChange={e => patchSettings({ colorBy: e.target.value as ColorBy })}>
        {[['party', 'Colour: Party'], ['government', 'Gov / Opposition'], ['ideology', 'Ideology'], ['region', 'Region'], ['gender', 'Gender'], ['age', 'Age']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <Btn onClick={() => patchSettings({ seatLabels: !settings.seatLabels })}>{settings.seatLabels ? 'Hide' : 'Show'} numbers</Btn>
      <Btn onClick={exportPng}><Download size={14} />PNG</Btn><Btn onClick={exportSvg}>SVG</Btn>
    </PageHead>
    <div className="grid xl:grid-cols-[1fr_320px] gap-4">
      <Card>
        <Chamber svgRef={svg} mps={mps} parties={parties} layout={settings.layout} colorOf={colorOf} labels={settings.seatLabels} selectedId={cur?.id}
          onSeat={m => setSel(m)} dim={m => !!hovKey && !hovKey.test(m)} maxScale={1.6}
          center={<><div className="text-4xl font-bold tabular-nums">{total}</div><div className="text-xs text-mute">{settings.name}</div></>} />
        <div className="flex flex-wrap gap-x-5 gap-y-2 justify-center mt-4">
          {keys.map(k => <button key={k.label} onMouseEnter={() => setHov(k.label)} onMouseLeave={() => setHov(null)} className="inline-flex items-center gap-2 text-[13px]">
            <span className="w-3 h-3 rounded-full" style={{ background: k.color }} /><span style={{ color: legible(k.color) }} className="font-medium">{k.label}</span><b className="tabular-nums">{k.count}</b></button>)}
        </div>
      </Card>
      <Card title="Member">
        {cur ? (() => { const p = P.P.get(cur.partyId ?? ''); return <div className="space-y-3">
          <div className="flex items-center gap-3"><div className="w-12 h-12 rounded-full flex items-center justify-center bg-panel2 border-2" style={{ borderColor: p?.color ?? '#94a3b8' }}><UserRound size={22} /></div>
            <div><div className="font-bold text-base">{cur.name}</div><PartyTag party={p} /></div></div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {[['Region', cur.region], ['Age', cur.age], ['Ideology', leanLabel(cur.lean)], ['Loyalty', cur.loyalty.toFixed(0) + '%'], ['Since', cur.since], ['Gender', { m: 'Male', f: 'Female', x: 'Other' }[cur.gender]]].map(([a, b]) => <div key={a as string} className="bg-panel2 rounded-lg px-2.5 py-1.5"><div className="text-mute">{a}</div><div className="font-semibold text-[13px]">{b}</div></div>)}
          </div>
          {(gov?.pmId === cur.id || Object.values(gov?.cabinet ?? {}).includes(cur.id)) && <Badge color="#6366f1">{gov?.pmId === cur.id ? 'Prime Minister' : 'Minister of ' + Object.entries(gov!.cabinet).find(([, v]) => v === cur.id)![0]}</Badge>}
          <Field label="Move to party"><select value={cur.partyId ?? ''} onChange={e => { defect(cur.id, e.target.value || null); toast(`${cur.name} changed party`); }} className="w-full">
            <option value="">Independent</option>{parties.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          <Btn v="danger" sm onClick={() => confirmAction(`Remove ${cur.name} from parliament?`, () => { removeMP(cur.id); setSel(null); })}>Remove member</Btn>
        </div>; })() : <div className="text-mute text-center py-8">Click any seat to see who sits there.</div>}
      </Card>
    </div>
  </>;
}
