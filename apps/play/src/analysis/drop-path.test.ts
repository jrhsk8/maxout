/**
 * The drop-path animation route: a selected placement falls at the level's real gravity, takes its
 * rotations and shifts on the way down, never clips through the stack, and a tuck routes down the
 * open chute then slides sideways under the lip.
 */

import { describe, expect, it } from 'vitest';

import { dropPath } from './drop-path.js';
import type { PlacementCell } from './top-moves.js';

function board(filled: number[]): Uint8Array {
  const b = new Uint8Array(200);
  for (const i of filled) b[i] = 1;
  return b;
}

function overlaps(b: Uint8Array, cells: readonly PlacementCell[]): boolean {
  return cells.some(([r, c]) => Boolean(b[r * 10 + c]));
}

/** The played T of the view tests: rot-2 (pointing up) at column 0 on the floor. */
const T_REST: PlacementCell[] = [
  [19, 0],
  [19, 1],
  [19, 2],
  [18, 1],
];

describe('dropPath', () => {
  it('descends one row per keyframe at the level gravity and ends at rest', () => {
    const empty = board([]);
    const path = dropPath(empty, 'T', T_REST, 18);
    expect(path).not.toBeNull();
    const last = path![path!.length - 1];
    expect(new Set(last.cells.map(([r, c]) => r * 10 + c))).toEqual(
      new Set(T_REST.map(([r, c]) => r * 10 + c)),
    );
    // Level 18 gravity: 3 frames per row, ~50ms per descent keyframe.
    expect(path![0].ms).toBeCloseTo(50, 0);
    // Row per keyframe: each step moves the top of the sprite at most one row down.
    for (let i = 1; i < path!.length; i++) {
      const topA = Math.min(...path![i - 1].cells.map(([r]) => r));
      const topB = Math.min(...path![i].cells.map(([r]) => r));
      expect(topB - topA).toBeLessThanOrEqual(1);
    }
  });

  it('starts in the spawn orientation and rotates on the way down', () => {
    const empty = board([]);
    const path = dropPath(empty, 'T', T_REST, 18)!;
    const topRowCount = (cells: readonly PlacementCell[]) => {
      const top = Math.min(...cells.map(([r]) => r));
      return cells.filter(([r]) => r === top).length;
    };
    expect(topRowCount(path[0].cells)).toBe(3);
    expect(topRowCount(path[path.length - 1].cells)).toBe(1);
  });

  it('never clips through the stack on any keyframe', () => {
    const filled: number[] = [];
    for (const r of [16, 17, 18, 19]) for (let c = 4; c <= 9; c++) filled.push(r * 10 + c);
    const b = board(filled);
    const path = dropPath(b, 'T', T_REST, 18)!;
    for (const frame of path) expect(overlaps(b, frame.cells)).toBe(false);
  });

  it('routes a tuck down the open chute and slides sideways at the rest row', () => {
    // An O that slides two columns under an overhang.
    const filled: number[] = [];
    for (const r of [17, 18, 19]) for (let c = 0; c <= 4; c++) filled.push(r * 10 + c);
    filled.push(175, 176);
    const b = board(filled);
    const rest: PlacementCell[] = [
      [18, 5],
      [18, 6],
      [19, 5],
      [19, 6],
    ];
    const path = dropPath(b, 'O', rest, 18)!;
    expect(path).not.toBeNull();
    for (const frame of path) expect(overlaps(b, frame.cells)).toBe(false);
    const lastMoves = path.slice(-3);
    for (const frame of lastMoves) {
      expect(Math.min(...frame.cells.map(([r]) => r))).toBe(18);
    }
    const last = path[path.length - 1];
    expect(new Set(last.cells.map(([r, c]) => r * 10 + c))).toEqual(
      new Set(rest.map(([r, c]) => r * 10 + c)),
    );
  });

  it('returns null rather than a clipping route when no chute exists', () => {
    const filled: number[] = [];
    for (let c = 0; c <= 9; c++) filled.push(17 * 10 + c);
    const b = board(filled);
    const rest: PlacementCell[] = [
      [18, 1],
      [18, 2],
      [19, 1],
      [19, 2],
    ];
    expect(dropPath(b, 'O', rest, 18)).toBeNull();
  });
});
