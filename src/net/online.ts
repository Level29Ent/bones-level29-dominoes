import type { Settings } from '../engine/types.ts';
import type { Action, Snapshot } from './room.ts';
import { DEFAULT_SETTINGS } from './room.ts';
import { cleanName, normalizeCode, RELAY_URL } from './transport.ts';

export interface OnlineSession { code: string; token: string; }
const key = (code: string) => `bones-online-${code}`;

export function savedSession(code: string): OnlineSession | null {
  try {
    const token = sessionStorage.getItem(key(code)) ?? localStorage.getItem(key(code));
    return token ? { code, token } : null;
  } catch { return null; }
}
function saveSession(code: string, token: string): void {
  try { sessionStorage.setItem(key(code), token); } catch { /* ignore */ }
  try { localStorage.setItem(key(code), token); } catch { /* ignore */ }
}
export function forgetSession(code: string): void {
  try { sessionStorage.removeItem(key(code)); } catch { /* ignore */ }
  try { localStorage.removeItem(key(code)); } catch { /* ignore */ }
}
export function lastSession(): OnlineSession | null {
  try {
    const code = normalizeCode(localStorage.getItem('bones-last-room') ?? '');
    return code ? savedSession(code) : null;
  } catch { return null; }
}

export async function createOnlineRoom(profile: { name: string; avatar: string; capacity: number; settings: Settings }): Promise<OnlineSession> {
  let response: Response;
  try {
    response = await fetch(`${RELAY_URL}/v1/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ game: 'bones', ...profile }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new Error('Could not reach the online table. Check your connection or play against bots offline.');
  }
  const data = await response.json() as { code?: string; token?: string; error?: string };
  if (!response.ok || !data.code || !data.token) throw new Error(data.error ?? 'Could not create the table.');
  saveSession(data.code, data.token);
  return { code: data.code, token: data.token };
}

export class OnlineRoom {
  readonly code: string;
  readonly name: string;
  readonly online = true;
  seat = -1;
  state: Snapshot;
  connected = false;
  closed = false;
  terminal = false;
  onChange: () => void = () => {};
  onError: (message: string) => void = () => {};
  private ws: WebSocket | null = null;
  private token: string | null;
  private id = '';
  private avatar: string;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private heartbeat: ReturnType<typeof setInterval>;
  private attempts = 0;
  private lastReceived = Date.now();
  private receivedAt = Date.now();
  private hostSeat = -1;

  constructor(opts: { code: string; name: string; avatar: string; token?: string | null }) {
    const code = normalizeCode(opts.code);
    if (!code || code.length < 5) throw new Error('Enter the 5-character room code.');
    this.code = code;
    this.name = cleanName(opts.name, 'You');
    this.avatar = opts.avatar;
    this.token = opts.token ?? savedSession(code)?.token ?? null;
    this.state = {
      code, capacity: 4,
      seats: Array.from({ length: 4 }, () => ({ kind: 'open' as const, name: 'Open seat', clientId: null })),
      settings: { ...DEFAULT_SETTINGS }, game: null, paused: false, revision: -1,
    };
    this.connect();
    this.heartbeat = setInterval(() => {
      const g = this.state.game;
      if (g && g.settings.blitz && g.phase !== 'match-over') {
        const now = Date.now();
        g.remainingMs = Math.max(0, g.remainingMs - (now - this.receivedAt));
        this.receivedAt = now;
      }
      if (this.ws?.readyState === WebSocket.OPEN) {
        if (Date.now() - this.lastReceived > 45000) { this.reconnect(); return; }
        if (Date.now() - this.lastReceived > 15000) this.send({ type: 'ping' });
      }
    }, 1000);
    window.addEventListener('online', this.wake);
    document.addEventListener('visibilitychange', this.wake);
  }

  get isHost(): boolean { return this.seat >= 0 && this.seat === this.hostSeat; }

  private wake = (): void => {
    if (this.closed || this.terminal || document.visibilityState === 'hidden') return;
    if (!this.connected) this.reconnect();
    else this.send({ type: 'sync' });
  };

  private connect(): void {
    if (this.closed || this.terminal) return;
    if (this.retry) { clearTimeout(this.retry); this.retry = null; }
    const url = new URL('/v1/ws', RELAY_URL);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.searchParams.set('game', 'bones');
    url.searchParams.set('room', this.code);
    let ws: WebSocket;
    try { ws = new WebSocket(url); }
    catch { this.scheduleRetry(); return; }
    this.ws = ws;
    this.lastReceived = Date.now();
    const timeout = setTimeout(() => {
      if (this.ws === ws && !this.connected) this.reconnect();
    }, 10000);
    ws.addEventListener('open', () => {
      if (this.ws !== ws || this.closed) return;
      this.send({ type: 'hello', ...(this.token ? { token: this.token } : {}), name: this.name, avatar: this.avatar });
    });
    ws.addEventListener('message', event => {
      if (this.ws !== ws || this.closed) return;
      this.lastReceived = Date.now();
      let m: any;
      try { m = JSON.parse(String(event.data)); } catch { return; }
      if (m.type === 'welcome') {
        this.token = m.token;
        this.id = m.id;
        saveSession(this.code, m.token);
        try { localStorage.setItem('bones-last-room', this.code); } catch { /* ignore */ }
      } else if (m.type === 'state' && m.snapshot) {
        clearTimeout(timeout);
        const wasConnected = this.connected;
        this.connected = true;
        this.attempts = 0;
        const changed = !wasConnected || m.snapshot.revision !== this.state.revision || m.seat !== this.seat;
        this.seat = m.seat;
        this.hostSeat = m.snapshot.hostSeat ?? -1;
        this.state = m.snapshot;
        this.receivedAt = Date.now();
        if (changed) this.onChange();
      } else if (m.type === 'error') {
        this.onError(m.message ?? 'Room error.');
      } else if (m.type === 'fatal') {
        clearTimeout(timeout);
        this.terminal = true;
        this.connected = false;
        if (!String(m.message).includes('another window')) this.clearSaved();
        this.detachSocket();
        this.onError(m.message ?? 'Unable to join this table.');
        this.onChange();
      }
    });
    ws.addEventListener('close', () => {
      clearTimeout(timeout);
      if (this.ws !== ws || this.closed || this.terminal) return;
      this.ws = null;
      this.connected = false;
      this.onChange();
      this.scheduleRetry();
    });
    ws.addEventListener('error', () => { /* close event handles reconnection */ });
  }

  private detachSocket(): void {
    const ws = this.ws;
    this.ws = null;
    if (ws) { try { ws.close(1000); } catch { /* ignore */ } }
  }
  private scheduleRetry(): void {
    if (this.closed || this.terminal || this.retry) return;
    const delay = Math.min(8000, 500 * 2 ** Math.min(this.attempts++, 4));
    this.retry = setTimeout(() => { this.retry = null; this.connect(); }, delay);
  }
  private reconnect(): void {
    if (this.closed || this.terminal) return;
    this.detachSocket();
    this.connected = false;
    this.onChange();
    this.connect();
  }
  private send(message: unknown): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(message));
    return true;
  }
  private command(action: unknown): void {
    if (this.closed) return;
    if (!this.connected || !this.send({ type: 'action', action })) {
      this.onError('Reconnecting to the table. Please try again in a moment.');
    }
  }
  dispatch(action: Action): void {
    const g = this.state.game;
    if (g && ['play','draw','pass','next'].includes(action.type)) {
      this.command({ ...action, gameId: g.id, seq: g.seq });
    } else this.command(action);
  }
  setCapacity(capacity: number): void { this.command({ type: 'capacity', capacity }); }
  updateSettings(settings: Settings): void { this.command({ type: 'settings', settings }); }
  lobby(): void { this.command({ type: 'lobby' }); }

  private clearSaved(): void {
    forgetSession(this.code);
    try {
      if (localStorage.getItem('bones-last-room') === this.code) localStorage.removeItem('bones-last-room');
    } catch { /* ignore */ }
  }
  suspend(): void {
    if (this.closed) return;
    this.cleanup();
    this.detachSocket();
  }
  private cleanup(): void {
    this.closed = true;
    this.connected = false;
    clearInterval(this.heartbeat);
    if (this.retry) clearTimeout(this.retry);
    window.removeEventListener('online', this.wake);
    document.removeEventListener('visibilitychange', this.wake);
  }
  close(): void {
    if (this.closed) return;
    this.send({ type: 'leave' });
    if (!this.terminal || this.id) this.clearSaved();
    this.cleanup();
    this.detachSocket();
  }
}
