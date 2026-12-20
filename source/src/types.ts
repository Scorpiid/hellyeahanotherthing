export type Gender = 'm' | 'f' | 'x';
export type System = 'dhondt' | 'sainte-lague' | 'hare' | 'fptp' | 'parallel' | 'mmp';

export interface Party {
  id: string; name: string; abbr: string; color: string;
  emoji: string; logo?: string;
  lean: number;            // -100 (far left) … +100 (far right)
  discipline: number;      // 0-100 whip strength
  popularity: number;      // current poll %, drifts over time
  band?: { lo: number; hi: number }; // allowed national vote share (%)
  leaderId?: string | null;
  founded: number;
}
export interface MP {
  id: string; name: string; partyId: string | null; region: string;
  gender: Gender; age: number; lean: number; loyalty: number; since: number;
}
export interface ElectionResult { partyId: string; pct: number; seats: number }
export interface Election {
  id: string; year: number; system: System; threshold: number; turnout: number;
  results: ElectionResult[]; regional?: Record<string, Record<string, number>>;
  gallagher: number; enp: number; retained: number; notes: string[];
}
export interface Government {
  partyIds: string[]; pmId: string | null; cabinet: Record<string, string | null>; since: number;
}
export type VoteCh = 'y' | 'n' | 'a' | 'x';
export interface Bill {
  id: string; title: string; summary: string; lean: number; sponsorId: string | null;
  rule: 'simple' | 'absolute' | 'twothirds'; year: number;
  status: 'proposed' | 'passed' | 'failed';
  votes?: Record<string, VoteCh>; tally?: { y: number; n: number; a: number; x: number };
}
export interface GameEvent { id: string; year: number; kind: string; text: string }
export type ColorBy = 'party' | 'ideology' | 'government' | 'region' | 'gender' | 'age';
export type LayoutName = 'hemicycle' | 'horseshoe' | 'circular' | 'rectangular';
export interface Settings {
  name: string; year: number; layout: LayoutName; colorBy: ColorBy; theme: 'dark' | 'light';
  system: System; threshold: number; term: number; seatLabels: boolean;
}
export interface PollPoint { year: number; shares: Record<string, number> }
export interface Data {
  parties: Party[]; mps: MP[]; elections: Election[]; gov: Government | null;
  bills: Bill[]; events: GameEvent[]; settings: Settings; polls: PollPoint[];
}
