import type { Arm, Board, End, GameEvent, GameState, Move, PlayerSetup, RoundResult, Settings, Tile } from './types.ts';

export const ARMS: Arm[] = ['left', 'right', 'up', 'down'];
export const BLITZ_MS = 180_000;

export function random(seed: number): [number, number] {
  const next = (seed + 0x6D2B79F5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}
export function tile(a: number, b: number): Tile {
  const lo = Math.min(a, b), hi = Math.max(a, b);
  return { id: `${lo}-${hi}`, a: lo, b: hi };
}
export function createDeck(): Tile[] {
  const deck: Tile[] = [];
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) deck.push(tile(a, b));
  return deck;
}
export const pips = (t: Tile): number => t.a + t.b;
export const isDouble = (t: Tile): boolean => t.a === t.b;
export const handPips = (hand: Tile[]): number => hand.reduce((s, t) => s + pips(t), 0);
export const roundToFive = (n: number): number => Math.round(n / 5) * 5;
export const fivesScore = (sum: number): number => sum > 0 && sum % 5 === 0 ? sum : 0;
export const emptyBoard = (): Board => ({ tiles: [], ends: {}, spinnerId: null });

function shuffle<T>(items: T[], state: GameState): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const [r, s] = random(state.seed);
    state.seed = s;
    const j = Math.floor(r * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function event(s: GameState, e: Omit<GameEvent, 'seq'>): void {
  s.seq++;
  s.events.push({ ...e, seq: s.seq });
  if (s.events.length > 40) s.events.splice(0, s.events.length - 40);
}

export function createGame(setup: PlayerSetup[], settings: Settings, seed = Date.now() >>> 0): GameState {
  if (setup.length < 2 || setup.length > 4) throw new Error('Dominoes requires 2 to 4 players.');
  if (settings.target !== 100 && settings.target !== 150) throw new Error('Target must be 100 or 150.');
  const s: GameState = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`,
    settings: { ...settings },
    players: setup.map(p => ({ ...p, hand: [], score: 0, highestSlam: 0, voids: [] })),
    board: emptyBoard(), boneyard: [], turn: 0, round: 0, phase: 'round-over',
    seed: seed >>> 0, openingTile: null,
    remainingMs: settings.durationMs ?? BLITZ_MS,
    roundResult: null, winners: [], endReason: null, events: [], seq: 0, lastMove: null,
  };
  dealRound(s, 0);
  return s;
}

export function dealRound(s: GameState, starter?: number): void {
  if (s.phase !== 'round-over') throw new Error('The current round is not over.');
  const deck = shuffle(createDeck(), s);
  const size = s.players.length === 2 ? 7 : 6;
  s.players.forEach(p => { p.hand = deck.splice(0, size); p.voids = []; });
  s.boneyard = deck;
  s.board = emptyBoard();
  s.round++;
  s.phase = 'playing';
  s.roundResult = null;
  s.lastMove = null;
  s.openingTile = null;
  if (s.round === 1) {
    let best = -1;
    s.players.forEach((p, i) => p.hand.forEach(t => {
      const rank = isDouble(t) ? 100 + t.a : pips(t) * 7 + Math.max(t.a, t.b);
      if (rank > best) { best = rank; s.turn = i; s.openingTile = t.id; }
    }));
  } else {
    s.turn = (starter ?? 0) % s.players.length;
  }
  event(s, { type: 'deal', player: s.turn, message: `Round ${s.round}: ${s.players[s.turn].name} leads.` });
}

export function legalMoves(s: Pick<GameState, 'board' | 'players' | 'phase' | 'openingTile'>, player: number): Move[] {
  if (s.phase !== 'playing' || !s.players[player]) return [];
  const hand = s.players[player].hand;
  if (s.board.tiles.length === 0) {
    return hand.filter(t => !s.openingTile || t.id === s.openingTile).map(t => ({ tileId: t.id, arm: 'start' as const }));
  }
  const moves: Move[] = [];
  for (const t of hand) for (const arm of ARMS) {
    const end = s.board.ends[arm];
    if (end && (t.a === end.value || t.b === end.value)) moves.push({ tileId: t.id, arm });
  }
  return moves;
}

/** Pure placement. The first double becomes the spinner in All Fives. */
export function placeTile(board: Board, t: Tile, arm: Move['arm'], mode: GameState['settings']['mode'], player = 0): Board {
  const b: Board = {
    tiles: board.tiles.slice(),
    ends: { ...board.ends },
    spinnerId: board.spinnerId,
  };
  const dbl = isDouble(t);
  if (b.tiles.length === 0) {
    if (arm !== 'start') throw new Error('The first bone must start the board.');
    const spinner = mode === 'all-fives' && dbl;
    b.tiles.push({ tile: t, arm: 'start', inner: t.a, outer: t.b, parent: null, player, spinner });
    b.ends.left = { value: t.a, tileId: t.id, double: dbl };
    b.ends.right = { value: t.b, tileId: t.id, double: dbl };
    if (spinner) b.spinnerId = t.id;
    return b;
  }
  if (arm === 'start') throw new Error('The board has already started.');
  const end = b.ends[arm];
  if (!end || (t.a !== end.value && t.b !== end.value)) throw new Error('That bone does not match this end.');
  const inner = end.value;
  const outer = t.a === inner ? t.b : t.a;
  const spinner = mode === 'all-fives' && dbl && b.spinnerId === null;
  b.tiles.push({ tile: t, arm, inner, outer, parent: end.tileId, player, spinner });
  b.ends[arm] = { value: outer, tileId: t.id, double: dbl };
  if (spinner) b.spinnerId = t.id;

  if (mode === 'all-fives' && b.spinnerId) {
    const sp = b.tiles.find(p => p.tile.id === b.spinnerId)!;
    const attached = b.tiles.filter(p => p.parent === sp.tile.id);
    // The incoming connection covers one main side of a spinner played mid-chain.
    const mainCovered = sp.arm === 'start'
      ? b.ends.left?.tileId !== sp.tile.id && b.ends.right?.tileId !== sp.tile.id
      : attached.some(p => p.arm === sp.arm);
    const everOpened = b.tiles.some(p => p.arm === 'up' || p.arm === 'down');
    if (mainCovered && !everOpened) {
      for (const side of ['up', 'down'] as const) {
        if (!b.ends[side]) b.ends[side] = { value: sp.tile.a, tileId: sp.tile.id, double: true };
      }
    }
  }
  return b;
}

/**
 * Count exposed ends. An untouched opening tile counts its total pips.
 * An exposed double counts both halves. Unused spinner side arms do not add
 * extra counts: the spinner counts only while it is itself an exposed end.
 */
export function openEndSum(b: Board): number {
  if (!b.tiles.length) return 0;
  if (b.tiles.length === 1) return pips(b.tiles[0].tile);
  const seen = new Set<string>();
  let sum = 0;
  for (const arm of ARMS) {
    const e: End | undefined = b.ends[arm];
    if (!e) continue;
    if (e.tileId === b.spinnerId) {
      if (!seen.has(e.tileId)) {
        // Count the spinner only if one of its main ends is still exposed.
        const sp = b.tiles.find(p => p.tile.id === b.spinnerId)!;
        const mainExposed = sp.arm === 'start'
          ? b.ends.left?.tileId === sp.tile.id || b.ends.right?.tileId === sp.tile.id
          : b.ends[sp.arm]?.tileId === sp.tile.id;
        if (mainExposed) sum += sp.tile.a * 2;
        seen.add(e.tileId);
      }
      continue;
    }
    if (!seen.has(e.tileId)) {
      sum += e.double ? e.value * 2 : e.value;
      seen.add(e.tileId);
    }
  }
  return sum;
}

export function canDraw(s: GameState): boolean {
  return s.settings.variant === 'draw' && s.players.length < 4 && s.boneyard.length > 0;
}

function assertTurn(s: GameState, player: number): void {
  if (s.phase !== 'playing') throw new Error('No round is in progress.');
  if (s.turn !== player) throw new Error('It is not your turn.');
}

export function playTile(s: GameState, player: number, move: Move): number {
  assertTurn(s, player);
  if (!legalMoves(s, player).some(m => m.tileId === move.tileId && m.arm === move.arm)) {
    throw new Error('Illegal move.');
  }
  const p = s.players[player];
  const index = p.hand.findIndex(t => t.id === move.tileId);
  const t = p.hand[index];
  s.board = placeTile(s.board, t, move.arm, s.settings.mode, player);
  p.hand.splice(index, 1);
  s.openingTile = null;
  s.lastMove = { ...move };
  const points = s.settings.mode === 'all-fives' ? fivesScore(openEndSum(s.board)) : 0;
  p.score += points;
  p.highestSlam = Math.max(p.highestSlam, points);
  event(s, {
    type: 'play', player, tileId: t.id, points,
    hard: points > 0 || isDouble(t) || p.hand.length === 0,
    message: `${p.name} played ${t.a}–${t.b}${points ? ` for +${points}` : ''}.`,
  });
  if (p.hand.length === 0) finishRound(s, [player], false);
  else if (p.score >= s.settings.target) finishMatch(s, 'target');
  else {
    s.turn = (s.turn + 1) % s.players.length;
    checkLocked(s);
  }
  return points;
}

export function drawTile(s: GameState, player: number): Tile {
  assertTurn(s, player);
  if (legalMoves(s, player).length) throw new Error('You have a playable bone.');
  if (!canDraw(s)) throw new Error('The boneyard is unavailable.');
  markVoid(s, player);
  const t = s.boneyard.pop()!;
  s.players[player].hand.push(t);
  event(s, { type: 'draw', player, message: `${s.players[player].name} drew from the boneyard.` });
  checkLocked(s);
  return t;
}

function markVoid(s: GameState, player: number): void {
  const p = s.players[player];
  for (const e of Object.values(s.board.ends)) if (e && !p.voids.includes(e.value)) p.voids.push(e.value);
}

export function passTurn(s: GameState, player: number): void {
  assertTurn(s, player);
  if (legalMoves(s, player).length) throw new Error('You must play a matching bone.');
  if (canDraw(s)) throw new Error('Draw from the boneyard before passing.');
  markVoid(s, player);
  event(s, { type: 'pass', player, message: `${s.players[player].name} passed.` });
  s.turn = (s.turn + 1) % s.players.length;
  checkLocked(s);
}

export function checkLocked(s: GameState): boolean {
  if (s.phase !== 'playing' || canDraw(s)) return false;
  const any = s.players.some((_, i) => legalMoves(s, i).length > 0);
  if (any) return false;
  const counts = s.players.map(p => handPips(p.hand));
  const low = Math.min(...counts);
  finishRound(s, counts.flatMap((n, i) => n === low ? [i] : []), true);
  return true;
}

export function finishRound(s: GameState, winners: number[], locked: boolean): RoundResult {
  if (s.phase !== 'playing') throw new Error('No round is in progress.');
  const counts = s.players.map(p => handPips(p.hand));
  const points = s.players.map(() => 0);
  // Tied lowest hands split no bonus; the round is a wash.
  if (winners.length === 1) {
    const w = winners[0];
    const total = counts.reduce((sum, n, i) => sum + (i === w ? 0 : n), 0);
    points[w] = s.settings.mode === 'cutthroat' ? total : roundToFive(total);
    s.players[w].score += points[w];
  }
  s.roundResult = { winners: winners.slice(), points, pips: counts, locked };
  s.phase = 'round-over';
  const names = winners.map(w => s.players[w].name).join(' & ');
  event(s, {
    type: 'round', player: winners[0], points: points[winners[0]], hard: true,
    message: winners.length > 1 ? `Locked board. ${names} tie; no bonus.`
      : `${locked ? 'Locked board.' : 'Domino!'} ${names} +${points[winners[0]]}.`,
  });
  if (s.players.some(p => p.score >= s.settings.target)) finishMatch(s, 'target');
  return s.roundResult;
}

export function leaders(s: GameState): number[] {
  const high = Math.max(...s.players.map(p => p.score));
  return s.players.flatMap((p, i) => p.score === high ? [i] : []);
}

export function finishMatch(s: GameState, reason: 'target' | 'time'): void {
  if (s.phase === 'match-over') return;
  s.phase = 'match-over';
  s.endReason = reason;
  s.winners = leaders(s);
  event(s, {
    type: 'match', player: s.winners[0],
    message: `${reason === 'time' ? "Time! " : ''}${s.winners.map(i => s.players[i].name).join(' & ')} ${s.winners.length > 1 ? 'share the win' : 'wins the table'}.`,
  });
}

export function tick(s: GameState, elapsedMs: number): boolean {
  if (!s.settings.blitz || s.phase === 'match-over' || elapsedMs <= 0) return false;
  s.remainingMs = Math.max(0, s.remainingMs - elapsedMs);
  if (s.remainingMs === 0) { finishMatch(s, 'time'); return true; }
  return false;
}

export function nextRound(s: GameState): void {
  if (s.phase !== 'round-over') throw new Error('Cannot deal yet.');
  const r = s.roundResult;
  const starter = r && r.winners.length === 1 ? r.winners[0] : (s.turn + 1) % s.players.length;
  dealRound(s, starter);
}
