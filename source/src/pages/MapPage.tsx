import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Brush, PaintBucket, Eraser, Undo2, ImageUp, Download, Plus, Trash2, Dices, ZoomIn, ZoomOut, Save, FolderOpen } from 'lucide-react';
import { useMapStore, type MapFile } from '../store/mapStore';
import { useStore } from '../store/store';
import { useParliament } from '../store/hooks';
import { Card, PageHead, Btn, Field, Tabs, Toggle, PartyLogo, Modal, toast, confirmAction } from '../ui/kit';
import { inspectJson, inspectSvg, importJson, importSvg, type AzInfo, type Level } from '../map/azgaar';
import { DEFAULT_MODEL } from '../store/mapStore';
import { loadMapImage, readPixels, encodeLabels, decodeLabels, strokeLine, floodFill, computeGeometry, paintOverlay, pack, hexToRgb, donutSlice, fmtNum, type ZoneGeom } from '../map/mapUtils';
import { generateRegionalShares } from '../lib/regional';
import { download, readText } from '../lib/util';

type Tool = 'brush' | 'fill' | 'erase';
const DEF = { w: 1000, h: 640 };

export default function MapPage() {
  const M = useMapStore(); const P = useParliament(); const { renameRegion, redistributeRegions } = useStore();
  const azRef = useRef<HTMLInputElement>(null); const [az, setAz] = useState<{ info: AzInfo; json?: object; svg?: string } | null>(null); const [azLevel, setAzLevel] = useState<Level>('states'); const [azPop, setAzPop] = useState(true); const [azBusy, setAzBusy] = useState(false);
  const { zones, model, image, paint } = M;
  const [mode, setMode] = useState<'edit' | 'view'>('edit'); const [tool, setTool] = useState<Tool>('brush');
  const [zid, setZid] = useState<number>(zones[0]?.id ?? 1); const [size, setSize] = useState(14); const [tol, setTol] = useState(40);
  const [zoom, setZoom] = useState(1); const [metric, setMetric] = useState<'seats' | 'votes'>('seats');
  const [tint, setTint] = useState(35); const [chart, setChart] = useState(1); const [showLogos, setShowLogos] = useState(true); const [showNames, setShowNames] = useState(true);
  const [hover, setHover] = useState<{ x: number; y: number; id: number } | null>(null);
  const W = image?.w ?? DEF.w, H = image?.h ?? DEF.h;
  const labels = useRef<Uint8Array>(new Uint8Array(W * H)); const px = useRef<Uint8ClampedArray | null>(null);
  const undo = useRef<Uint8Array[]>([]); const buf = useRef<{ im: ImageData | null }>({ im: null });
  const cv = useRef<HTMLCanvasElement>(null); const wrap = useRef<HTMLDivElement>(null); const fileRef = useRef<HTMLInputElement>(null); const mapFileRef = useRef<HTMLInputElement>(null);
  const [geo, setGeo] = useState<Map<number, ZoneGeom>>(new Map()); const [rev, setRev] = useState(0);
  const drawing = useRef<{ x: number; y: number } | null>(null);
  const zoneById = useMemo(() => new Map(zones.map(z => [z.id, z])), [zones]);

  // load persisted paint + pixels
  useEffect(() => { (async () => {
    labels.current = paint ? await decodeLabels(paint, W, H).catch(() => new Uint8Array(W * H)) : new Uint8Array(W * H);
    px.current = image ? await readPixels(image.dataUrl, W, H).catch(() => null) : null; undo.current = []; setRev(r => r + 1);
  })(); }, [image, W, H]); // eslint-disable-line

  // per-zone results
  const stats = useMemo(() => zones.map(z => {
    const inZ = P.mps.filter(m => m.region.toLowerCase() === z.name.toLowerCase()); const seats: Record<string, number> = {};
    inZ.forEach(m => { const k = m.partyId ?? 'ind'; seats[k] = (seats[k] ?? 0) + 1; });
    const sh = model.enabled ? model.shares[z.id] : undefined;
    const votes = sh ?? Object.fromEntries(Object.entries(seats).map(([k, n]) => [k, (n / Math.max(1, inZ.length)) * 100]));
    const top = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0];
    return { z, seats, votes, nSeats: inZ.length, winV: top(votes), winS: top(seats) };
  }), [zones, P.mps, model]);

  // render overlay
  useEffect(() => {
    const c = cv.current; if (!c) return; const ctx = c.getContext('2d')!;
    const lut = new Uint32Array(256);
    for (const z of zones) {
      let col = z.color; const s = stats.find(s => s.z.id === z.id);
      if (mode === 'view' && s?.winV) col = P.P.get(s.winV)?.color ?? '#94a3b8';
      const [r, g, b] = hexToRgb(col); lut[z.id] = pack(r, g, b, Math.min(255, Math.round((tint + (mode === 'view' ? 12 : 0)) * 2.55)));
    }
    paintOverlay(ctx, buf.current, labels.current, W, H, lut, pack(20, 20, 20, 200));
    setGeo(computeGeometry(labels.current, W, H));
  }, [rev, zones, mode, stats, W, H, P.P, tint]);

  const pos = (e: React.PointerEvent) => { const r = cv.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H, rx: e.clientX - r.left, ry: e.clientY - r.top }; };
  const save = useCallback(() => { M.setPaint(encodeLabels(labels.current, W, H)); }, [W, H]); // eslint-disable-line
  const pushUndo = () => { undo.current.push(labels.current.slice()); if (undo.current.length > 25) undo.current.shift(); };
  const doUndo = () => { const u = undo.current.pop(); if (u) { labels.current = u; setRev(r => r + 1); save(); } };
  const down = (e: React.PointerEvent) => {
    if (mode !== 'edit' || !image) return; const p = pos(e);
    if (tool === 'fill') { if (!px.current) return; pushUndo(); floodFill(labels.current, px.current, W, H, Math.round(p.x), Math.round(p.y), zid, tol); setRev(r => r + 1); save(); return; }
    pushUndo(); (e.target as Element).setPointerCapture(e.pointerId); drawing.current = { x: p.x, y: p.y };
    strokeLine(labels.current, W, H, p.x, p.y, p.x, p.y, size, tool === 'erase' ? 0 : zid); setRev(r => r + 1);
  };
  const move = (e: React.PointerEvent) => {
    const p = pos(e);
    if (drawing.current) { strokeLine(labels.current, W, H, drawing.current.x, drawing.current.y, p.x, p.y, size, tool === 'erase' ? 0 : zid); drawing.current = { x: p.x, y: p.y }; setRev(r => r + 1); }
    const id = labels.current[Math.min(H - 1, Math.max(0, Math.round(p.y))) * W + Math.min(W - 1, Math.max(0, Math.round(p.x)))];
    setHover(id ? { x: p.rx, y: p.ry, id } : null);
  };
  const up = () => { if (drawing.current) { drawing.current = null; save(); } };
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.target as HTMLElement).tagName.match(/INPUT|SELECT|TEXTAREA/)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); } else if (e.key === 'b') setTool('brush'); else if (e.key === 'f') setTool('fill'); else if (e.key === 'e') setTool('erase');
      else if (e.key === '[') setSize(s => Math.max(2, s - 3)); else if (e.key === ']') setSize(s => Math.min(60, s + 3)); };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }); // eslint-disable-line

  const onImage = async (f: File) => { try { const i = await loadMapImage(f); M.setImage({ dataUrl: i.dataUrl, w: i.width, h: i.height }); M.setPaint(null); toast('Map loaded — pick a region and paint it'); } catch (e) { toast((e as Error).message, true); } };
  const exportPng = async () => {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    if (image) await new Promise<void>(r => { const i = new Image(); i.onload = () => { x.drawImage(i, 0, 0, W, H); r(); }; i.src = image.dataUrl; });
    x.drawImage(cv.current!, 0, 0);
    const svg = wrap.current?.querySelector('svg'); if (svg) { const s = svg.cloneNode(true) as SVGSVGElement; s.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); s.setAttribute('width', String(W)); s.setAttribute('height', String(H));
      await new Promise<void>(r => { const i = new Image(); i.onload = () => { x.drawImage(i, 0, 0); r(); }; i.onerror = () => r(); i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(s)); }); }
    c.toBlob(b => b && download('regional-map.png', b));
  };
  const saveFile = () => download('map.json', JSON.stringify({ v: 2, image, paint: image ? encodeLabels(labels.current, W, H) : null, zones, model } satisfies MapFile));
  const loadFile = async (f: File) => { try { const j = JSON.parse(await readText(f)) as MapFile; if (!j.zones) throw new Error('Not a map file'); M.loadFile(j); toast('Map loaded'); } catch (e) { toast((e as Error).message, true); } };
  const onAzFile = async (f: File) => {
    try {
      if (/\.map$/i.test(f.name)) throw new Error('Azgaar’s native .map save can’t be read directly. In Azgaar choose Export → JSON (or SVG) and attach that file.');
      const text = await readText(f);
      if (/\.svg$/i.test(f.name) || text.trimStart().startsWith('<')) { const info = inspectSvg(text); setAz({ info, svg: text }); setAzLevel(info.states ? 'states' : 'provinces'); }
      else { const json = JSON.parse(text); const info = inspectJson(json); setAz({ info, json }); setAzLevel(info.states ? 'states' : 'provinces'); }
    } catch (e) { toast(e instanceof SyntaxError ? 'That file is not valid JSON.' : (e as Error).message, true); }
  };
  const applyAz = async () => {
    if (!az) return; setAzBusy(true);
    try {
      const r = az.json ? importJson(az.json as never, azLevel, azPop) : await importSvg(az.svg!, azLevel);
      M.loadFile({ v: 2, image: r.image, paint: encodeLabels(r.labels, r.image.w, r.image.h), zones: r.zones, model: DEFAULT_MODEL });
      redistributeRegions(r.zones.map(z => ({ name: z.name, pop: z.pop }))); setZid(r.zones[0].id); setMode('view');
      toast(`Imported ${r.zones.length} regions from Azgaar`); setAz(null);
    } catch (e) { toast((e as Error).message, true); } finally { setAzBusy(false); }
  };
  const rename = (id: number, name: string) => { const old = zoneById.get(id)?.name; M.updateZone(id, { name }); if (old && old !== name) renameRegion(old, name); };
  const totalPop = zones.reduce((a, z) => a + z.pop, 0);
  const tip = hover && stats.find(s => s.z.id === hover.id);
  const R = 44 * chart * (W / 1000);

  return <>
    <PageHead title="Regional map" sub="Attach a map, paint regions, set populations and steer how each region votes">
      <Tabs value={mode} set={setMode} items={[{ id: 'edit', label: 'Paint' }, { id: 'view', label: 'Results' }]} />
      <Btn onClick={() => fileRef.current?.click()}><ImageUp size={14} />{image ? 'Replace map' : 'Attach map image'}</Btn>
      <Btn onClick={() => azRef.current?.click()}>Import Azgaar map</Btn>
      <input ref={azRef} type="file" accept=".json,.svg,.map" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onAzFile(f); }} />
      <Btn onClick={exportPng}><Download size={14} />PNG</Btn><Btn onClick={saveFile}><Save size={14} />Save map</Btn><Btn onClick={() => mapFileRef.current?.click()}><FolderOpen size={14} />Load map</Btn>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onImage(f); }} />
      <input ref={mapFileRef} type="file" accept=".json" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) loadFile(f); }} />
    </PageHead>
    {az && <Modal open onClose={() => setAz(null)} title="Import from Azgaar's Fantasy Map Generator" footer={<><Btn onClick={() => setAz(null)}>Cancel</Btn><Btn v="primary" disabled={azBusy} onClick={applyAz}>{azBusy ? 'Importing…' : 'Import'}</Btn></>}>
      <div className="space-y-4">
        <p className="text-mute">Found <b className="text-ink">{az.info.states}</b> states and <b className="text-ink">{az.info.provinces}</b> provinces in a {az.info.kind.toUpperCase()} export. Importing replaces the current map and regions; MPs are spread over the new regions by population.</p>
        <Field label="Use as regions"><Tabs<Level> value={azLevel} set={setAzLevel} items={[{ id: 'states', label: `States (${az.info.states})` }, { id: 'provinces', label: `Provinces (${az.info.provinces})` }]} /></Field>
        {az.json ? <label className="flex gap-2 items-start"><input type="checkbox" checked={azPop} onChange={e => setAzPop(e.target.checked)} /><span>Use Azgaar’s population figures <span className="text-mute block text-xs">Otherwise every region starts at 1,000,000 and you set them yourself.</span></span></label>
          : <p className="text-xs text-mute">SVG files carry no population data, so set populations by hand afterwards. For population figures, import the JSON export instead.</p>}
      </div></Modal>}
    {M.saveError && <div className="mb-3 rounded-lg border border-warn/50 bg-warn/10 px-3 py-2 text-warn text-[13px]">{M.saveError}</div>}
    <div className="grid xl:grid-cols-[1fr_380px] gap-4">
      <div className="space-y-3 min-w-0">
        {mode === 'edit' ? <Card pad={false}><div className="flex flex-wrap items-center gap-2 p-2.5 border-b border-line">
          <Tabs<Tool> value={tool} set={setTool} items={[{ id: 'brush', label: <span className="inline-flex gap-1 items-center"><Brush size={13} />Brush</span> }, { id: 'fill', label: <span className="inline-flex gap-1 items-center"><PaintBucket size={13} />Fill</span> }, { id: 'erase', label: <span className="inline-flex gap-1 items-center"><Eraser size={13} />Erase</span> }]} />
          {tool === 'fill' ? <label className="flex items-center gap-2 text-xs text-mute">Tolerance <input type="range" min={0} max={120} value={tol} onChange={e => setTol(+e.target.value)} className="w-24" /></label> : <label className="flex items-center gap-2 text-xs text-mute">Size {size}<input type="range" min={2} max={60} value={size} onChange={e => setSize(+e.target.value)} className="w-24" /></label>}
          <Btn sm onClick={doUndo}><Undo2 size={13} />Undo</Btn><Btn sm onClick={() => confirmAction('Clear all painted regions?', () => { pushUndo(); labels.current = new Uint8Array(W * H); setRev(r => r + 1); save(); })}>Clear paint</Btn>
          <label className="flex items-center gap-2 text-xs text-mute">Region tint <input type="range" min={0} max={80} value={tint} onChange={e => setTint(+e.target.value)} className="w-20" aria-label="Region tint" /></label>
          <div className="ml-auto flex gap-1"><Btn sm onClick={() => setZoom(z => Math.max(0.5, z - 0.25))}><ZoomOut size={13} /></Btn><Btn sm onClick={() => setZoom(z => Math.min(4, z + 0.25))}><ZoomIn size={13} /></Btn></div>
        </div></Card> : <Card pad={false}><div className="flex flex-wrap items-center gap-4 p-2.5">
          <Tabs value={metric} set={setMetric} items={[{ id: 'seats', label: 'Seats' }, { id: 'votes', label: model.enabled ? 'Votes' : 'Votes (est.)' }]} />
          <Toggle on={showLogos} set={setShowLogos} label="Logos" /><Toggle on={showNames} set={setShowNames} label="Names" />
          <label className="flex items-center gap-2 text-xs text-mute">Chart size <input type="range" min={0.5} max={2.2} step={0.1} value={chart} onChange={e => setChart(+e.target.value)} className="w-24" /></label>
          <label className="flex items-center gap-2 text-xs text-mute">Region tint <input type="range" min={0} max={80} value={tint} onChange={e => setTint(+e.target.value)} className="w-20" aria-label="Region tint" /></label>
          <div className="ml-auto flex gap-1"><Btn sm onClick={() => setZoom(z => Math.max(0.5, z - 0.25))}><ZoomOut size={13} /></Btn><Btn sm onClick={() => setZoom(z => Math.min(4, z + 0.25))}><ZoomIn size={13} /></Btn></div></div></Card>}
        <div className="bg-panel border border-line rounded-xl overflow-auto max-h-[72vh] p-3">
          <div ref={wrap} className="relative mx-auto bg-white rounded" style={{ width: `${zoom * 100}%`, aspectRatio: `${W} / ${H}` }}>
            {image ? <img src={image.dataUrl} alt="Map" className="absolute inset-0 w-full h-full select-none" draggable={false} /> : <div className="absolute inset-0 grid place-items-center text-slate-500 text-center p-8">Attach a map image, then paint each region.<br />Colours below match the region list.</div>}
            <canvas ref={cv} width={W} height={H} className="absolute inset-0 w-full h-full touch-none" style={{ cursor: mode === 'edit' && image ? (tool === 'fill' ? 'cell' : 'crosshair') : 'default' }}
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={() => { up(); setHover(null); }} />
            {mode === 'view' && <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 w-full h-full pointer-events-none">
              {stats.map(s => { const g = geo.get(s.z.id); if (!g) return null; const src = metric === 'seats' ? s.seats : s.votes; const ent = Object.entries(src).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]); const tot = ent.reduce((a, [, v]) => a + v, 0) || 1;
                let a = 0; const win = P.P.get(s.winV ?? '');
                return <g key={s.z.id}><circle cx={g.cx} cy={g.cy} r={R + 3} fill="#fff" opacity={0.9} />
                  {ent.map(([k, v]) => { const a1 = a + (v / tot) * Math.PI * 2; const d = donutSlice(g.cx, g.cy, R * 0.74, R, a, Math.min(a1, a + Math.PI * 2 - 1e-3)); a = a1; return <path key={k} d={d} fill={P.P.get(k)?.color ?? '#94a3b8'} />; })}
                  {showLogos && win && <><circle cx={g.cx} cy={g.cy} r={R * 0.72} fill="#fff" />{win.logo ? <image href={win.logo} x={g.cx - R * 0.66} y={g.cy - R * 0.66} width={R * 1.32} height={R * 1.32} preserveAspectRatio="xMidYMid meet" /> : <text x={g.cx} y={g.cy} textAnchor="middle" dominantBaseline="central" fontSize={R * 0.95}>{win.emoji}</text>}</>}
                  {showNames && <text x={g.cx} y={g.cy + R + 18 * (W / 1000)} textAnchor="middle" fontSize={15 * (W / 1000)} fontWeight={700} fill="#111" stroke="#fff" strokeWidth={3 * (W / 1000)} paintOrder="stroke">{s.z.name}</text>}
                </g>; })}</svg>}
            {hover && tip && <div className="tip absolute z-10" style={{ left: hover.x + 14, top: hover.y + 14 }}>
              <b>{tip.z.name}</b> · pop {fmtNum(tip.z.pop)} · {tip.nSeats} seats
              {Object.entries(tip.votes).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => <div key={k} className="text-slate-200">{P.P.get(k)?.abbr ?? 'IND'} {v.toFixed(1)}%</div>)}</div>}
          </div>
        </div>
      </div>
      <div className="space-y-4">
        <Card title="Regions" actions={<Btn sm onClick={() => { const id = M.addZone(); if (id) setZid(id); }}><Plus size={13} />Add</Btn>} pad={false}>
          <ul className="max-h-[360px] overflow-y-auto">{zones.map(z => <li key={z.id} onClick={() => setZid(z.id)} className={`px-3 py-2 border-b border-line/60 cursor-pointer ${zid === z.id && mode === 'edit' ? 'bg-accent/10' : ''}`}>
            <div className="flex items-center gap-2"><input type="color" value={z.color} onChange={e => M.updateZone(z.id, { color: e.target.value })} className="!w-7 !h-7" aria-label="Region colour" />
              <input className="flex-1 min-w-0 !py-1" value={z.name} onChange={e => rename(z.id, e.target.value)} aria-label="Region name" />
              <button title="Delete region" onClick={e => { e.stopPropagation(); confirmAction(`Delete ${z.name}? Its painted area is cleared.`, () => { labels.current.forEach((v, i) => { if (v === z.id) labels.current[i] = 0; }); M.removeZone(z.id); setRev(r => r + 1); save(); }); }} className="text-mute hover:text-bad"><Trash2 size={14} /></button></div>
            <div className="flex items-center gap-2 mt-1.5 text-xs"><span className="text-mute">Population</span><input type="number" min={0} step={10000} className="w-28 !py-1" value={z.pop} onChange={e => M.updateZone(z.id, { pop: Math.max(0, +e.target.value) })} aria-label="Population" />
              <span className="text-mute ml-auto">{totalPop ? ((z.pop / totalPop) * 100).toFixed(1) : 0}%</span></div>
          </li>)}</ul><div className="px-3 py-2 text-xs text-mute">Total population {totalPop.toLocaleString()}</div></Card>
        <Card title="Vote model" actions={<Toggle on={model.enabled} set={v => M.setModel({ enabled: v })} />}>
          <p className="text-xs text-mute mb-3">Builds votes per region from population × turnout. Each party’s national share stays inside the band set on its Parties page, and you can force who wins where.</p>
          {model.enabled && <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3"><Field label={`Turnout ${model.turnout}%`}><input type="range" min={30} max={95} className="w-full" value={model.turnout} onChange={e => M.setModel({ turnout: +e.target.value })} /></Field>
              <Field label={`Regional variation ${model.spread.toFixed(1)}`}><input type="range" min={0} max={1.5} step={0.1} className="w-full" value={model.spread} onChange={e => M.setModel({ spread: +e.target.value })} /></Field></div>
            <Btn sm onClick={() => M.setModel({ seed: Math.floor(Math.random() * 1e6) })}><Dices size={13} />Re-roll</Btn>
            {model.warnings.map(w => <div key={w} className="text-xs text-warn bg-warn/10 rounded-lg px-2.5 py-1.5">{w}</div>)}
            <div className="space-y-1.5">{zones.map(z => <div key={z.id} className="flex items-center gap-2 text-xs"><span className="w-24 truncate">{z.name}</span>
              <select className="flex-1 !py-1" aria-label={`Winner in ${z.name}`} value={model.winners[z.id] ?? ''} onChange={e => { const w = { ...model.winners }; if (e.target.value) w[z.id] = e.target.value; else delete w[z.id]; M.setModel({ winners: w }); }}>
                <option value="">Winner: natural</option>{P.parties.map(p => <option key={p.id} value={p.id}>Force {p.abbr}</option>)}</select></div>)}</div>
          </div>}
        </Card>
        <Card title="Results by region" pad={false}><table><thead><tr><th>Region</th><th>Votes lead</th><th className="text-right">Seats</th></tr></thead><tbody>
          {stats.map(s => { const w = P.P.get(s.winV ?? ''); return <tr key={s.z.id}><td className="font-medium">{s.z.name}</td><td>{w ? <span className="inline-flex items-center gap-1.5"><PartyLogo party={w} size={16} />{w.abbr} <span className="text-mute">{(s.votes[w.id] ?? 0).toFixed(0)}%</span></span> : '—'}</td><td className="text-right tabular-nums">{s.nSeats}</td></tr>; })}</tbody></table></Card>
      </div>
    </div>
  </>;
}
