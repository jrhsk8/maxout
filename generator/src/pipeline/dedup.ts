/** Rejects puzzles that are nearly copies. */

import { COLS, type Grid, type Piece, ROWS } from '@trainer/core';

/** The answer's four cells: where the engine's ply-1 placement rests. */
export type AnswerSeat = ReadonlyArray<readonly [number, number]>;

export interface BankKey {
  piece1: Piece;
  piece2: Piece;
  board: Grid;
  seat?: AnswerSeat;
  seatPiece?: Piece;
}

export function seatDupKey(
  board: Grid,
  piece1: Piece,
  piece2: Piece,
  seat: { cells: AnswerSeat; piece: Piece } | null | undefined,
): BankKey {
  return { board, piece1, piece2, seat: seat?.cells, seatPiece: seat?.piece };
}

function seatPieceOf(key: { piece1: Piece; seatPiece?: Piece }): Piece {
  return key.seatPiece ?? key.piece1;
}

export function boardHamming(a: Grid, b: Grid): number {
  let diff = 0;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      if ((a[row][col] ? 1 : 0) !== (b[row][col] ? 1 : 0)) diff++;
    }
  }
  return diff;
}

// Same test as `boardHamming <= max`, without necessarily visiting every cell.
function withinHamming(a: Grid, b: Grid, max: number): boolean {
  if (max < 0) return false;
  let diff = 0;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      if ((a[row][col] ? 1 : 0) !== (b[row][col] ? 1 : 0)) {
        diff++;
        if (diff > max) return false;
      }
    }
  }
  return true;
}

const WINDOW_MARGIN = 2;

function seatCellKeys(seat: AnswerSeat): number[] {
  return seat.map(([r, c]) => r * COLS + c).sort((a, b) => a - b);
}

function sameSeat(a: AnswerSeat, b: AnswerSeat): boolean {
  if (a.length !== b.length) return false;
  const ka = seatCellKeys(a);
  const kb = seatCellKeys(b);
  return ka.every((k, i) => k === kb[i]);
}

/** The answer goes in the same place and the board around it is nearly the same. */
export function sameAnswerNeighbourhood(
  a: { board: Grid; seat?: AnswerSeat },
  b: { board: Grid; seat?: AnswerSeat },
  maxHamming: number,
): boolean {
  if (!a.seat || !b.seat || !sameSeat(a.seat, b.seat)) return false;
  let minR = ROWS;
  let maxR = 0;
  let minC = COLS;
  let maxC = 0;
  for (const [r, c] of a.seat) {
    minR = Math.min(minR, r);
    maxR = Math.max(maxR, r);
    minC = Math.min(minC, c);
    maxC = Math.max(maxC, c);
  }
  const r0 = Math.max(0, minR - WINDOW_MARGIN);
  const r1 = Math.min(ROWS - 1, maxR + WINDOW_MARGIN);
  const c0 = Math.max(0, minC - WINDOW_MARGIN);
  const c1 = Math.min(COLS - 1, maxC + WINDOW_MARGIN);
  let diff = 0;
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if ((a.board[r][c] ? 1 : 0) !== (b.board[r][c] ? 1 : 0)) {
        diff++;
        if (diff > maxHamming) return false;
      }
    }
  }
  return true;
}

export function isNearDuplicate(
  key: BankKey,
  existing: Iterable<BankKey>,
  maxHamming: number,
): boolean {
  for (const other of existing) {
    if (
      other.piece1 === key.piece1 &&
      other.piece2 === key.piece2 &&
      withinHamming(other.board, key.board, maxHamming)
    )
      return true;
    if (seatPieceOf(other) === seatPieceOf(key) && sameAnswerNeighbourhood(other, key, maxHamming))
      return true;
  }
  return false;
}

/** The same check, but faster for a big bank. */
export interface DedupIndex {
  isNearDuplicate(key: BankKey, maxHamming: number): boolean;
  add(key: BankKey): void;
}

export function createDedupIndex(seed: Iterable<BankKey> = []): DedupIndex {
  const pairBuckets = new Map<string, Grid[]>();
  const seatBuckets = new Map<Piece, Array<{ board: Grid; seat?: AnswerSeat }>>();
  const add = (key: BankKey): void => {
    const pairId = `${key.piece1}${key.piece2}`;
    const pair = pairBuckets.get(pairId);
    if (pair) pair.push(key.board);
    else pairBuckets.set(pairId, [key.board]);
    const seatId = seatPieceOf(key);
    const entry = { board: key.board, seat: key.seat };
    const bucket = seatBuckets.get(seatId);
    if (bucket) bucket.push(entry);
    else seatBuckets.set(seatId, [entry]);
  };
  for (const key of seed) add(key);
  return {
    add,
    isNearDuplicate(key, maxHamming) {
      const pair = pairBuckets.get(`${key.piece1}${key.piece2}`);
      if (pair?.some((board) => withinHamming(board, key.board, maxHamming))) return true;
      const bucket = seatBuckets.get(seatPieceOf(key));
      return (
        bucket !== undefined &&
        bucket.some((other) => sameAnswerNeighbourhood(other, key, maxHamming))
      );
    },
  };
}

export function clusterByNear<T>(items: readonly T[], isNear: (a: T, b: T) => boolean): T[][] {
  const parent = items.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (isNear(items[i], items[j])) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, T[]>();
  for (let i = 0; i < items.length; i++) {
    const root = find(i);
    const list = groups.get(root);
    if (list) list.push(items[i]);
    else groups.set(root, [items[i]]);
  }
  return [...groups.values()];
}
