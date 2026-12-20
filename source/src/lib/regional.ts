/**
 * Regional vote model.
 *
 * Generates per-region vote shares such that
 *   1. each party's population-weighted NATIONAL share stays inside its band (e.g. 20–30 %), and
 *   2. any region with a "winner" override is won by that party.
 * Randomness is seeded, so the same inputs always give the same map until you re-roll.
 */

export interface Band { lo: number; hi: number }

export interface ModelParty { id: string; abbr: string; center: number; lo: number; hi: number }
export interface ModelZone { id: number; name: string; pop: number }

export interface ModelInput {
  zones: ModelZone[];
  parties: ModelParty[];
  winners: Record<number, string>;
  seed: number;
  /** Regional variation: 0 = every region mirrors the nation, 1 = very uneven. */
  spread: number;
}

export interface ModelOutput {
  shares: Record<number, Record<string, number>>;   // percent, each region sums to 100
  national: Record<string, number>;                 // percent
  warnings: string[];
}

// ── Seeded randomness ─────────────────────────────────────────

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gaussian(rnd: () => number): number {
  const u = Math.max(1e-9, rnd()), v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// ── Fit values to bands and a fixed total ─────────────────────

/**
 * Nudges `values` so every entry sits inside its band and the entries sum to `total`.
 * Entries that are already fine move the least. `ok` is false if the bands make that impossible.
 */
export function fitToBands(
  values: Record<string, number>, bands: Record<string, Band | undefined>, total = 100,
): { values: Record<string, number>; ok: boolean } {
  const ids = Object.keys(values);
  const lo = (id: string) => bands[id]?.lo ?? 0;
  const hi = (id: string) => bands[id]?.hi ?? total;
  const x: Record<string, number> = {};
  for (const id of ids) x[id] = Math.min(hi(id), Math.max(lo(id), Math.max(0, values[id] || 0)));

  for (let it = 0; it < 300; it++) {
    const sum = ids.reduce((a, id) => a + x[id], 0);
    const diff = total - sum;
    if (Math.abs(diff) < 1e-9) return { values: x, ok: true };
    const free = ids.filter(id => (diff > 0 ? x[id] < hi(id) - 1e-9 : x[id] > lo(id) + 1e-9));
    if (!free.length) return { values: x, ok: false };
    const wSum = free.reduce((a, id) => a + Math.max(x[id], 0.05), 0);
    for (const id of free) {
      x[id] = Math.min(hi(id), Math.max(lo(id), x[id] + diff * (Math.max(x[id], 0.05) / wSum)));
    }
  }
  const sum = ids.reduce((a, id) => a + x[id], 0);
  return { values: x, ok: Math.abs(total - sum) < 1e-4 };
}

/** Random shares inside each party's band that add up to 100. */
export function randomWithinBands(
  ids: string[], bands: Record<string, Band | undefined>, fallback: Record<string, number>,
): Record<string, number> {
  const raw: Record<string, number> = {};
  for (const id of ids) {
    const b = bands[id];
    raw[id] = b ? b.lo + Math.random() * (b.hi - b.lo) : (fallback[id] ?? 5) * (0.7 + Math.random() * 0.6);
  }
  return fitToBands(raw, bands).values;
}

// ── The generator ─────────────────────────────────────────────

const WIN_MARGIN = 1.5; // percentage points a forced winner must lead by

export function generateRegionalShares(input: ModelInput): ModelOutput {
  const { zones, parties, winners, seed, spread } = input;
  const warnings: string[] = [];
  const out: ModelOutput = { shares: {}, national: {}, warnings };

  const totalPop = zones.reduce((a, z) => a + z.pop, 0);
  if (!zones.length || totalPop <= 0) { warnings.push('Enter a population for at least one region.'); return out; }
  if (parties.length < 2) { warnings.push('At least two active parties are needed.'); return out; }

  const bands: Record<string, Band> = {};
  parties.forEach(p => { bands[p.id] = { lo: p.lo, hi: p.hi }; });
  const sumLo = parties.reduce((a, p) => a + p.lo, 0), sumHi = parties.reduce((a, p) => a + p.hi, 0);
  if (sumLo > 100.0001) warnings.push(`The minimums add up to ${sumLo.toFixed(0)}% — they can't all be met. Lower some minimums.`);
  if (sumHi < 99.9999) warnings.push(`The maximums only add up to ${sumHi.toFixed(0)}% — votes can't reach 100%. Raise some maximums.`);

  // Starting national picture: each party's centre, squeezed into its band, summing to 100.
  const centers: Record<string, number> = {};
  parties.forEach(p => { centers[p.id] = p.center; });
  const T0 = fitToBands(centers, bands).values;

  // Regional noise, seeded per (region, party) so editing one region barely disturbs the others.
  const s: Record<number, Record<string, number>> = {};
  for (const z of zones) {
    s[z.id] = {};
    let sum = 0;
    for (const p of parties) {
      const rnd = mulberry32((seed ^ hashStr(`${z.id}|${p.id}`)) >>> 0);
      const v = Math.max(0.05, T0[p.id]) * Math.exp(gaussian(rnd) * 0.55 * spread);
      s[z.id][p.id] = v; sum += v;
    }
    for (const p of parties) s[z.id][p.id] = (s[z.id][p.id] / sum) * 100;
  }

  const national = () => {
    const n: Record<string, number> = {};
    for (const p of parties) n[p.id] = 0;
    for (const z of zones) for (const p of parties) n[p.id] += (z.pop / totalPop) * s[z.id][p.id];
    return n;
  };
  const enforceWinners = () => {
    let moved = false;
    for (const z of zones) {
      const w = winners[z.id];
      if (!w || !(w in s[z.id])) continue;
      const row = s[z.id];
      let m = 0;
      for (const p of parties) if (p.id !== w) m = Math.max(m, row[p.id]);
      const O = 100 - row[w];
      if (O <= 1e-9) continue;
      const k = m / O;
      const need = (WIN_MARGIN + 100 * k) / (1 + k);
      if (row[w] < need - 1e-9) {
        const scale = (100 - need) / O;
        for (const p of parties) row[p.id] = p.id === w ? need : row[p.id] * scale;
        moved = true;
      }
    }
    return moved;
  };

  enforceWinners();
  for (let it = 0; it < 500; it++) {
    const N = national();
    const T = fitToBands(N, bands).values;
    const err = Math.max(...parties.map(p => Math.abs(N[p.id] - T[p.id])));
    if (err < 0.01) break;
    for (const z of zones) {
      let sum = 0;
      for (const p of parties) { s[z.id][p.id] *= T[p.id] / Math.max(N[p.id], 1e-6); sum += s[z.id][p.id]; }
      for (const p of parties) s[z.id][p.id] = (s[z.id][p.id] / sum) * 100;
    }
    enforceWinners();
  }

  const N = national();
  for (const p of parties) {
    if (N[p.id] < p.lo - 0.05 || N[p.id] > p.hi + 0.05) {
      warnings.push(`${p.abbr} ends at ${N[p.id].toFixed(1)}% nationally, outside its ${p.lo}–${p.hi}% band — the region winners you chose conflict with it.`);
    }
  }
  for (const z of zones) {
    const w = winners[z.id];
    if (!w) continue;
    const top = parties.reduce((a, p) => (s[z.id][p.id] > s[z.id][a.id] ? p : a), parties[0]);
    if (top.id !== w) warnings.push(`${z.name}: couldn't make ${parties.find(p => p.id === w)?.abbr ?? 'that party'} win.`);
  }

  out.shares = s;
  out.national = N;
  return out;
}

// ── Bridging the map and elections ────────────────────────────

/** National vote share (%) per party: the population-weighted total of the regional shares. */
export function nationalFromModel(
  zones: { id: number; pop: number }[], shares: Record<number, Record<string, number>>,
): Record<string, number> {
  const total = zones.reduce((a, z) => a + (shares[z.id] ? z.pop : 0), 0);
  const out: Record<string, number> = {};
  if (total <= 0) return out;
  for (const z of zones) {
    const row = shares[z.id];
    if (!row) continue;
    for (const [pid, pct] of Object.entries(row)) out[pid] = (out[pid] ?? 0) + (z.pop / total) * pct;
  }
  return out;
}

/** Largest-remainder rounding of non-negative weights to integers summing to `total`. */
function apportionInt(weights: number[], total: number): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map(w => (sum > 0 ? (w / sum) * total : total / weights.length));
  const base = exact.map(Math.floor);
  let left = total - base.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => ({ i, f: e - Math.floor(e) })).sort((a, b) => b.f - a.f);
  for (let k = 0; left > 0 && order.length; k = (k + 1) % order.length, left--) base[order[k].i]++;
  return base;
}

/**
 * Places every party's seats in the regions so that BOTH hold:
 *   - each party keeps exactly its national seat total, and
 *   - each region gets a number of seats proportional to its population,
 * while inside a region the seats follow the votes (so whoever wins a region's vote leads its seats).
 * This is a biproportional apportionment: iterative scaling of the votes table to the two sets of
 * totals, then rounding that keeps every row and column total exact.
 * Returns partyId -> region name -> seats.
 */
export function allocateSeatsByRegion(
  seats: Record<string, number>,
  zones: { id: number; name: string; pop: number }[],
  shares: Record<number, Record<string, number>>,
): Record<string, Record<string, number>> {
  const pids = Object.keys(seats).filter(id => seats[id] > 0);
  const out: Record<string, Record<string, number>> = {};
  if (!pids.length || !zones.length) return out;
  const total = pids.reduce((a, id) => a + seats[id], 0);

  const rowT = apportionInt(zones.map(z => z.pop), total);   // seats per region
  const colT = pids.map(id => seats[id]);                    // seats per party

  // votes table (+ a tiny floor so a party with no votes recorded can still be placed)
  const X = zones.map(z => pids.map(id => Math.max(1e-6, z.pop * ((shares[z.id]?.[id] ?? 0) / 100))));
  for (let it = 0; it < 300; it++) {
    let err = 0;
    for (let i = 0; i < zones.length; i++) {
      const r = X[i].reduce((a, b) => a + b, 0);
      const k = r > 0 ? rowT[i] / r : 1;
      for (let j = 0; j < pids.length; j++) X[i][j] *= k;
    }
    for (let j = 0; j < pids.length; j++) {
      let c = 0; for (let i = 0; i < zones.length; i++) c += X[i][j];
      const k = c > 0 ? colT[j] / c : 1;
      err = Math.max(err, Math.abs(c - colT[j]));
      for (let i = 0; i < zones.length; i++) X[i][j] *= k;
    }
    if (err < 1e-6) break;
  }

  // integer rounding that preserves every row and column total
  const N = X.map(row => row.map(Math.floor));
  const rowDef = rowT.map((t, i) => t - N[i].reduce((a, b) => a + b, 0));
  const colDef = colT.map((t, j) => t - N.reduce((a, row) => a + row[j], 0));
  for (let guard = 0; guard < total + 50; guard++) {
    let best: [number, number] | null = null, bf = -1;
    for (let i = 0; i < zones.length; i++) {
      if (rowDef[i] <= 0) continue;
      for (let j = 0; j < pids.length; j++) {
        if (colDef[j] <= 0) continue;
        const f = X[i][j] - Math.floor(X[i][j]);
        if (f > bf) { bf = f; best = [i, j]; }
      }
    }
    if (!best) break;
    N[best[0]][best[1]]++; rowDef[best[0]]--; colDef[best[1]]--;
  }

  pids.forEach((id, j) => {
    out[id] = {};
    zones.forEach((z, i) => { if (N[i][j] > 0) out[id][z.name] = (out[id][z.name] ?? 0) + N[i][j]; });
  });
  return out;
}
