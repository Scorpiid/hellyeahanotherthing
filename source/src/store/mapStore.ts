import { create } from 'zustand';
import { persist, createJSONStorage, type StateStorage } from 'zustand/middleware';

export interface MapZone { id: number; name: string; color: string; pop: number }
export interface VoteModel {
  enabled: boolean; turnout: number; seed: number; spread: number;
  winners: Record<number, string>; shares: Record<number, Record<string, number>>; sig: string; warnings: string[];
}
export const DEFAULT_MODEL: VoteModel = { enabled: false, turnout: 68, seed: 1, spread: 0.7, winners: {}, shares: {}, sig: '', warnings: [] };
export const ZONE_COLORS = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#84cc16', '#06b6d4', '#a855f7', '#eab308'];
export const DEFAULT_ZONES: MapZone[] = [
  ['Capital', 2400000], ['Northern', 1300000], ['Southern', 2100000], ['Eastern', 900000], ['Western', 1200000], ['Central', 1500000],
].map(([name, pop], i) => ({ id: i + 1, name: name as string, color: ZONE_COLORS[i], pop: pop as number }));

export interface MapFile { v: 2; image: MapState['image']; paint: string | null; zones: MapZone[]; model: VoteModel }
interface MapState {
  image: { dataUrl: string; w: number; h: number } | null;
  paint: string | null;
  zones: MapZone[]; model: VoteModel; saveError: string | null;
  setImage: (i: MapState['image']) => void;
  setPaint: (p: string | null) => void;
  setZones: (z: MapZone[]) => void;
  setModel: (m: Partial<VoteModel>) => void;
  updateZone: (id: number, p: Partial<MapZone>) => void;
  addZone: () => number | null;
  removeZone: (id: number) => void;
  loadFile: (f: MapFile) => void;
  clear: () => void;
}

const storage: StateStorage = {
  getItem: k => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => { try { localStorage.setItem(k, v); if (useMapStore.getState().saveError) queueMicrotask(() => useMapStore.setState({ saveError: null })); } catch { if (!useMapStore.getState().saveError) queueMicrotask(() => useMapStore.setState({ saveError: 'Browser storage is full — the map will not survive a reload. Use “Save map”.' })); } },
  removeItem: k => { try { localStorage.removeItem(k); } catch { /* */ } },
};

export const useMapStore = create<MapState>()(persist((set, get) => ({
  image: null, paint: null, zones: DEFAULT_ZONES, model: DEFAULT_MODEL, saveError: null,
  setImage: image => set({ image }),
  setPaint: paint => set({ paint }),
  setZones: zones => set({ zones }),
  setModel: m => set(s => ({ model: { ...s.model, ...m } })),
  updateZone: (id, p) => set(s => ({ zones: s.zones.map(z => z.id === id ? { ...z, ...p } : z) })),
  addZone: () => {
    const { zones } = get();
    const id = Array.from({ length: 255 }, (_, i) => i + 1).find(i => !zones.some(z => z.id === i));
    if (!id) return null;
    set({ zones: [...zones, { id, name: `Region ${id}`, color: ZONE_COLORS[(id - 1) % ZONE_COLORS.length], pop: 1000000 }] });
    return id;
  },
  removeZone: id => set(s => {
    const { [id]: _w, ...winners } = s.model.winners; const { [id]: _s, ...shares } = s.model.shares;
    return { zones: s.zones.filter(z => z.id !== id), model: { ...s.model, winners, shares, sig: '' } };
  }),
  loadFile: f => set({ image: f.image, paint: f.paint, zones: f.zones, model: { ...DEFAULT_MODEL, ...f.model } }),
  clear: () => set({ image: null, paint: null, zones: DEFAULT_ZONES, model: DEFAULT_MODEL }),
}), {
  name: 'parliamentsim-v2-map', storage: createJSONStorage(() => storage),
  partialize: s => ({ image: s.image, paint: s.paint, zones: s.zones, model: s.model }),
}));
