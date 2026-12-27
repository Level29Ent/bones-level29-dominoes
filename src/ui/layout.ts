import type { Arm, Board } from '../engine/types.ts';

export interface Cell { x: number; y: number }
export interface TileLayout {
  id: string;
  first: Cell;
  second: Cell;
  firstValue: number;
  secondValue: number;
  x: number;
  y: number;
  w: number;
  h: number;
  horizontal: boolean;
}
export interface EndLayout { arm: Arm; x: number; y: number; value: number }
export interface Layout {
  tiles: TileLayout[];
  ends: EndLayout[];
  minX: number; minY: number; maxX: number; maxY: number;
  width: number; height: number;
}
type Dir = 'left' | 'right' | 'up' | 'down';
const V: Record<Dir, Cell> = {
  left: { x: -1, y: 0 }, right: { x: 1, y: 0 },
  up: { x: 0, y: -1 }, down: { x: 0, y: 1 },
};
const opposite: Record<Dir, Dir> = { left: 'right', right: 'left', up: 'down', down: 'up' };
const add = (a: Cell, b: Cell, n = 1): Cell => ({ x: a.x + b.x * n, y: a.y + b.y * n });
const key = (c: Cell) => `${c.x},${c.y}`;

interface Internal extends TileLayout { dir: Dir }

/** Grid layout: every half-bone occupies one unit cell. No two bones overlap. */
export function layoutBoard(board: Board, portrait = true): Layout {
  const tiles: Internal[] = [];
  const occupied = new Set<string>();
  const byId = new Map<string, Internal>();

  function put(t: Internal): void {
    tiles.push(t); byId.set(t.id, t);
    occupied.add(key(t.first)); occupied.add(key(t.second));
  }
  function make(id: string, first: Cell, second: Cell, firstValue: number, secondValue: number, dir: Dir): Internal {
    const horizontal = first.y === second.y;
    return {
      id, first, second, firstValue, secondValue, dir, horizontal,
      x: Math.min(first.x, second.x), y: Math.min(first.y, second.y),
      w: horizontal ? 2 : 1, h: horizontal ? 1 : 2,
    };
  }

  const turns: Record<Dir, Dir[]> = {
    right: ['down', 'up'], left: ['up', 'down'],
    down: ['left', 'right'], up: ['right', 'left'],
  };

  function candidates(parent: Internal, arm: Arm, double: boolean, isSpinner: boolean): Internal[] {
    const out: Internal[] = [];
    const parentPlacement = board.tiles.find(p => p.tile.id === parent.id)!;
    const parentDouble = parentPlacement.tile.a === parentPlacement.tile.b;
    let anchors: Cell[];
    let preferred: Dir;

    if (parentPlacement.arm === 'start') {
      if (arm === 'left') { anchors = [parent.first]; preferred = parentDouble ? 'left' : opposite[parent.dir]; }
      else if (arm === 'right') { anchors = [parent.second]; preferred = parentDouble ? 'right' : parent.dir; }
      else { anchors = [parent.first, parent.second]; preferred = arm; }
    } else if ((arm === 'up' || arm === 'down') && parent.id === board.spinnerId && parentPlacement.arm !== arm) {
      anchors = [parent.first, parent.second];
      preferred = arm;
    } else {
      anchors = [parent.second];
      preferred = parent.dir;
    }

    if (parentPlacement.arm === 'start' && parentDouble) anchors = [parent.first, parent.second];
    if (parentDouble && !(parentPlacement.arm === 'start')) anchors = [parent.second, parent.first];

    // Turn long straight runs into a serpentine chain.
    let run = 0;
    let cursor = parentPlacement;
    while (cursor) {
      const l = byId.get(cursor.tile.id);
      if (!l || l.dir !== preferred) break;
      run++;
      if (!cursor.parent) break;
      const prev = board.tiles.find(p => p.tile.id === cursor.parent);
      if (!prev) break;
      cursor = prev;
    }

    const dirs: Dir[] = [preferred, ...turns[preferred], opposite[preferred]];
    let ordered = dirs;
    const limit = preferred === 'left' || preferred === 'right' ? (portrait ? 3 : 5) : (portrait ? 4 : 3);
    if (run >= limit && !isSpinner) {
      // Prefer a consistent turning side for each branch.
      let turn = turns[preferred][0];
      if (arm === 'left') turn = preferred === 'left' ? 'up' : preferred === 'up' ? 'right' : preferred === 'right' ? 'down' : 'left';
      if (arm === 'down') turn = turns[preferred][1];
      // After turning, return to the horizontal/vertical opposite direction to snake.
      ordered = [turn, ...dirs.filter(d => d !== turn)];
    }

    // If the previous tile was a short connector turn, continue perpendicular again.
    if (run === 1 && parentPlacement.parent && !parentDouble) {
      const prev = byId.get(parentPlacement.parent);
      if (prev && prev.dir !== parent.dir && (parent.dir === 'up' || parent.dir === 'down') === (prev.dir === 'left' || prev.dir === 'right')) {
        // Keep going; the run limit controls the next turn.
      }
    }

    for (let di = 0; di < ordered.length; di++) {
      const d = ordered[di];
      for (const anchor of anchors) {
        const first = add(anchor, V[d]);
        if (double) {
          const sides = turns[d];
          for (const side of sides) {
            const second = add(first, V[side]);
            out.push(make('', first, second, 0, 0, d));
          }
          // Straight double is a fallback if a crosswise double cannot fit.
          out.push(make('', first, add(first, V[d]), 0, 0, d));
        } else {
          out.push(make('', first, add(first, V[d]), 0, 0, d));
        }
      }
    }
    return out;
  }

  const free = (t: Internal) => !occupied.has(key(t.first)) && !occupied.has(key(t.second));

  function bounds(): { minX: number; minY: number; maxX: number; maxY: number } {
    if (!tiles.length) return { minX: -2, minY: -2, maxX: 2, maxY: 2 };
    return {
      minX: Math.min(...tiles.map(t => t.x)), minY: Math.min(...tiles.map(t => t.y)),
      maxX: Math.max(...tiles.map(t => t.x + t.w)), maxY: Math.max(...tiles.map(t => t.y + t.h)),
    };
  }

  for (const p of board.tiles) {
    const dbl = p.tile.a === p.tile.b;
    if (!p.parent) {
      put(dbl
        ? make(p.tile.id, { x: 0, y: -1 }, { x: 0, y: 0 }, p.inner, p.outer, 'right')
        : make(p.tile.id, { x: -1, y: 0 }, { x: 0, y: 0 }, p.inner, p.outer, 'right'));
      continue;
    }
    const parent = byId.get(p.parent)!;
    const arm = p.arm as Arm;
    const list = candidates(parent, arm, dbl, p.spinner);
    let chosen: Internal | undefined;
    let bestScore = Infinity;

    list.forEach((c, index) => {
      if (!free(c)) return;
      occupied.add(key(c.first)); occupied.add(key(c.second));
      // Prefer placements that leave room to continue.
      let exits = 0;
      for (const cell of [c.first, c.second]) for (const d of Object.keys(V) as Dir[]) {
        if (!occupied.has(key(add(cell, V[d])))) exits++;
      }
      const forward = !occupied.has(key(add(c.second, V[c.dir])));
      occupied.delete(key(c.first)); occupied.delete(key(c.second));

      const b = bounds();
      const w = Math.max(b.maxX, c.x + c.w) - Math.min(b.minX, c.x);
      const h = Math.max(b.maxY, c.y + c.h) - Math.min(b.minY, c.y);
      const aspect = portrait ? 0.85 : 1.7;
      const extent = Math.max(w / aspect, h);
      let score = index * 1.15 + extent * 0.8;
      if (exits < 3) score += 30;
      // Keep separate branches visually readable by avoiding unrelated neighbors.
      for (const cell of [c.first, c.second]) for (const d of Object.keys(V) as Dir[]) {
        const neighbor = key(add(cell, V[d]));
        if (occupied.has(neighbor) && neighbor !== key(parent.first) && neighbor !== key(parent.second)) score += 1.8;
      }
      if (!forward && !dbl) score += 8;
      if (dbl && ((c.horizontal && (c.dir === 'left' || c.dir === 'right')) || (!c.horizontal && (c.dir === 'up' || c.dir === 'down')))) score += 12;
      if (score < bestScore) { bestScore = score; chosen = c; }
    });

    if (!chosen) {
      // Extremely constrained board: place in the nearest free cell.
      outer: for (let r = 1; r < 60; r++) {
        for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
          const c = make('', { x, y }, { x: x + 1, y }, 0, 0, 'right');
          if (free(c)) { chosen = c; break outer; }
        }
      }
    }
    const c = chosen!;
    put(make(p.tile.id, c.first, c.second, p.inner, p.outer, c.dir));
  }

  const ends: EndLayout[] = [];
  const used = new Set(occupied);
  for (const arm of Object.keys(board.ends) as Arm[]) {
    const e = board.ends[arm]!;
    const t = byId.get(e.tileId);
    if (!t) continue;
    const p = board.tiles.find(x => x.tile.id === e.tileId)!;
    let preferred = t.dir;
    let anchor = t.second;
    if (p.arm === 'start') {
      if (arm === 'left') { preferred = 'left'; anchor = t.first; }
      else if (arm === 'right') { preferred = 'right'; anchor = t.second; }
      else { preferred = arm; anchor = arm === 'up' ? t.first : t.second; }
    } else if (t.id === board.spinnerId && arm !== p.arm) {
      preferred = arm;
      anchor = t.first;
    }
    let found: Cell | undefined;
    const dirs = [preferred, ...turns[preferred], opposite[preferred]];
    search: for (const cell of [anchor, anchor === t.first ? t.second : t.first]) {
      for (const d of dirs) {
        const c = add(cell, V[d]);
        if (!used.has(key(c))) { found = c; break search; }
      }
    }
    if (!found) {
      outer2: for (let r = 1; r < 20; r++) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
        const c = { x: anchor.x + x, y: anchor.y + y };
        if (!used.has(key(c))) { found = c; break outer2; }
      }
    }
    if (found) {
      used.add(key(found));
      ends.push({ arm, x: found.x + .5, y: found.y + .5, value: e.value });
    }
  }

  const b = bounds();
  let { minX, minY, maxX, maxY } = b;
  for (const e of ends) {
    minX = Math.min(minX, e.x - .5); maxX = Math.max(maxX, e.x + .5);
    minY = Math.min(minY, e.y - .5); maxY = Math.max(maxY, e.y + .5);
  }
  return { tiles, ends, minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}
