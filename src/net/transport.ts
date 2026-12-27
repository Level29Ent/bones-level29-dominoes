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

export function normalizeCode(input: string): string | null {
  const code = input.trim().toUpperCase();
  return /^[A-Z]{4}$/.test(code) ? code : null;
}
export function generateCode(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => String.fromCharCode(65 + (b % 26))).join('');
}
export function inviteUrl(code: string, base: string): string {
  const url = new URL(base);
  url.search = '';
  url.hash = '';
  url.searchParams.set('room', code);
  return url.toString();
}
export function cleanName(name: unknown, fallback = 'Player'): string {
  if (typeof name !== 'string') return fallback;
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 18);
  return clean || fallback;
}
