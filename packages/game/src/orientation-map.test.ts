/**
 * Checks the formal cross-check between the monorepo's two orientation tables: core's ORIENTATIONS
 * (rotation indices) and the ROM's ORIENTATION_CELLS ($00-$12 IDs).
 */

import { describe, expect, it } from 'vitest';

import { ORIENTATIONS, pieceCells, PIECES, rotationDelta, SPAWN_COLUMNS } from '@trainer/core';

import {
  ORIENTATION_CELLS,
  ORIENTATION_PIECE,
  ROTATION_TABLE,
  SPAWN_ORIENTATION,
} from './nes-tables.js';
import {
  orientationIdFor,
  rotationIndexOf,
  SPAWN_ROTATION,
  toCorePlacement,
} from './orientation-map.js';
describe('orientation map: core rotation indices ↔ ROM orientation IDs', () => {
  it('is a bijection: every ROM ID round-trips through (piece, rotation)', () => {
    const seen = new Set<number>();
    for (const piece of PIECES) {
      const n = ORIENTATIONS[piece].length;
      for (let rotation = 0; rotation < n; rotation++) {
        const id = orientationIdFor(piece, rotation);
        expect(seen.has(id), `${piece} rot ${rotation}: ROM ID ${id} already claimed`).toBe(false);
        seen.add(id);
        expect(ORIENTATION_PIECE[id]).toBe(piece);
        expect(rotationIndexOf(id)).toEqual({ piece, rotation });
      }
    }
    expect(seen.size).toBe(ORIENTATION_CELLS.length); // all 19 IDs claimed
  });

  it('maps by true shape: the ROM cells and the core cells are the same set', () => {
    for (const piece of PIECES) {
      for (let rotation = 0; rotation < ORIENTATIONS[piece].length; rotation++) {
        const id = orientationIdFor(piece, rotation);
        const romCells = ORIENTATION_CELLS[id]
          .map(([dy, dx]) => [5 + dy, 5 + dx] as const)
          .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const p = toCorePlacement(id, 5, 5);
        const coreCells = pieceCells(p.piece, p.rotation, p.row, p.col).sort(
          (a, b) => a[0] - b[0] || a[1] - b[1],
        );
        expect(coreCells, `${piece} rot ${rotation} / ROM $${id.toString(16)}`).toEqual(romCells);
      }
    }
  });

  it("core's clockwise rotation indices walk the ROM's A-press successor chain", () => {
    // Core documents "indices increase clockwise"; the ROM's ROTATION_TABLE[id] is [B press (CCW),
    // A press (CW)].
    for (const piece of PIECES) {
      const n = ORIENTATIONS[piece].length;
      if (n <= 1) continue;
      for (let rotation = 0; rotation < n; rotation++) {
        const id = orientationIdFor(piece, rotation);
        const cwId = orientationIdFor(piece, (rotation + 1) % n);
        expect(
          ROTATION_TABLE[id][1],
          `${piece} rot ${rotation}: core +1 disagrees with ROM A-press`,
        ).toBe(cwId);
      }
    }
  });

  it('derives the NES spawn rotation per piece (J/L/T point down = core index 2)', () => {
    for (const piece of PIECES) {
      expect(orientationIdFor(piece, SPAWN_ROTATION[piece])).toBe(SPAWN_ORIENTATION[piece]);
    }
    expect(SPAWN_ROTATION.T).toBe(2);
    expect(SPAWN_ROTATION.J).toBe(2);
    expect(SPAWN_ROTATION.L).toBe(2);
    expect(SPAWN_ROTATION.O).toBe(0);
    expect(SPAWN_ROTATION.I).toBe(0);
    expect(SPAWN_ROTATION.S).toBe(0);
    expect(SPAWN_ROTATION.Z).toBe(0);
  });

  it('pins core SPAWN_COLUMNS to the ROM spawn position (centre x=5, y=0)', () => {
    // The ROM enters every piece with its centre cell at board (y=0, x=5) (frame-engine
    // spawnNextTetrimino).
    for (const piece of PIECES) {
      const placed = toCorePlacement(SPAWN_ORIENTATION[piece], 0, 5);
      expect(placed.piece, piece).toBe(piece);
      expect(placed.rotation, piece).toBe(SPAWN_ROTATION[piece]);
      expect(placed.row, piece).toBe(0);
      expect(placed.col, piece).toBe(SPAWN_COLUMNS[piece]);
    }
  });

  it('pins the rotation offsets: core in-place spin equals the ROM centre-fixed spin for every piece', () => {
    // We move the shape when it turns and the real game turns it around a point. The cells have to
    // match.
    const sortCells = (cells: [number, number][]) =>
      [...cells].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const piece of PIECES) {
      const n = ORIENTATIONS[piece].length;
      let centre: [number, number] | null = null;
      for (let rotation = 0; rotation < n; rotation++) {
        const [dRow, dCol] = rotationDelta(piece, 0, rotation);
        const coreAbs = sortCells(
          ORIENTATIONS[piece][rotation].map(([r, c]) => [r + dRow, c + dCol]),
        );
        const romRel = sortCells(
          ORIENTATION_CELLS[orientationIdFor(piece, rotation)].map(([dy, dx]) => [dy, dx]),
        );
        if (centre === null) {
          centre = [coreAbs[0][0] - romRel[0][0], coreAbs[0][1] - romRel[0][1]];
        }
        const romAbs = romRel.map(([r, c]) => [r + centre![0], c + centre![1]]);
        expect(coreAbs, `${piece} rot ${rotation}: fixed-box cells disagree with ROM`).toEqual(
          romAbs,
        );
      }
    }
  });
});
