import { random } from './dominoes.ts';

export interface LeaderEntry {
  name: string;
  wins: number;
  highestSlam: number;
  totalPoints: number;
  games: number;
  local: boolean;
}
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
interface DailyData { entries: LeaderEntry[]; recorded: string[] }

export function dayKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
function memoryFallback(): StorageLike {
  const m = new Map<string,string>();
  return { getItem: k => m.get(k) ?? null, setItem: (k,v) => { m.set(k,v); } };
}
const fallback = memoryFallback();

function load(storage: StorageLike, day: string): DailyData {
  try {
    const raw = storage.getItem(`bones-daily-${day}`);
    if (raw) {
      const data = JSON.parse(raw) as DailyData;
      if (Array.isArray(data.entries) && Array.isArray(data.recorded)) return data;
    }
  } catch { /* use seeded data */ }
  let seed = 0;
  for (const ch of day) seed = (Math.imul(seed,31) + ch.charCodeAt(0)) >>> 0;
  const rnd = () => { const [n,s] = random(seed); seed=s; return n; };
  const names = ['Third Ward Trey','Bayou Bea','Sunday Slim','Queen Keisha','Domino Dre'];
  return {
    recorded: [],
    entries: names.map(name => ({
      name, wins: 1 + Math.floor(rnd()*4),
      highestSlam: 10 + 5*Math.floor(rnd()*5),
      totalPoints: 80 + Math.floor(rnd()*320),
      games: 5, local: false,
    })),
  };
}

export function getStorage(): StorageLike {
  try { if (typeof localStorage !== 'undefined') return localStorage; } catch { /* ignore */ }
  return fallback;
}

export function dailyLeaderboard(storage: StorageLike = getStorage(), day = dayKey()): LeaderEntry[] {
  return load(storage,day).entries.sort((a,b) =>
    b.wins-a.wins || b.totalPoints-a.totalPoints || b.highestSlam-a.highestSlam);
}

export function recordMatch(match: { id: string; name: string; won: boolean; points: number; highestSlam: number },
  storage: StorageLike = getStorage(), day = dayKey()): void {
  const data = load(storage,day);
  if (data.recorded.includes(match.id)) return;
  data.recorded.push(match.id);
  let entry = data.entries.find(e => e.local && e.name === match.name);
  if (!entry) {
    entry = { name: match.name, wins: 0, highestSlam: 0, totalPoints: 0, games: 0, local: true };
    data.entries.push(entry);
  }
  entry.wins += match.won ? 1 : 0;
  entry.totalPoints += match.points;
  entry.highestSlam = Math.max(entry.highestSlam,match.highestSlam);
  entry.games++;
  try { storage.setItem(`bones-daily-${day}`,JSON.stringify(data)); }
  catch { fallback.setItem(`bones-daily-${day}`,JSON.stringify(data)); }
}
