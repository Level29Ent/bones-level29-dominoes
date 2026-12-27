export type Mode = 'all-fives' | 'cutthroat';
export type Variant = 'draw' | 'block';
export type Arm = 'left' | 'right' | 'up' | 'down';
export type Phase = 'playing' | 'round-over' | 'match-over';

export interface Tile { id: string; a: number; b: number }
export interface End { value: number; tileId: string; double: boolean }
export interface Placement {
  tile: Tile;
  arm: Arm | 'start';
  inner: number;
  outer: number;
  parent: string | null;
  player: number;
  spinner: boolean;
}
export interface Board {
  tiles: Placement[];
  ends: Partial<Record<Arm, End>>;
  spinnerId: string | null;
}
export interface Move { tileId: string; arm: Arm | 'start' }
export interface PlayerSetup { name: string; isAI: boolean; avatar?: string }
export interface Player extends PlayerSetup {
  hand: Tile[];
  score: number;
  highestSlam: number;
  voids: number[];
}
export interface Settings {
  mode: Mode;
  variant: Variant;
  target: 100 | 150;
  blitz: boolean;
  durationMs?: number;
}
export interface RoundResult {
  winners: number[];
  points: number[];
  pips: number[];
  locked: boolean;
}
export interface GameEvent {
  seq: number;
  type: 'deal' | 'play' | 'draw' | 'pass' | 'round' | 'match';
  player: number;
  message: string;
  points?: number;
  tileId?: string;
  hard?: boolean;
}
export interface GameState {
  id: string;
  settings: Settings;
  players: Player[];
  board: Board;
  boneyard: Tile[];
  turn: number;
  round: number;
  phase: Phase;
  seed: number;
  openingTile: string | null;
  remainingMs: number;
  roundResult: RoundResult | null;
  winners: number[];
  endReason: 'target' | 'time' | null;
  events: GameEvent[];
  seq: number;
  lastMove: Move | null;
}
