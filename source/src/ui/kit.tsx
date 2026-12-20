import { useEffect, useState, type ReactNode } from 'react';
import { X, Check } from 'lucide-react';
import type { Party } from '../types';
import { legible } from '../lib/util';
import { create } from 'zustand';

export function PartyLogo({ party, size = 24 }: { party: { color: string; emoji?: string; logo?: string; abbr?: string } | null | undefined; size?: number }) {
  const c = party?.color ?? '#94a3b8';
  const s = { width: size, height: size, borderRadius: size * 0.28, flex: 'none' as const };
  if (party?.logo) return <img src={party.logo} alt="" style={{ ...s, objectFit: 'contain', background: '#fff', border: `2px solid ${c}` }} />;
  return <span style={{ ...s, background: c + '33', border: `2px solid ${c}`, fontSize: size * 0.55, lineHeight: 1 }} className="inline-flex items-center justify-center">{party?.emoji ?? '◌'}</span>;
}
export const PartyTag = ({ party }: { party: Party | null | undefined }) => (
  <span className="inline-flex items-center gap-1.5 font-medium"><PartyLogo party={party} size={28} /><span style={{ color: legible(party?.color ?? '#94a3b8') }}>{party?.abbr ?? 'IND'}</span></span>
);

export const Card = ({ title, actions, children, className = '', pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) => (
  <section className={`bg-panel border border-line rounded-xl ${className}`}>
    {(title || actions) && <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-line"><h3 className="font-semibold text-[13px] tracking-wide">{title}</h3><div className="flex items-center gap-2">{actions}</div></header>}
    <div className={pad ? 'p-4' : ''}>{children}</div>
  </section>
);
export const PageHead = ({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) => (
  <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
    <div><h1 className="text-2xl font-bold tracking-tight">{title}</h1>{sub && <p className="text-mute mt-0.5">{sub}</p>}</div>
    <div className="flex flex-wrap items-center gap-2">{children}</div>
  </div>
);
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { v?: 'primary' | 'ghost' | 'danger' | 'soft'; sm?: boolean };
export const Btn = ({ v = 'soft', sm, className = '', ...p }: BtnProps) => (
  <button {...p} className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:opacity-40 disabled:pointer-events-none ${sm ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2'} ${
    v === 'primary' ? 'bg-accent text-white hover:brightness-110' : v === 'danger' ? 'bg-bad/15 text-bad hover:bg-bad/25' : v === 'ghost' ? 'text-mute hover:text-ink hover:bg-panel2' : 'bg-panel2 border border-line hover:border-mute/50'} ${className}`} />
);
export const Stat = ({ label, value, sub, accent }: { label: string; value: ReactNode; sub?: ReactNode; accent?: string }) => (
  <div className="bg-panel border border-line rounded-xl p-4 min-w-0">
    <div className="text-[11px] uppercase tracking-wider text-mute font-semibold truncate">{label}</div>
    <div className="text-2xl font-bold mt-1 tabular-nums" style={accent ? { color: accent } : undefined}>{value}</div>
    {sub && <div className="text-xs text-mute mt-0.5">{sub}</div>}
  </div>
);
export const Badge = ({ children, color = '#64748b' }: { children: ReactNode; color?: string }) => (
  <span className="inline-block rounded-md px-1.5 py-0.5 text-[11px] font-semibold" style={{ background: color + '26', color: legible(color) }}>{children}</span>
);
export const Field = ({ label, hint, children, className = '' }: { label: string; hint?: string; children: ReactNode; className?: string }) => (
  <label className={`block ${className}`}><span className="block text-xs font-medium text-mute mb-1">{label}</span>{children}{hint && <span className="block text-[11px] text-mute mt-1">{hint}</span>}</label>
);
export const Empty = ({ children }: { children: ReactNode }) => <div className="text-center text-mute py-10">{children}</div>;
export function Toggle({ on, set, label }: { on: boolean; set: (v: boolean) => void; label?: ReactNode }) {
  return <button type="button" role="switch" aria-checked={on} onClick={() => set(!on)} className="inline-flex items-center gap-2 text-left">
    <span className={`w-9 h-5 rounded-full relative transition flex-none ${on ? 'bg-accent' : 'bg-line'}`}><span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} /></span>{label}</button>;
}
export function Tabs<T extends string>({ value, set, items }: { value: T; set: (v: T) => void; items: { id: T; label: ReactNode }[] }) {
  return <div className="inline-flex bg-panel2 border border-line rounded-lg p-0.5">{items.map(i => (
    <button key={i.id} onClick={() => set(i.id)} className={`px-3 py-1 rounded-md text-xs font-medium transition ${value === i.id ? 'bg-accent text-white' : 'text-mute hover:text-ink'}`}>{i.label}</button>))}</div>;
}
export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => { if (!open) return; const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [open, onClose]);
  if (!open) return null;
  return <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div role="dialog" aria-label={title} className={`bg-panel border border-line rounded-2xl shadow-2xl w-full ${wide ? 'max-w-3xl' : 'max-w-md'} max-h-[90vh] flex flex-col`}>
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-line"><h2 className="font-semibold">{title}</h2><button onClick={onClose} className="text-mute hover:text-ink" aria-label="Close"><X size={18} /></button></div>
      <div className="p-5 overflow-y-auto">{children}</div>
      {footer && <div className="px-5 py-3.5 border-t border-line flex justify-end gap-2">{footer}</div>}
    </div></div>;
}

// toasts + confirm (tiny global store)
interface UI { toasts: { id: number; text: string; bad?: boolean }[]; confirm: null | { text: string; ok: () => void; label?: string } }
export const useUI = create<UI>(() => ({ toasts: [], confirm: null }));
let tid = 0;
export function toast(text: string, bad = false) {
  const id = ++tid; useUI.setState(s => ({ toasts: [...s.toasts, { id, text, bad }] }));
  setTimeout(() => useUI.setState(s => ({ toasts: s.toasts.filter(t => t.id !== id) })), 3800);
}
export const confirmAction = (text: string, ok: () => void, label?: string) => useUI.setState({ confirm: { text, ok, label } });
export function Overlays() {
  const { toasts, confirm } = useUI();
  return <>
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm">{toasts.map(t => (
      <div key={t.id} className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border shadow-xl bg-panel ${t.bad ? 'border-bad/50' : 'border-line'}`}>{t.bad ? <X size={16} className="text-bad" /> : <Check size={16} className="text-good" />}{t.text}</div>))}</div>
    <Modal open={!!confirm} onClose={() => useUI.setState({ confirm: null })} title="Are you sure?" footer={<><Btn onClick={() => useUI.setState({ confirm: null })}>Cancel</Btn><Btn v="danger" onClick={() => { confirm?.ok(); useUI.setState({ confirm: null }); }}>{confirm?.label ?? 'Confirm'}</Btn></>}>{confirm?.text}</Modal>
  </>;
}
export function useLocal<T>(key: string, init: T) {
  const [v, setV] = useState<T>(() => { try { const s = sessionStorage.getItem(key); return s ? JSON.parse(s) : init; } catch { return init; } });
  useEffect(() => { try { sessionStorage.setItem(key, JSON.stringify(v)); } catch { /* */ } }, [key, v]);
  return [v, setV] as const;
}
