/**
 * Works out where each piece went in a saved console game. It looks at the whole game at once,
 * because live reading confuses a pause before a tuck with a lock.
 */

import {
  clearFullRows,
  enumerateResting,
  fullRowCount,
  type Grid,
  gridFromRows,
  ORIENTATIONS,
  type Piece,
  pieceCells,
  PIECES,
  type RestingPlacement,
  sameOccupancy,
} from '@trainer/core';
import { nesLevelForLines } from '@trainer/game';

import type { ExtractedPlacement } from '../analysis/index.js';
import { type ColorGroup, PIECE_GROUP } from '../board/index.js';
import { analysisCopy } from '../copy/analysis.js';
import { countFilledCells } from './board-codec.js';
import type { ReplayStream } from './replay-stream.js';
import { deriveTrueCounters } from './true-counters.js';

const SHAPES = new Map<string, Piece>();
for (const piece of PIECES) {
  for (const cells of ORIENTATIONS[piece]) {
    SHAPES.set(shapeKey(cells.map(([r, c]) => [r, c] as [number, number])), piece);
  }
}

function shapeKey(cells: Array<[number, number]>): string {
  const minR = Math.min(...cells.map(([r]) => r));
  const minC = Math.min(...cells.map(([, c]) => c));
  return cells
    .map(([r, c]) => `${r - minR},${c - minC}`)
    .sort()
    .join(';');
}

/** The piece whose four cells form a tetromino, or null. */
function classify(cells: number[]): Piece | null {
  if (cells.length !== 4) return null;
  return SHAPES.get(shapeKey(cells.map((i) => [Math.floor(i / 10), i % 10]))) ?? null;
}

function occupancyOf(board: Uint8Array): Uint8Array {
  const out = new Uint8Array(200);
  for (let i = 0; i < 200; i++) out[i] = board[i] ? 1 : 0;
  return out;
}

function addedCells(occ: Uint8Array, stack: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < 200; i++) if (occ[i] && !stack[i]) out.push(i);
  return out;
}

function toGrid(board: Uint8Array): Grid {
  return gridFromRows(
    Array.from({ length: 20 }, (_, r) => Array.from({ length: 10 }, (_, c) => board[r * 10 + c])),
  );
}

function cellsOf(piece: Piece, p: RestingPlacement): number[] {
  return pieceCells(piece, p.rotation, p.row, p.col).map(([r, c]) => r * 10 + c);
}

/** Cells present in `board`, plus the piece's cells, cleared of full rows. */
function lockAndCollapse(
  stack: Uint8Array,
  cells: number[],
): { collapsed: Uint8Array; cleared: number } {
  const grid = toGrid(stack);
  for (const i of cells) grid[Math.floor(i / 10)][i % 10] = 1;
  const cleared = fullRowCount(grid);
  const flat = new Uint8Array(200);
  const collapsedGrid = clearFullRows(grid);
  for (let r = 0; r < 20; r++)
    for (let c = 0; c < 10; c++) flat[r * 10 + c] = collapsedGrid[r][c] ? 1 : 0;
  return { collapsed: flat, cleared };
}

function lockAndCollapseColored(
  colorStack: Uint8Array,
  cells: number[],
  group: ColorGroup,
): Uint8Array {
  const grid = toGrid(colorStack);
  for (const i of cells) grid[Math.floor(i / 10)][i % 10] = group;
  const collapsedGrid = clearFullRows(grid);
  const flat = new Uint8Array(200);
  for (let r = 0; r < 20; r++) for (let c = 0; c < 10; c++) flat[r * 10 + c] = collapsedGrid[r][c];
  return flat;
}

/** Take the colors from what we saw, but only for cells we're sure of. */
function seedColors(occ: Uint8Array, raw: Uint8Array, prev: Uint8Array): Uint8Array {
  const out = new Uint8Array(200);
  for (let i = 0; i < 200; i++) {
    if (!occ[i]) continue;
    out[i] = raw[i] || fallbackGroup(i, raw, prev);
  }
  return out;
}

/** Guess the color from the cell above, then from before, then white. */
function fallbackGroup(i: number, raw: Uint8Array, prev: Uint8Array): number {
  const r = Math.floor(i / 10);
  const c = i % 10;
  const neighbors: number[] = [];
  if (c > 0) neighbors.push(i - 1);
  if (c < 9) neighbors.push(i + 1);
  if (r > 0) neighbors.push(i - 10);
  if (r < 19) neighbors.push(i + 10);
  for (const n of neighbors) if (raw[n]) return raw[n];
  return prev[i] || 1;
}

function hamming(a: Uint8Array, b: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < 200; i++) if ((a[i] ? 1 : 0) !== (b[i] ? 1 : 0)) n++;
  return n;
}

function contains(board: Uint8Array, subset: Uint8Array): boolean {
  for (let i = 0; i < 200; i++) if (subset[i] && !board[i]) return false;
  return true;
}

function absent(board: Uint8Array, cells: number[]): number {
  let n = 0;
  for (const i of cells) if (!board[i]) n++;
  return n;
}

/** New pieces show up in the top rows. */
function topCells(occ: Uint8Array, stack: Uint8Array, spawnRows: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < spawnRows * 10; i++) if (occ[i] && !stack[i]) out.push(i);
  return out;
}

/** Four cells that make a piece, even if a stray one is next to them. */
function classifyTopCells(cells: number[]): { piece: Piece; cells: number[] } | null {
  if (cells.length === 4) {
    const piece = classify(cells);
    return piece ? { piece, cells } : null;
  }
  if (cells.length < 4 || cells.length > 6) return null;
  for (let a = 0; a < cells.length; a++)
    for (let b = a + 1; b < cells.length; b++)
      for (let c = b + 1; c < cells.length; c++)
        for (let d = c + 1; d < cells.length; d++) {
          const sub = [cells[a], cells[b], cells[c], cells[d]];
          const piece = classify(sub);
          if (piece) return { piece, cells: sub };
        }
  return null;
}

/** The piece a fresh top-row blob forms, or null (a boolean-only check). */
function classifyTop(cells: number[]): Piece | null {
  return classifyTopCells(cells)?.piece ?? null;
}

const CLEAR_MATCH_WINDOW = 120;
/** It can miss one cell and still count as landed. */
const LANDING_SLACK = 1;
/** Too different from what we saw to be sure. */
const LANDING_MISMATCH_LIMIT = 8;
/** If our board gets this far off, start again from what we see and mark a gap. */
const REANCHOR_LIMIT = 10;

export function extractPlacementsOffline(
  stream: ReplayStream,
  options: { spawnRows?: number } = {},
): ExtractedPlacement[] {
  const spawnRows = options.spawnRows ?? 2;
  const { startLevel, frames } = stream;
  const N = frames.length;
  if (N === 0) return [];

  const occ = frames.map((f) => occupancyOf(f.board));
  // What's on screen can be stuck or wrapped, so work out the real numbers.
  const { lines: linesAt, score: scoreAt } = deriveTrueCounters(frames, startLevel);

  const out: ExtractedPlacement[] = [];
  let stack: Uint8Array = new Uint8Array(200);
  let colorStack: Uint8Array = new Uint8Array(200);
  let pendingGap: string | null = null;

  const level = (lines: number): number => nesLevelForLines(startLevel, lines);

  const emit = (
    piece: Piece,
    boardBefore: Uint8Array,
    boardAfter: Uint8Array,
    lines: number,
    spawnFrame: number,
    lockFrame: number,
  ): void => {
    out.push({
      index: out.length + 1,
      boardBefore: Uint8Array.from(boardBefore),
      piece,
      // The next box shows what comes next, so read it when this piece lands.
      nextPiece: frames[Math.min(lockFrame, N - 1)]?.next ?? frames[spawnFrame]?.next ?? null,
      level: level(lines),
      lines,
      score: scoreAt[spawnFrame] ?? 0,
      boardAfter: Uint8Array.from(boardAfter),
      scoreAfter: scoreAt[Math.min(lockFrame, N - 1)] ?? 0,
      frame: spawnFrame,
      ...(pendingGap !== null ? { gapBefore: pendingGap } : {}),
    });
    pendingGap = null;
  };

  const findSpawn = (from: number): { frame: number; piece: Piece; cells: number[] } | null => {
    for (let k = from; k < N; k++) {
      const sp = classifyTopCells(topCells(occ[k], stack, spawnRows));
      if (sp) return { frame: k, piece: sp.piece, cells: sp.cells };
    }
    return null;
  };

  // Of all the places it could land, the one that looks most like what we saw.
  const bestLanding = (
    piece: Piece,
    from: number,
    until: number,
    wantClear: number,
  ): { cells: number[]; collapsed: Uint8Array; cleared: number } | null => {
    const grid = toGrid(stack);
    let best: { cells: number[]; collapsed: Uint8Array; cleared: number } | null = null;
    let bestHam = Infinity;
    let bestFrame = -1;
    for (const landing of enumerateResting(grid, piece)) {
      const cells = cellsOf(piece, landing);
      const { collapsed, cleared } = lockAndCollapse(stack, cells);
      if (wantClear >= 0 ? cleared !== wantClear : cleared !== 0) continue;
      const pre = Uint8Array.from(stack);
      for (const c of cells) pre[c] = 1;
      // Only count frames where the piece is really there.
      let ham = Infinity;
      let frame = -1;
      for (let k = until - 1; k >= from; k--) {
        if (absent(occ[k], cells) > LANDING_SLACK) continue;
        const h = hamming(pre, occ[k]);
        if (h < ham) {
          ham = h;
          frame = k;
        }
      }
      if (frame < 0) continue;
      if (ham < bestHam || (ham === bestHam && frame > bestFrame)) {
        best = { cells, collapsed, cleared };
        bestHam = ham;
        bestFrame = frame;
      }
    }
    return best && bestHam <= LANDING_MISMATCH_LIMIT ? best : null;
  };

  // At high speed the board never sits still after a clear, so look for the landing that explains
  // it.
  const clearLanding = (
    piece: Piece,
    delta: number,
    from: number,
  ): { collapsed: Uint8Array; frame: number } | null => {
    const grid = toGrid(stack);
    const limit = Math.min(N, from + CLEAR_MATCH_WINDOW);
    let match: { collapsed: Uint8Array; frame: number } | null = null;
    for (const landing of enumerateResting(grid, piece)) {
      const cells = cellsOf(piece, landing);
      const { collapsed, cleared } = lockAndCollapse(stack, cells);
      if (cleared !== delta) continue;
      for (let k = from; k < limit; k++) {
        if (!contains(occ[k], collapsed)) continue;
        const extra = addedCells(occ[k], collapsed);
        if (extra.length === 0 || classifyTop(extra) || classify(extra)) {
          if (match && !sameOccupancy(match.collapsed, collapsed)) return null;
          match = { collapsed, frame: k };
          break;
        }
      }
    }
    return match;
  };

  // A game can start with blocks already there.
  const firstFilled = occ.findIndex((b) => countFilledCells(b) > 0);
  if (firstFilled >= 0 && countFilledCells(occ[firstFilled]) > 4) {
    stack = stableBase(occ, firstFilled, Math.min(N, firstFilled + 12));
    colorStack = seedColors(stack, frames[firstFilled].board, colorStack);
  }
  let i = 0;
  // If starting again from here didn't help last time, stop.
  let reanchoredAt = -1;

  while (i < N) {
    const spawn = findSpawn(i);
    if (!spawn) {
      // No new piece for this long usually means our board has cells that aren't there.
      if (reanchoredAt === i) break;
      reanchoredAt = i;
      pendingGap = 'view desynced: placements in between were not seen';
      stack = stableBase(occ, i, Math.min(N, i + 12));
      colorStack = seedColors(stack, frames[i].board, colorStack);
      continue;
    }
    const { frame: spawnFrame, piece, cells: spawnCells } = spawn;

    const observed = Uint8Array.from(occ[spawnFrame]);
    for (const c of spawnCells) observed[c] = 0;
    if (out.length === 0) {
      stack = observed;
      colorStack = seedColors(observed, frames[spawnFrame].board, colorStack);
      if (countFilledCells(stack) > 0) pendingGap = analysisCopy.gapMidGameResume;
    } else if (hamming(stack, observed) > REANCHOR_LIMIT) {
      pendingGap = analysisCopy.gapDesyncBetweenPlacements;
      stack = observed;
      colorStack = seedColors(observed, frames[spawnFrame].board, colorStack);
    }
    const spawnLines = linesAt[spawnFrame];
    const boardBefore = Uint8Array.from(colorStack);

    // Until the next line clear or the next piece, whichever comes first.
    let boundary = N;
    let clearFrame = -1;
    let leftTop = false;
    for (let k = spawnFrame + 1; k < N; k++) {
      if (linesAt[k] > spawnLines) {
        clearFrame = k;
        boundary = k;
        break;
      }
      const top = topCells(occ[k], stack, spawnRows);
      if (top.length < 3) leftTop = true;
      else if (leftTop && classifyTop(top)) {
        boundary = k;
        break;
      }
      boundary = k + 1;
    }

    if (clearFrame >= 0) {
      const delta = linesAt[clearFrame] - spawnLines;
      let collapsed: Uint8Array | null = null;
      let collapsedColors: Uint8Array | null = null;
      if (delta >= 1 && delta <= 4) {
        // Find the landing that would clear this many lines.
        const fit = bestLanding(piece, spawnFrame, clearFrame, delta);
        if (fit) {
          collapsed = fit.collapsed;
          collapsedColors = lockAndCollapseColored(colorStack, fit.cells, PIECE_GROUP[piece]);
        } else {
          const cl = clearLanding(piece, delta, clearFrame);
          if (cl) {
            collapsed = cl.collapsed;
            collapsedColors = seedColors(cl.collapsed, frames[cl.frame].board, colorStack);
          }
        }
      }
      if (collapsed && collapsedColors) {
        emit(piece, boardBefore, collapsedColors, spawnLines, spawnFrame, clearFrame);
        stack = collapsed;
        colorStack = collapsedColors;
        // At high speed the next piece appears on the same frame, so don't skip it.
        i = clearFrame;
        continue;
      }
      pendingGap = analysisCopy.gapDesyncDuringClear;
      const resync = findSettled(occ, clearFrame + 1, N);
      if (resync < 0) break;
      stack = Uint8Array.from(occ[resync]);
      colorStack = seedColors(stack, frames[resync].board, colorStack);
      i = resync + 1;
      continue;
    }

    const fit = bestLanding(piece, spawnFrame, boundary, -1);
    if (!fit) {
      // We never saw it land. Mark a gap and go on to the next one instead of guessing.
      pendingGap = analysisCopy.gapDesyncPlacement;
      i = boundary > spawnFrame ? boundary : spawnFrame + 1;
      continue;
    }
    const afterColors = lockAndCollapseColored(colorStack, fit.cells, PIECE_GROUP[piece]);
    emit(piece, boardBefore, afterColors, spawnLines, spawnFrame, boundary - 1);
    stack = fit.collapsed;
    colorStack = afterColors;
    i = boundary;
  }

  // The board tells us what really came next.
  for (let k = 0; k < out.length - 1; k++) {
    out[k].nextPiece = out[k + 1].piece;
  }
  const last = out[out.length - 1];
  if (last) {
    for (let k = N - 1; k >= 0; k--) {
      if (frames[k].next) {
        last.nextPiece = frames[k].next;
        break;
      }
    }
  }
  return out;
}

/** Cells that are there most of the time. */
function stableBase(occ: Uint8Array[], from: number, to: number): Uint8Array {
  const count = new Uint16Array(200);
  const n = to - from;
  for (let k = from; k < to; k++) for (let i = 0; i < 200; i++) if (occ[k][i]) count[i]++;
  const base = new Uint8Array(200);
  for (let i = 0; i < 200; i++) if (count[i] * 3 >= n * 2) base[i] = 1;
  return base;
}

/** The next frame at/after `from` that holds a valid, non-clearing settled board. */
function findSettled(occ: Uint8Array[], from: number, N: number): number {
  for (let k = from; k < N; k++) {
    if (fullRowCount(toGrid(occ[k])) === 0) return k;
  }
  return -1;
}
