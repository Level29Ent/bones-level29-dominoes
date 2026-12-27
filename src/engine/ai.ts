import { ARMS, createDeck, fivesScore, isDouble, legalMoves, openEndSum, pips, placeTile } from './dominoes.ts';
import type { GameState, Move, Tile } from './types.ts';

export interface ScoredMove { move: Move; value: number; points: number }

/** Heuristic AI uses only its own hand and public table information. */
export function rankMoves(s: GameState, player: number): ScoredMove[] {
  const moves = legalMoves(s, player);
  const hand = s.players[player].hand;
  const known = new Set([...hand.map(t => t.id), ...s.board.tiles.map(p => p.tile.id)]);
  const unseen = createDeck().filter(t => !known.has(t.id));
  const opponents = s.players.map((p, i) => ({ p, i })).filter(x => x.i !== player);

  return moves.map(move => {
    const t = hand.find(h => h.id === move.tileId)!;
    const board = placeTile(s.board, t, move.arm, s.settings.mode, player);
    const remaining = hand.filter(h => h.id !== t.id);
    const sum = openEndSum(board);
    const points = s.settings.mode === 'all-fives' ? fivesScore(sum) : 0;
    const ends = [...new Set(ARMS.flatMap(a => board.ends[a] ? [board.ends[a]!.value] : []))];
    let value = pips(t) * 0.65;

    if (!remaining.length) value += 10000;
    if (s.settings.mode === 'all-fives') {
      value += points * 12;
      if (points > 0 && s.players[player].score + points >= s.settings.target) value += 5000;
    }
    if (isDouble(t)) value += 5 + t.a * 1.8;
    if (board.spinnerId === t.id) value += 4;

    // Leave a variety of ends that the remaining hand can follow.
    value += ends.length * 2.2;
    const follow = remaining.filter(h => ends.includes(h.a) || ends.includes(h.b)).length;
    value += follow * 2.4;

    for (const { p, i } of opponents) {
      const distance = (i - player + s.players.length) % s.players.length;
      const urgency = (distance === 1 ? 1.5 : 1) * (p.hand.length <= 2 ? 2 : 1);
      const blockedEnds = ends.filter(e => p.voids.includes(e)).length;
      value += blockedEnds * 3.5 * urgency;
      if (ends.length && blockedEnds === ends.length) value += 14 * urgency;
    }

    // Estimate how many unseen bones can answer, and deny likely scoring ends.
    if (unseen.length) {
      let answers = 0, threats = 0;
      for (const u of unseen) {
        let can = false, best = 0;
        for (const arm of ARMS) {
          const e = board.ends[arm];
          if (e && (u.a === e.value || u.b === e.value)) {
            can = true;
            if (s.settings.mode === 'all-fives') {
              best = Math.max(best, fivesScore(openEndSum(placeTile(board, u, arm, s.settings.mode))));
            }
          }
        }
        if (can) answers++;
        threats += best;
      }
      const danger = opponents.some(o => o.p.hand.length <= 2) ? 1.8 : 1;
      value -= (answers / unseen.length) * 10 * danger;
      value -= (threats / unseen.length) * 1.1;
    }
    return { move, value, points };
  }).sort((a, b) => b.value - a.value);
}

export function chooseMove(s: GameState, player: number): Move | null {
  return rankMoves(s, player)[0]?.move ?? null;
}

export function sortHand(hand: Tile[]): Tile[] {
  return hand.slice().sort((x, y) => x.a - y.a || x.b - y.b);
}
