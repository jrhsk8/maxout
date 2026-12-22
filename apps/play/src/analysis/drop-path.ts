/**
 * Animates a move on the Analysis board so the piece goes around the stack instead of through it.
 */

import type { Piece } from '@trainer/core';
import { framesPerDrop } from '@trainer/game';

import { cellsAt, type PlacementCell, rotationsOf } from './top-moves.js';

export interface DropKeyframe {
  cells: PlacementCell[];
  /** How long the sprite holds here before the next keyframe, in ms. */
  ms: number;
}

/** 60 frames a second, near enough. */
const FRAME_MS = 1000 / 60;

/** The piece's visual spawn column in these coordinates (top-moves.ts). */
const SPAWN_X = 3;

/** How long one sideways tuck-slide step holds, in ms (readable, not instant). */
const SLIDE_MS = 3 * FRAME_MS;

/** A short pause at the end so you can see a tuck slide in. */
const SETTLE_MS = 150;

function fits(board: ArrayLike<number>, cells: PlacementCell[] | null): cells is PlacementCell[] {
  return cells !== null && cells.every(([r, c]) => !board[r * 10 + c]);
}

/** Null when part of the piece was off the board. */
function locateState(
  piece: Piece,
  rest: PlacementCell[],
): { rot: number; x: number; y: number } | null {
  const key = rest
    .map(([r, c]) => r * 10 + c)
    .sort((a, b) => a - b)
    .join(',');
  for (let rot = 0; rot < rotationsOf(piece); rot++) {
    for (let y = -3; y < 20; y++) {
      for (let x = -2; x <= 8; x++) {
        const cells = cellsAt(piece, rot, x, y);
        if (!cells) continue;
        const k = cells
          .map(([r, c]) => r * 10 + c)
          .sort((a, b) => a - b)
          .join(',');
        if (k === key) return { rot, x, y };
      }
    }
  }
  return null;
}

function entryY(piece: Piece, rot: number, x: number): number {
  for (let y = -3; y < 20; y++) {
    if (cellsAt(piece, rot, x, y)) return y;
  }
  return 0;
}

/** For tucks. Finds a column it can fall down and then slide over from. */
function chuteOffset(
  board: ArrayLike<number>,
  piece: Piece,
  rot: number,
  x: number,
  y: number,
): number | null {
  const order = [0];
  for (let d = 1; d < 10; d++) order.push(-d, d);
  for (const h of order) {
    const cx = x + h;
    let clear = true;
    for (let yy = entryY(piece, rot, cx); yy <= y && clear; yy++) {
      if (!fits(board, cellsAt(piece, rot, cx, yy))) clear = false;
    }
    if (!clear) continue;
    const step = h > 0 ? -1 : 1;
    for (let c = cx; c !== x && clear; c += step) {
      if (!fits(board, cellsAt(piece, rot, c, y))) clear = false;
    }
    if (clear) return h;
  }
  return null;
}

function rotationSteps(piece: Piece, rot: number): number[] {
  const n = rotationsOf(piece);
  if (rot === 0 || n === 1) return [];
  const forward: number[] = [];
  for (let r = 1; r <= rot; r++) forward.push(r);
  const backward: number[] = [];
  for (let r = n - 1; r >= rot; r--) backward.push(r);
  return backward.length < forward.length ? backward : forward;
}

/**
 * Null when there's no way in without going through something. The board just shows it landed then.
 */
export function dropPath(
  board: ArrayLike<number>,
  piece: Piece,
  rest: PlacementCell[],
  level: number,
): DropKeyframe[] | null {
  const target = locateState(piece, rest);
  if (!target) return null;
  const rowMs = framesPerDrop(level) * FRAME_MS;

  const h = chuteOffset(board, piece, target.rot, target.x, target.y);
  if (h === null) return null;
  const chuteX = target.x + h;

  // First try rotating and moving one step per row on the way down.
  const staged = stagedRoute(board, piece, target, chuteX, rowMs);
  const route = staged ?? plainChuteRoute(board, piece, target, chuteX, rowMs);
  if (!route) return null;

  if (chuteX !== target.x) {
    const step = chuteX > target.x ? -1 : 1;
    for (let c = chuteX + step; ; c += step) {
      const cells = cellsAt(piece, target.rot, c, target.y);
      if (!fits(board, cells)) return null;
      route.push({ cells, ms: SLIDE_MS });
      if (c === target.x) break;
    }
  }
  route[route.length - 1] = { cells: route[route.length - 1].cells, ms: SETTLE_MS };
  return route;
}

function stagedRoute(
  board: ArrayLike<number>,
  piece: Piece,
  target: { rot: number; x: number; y: number },
  chuteX: number,
  rowMs: number,
): DropKeyframe[] | null {
  const rots = rotationSteps(piece, target.rot);
  let rotI = 0;
  let rot = 0;
  let x = SPAWN_X;
  let y = entryY(piece, rot, x);
  const first = cellsAt(piece, rot, x, y);
  if (!fits(board, first)) return null;
  const route: DropKeyframe[] = [{ cells: first, ms: rowMs }];

  while (!(rot === target.rot && x === chuteX && y === target.y)) {
    let nextRot = rot;
    let nextX = x;
    if (rotI < rots.length && fits(board, cellsAt(piece, rots[rotI], nextX, y))) {
      nextRot = rots[rotI];
      rotI++;
    }
    if (nextX !== chuteX) {
      const tryX = nextX + (chuteX > nextX ? 1 : -1);
      if (fits(board, cellsAt(piece, nextRot, tryX, y))) nextX = tryX;
    }
    // Descend one row unless already at the rest row.
    const nextY = y < target.y ? y + 1 : y;
    // It's stuck, so it'll never get there.
    if (nextRot === rot && nextX === x && nextY === y) return null;
    const cells = cellsAt(piece, nextRot, nextX, nextY);
    if (!fits(board, cells)) return null;
    rot = nextRot;
    x = nextX;
    y = nextY;
    route.push({ cells, ms: rowMs });
  }
  return route;
}

function plainChuteRoute(
  board: ArrayLike<number>,
  piece: Piece,
  target: { rot: number; x: number; y: number },
  chuteX: number,
  rowMs: number,
): DropKeyframe[] | null {
  const route: DropKeyframe[] = [];
  for (let y = entryY(piece, target.rot, chuteX); y <= target.y; y++) {
    const cells = cellsAt(piece, target.rot, chuteX, y);
    if (!fits(board, cells)) return null;
    route.push({ cells, ms: rowMs });
  }
  return route.length ? route : null;
}
