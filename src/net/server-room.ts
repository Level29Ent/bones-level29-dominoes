import { chooseMove } from '../engine/ai.ts';
import { canDraw, createGame, drawTile, legalMoves, nextRound, passTurn, playTile, tick } from '../engine/dominoes.ts';
import type { GameState, Move, Settings } from '../engine/types.ts';
import { AVATARS, aiAvatar, DEFAULT_AVATAR, validAvatar } from '../avatars.ts';
import { cleanName } from './transport.ts';
import type { Seat, Snapshot } from './room.ts';

export const RECONNECT_GRACE_MS = 4000;
export const ROOM_TTL_MS = 6 * 60 * 60 * 1000;
export const DEFAULT_ONLINE_SETTINGS: Settings = { mode: 'all-fives', variant: 'draw', target: 100, blitz: true };

export interface Member {
  id: string;
  token: string;
  name: string;
  avatar: string;
  connected: boolean;
  disconnectedAt: number | null;
  bot: boolean;
}
export interface OnlineData {
  version: 1;
  code: string;
  capacity: number;
  host: string;
  seats: (Member | 'ai' | null)[];
  bots: (Seat | null)[];
  settings: Settings;
  game: GameState | null;
  revision: number;
  actionAt: number;
  clockAt: number;
  updatedAt: number;
}

export function validateSettings(raw: unknown): Settings {
  if (raw === undefined) return { ...DEFAULT_ONLINE_SETTINGS };
  if (!raw || typeof raw !== 'object') throw new Error('Invalid game settings.');
  const s = raw as Record<string, unknown>;
  if ((s.mode !== 'all-fives' && s.mode !== 'cutthroat') ||
      (s.variant !== 'draw' && s.variant !== 'block') ||
      (s.target !== 100 && s.target !== 150) || typeof s.blitz !== 'boolean') {
    throw new Error('Invalid game settings.');
  }
  return { mode: s.mode, variant: s.variant, target: s.target, blitz: s.blitz };
}
function validateCapacity(n: unknown): number {
  if (n !== 2 && n !== 3 && n !== 4) throw new Error('Choose 2, 3, or 4 players.');
  return n;
}
function member(profile: { name?: unknown; avatar?: unknown }): Member {
  return {
    id: crypto.randomUUID(),
    token: crypto.randomUUID() + crypto.randomUUID(),
    name: cleanName(profile.name, 'Player'),
    avatar: validAvatar(profile.avatar) ? profile.avatar : DEFAULT_AVATAR,
    connected: false,
    disconnectedAt: null,
    bot: false,
  };
}
export function isMember(s: OnlineData['seats'][number]): s is Member {
  return typeof s === 'object' && s !== null;
}

export class ServerRoom {
  data: OnlineData;
  constructor(data: OnlineData) { this.data = data; }

  static create(code: string, profile: { name?: unknown; avatar?: unknown; capacity?: unknown; settings?: unknown }, now = Date.now()): ServerRoom {
    const capacity = validateCapacity(profile.capacity ?? 4);
    const host = member(profile);
    host.disconnectedAt = now;
    return new ServerRoom({
      version: 1, code, capacity, host: host.id,
      seats: Array.from({ length: capacity }, (_, i) => i === 0 ? host : null),
      bots: Array.from({ length: capacity }, () => null),
      settings: validateSettings(profile.settings),
      game: null, revision: 1, actionAt: now, clockAt: now, updatedAt: now,
    });
  }

  get active(): boolean {
    const g = this.data.game;
    return !!g && g.phase !== 'match-over';
  }
  index(id: string): number {
    return this.data.seats.findIndex(s => isMember(s) && s.id === id);
  }
  members(): Member[] { return this.data.seats.filter(isMember); }
  byToken(token: unknown): Member | undefined {
    if (typeof token !== 'string' || !token) return undefined;
    return this.members().find(m => m.token === token);
  }
  private touch(now: number): void {
    this.data.revision++;
    this.data.updatedAt = now;
  }
  private gameChanged(now: number): void {
    this.data.actionAt = now;
    this.touch(now);
  }
  private bot(i: number): Seat {
    const d = this.data;
    const used = d.seats.map((s, j) => isMember(s) ? s.avatar : d.bots[j]?.avatar);
    const avatar = aiAvatar(i, used);
    return { kind: 'ai', name: AVATARS.find(a => a.id === avatar)!.name, clientId: null, avatar };
  }
  private setBot(i: number): void {
    this.data.seats[i] = 'ai';
    this.data.bots[i] = this.bot(i);
    const g = this.data.game;
    if (g?.players[i]) {
      g.players[i].isAI = true;
      g.players[i].name = this.data.bots[i]!.name;
      g.players[i].avatar = this.data.bots[i]!.avatar;
    }
  }
  private clearSeat(i: number): void {
    this.data.seats[i] = null;
    this.data.bots[i] = null;
  }
  private migrateHost(): void {
    const d = this.data;
    const current = this.members().find(m => m.id === d.host);
    if (current?.connected) return;
    const next = this.members().find(m => m.connected);
    if (next) d.host = next.id;
    else if (!current) d.host = this.members()[0]?.id ?? '';
  }

  clock(now: number): boolean {
    const d = this.data;
    const elapsed = Math.max(0, now - d.clockAt);
    d.clockAt = now;
    if (d.game && tick(d.game, elapsed)) {
      this.gameChanged(now);
      return true;
    }
    return false;
  }

  join(profile: { token?: unknown; name?: unknown; avatar?: unknown }, now = Date.now()): Member {
    this.advance(now);
    const d = this.data;
    const existing = this.byToken(profile.token);
    if (existing) {
      existing.connected = true;
      existing.disconnectedAt = null;
      existing.bot = false;
      const i = this.index(existing.id);
      if (d.game) {
        d.game.players[i].isAI = false;
        d.game.players[i].name = existing.name;
        d.game.players[i].avatar = existing.avatar;
      }
      const host = this.members().find(m => m.id === d.host);
      if (!host || (!host.connected && host.bot)) d.host = existing.id;
      this.touch(now);
      return existing;
    }
    if (profile.token) {
      // A stale session may join a lobby as a new player, but cannot take another player's seat.
      if (this.active) throw new Error('Your previous seat is no longer available. This match is already in progress.');
    }
    if (this.active) throw new Error('This match has already started. Join again when the host returns to the lobby.');
    let slot = d.seats.findIndex(s => s === null);
    if (slot < 0) slot = d.seats.findIndex(s => s === 'ai');
    if (slot < 0) throw new Error('This table is full.');
    if (d.game?.phase === 'match-over') this.toLobby(now);
    // Returning to the lobby can change AI seats, so find a free seat again.
    if (d.seats[slot] !== null && d.seats[slot] !== 'ai') {
      slot = d.seats.findIndex(s => s === null || s === 'ai');
      if (slot < 0) throw new Error('This table is full.');
    }
    const m = member(profile);
    m.connected = true;
    d.seats[slot] = m;
    d.bots[slot] = null;
    const host = this.members().find(x => x.id === d.host);
    if (!host) d.host = m.id;
    this.touch(now);
    return m;
  }

  disconnect(id: string, now = Date.now()): void {
    const i = this.index(id);
    if (i < 0) return;
    this.clock(now);
    const m = this.data.seats[i] as Member;
    if (!m.connected) return;
    m.connected = false;
    m.disconnectedAt = now;
    this.touch(now);
  }

  leave(id: string, now = Date.now()): void {
    const i = this.index(id);
    if (i < 0) return;
    this.clock(now);
    if (this.active) this.setBot(i);
    else this.clearSeat(i);
    this.migrateHost();
    this.touch(now);
  }

  private toLobby(now: number): void {
    const d = this.data;
    d.game = null;
    d.seats.forEach((s, i) => {
      if (s === 'ai' || (isMember(s) && !s.connected && s.bot)) this.clearSeat(i);
    });
    this.migrateHost();
    this.gameChanged(now);
  }

  command(id: string, raw: unknown, now = Date.now()): void {
    this.advance(now);
    const d = this.data;
    const i = this.index(id);
    if (i < 0) throw new Error('You are not seated at this table.');
    if (!raw || typeof raw !== 'object') throw new Error('Invalid action.');
    const a = raw as Record<string, any>;
    const hostOnly = () => { if (d.host !== id) throw new Error('Only the host can do that.'); };

    if (a.type === 'capacity') {
      hostOnly();
      if (this.active) throw new Error('A match is already running.');
      const n = validateCapacity(a.capacity);
      if (d.seats.slice(n).some(isMember)) throw new Error('More friends are seated than that table size allows.');
      if (d.game) this.toLobby(now);
      d.seats = d.seats.slice(0, n);
      d.bots = d.bots.slice(0, n);
      while (d.seats.length < n) { d.seats.push(null); d.bots.push(null); }
      d.capacity = n;
      this.touch(now); return;
    }
    if (a.type === 'settings') {
      hostOnly();
      if (this.active) throw new Error('Change settings before starting the match.');
      d.settings = validateSettings(a.settings);
      this.touch(now); return;
    }
    if (a.type === 'fill') {
      hostOnly();
      if (this.active) throw new Error('A match is already running.');
      d.seats.forEach((s, j) => { if (s === null) this.setBot(j); });
      this.touch(now); return;
    }
    if (a.type === 'lobby') {
      hostOnly();
      if (this.active) throw new Error('A match is already running.');
      this.toLobby(now); return;
    }
    if (a.type === 'start') {
      hostOnly();
      if (this.active) throw new Error('A match is already running.');
      d.seats.forEach((s, j) => {
        if (isMember(s) && !s.connected && s.bot) this.clearSeat(j);
      });
      d.seats.forEach((s, j) => { if (s === null) this.setBot(j); });
      d.game = createGame(d.seats.map((s, j) => {
        if (isMember(s)) return { name: s.name, isAI: !s.connected && s.bot, avatar: s.avatar };
        const b = d.bots[j]!;
        return { name: b.name, isAI: true, avatar: b.avatar };
      }), d.settings, crypto.getRandomValues(new Uint32Array(1))[0]);
      d.clockAt = now;
      this.gameChanged(now); return;
    }
    if (a.type === 'avatar') {
      if (!validAvatar(a.avatar)) throw new Error('Unknown avatar.');
      const m = d.seats[i] as Member;
      m.avatar = a.avatar;
      if (d.game) d.game.players[i].avatar = a.avatar;
      this.touch(now); return;
    }
    if (a.type === 'pause') throw new Error('Friend tables cannot be paused.');

    const g = d.game;
    if (!g) throw new Error('The match has not started.');
    if (g.phase === 'match-over') throw new Error('This match has ended.');
    if (a.gameId !== undefined && a.gameId !== g.id) throw new Error('That move belongs to a previous match.');
    if (a.seq !== undefined && a.seq !== g.seq) throw new Error('The table changed. Please try your move again.');
    if (a.type === 'play') {
      const move = a.move as Move | undefined;
      if (!move || typeof move.tileId !== 'string' || !['start','left','right','up','down'].includes(move.arm)) throw new Error('Invalid move.');
      playTile(g, i, { tileId: move.tileId, arm: move.arm });
    } else if (a.type === 'draw') drawTile(g, i);
    else if (a.type === 'pass') passTurn(g, i);
    else if (a.type === 'next') {
      hostOnly();
      nextRound(g);
    } else throw new Error('Unknown action.');
    this.gameChanged(now);
  }

  advance(now = Date.now()): boolean {
    const d = this.data;
    const before = d.revision;
    this.clock(now);
    d.seats.forEach((s, i) => {
      if (!isMember(s) || s.connected || s.bot || s.disconnectedAt === null) return;
      if (now < s.disconnectedAt + RECONNECT_GRACE_MS) return;
      s.bot = true;
      if (this.active && d.game) {
        const p = d.game.players[i];
        p.isAI = true;
        const used = d.game.players.map(x => x.name);
        const botName = AVATARS.map(a => a.name).find(n => !used.includes(n)) ?? 'Level 29';
        p.name = `${botName} (AI)`;
        if (d.game.turn === i) d.actionAt = now;
      } else {
        this.clearSeat(i);
      }
      if (d.host === s.id) this.migrateHost();
      this.touch(now);
    });

    const g = d.game;
    if (g && g.phase !== 'match-over' && this.members().some(m => m.connected)) {
      if (g.phase === 'round-over') {
        if (now - d.actionAt >= 2600) { nextRound(g); this.gameChanged(now); }
      } else if (g.players[g.turn].isAI && now - d.actionAt >= 850) {
        const turn = g.turn;
        const move = chooseMove(g, turn);
        if (move) playTile(g, turn, move);
        else if (canDraw(g)) drawTile(g, turn);
        else if (!legalMoves(g, turn).length) passTurn(g, turn);
        this.gameChanged(now);
      }
    }
    return d.revision !== before;
  }

  nextAlarm(now = Date.now()): number {
    const d = this.data;
    const times = [d.updatedAt + ROOM_TTL_MS];
    for (const m of this.members()) {
      if (!m.connected && !m.bot && m.disconnectedAt !== null) times.push(m.disconnectedAt + RECONNECT_GRACE_MS);
    }
    const g = d.game;
    if (g && g.phase !== 'match-over' && this.members().some(m => m.connected)) {
      if (g.settings.blitz) times.push(d.clockAt + g.remainingMs);
      if (g.phase === 'round-over') times.push(d.actionAt + 2600);
      else if (g.players[g.turn].isAI) times.push(d.actionAt + 850);
    }
    return Math.max(now + 20, Math.min(...times));
  }

  view(id: string): { snapshot: Snapshot; seat: number } {
    const d = this.data;
    const seat = this.index(id);
    const seats: Seat[] = d.seats.map((s, i) => {
      if (isMember(s)) {
        const bot = !s.connected && s.bot;
        return {
          kind: bot ? 'ai' : 'human',
          name: bot && d.game ? d.game.players[i].name : s.name,
          clientId: s.id, avatar: s.avatar,
          connected: s.connected, reconnecting: !s.connected,
        };
      }
      if (s === 'ai' && d.bots[i]) return { ...d.bots[i]! };
      return { kind: 'open', name: 'Open seat', clientId: null };
    });
    const game = d.game ? structuredClone(d.game) : null;
    if (game) {
      game.seed = 0;
      game.players.forEach((p, i) => {
        if (i !== seat && game.phase === 'playing') {
          p.hand = p.hand.map((_, j) => ({ id: `hidden-${i}-${j}`, a: -1, b: -1 }));
        }
      });
      game.boneyard = game.boneyard.map((_, j) => ({ id: `hidden-b-${j}`, a: -1, b: -1 }));
    }
    return {
      seat,
      snapshot: {
        code: d.code, capacity: d.capacity, seats, settings: { ...d.settings },
        game, paused: false, revision: d.revision, hostSeat: this.index(d.host),
      },
    };
  }
}
