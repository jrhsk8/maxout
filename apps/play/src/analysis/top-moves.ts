/**
 * Works out the board each of the engine's top moves leaves, so we can tell if yours is one of
 * them.
 */

import { type Piece, sameOccupancy } from '@trainer/core';

import type { EnginePlacement, TopMove } from './engine.js';

/** Copied from the engine's tetrominoes.cpp. */
const ROW_MASKS: Record<Piece, readonly (readonly number[])[]> = {
  I: [
    [0, 0, 960, 0],
    [128, 128, 128, 128],
  ],
  O: [[0, 384, 384, 0]],
  L: [
    [0, 448, 256, 0],
    [384, 128, 128, 0],
    [64, 448, 0, 0],
    [128, 128, 192, 0],
  ],
  J: [
    [0, 448, 64, 0],
    [128, 128, 384, 0],
    [256, 448, 0, 0],
    [192, 128, 128, 0],
  ],
  T: [
    [0, 448, 128, 0],
    [128, 384, 128, 0],
    [128, 448, 0, 0],
    [128, 192, 128, 0],
  ],
  S: [
    [0, 192, 384, 0],
    [128, 192, 64, 0],
  ],
  Z: [
    [0, 384, 192, 0],
    [64, 192, 128, 0],
  ],
};

/** The longbar starts one row higher than the rest. */
function initialY(piece: Piece): number {
  return piece === 'I' ? -2 : -1;
}

export type PlacementCell = readonly [number, number];

export function spawnCells(piece: Piece): PlacementCell[] | null {
  return cellsAt(piece, 0, 3, initialY(piece));
}

/** Columns count from 1. */
export interface PlacementWhere {
  /** Null for the O. */
  upright: boolean | null;
  colStart: number;
  colEnd: number;
}

export function placementWhere(cells: readonly PlacementCell[]): PlacementWhere {
  let minR = 20;
  let maxR = -1;
  let minC = 10;
  let maxC = -1;
  for (const [r, c] of cells) {
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
    if (c < minC) minC = c;
    if (c > maxC) maxC = c;
  }
  const width = maxC - minC + 1;
  const height = maxR - minR + 1;
  return {
    upright: height > width ? true : width > height ? false : null,
    colStart: minC + 1,
    colEnd: maxC + 1,
  };
}

export function rotationsOf(piece: Piece): number {
  return ROW_MASKS[piece].length;
}

export function cellsAt(piece: Piece, rot: number, x: number, y: number): PlacementCell[] | null {
  const rows = ROW_MASKS[piece][rot];
  if (!rows) return null;
  const cells: PlacementCell[] = [];
  for (let r = 0; r < rows.length; r++) {
    const mask = rows[r];
    if (mask === 0) continue;
    const row = y + r;
    if (row < 0 || row >= 20) return null;
    const shifted = x > 0 ? mask >> x : mask << -x;
    for (let c = 0; c < 10; c++) {
      if ((shifted >> (9 - c)) & 1) cells.push([row, c]);
    }
  }
  return cells.length === 4 ? cells : null;
}

/** Null when the engine sent something we can't read. */
export function placementCells(
  piece: Piece,
  firstPlacement: EnginePlacement,
): PlacementCell[] | null {
  return cellsAt(
    piece,
    firstPlacement[0],
    firstPlacement[1] + 3,
    firstPlacement[2] + initialY(piece),
  );
}

export function playedMoveCells(
  boardBefore: ArrayLike<number>,
  boardAfter: ArrayLike<number>,
  piece: Piece,
): PlacementCell[] | null {
  for (let rot = 0; rot < ROW_MASKS[piece].length; rot++) {
    for (let y = -3; y < 20; y++) {
      for (let x = -2; x <= 8; x++) {
        const cells = cellsAt(piece, rot, x, y);
        if (!cells || cells.some(([r, c]) => boardBefore[r * 10 + c])) continue;
        const board = overlayAndClear(boardBefore, cells);
        if (sameOccupancy(board, boardAfter)) return cells;
      }
    }
  }
  return null;
}

/** A board as the 200-char '0'/'1' string the snapshot builder consumes. */
export function boardCharString(board: ArrayLike<number>): string {
  let out = '';
  for (let i = 0; i < 200; i++) out += board[i] ? '1' : '0';
  return out;
}

function overlayAndClear(boardBefore: ArrayLike<number>, cells: PlacementCell[]): Uint8Array {
  const board = new Uint8Array(200);
  for (let i = 0; i < 200; i++) board[i] = boardBefore[i] ? 1 : 0;
  for (const [r, c] of cells) board[r * 10 + c] = 1;
  return clearFullRows(board);
}

export function reconstructPlacementBoard(
  boardBefore: ArrayLike<number>,
  piece: Piece,
  firstPlacement: EnginePlacement,
): Uint8Array | null {
  const cells = placementCells(piece, firstPlacement);
  return cells ? overlayAndClear(boardBefore, cells) : null;
}

function clearFullRows(board: Uint8Array): Uint8Array {
  const kept: number[] = [];
  for (let r = 0; r < 20; r++) {
    let full = true;
    for (let c = 0; c < 10; c++) {
      if (!board[r * 10 + c]) {
        full = false;
        break;
      }
    }
    if (full) continue;
    kept.push(r);
  }
  const out = new Uint8Array(200);
  const dropped = 20 - kept.length;
  for (let i = 0; i < kept.length; i++) {
    const destRow = dropped + i;
    const srcRow = kept[i];
    for (let c = 0; c < 10; c++) out[destRow * 10 + c] = board[srcRow * 10 + c];
  }
  return out;
}

export function dedupeFirstPlacements(entries: readonly TopMove[]): TopMove[] {
  const seen = new Set<string>();
  const out: TopMove[] = [];
  for (const entry of entries) {
    const key = entry.firstPlacement.join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  return out;
}

/** -1 when it isn't in the top 5. */
export function matchPlayedMove(
  entries: readonly TopMove[],
  boardBefore: ArrayLike<number>,
  boardAfter: ArrayLike<number>,
  piece: Piece,
): number {
  for (let i = 0; i < entries.length; i++) {
    const recon = reconstructPlacementBoard(boardBefore, piece, entries[i].firstPlacement);
    if (recon && sameOccupancy(recon, boardAfter)) return i;
  }
  return -1;
}
