export interface RoomTransport {
  send(message: unknown): void;
  subscribe(listener: (message: unknown) => void): () => void;
  close(): void;
}
export type TransportFactory = (code: string) => RoomTransport;

export class BroadcastTransport implements RoomTransport {
  private channel: BroadcastChannel;
  private closed = false;
  constructor(code: string) {
    if (typeof BroadcastChannel === 'undefined') throw new Error('This browser does not support local multiplayer rooms.');
    this.channel = new BroadcastChannel(`level29-bones-room-${code}`);
  }
  send(message: unknown): void {
    if (!this.closed) this.channel.postMessage(message);
  }
  subscribe(listener: (message: unknown) => void): () => void {
    const fn = (e: MessageEvent) => listener(e.data);
    this.channel.addEventListener('message', fn);
    return () => this.channel.removeEventListener('message', fn);
  }
  close(): void {
    this.closed = true;
    this.channel.close();
  }
}

export const PUBLIC_GAME_URL = 'https://level29ent.github.io/bones-level29-dominoes/';
export const RELAY_URL = 'https://bones-multiplayer.l3v3l29.workers.dev';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeCode(input: string): string | null {
  let value = input.trim();
  if (/^https?:\/\//i.test(value)) {
    try { value = new URL(value).searchParams.get('room') ?? ''; } catch { return null; }
  }
  const code = value.toUpperCase().replace(/[\s-]/g, '');
  // Four-letter codes remain supported by the local transport.
  return /^(?:[A-Z]{4}|[A-Z0-9]{5,6})$/.test(code) ? code : null;
}
export function generateCode(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}
export function inviteUrl(code: string, base: string = PUBLIC_GAME_URL): string {
  const normalized = normalizeCode(code);
  if (!normalized) throw new Error('Invalid room code.');
  const url = new URL(base);
  url.search = '';
  url.hash = '';
  url.searchParams.set('room', normalized);
  return url.toString();
}
export function parseInvite(href: string): string | null {
  try { return normalizeCode(new URL(href).searchParams.get('room') ?? ''); }
  catch { return null; }
}
export function cleanName(name: unknown, fallback = 'Player'): string {
  if (typeof name !== 'string') return fallback;
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 18);
  return clean || fallback;
}
