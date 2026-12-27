import { chooseMove } from '../engine/ai.ts';
import { canDraw, createGame, drawTile, legalMoves, nextRound, passTurn, playTile, tick } from '../engine/dominoes.ts';
import type { GameState, Move, Settings } from '../engine/types.ts';
import { BroadcastTransport, cleanName, generateCode, normalizeCode } from './transport.ts';
import type { RoomTransport, TransportFactory } from './transport.ts';
import { AVATARS, aiAvatar, DEFAULT_AVATAR, validAvatar } from '../avatars.ts';

export interface Seat {
  kind: 'human' | 'ai' | 'open';
  name: string;
  clientId: string | null;
  avatar?: string;
  connected?: boolean;
  reconnecting?: boolean;
}
export interface Snapshot {
  code: string | null;
  capacity: number;
  seats: Seat[];
  settings: Settings;
  game: GameState | null;
  paused: boolean;
  revision: number;
  hostSeat?: number;
}
export type Action =
  | { type: 'play'; move: Move }
  | { type: 'draw' }
  | { type: 'pass' }
  | { type: 'next' }
  | { type: 'start' }
  | { type: 'fill' }
  | { type: 'pause' }
  | { type: 'lobby' }
  | { type: 'avatar'; avatar: string };

interface Envelope {
  from: string;
  to?: string;
  type: 'join' | 'state' | 'action' | 'error' | 'ping' | 'leave' | 'closed';
  name?: string;
  avatar?: string;
  action?: Action;
  snapshot?: Snapshot;
  seat?: number;
  message?: string;
}

export const AI_NAMES = ['Big Lou', 'Miss Tee', 'Uncle Ray', 'Dee Dee'];
export const DEFAULT_SETTINGS: Settings = { mode: 'all-fives', variant: 'draw', target: 100, blitz: true };

export class RoomController {
  readonly id = crypto.randomUUID();
  readonly isHost: boolean;
  readonly code: string | null;
  readonly name: string;
  seat = -1;
  state: Snapshot;
  connected = false;
  closed = false;
  onChange: () => void = () => {};
  onError: (message: string) => void = () => {};
  private transport: RoomTransport | null = null;
  private unsubscribe: (() => void) | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastTick = Date.now();
  private lastBeat = Date.now();
  private lastHost = Date.now();
  private seen = new Map<string, number>();
  private actionAt = Date.now();
  private joinTimer: ReturnType<typeof setInterval> | null = null;

  constructor(opts: {
    host: boolean; code?: string | null; name: string; avatar?: string; capacity?: number;
    settings?: Settings; transportFactory?: TransportFactory; solo?: boolean;
  }) {
    this.isHost = opts.host;
    this.name = cleanName(opts.name, 'You');
    this.code = opts.solo ? null : normalizeCode(opts.code ?? generateCode());
    if (!opts.solo && !this.code) throw new Error('Enter a valid room code.');
    const capacity = opts.capacity ?? 4;
    if (![2, 3, 4].includes(capacity)) throw new Error('Choose 2, 3, or 4 players.');
    this.state = {
      code: this.code, capacity,
      seats: Array.from({ length: capacity }, (_, i) => i === 0 && this.isHost
        ? { kind: 'human' as const, name: this.name, clientId: this.id, avatar: validAvatar(opts.avatar) ? opts.avatar : DEFAULT_AVATAR }
        : { kind: 'open' as const, name: 'Open seat', clientId: null }),
      settings: { ...(opts.settings ?? DEFAULT_SETTINGS) },
      game: null, paused: false, revision: 0,
    };
    if (this.code) {
      this.transport = (opts.transportFactory ?? (c => new BroadcastTransport(c)))(this.code);
      this.unsubscribe = this.transport.subscribe(m => this.receive(m));
    }
    if (this.isHost) {
      this.seat = 0;
      this.connected = true;
    } else {
      this.send({ type: 'join', name: this.name, avatar: validAvatar(opts.avatar) ? opts.avatar : DEFAULT_AVATAR });
      this.joinTimer = setInterval(() => {
        if (this.connected || this.closed) return;
        if (Date.now() - this.lastHost > 6000) {
          this.onError(`Room ${this.code} was not found. Open the host table in another tab of this browser.`);
          if (this.joinTimer) clearInterval(this.joinTimer);
          this.joinTimer = null;
          return;
        }
        this.send({ type: 'join', name: this.name, avatar: validAvatar(opts.avatar) ? opts.avatar : DEFAULT_AVATAR });
      }, 700);
    }
    this.timer = setInterval(() => this.loop(), 200);
  }

  private send(m: Omit<Envelope, 'from'>): void {
    this.transport?.send({ ...m, from: this.id });
  }

  private receive(raw: unknown): void {
    if (this.closed || !raw || typeof raw !== 'object') return;
    const m = raw as Envelope;
    if (typeof m.from !== 'string' || m.from === this.id || (m.to && m.to !== this.id)) return;
    if (this.isHost) {
      const idx = this.state.seats.findIndex(s => s.kind === 'human' && s.clientId === m.from);
      if (idx >= 0) this.seen.set(m.from, Date.now());
      if (m.type === 'join') {
        if (idx >= 0) { this.sync(m.from); return; }
        const g = this.state.game;
        if (g && g.phase !== 'match-over') {
          this.send({ type: 'error', to: m.from, message: 'This match has already started. Join again when the host returns to the lobby.' });
          return;
        }
        let slot = this.state.seats.findIndex(s => s.kind === 'open');
        if (slot < 0 && g?.phase === 'match-over') slot = this.state.seats.findIndex(s => s.kind === 'ai');
        if (slot < 0) {
          this.send({ type: 'error', to: m.from, message: 'This table is full.' });
          return;
        }
        if (g) { this.state.game = null; this.resetAI(); }
        this.state.seats[slot] = { kind: 'human', name: cleanName(m.name, 'Friend'), clientId: m.from, avatar: validAvatar(m.avatar) ? m.avatar : DEFAULT_AVATAR };
        this.seen.set(m.from, Date.now());
        this.changed();
      } else if (m.type === 'action' && idx >= 0 && m.action) {
        try { this.apply(idx, m.action); }
        catch (e) { this.send({ type: 'error', to: m.from, message: (e as Error).message, seat: idx }); }
      } else if (m.type === 'leave' && idx >= 0) {
        this.removePlayer(idx);
      }
    } else {
      if (m.type === 'state' && m.snapshot && typeof m.seat === 'number') {
        this.lastHost = Date.now();
        this.connected = true;
        this.seat = m.seat;
        if (this.joinTimer) { clearInterval(this.joinTimer); this.joinTimer = null; }
        const changed = this.state.revision !== m.snapshot.revision || this.state.code !== m.snapshot.code;
        this.state = m.snapshot;
        if (changed) this.onChange();
      } else if (m.type === 'error') {
        // Action errors carry a seat; reject errors mean the join failed.
        if (m.seat === undefined && !this.connected && this.joinTimer) {
          clearInterval(this.joinTimer); this.joinTimer = null;
        }
        this.onError(m.message ?? 'Room error.');
      } else if (m.type === 'closed') {
        this.connected = false;
        this.onError('The host closed this table.');
        this.onChange();
      }
    }
  }

  private resetAI(): void {
    this.state.seats = this.state.seats.map(s => s.kind === 'ai'
      ? { kind: 'open', name: 'Open seat', clientId: null } : s);
  }

  private removePlayer(idx: number): void {
    const g = this.state.game;
    const old = this.state.seats[idx];
    if (old.clientId) this.seen.delete(old.clientId);
    if (g && g.phase !== 'match-over') {
      this.state.seats[idx] = { kind: 'ai', name: `${AI_NAMES[idx]} (AI)`, clientId: null, avatar: old.avatar };
      g.players[idx].isAI = true;
      g.players[idx].name = this.state.seats[idx].name;
    } else {
      this.state.seats[idx] = { kind: 'open', name: 'Open seat', clientId: null };
    }
    this.changed();
  }

  setCapacity(n: number): void {
    if (!this.isHost || ![2, 3, 4].includes(n)) return;
    if (this.state.game && this.state.game.phase !== 'match-over') throw new Error('A match is already running.');
    if (this.state.seats.slice(n).some(s => s.kind === 'human')) throw new Error('More friends are seated than that table size allows.');
    const seats = this.state.seats.slice(0, n);
    while (seats.length < n) seats.push({ kind: 'open', name: 'Open seat', clientId: null });
    this.state.capacity = n;
    this.state.seats = seats;
    this.changed();
  }

  updateSettings(settings: Settings): void {
    if (!this.isHost) return;
    this.state.settings = { ...settings };
    this.changed();
  }

  fillAI(): void {
    if (!this.isHost) throw new Error('Only the host can fill seats.');
    this.state.seats = this.state.seats.map((s, i) => s.kind === 'open'
      ? this.aiSeat(i) : s);
    this.changed();
  }

  private aiSeat(i: number): Seat {
    const avatar = aiAvatar(i, this.state.seats.map(s => s.avatar));
    const name = AVATARS.find(a => a.id === avatar)!.name;
    return { kind: 'ai', name, clientId: null, avatar };
  }

  dispatch(action: Action): void {
    if (this.closed) return;
    try {
      if (this.isHost) this.apply(this.seat, action);
      else {
        if (!this.connected) throw new Error('You are not connected to the host.');
        this.send({ type: 'action', action });
      }
    } catch (e) { this.onError((e as Error).message); }
  }

  private apply(seat: number, a: Action): void {
    const st = this.state;
    if (a.type === 'fill') {
      if (seat !== 0) throw new Error('Only the host can fill seats.');
      this.fillAI(); return;
    }
    if (a.type === 'start') {
      if (seat !== 0) throw new Error('Only the host can start the match.');
      if (st.game && st.game.phase !== 'match-over') throw new Error('A match is already running.');
      st.seats = st.seats.map((s, i) => s.kind === 'open' ? this.aiSeat(i) : s);
      st.seats.forEach((s, i) => { if (s.kind === 'ai' && !s.avatar) s.avatar = aiAvatar(i, st.seats.map(x => x.avatar)); });
      st.game = createGame(st.seats.map(s => ({ name: s.name, isAI: s.kind === 'ai', avatar: s.avatar })), st.settings, crypto.getRandomValues(new Uint32Array(1))[0]);
      st.paused = false;
      this.lastTick = Date.now();
      this.changed(); return;
    }
    if (a.type === 'avatar') {
      if (!validAvatar(a.avatar)) throw new Error('Unknown avatar.');
      st.seats[seat].avatar = a.avatar;
      if (st.game) st.game.players[seat].avatar = a.avatar;
      this.changed(); return;
    }
    const g = st.game;
    if (!g) throw new Error('The match has not started.');
    if (a.type === 'pause') {
      if (this.code) throw new Error('Friend tables cannot be paused.');
      if (g.phase === 'match-over') return;
      this.advanceClock();
      if (st.game!.phase !== 'match-over') st.paused = !st.paused;
      this.changed(); return;
    }
    this.advanceClock();
    if (g.phase === 'match-over') { this.changed(); throw new Error('This match has ended.'); }
    if (st.paused) throw new Error('The game is paused.');
    if (a.type === 'play') playTile(g, seat, a.move);
    else if (a.type === 'draw') drawTile(g, seat);
    else if (a.type === 'pass') passTurn(g, seat);
    else if (a.type === 'next') {
      if (seat !== 0) throw new Error('Only the host can deal the next round.');
      nextRound(g);
    } else throw new Error('Unknown action.');
    this.changed();
  }

  lobby(): void {
    if (!this.isHost) return;
    this.state.game = null;
    this.state.paused = false;
    this.resetAI();
    this.changed();
  }

  private advanceClock(): void {
    const now = Date.now();
    const elapsed = now - this.lastTick;
    this.lastTick = now;
    if (this.state.game && !this.state.paused) {
      if (tick(this.state.game, elapsed)) this.changed();
    }
  }

  private loop(): void {
    if (this.closed) return;
    const now = Date.now();
    if (!this.isHost) {
      if (now - this.lastBeat > 1500) {
        this.lastBeat = now;
        if (this.connected) this.send({ type: 'ping' });
      }
      if (this.connected && now - this.lastHost > 10000) {
        this.connected = false;
        this.onError('Connection to the host was lost.');
        this.onChange();
      }
      return;
    }
    this.advanceClock();
    if (now - this.lastBeat > 1500) {
      this.lastBeat = now;
      this.state.seats.forEach((s, i) => {
        if (i > 0 && s.kind === 'human' && s.clientId && now - (this.seen.get(s.clientId) ?? now) > 10000) this.removePlayer(i);
      });
      if (this.transport) this.sync();
    }
    const g = this.state.game;
    if (!g || this.state.paused || g.phase === 'match-over') return;
    const since = now - this.actionAt;
    if (g.phase === 'round-over') {
      if (since >= 2600) { nextRound(g); this.changed(); }
      return;
    }
    const p = g.players[g.turn];
    if (p.isAI && since >= 850) {
      try {
        const move = chooseMove(g, g.turn);
        if (move) playTile(g, g.turn, move);
        else if (canDraw(g)) drawTile(g, g.turn);
        else if (!legalMoves(g, g.turn).length) passTurn(g, g.turn);
        this.changed();
      } catch (e) {
        this.actionAt = now;
        this.onError((e as Error).message);
      }
    }
  }

  private view(clientId: string): { snapshot: Snapshot; seat: number } {
    const seat = this.state.seats.findIndex(s => s.clientId === clientId);
    const snapshot: Snapshot = structuredClone(this.state);
    if (snapshot.game) {
      snapshot.game.seed = 0;
      snapshot.game.players.forEach((p, i) => {
        if (i !== seat && snapshot.game!.phase === 'playing') {
          p.hand = p.hand.map((_, j) => ({ id: `hidden-${i}-${j}`, a: -1, b: -1 }));
        }
      });
      snapshot.game.boneyard = snapshot.game.boneyard.map((_, j) => ({ id: `hidden-b-${j}`, a: -1, b: -1 }));
    }
    return { snapshot, seat };
  }

  private sync(only?: string): void {
    if (!this.transport) return;
    this.state.seats.forEach((s, i) => {
      if (i > 0 && s.kind === 'human' && s.clientId && (!only || only === s.clientId)) {
        const v = this.view(s.clientId);
        this.send({ type: 'state', to: s.clientId, snapshot: v.snapshot, seat: v.seat });
      }
    });
  }

  private changed(): void {
    this.state.revision++;
    this.actionAt = Date.now();
    this.sync();
    this.onChange();
  }

  close(): void {
    if (this.closed) return;
    if (this.isHost) this.send({ type: 'closed' });
    else this.send({ type: 'leave' });
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    if (this.joinTimer) clearInterval(this.joinTimer);
    this.unsubscribe?.();
    this.transport?.close();
  }
}
