import { ServerRoom, ROOM_TTL_MS } from '../src/net/server-room.ts';
import type { OnlineData } from '../src/net/server-room.ts';
import { cleanName, generateCode } from '../src/net/transport.ts';

// Minimal Cloudflare runtime types keep the game build independent of extra packages.
interface Socket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): Attachment | null;
  readyState: number;
}
interface Storage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  deleteAll(): Promise<void>;
  setAlarm(time: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}
interface Context {
  storage: Storage;
  acceptWebSocket(ws: Socket): void;
  getWebSockets(): Socket[];
  blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T>;
}
interface Env {
  ROOMS: {
    idFromName(name: string): unknown;
    get(id: unknown): { fetch(input: string, init?: RequestInit): Promise<Response> };
  };
}
declare const WebSocketPair: { new(): { 0: Socket; 1: Socket } };

interface Attachment {
  id: string | null;
  connection: string;
  openedAt: number;
  windowStart: number;
  count: number;
}
interface GenericMember {
  id: string;
  token: string;
  name: string;
  connected: boolean;
}
interface GenericData {
  code: string;
  game: string;
  host: string;
  capacity: number;
  members: GenericMember[];
  state: unknown;
  updatedAt: number;
}

const FIXED_ORIGINS = new Set([
  'https://level29ent.github.io',
  'https://level29ent.com',
  'https://www.level29ent.com',
  'capacitor://localhost',
  'ionic://localhost',
  'https://localhost',
  'http://localhost',
]);
export function allowedOrigin(origin: string | null): boolean {
  // Native clients and command-line tests may omit Origin. Seat tokens still authenticate players.
  if (!origin) return true;
  if (FIXED_ORIGINS.has(origin)) return true;
  return /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(origin);
}
function cors(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin');
  const h: Record<string, string> = { 'Vary': 'Origin', 'Cache-Control': 'no-store' };
  if (origin && allowedOrigin(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type';
    h['Access-Control-Max-Age'] = '86400';
  }
  return h;
}
function json(value: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}
async function body(request: Request): Promise<Record<string, any>> {
  const text = await request.text();
  if (text.length > 4096) throw new Error('Request is too large.');
  const value = text ? JSON.parse(text) : {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid request.');
  return value;
}
function send(ws: Socket, value: unknown): void {
  try { ws.send(JSON.stringify(value)); } catch { /* The close handler updates presence. */ }
}
function close(ws: Socket, code = 1000, reason = ''): void {
  try { ws.close(code, reason); } catch { /* Already closed. */ }
}
const validGame = (g: unknown): g is string => typeof g === 'string' && /^[a-z][a-z0-9-]{1,31}$/.test(g);
const validCode = (c: unknown): c is string => typeof c === 'string' && /^[A-Z0-9]{5,6}$/.test(c);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const headers = cors(request);
    if (!allowedOrigin(request.headers.get('Origin'))) return json({ error: 'Origin not allowed.' }, 403, headers);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (url.pathname === '/' || url.pathname === '/health') {
      return json({ ok: true, service: 'level29-tabletop-multiplayer', protocol: 1 }, 200, headers);
    }
    const stub = (game: string, code: string) => env.ROOMS.get(env.ROOMS.idFromName(`${game}:${code}`));
    try {
      if (url.pathname === '/v1/rooms' && request.method === 'POST') {
        const input = await body(request);
        const game = input.game ?? 'bones';
        if (!validGame(game)) return json({ error: 'Invalid game.' }, 400, headers);
        for (let attempt = 0; attempt < 8; attempt++) {
          const code = generateCode();
          const response = await stub(game, code).fetch('https://room/create', {
            method: 'POST', body: JSON.stringify({ ...input, game, code }),
          });
          if (response.status === 409) continue;
          return json(await response.json(), response.status, headers);
        }
        return json({ error: 'Could not create a table. Please try again.' }, 503, headers);
      }
      const match = url.pathname.match(/^\/v1\/rooms\/([A-Za-z0-9]+)$/);
      if (match && request.method === 'GET') {
        const game = url.searchParams.get('game') ?? 'bones';
        const code = match[1].toUpperCase();
        if (!validGame(game) || !validCode(code)) return json({ error: 'Invalid room code.' }, 400, headers);
        const response = await stub(game, code).fetch('https://room/info');
        return json(await response.json(), response.status, headers);
      }
      if (url.pathname === '/v1/ws' && request.method === 'GET') {
        const game = url.searchParams.get('game') ?? 'bones';
        const code = (url.searchParams.get('room') ?? '').toUpperCase();
        if (!validGame(game) || !validCode(code)) return json({ error: 'Invalid room code.' }, 400, headers);
        if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'WebSocket connection required.' }, 426, headers);
        return await stub(game, code).fetch(request as unknown as string);
      }
      return json({ error: 'Not found.' }, 404, headers);
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : 'Request failed.' }, 400, headers);
    }
  },
};

export class TableRoom {
  private ctx: Context;
  private bones: ServerRoom | null = null;
  private generic: GenericData | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private alarmAt: number | null = null;

  constructor(ctx: Context) {
    this.ctx = ctx;
    ctx.blockConcurrencyWhile(async () => {
      const bones = await ctx.storage.get<OnlineData>('bones');
      if (bones) this.bones = new ServerRoom(bones);
      this.generic = (await ctx.storage.get<GenericData>('generic')) ?? null;
    });
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch(() => undefined);
    return next;
  }

  fetch(request: Request): Promise<Response> {
    return this.serial(async () => {
      const path = new URL(request.url).pathname;
      const now = Date.now();
      if (path === '/create') {
        if (this.bones || this.generic) return json({ error: 'Room exists.' }, 409);
        const input = await body(request);
        try {
          if (input.game === 'bones') {
            this.bones = ServerRoom.create(input.code, input, now);
            await this.saveBones();
            const host = this.bones.members()[0];
            return json({ code: input.code, token: host.token, id: host.id }, 201);
          }
          const capacity = input.capacity ?? 4;
          if (!Number.isInteger(capacity) || capacity < 2 || capacity > 8) throw new Error('Choose 2 to 8 players.');
          const host: GenericMember = { id: crypto.randomUUID(), token: crypto.randomUUID() + crypto.randomUUID(), name: cleanName(input.name), connected: false };
          this.generic = { code: input.code, game: input.game, host: host.id, capacity, members: [host], state: null, updatedAt: now };
          await this.saveGeneric();
          return json({ code: input.code, token: host.token, id: host.id }, 201);
        } catch (e) {
          return json({ error: (e as Error).message }, 400);
        }
      }
      if (path === '/info') {
        if (!this.bones && !this.generic) return json({ error: 'Room not found or expired.' }, 404);
        if (this.bones) {
          const d = this.bones.data;
          return json({ code: d.code, capacity: d.capacity, players: this.bones.members().length, playing: this.bones.active });
        }
        return json({ code: this.generic!.code, capacity: this.generic!.capacity, players: this.generic!.members.length });
      }
      if (this.ctx.getWebSockets().length >= 16) return json({ error: 'Too many connections to this table.' }, 429);
      const pair = new WebSocketPair();
      const client = pair[0], server = pair[1];
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ id: null, connection: crypto.randomUUID(), openedAt: now, windowStart: now, count: 0 } satisfies Attachment);
      if (!this.bones && !this.generic) {
        send(server, { type: 'fatal', message: 'Room not found or expired. Check the room code.' });
        close(server, 4004, 'Room not found');
      }
      return new Response(null, { status: 101, webSocket: client } as ResponseInit);
    });
  }

  webSocketMessage(ws: Socket, raw: string | ArrayBuffer): Promise<void> {
    return this.serial(async () => {
      const att = ws.deserializeAttachment();
      if (!att) return;
      const now = Date.now();
      if (typeof raw !== 'string' || raw.length > 32768) {
        close(ws, 1009, 'Message too large or unsupported');
        return;
      }
      if (now - att.windowStart > 10000) { att.windowStart = now; att.count = 0; }
      att.count++;
      ws.serializeAttachment(att);
      if (att.count > 80) { close(ws, 4008, 'Too many messages'); return; }
      let m: Record<string, any>;
      try {
        m = JSON.parse(raw);
        if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error();
      } catch {
        send(ws, { type: 'error', message: 'Invalid message.' }); return;
      }
      if (m.type === 'ping') { send(ws, { type: 'pong' }); return; }

      if (this.bones) {
        const room = this.bones;
        if (!att.id) {
          if (m.type !== 'hello') { send(ws, { type: 'fatal', message: 'Join the table first.' }); close(ws, 4000); return; }
          try {
            const player = room.join(m, now);
            for (const other of this.ctx.getWebSockets()) {
              if (other !== ws && other.deserializeAttachment()?.id === player.id) {
                other.serializeAttachment({ ...other.deserializeAttachment()!, id: null });
                send(other, { type: 'fatal', message: 'This seat was opened in another window.' });
                close(other, 4001, 'Seat opened elsewhere');
              }
            }
            ws.serializeAttachment({ ...att, id: player.id });
            send(ws, { type: 'welcome', token: player.token, id: player.id });
            await this.saveBones();
            this.broadcastBones();
          } catch (e) {
            send(ws, { type: 'fatal', message: (e as Error).message });
            close(ws, 4003, 'Unable to join');
          }
          return;
        }
        if (m.type === 'leave') {
          ws.serializeAttachment({ ...att, id: null });
          room.leave(att.id, now);
          close(ws, 1000, 'Left table');
          await this.saveBones();
          this.broadcastBones();
          return;
        }
        if (m.type === 'action') {
          try {
            room.command(att.id, m.action, now);
            await this.saveBones();
            this.broadcastBones();
          } catch (e) {
            send(ws, { type: 'error', message: (e as Error).message });
            const view = room.view(att.id);
            if (view.seat >= 0) send(ws, { type: 'state', ...view });
            await this.saveBones();
          }
        } else if (m.type === 'sync') {
          room.advance(now);
          const view = room.view(att.id);
          if (view.seat >= 0) send(ws, { type: 'state', ...view });
        }
        return;
      }
      if (this.generic) await this.genericMessage(ws, att, m, now);
      else {
        send(ws, { type: 'fatal', message: 'Room not found or expired.' });
        close(ws, 4004, 'Room not found');
      }
    });
  }

  webSocketClose(ws: Socket): Promise<void> { return this.serial(() => this.dropped(ws)); }
  webSocketError(ws: Socket): Promise<void> { return this.serial(() => this.dropped(ws)); }

  private async dropped(ws: Socket): Promise<void> {
    const att = ws.deserializeAttachment();
    if (!att?.id) return;
    ws.serializeAttachment({ ...att, id: null });
    if (this.bones) {
      this.bones.disconnect(att.id);
      await this.saveBones();
      this.broadcastBones();
    } else if (this.generic) {
      const m = this.generic.members.find(x => x.id === att.id);
      if (m) m.connected = false;
      this.migrateGenericHost();
      await this.saveGeneric();
      this.broadcastGeneric();
    }
  }

  private async saveBones(): Promise<void> {
    if (!this.bones) return;
    await this.ctx.storage.put('bones', this.bones.data);
    await this.schedule(this.bones.nextAlarm());
  }
  private async schedule(at: number): Promise<void> {
    // Always update: an earlier alarm may already have fired before hibernation.
    await this.ctx.storage.setAlarm(at);
    this.alarmAt = at;
  }
  private broadcastBones(): void {
    if (!this.bones) return;
    for (const ws of this.ctx.getWebSockets()) {
      const id = ws.deserializeAttachment()?.id;
      if (!id) continue;
      const view = this.bones.view(id);
      if (view.seat < 0) {
        ws.serializeAttachment({ ...ws.deserializeAttachment()!, id: null });
        send(ws, { type: 'fatal', message: 'Your seat is no longer available.' });
        close(ws, 4003, 'Seat removed');
      } else send(ws, { type: 'state', ...view });
    }
  }

  alarm(): Promise<void> {
    return this.serial(async () => {
      const now = Date.now();
      this.alarmAt = null;
      const updated = this.bones?.data.updatedAt ?? this.generic?.updatedAt;
      if (updated === undefined) return;
      const anyConnected = this.bones ? this.bones.members().some(m => m.connected) : !!this.generic?.members.some(m => m.connected);
      if (now >= updated + ROOM_TTL_MS) {
        if (anyConnected) {
          if (this.bones) this.bones.data.updatedAt = now;
          if (this.generic) this.generic.updatedAt = now;
        } else {
          for (const ws of this.ctx.getWebSockets()) {
            send(ws, { type: 'fatal', message: 'This table has expired.' });
            close(ws, 4004, 'Room expired');
          }
          this.bones = null; this.generic = null;
          await this.ctx.storage.deleteAll();
          await this.ctx.storage.deleteAlarm();
          return;
        }
      }
      if (this.bones) {
        const changed = this.bones.advance(now);
        await this.saveBones();
        if (changed) this.broadcastBones();
      } else if (this.generic) await this.saveGeneric();
    });
  }

  private migrateGenericHost(): void {
    const g = this.generic!;
    if (g.members.some(m => m.id === g.host && m.connected)) return;
    const next = g.members.find(m => m.connected);
    if (next) g.host = next.id;
  }
  private async saveGeneric(): Promise<void> {
    if (!this.generic) return;
    await this.ctx.storage.put('generic', this.generic);
    await this.schedule(this.generic.updatedAt + ROOM_TTL_MS);
  }
  private broadcastGeneric(): void {
    const g = this.generic;
    if (!g) return;
    const members = g.members.map(({ id, name, connected }) => ({ id, name, connected }));
    for (const ws of this.ctx.getWebSockets()) {
      const id = ws.deserializeAttachment()?.id;
      if (id) send(ws, { type: 'presence', code: g.code, host: g.host, members });
    }
  }
  private async genericMessage(ws: Socket, att: Attachment, m: Record<string, any>, now: number): Promise<void> {
    const g = this.generic!;
    if (!att.id) {
      if (m.type !== 'hello') { close(ws, 4000, 'Join first'); return; }
      let player = typeof m.token === 'string' ? g.members.find(x => x.token === m.token) : undefined;
      if (!player) {
        if (g.members.length >= g.capacity) {
          send(ws, { type: 'fatal', message: 'This table is full.' }); close(ws, 4003); return;
        }
        player = { id: crypto.randomUUID(), token: crypto.randomUUID() + crypto.randomUUID(), name: cleanName(m.name), connected: false };
        g.members.push(player);
      }
      for (const other of this.ctx.getWebSockets()) {
        if (other !== ws && other.deserializeAttachment()?.id === player.id) {
          other.serializeAttachment({ ...other.deserializeAttachment()!, id: null });
          close(other, 4001, 'Seat opened elsewhere');
        }
      }
      player.connected = true;
      ws.serializeAttachment({ ...att, id: player.id });
      this.migrateGenericHost();
      g.updatedAt = now;
      send(ws, { type: 'welcome', id: player.id, token: player.token, state: g.state });
    } else if (m.type === 'relay') {
      const message = { type: 'relay', from: att.id, data: m.data ?? null };
      for (const other of this.ctx.getWebSockets()) {
        const id = other.deserializeAttachment()?.id;
        if (other !== ws && id && (!m.to || m.to === id)) send(other, message);
      }
      g.updatedAt = now;
    } else if (m.type === 'state') {
      if (att.id !== g.host) { send(ws, { type: 'error', message: 'Only the host can save shared state.' }); return; }
      g.state = m.state ?? null;
      g.updatedAt = now;
      for (const other of this.ctx.getWebSockets()) {
        if (other !== ws && other.deserializeAttachment()?.id) send(other, { type: 'state', from: att.id, state: g.state });
      }
    } else if (m.type === 'leave') {
      ws.serializeAttachment({ ...att, id: null });
      g.members = g.members.filter(x => x.id !== att.id);
      this.migrateGenericHost();
      g.updatedAt = now;
      close(ws, 1000, 'Left table');
    } else return;
    await this.saveGeneric();
    if (m.type === 'hello' || m.type === 'leave') this.broadcastGeneric();
  }
}
