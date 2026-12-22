/** Checks whether gravity really doubled at level 39 in a console game. */

import { nesLevelForLines } from '@trainer/game';

import type { ReplayStream } from './replay-stream.js';

export const SUPER_KILLSCREEN_LEVEL = 39;

/** What the fall-rate measurement concluded about gravity at level 39+. */
export type GravityVerdict = 'doubled' | 'undoubled' | 'insufficient';

// A gap this long means we missed some frames.
const MAX_STEP_MS = 250;
// A clear moves everything down slowly, which would make fast gravity look normal.
const CLEAR_EXCLUSION_MS = 400;
// Less than about two pieces falling isn't enough to tell.
const MIN_DESCENT_ROWS = 10;
// Normal is 60 rows a second and doubled is 120. Leans high, so a normal speed game never passes.
const DOUBLED_RATE_FLOOR = 90;

function topmostOccupiedRow(board: Uint8Array): number | null {
  for (let i = 0; i < 200; i++) if (board[i]) return Math.floor(i / 10);
  return null;
}

/** Measures the free-fall rate at level 39+ and names the gravity. */
export function detectDoubledGravity(stream: ReplayStream, startLevel: number): GravityVerdict {
  const clearTimes: number[] = [];
  {
    let lastLines: number | null = null;
    for (const frame of stream.frames) {
      if (frame.lines !== null && frame.lines !== lastLines) {
        if (lastLines !== null) clearTimes.push(frame.t);
        lastLines = frame.lines;
      }
    }
  }
  const nearClear = (t: number) => clearTimes.some((ct) => Math.abs(t - ct) <= CLEAR_EXCLUSION_MS);

  let lines = 0;
  let prev: { t: number; row: number } | null = null;
  let totalRows = 0;
  let totalMs = 0;
  for (const frame of stream.frames) {
    if (frame.lines !== null) lines = Math.max(lines, frame.lines);
    if (nesLevelForLines(startLevel, lines) < SUPER_KILLSCREEN_LEVEL) {
      prev = null;
      continue;
    }
    const row = topmostOccupiedRow(Uint8Array.from(frame.board));
    if (row === null) {
      prev = null;
      continue;
    }
    if (
      prev !== null &&
      row > prev.row &&
      frame.t > prev.t &&
      frame.t - prev.t <= MAX_STEP_MS &&
      !nearClear(frame.t) &&
      !nearClear(prev.t)
    ) {
      totalRows += row - prev.row;
      totalMs += frame.t - prev.t;
    }
    prev = { t: frame.t, row };
  }

  if (totalRows < MIN_DESCENT_ROWS || totalMs <= 0) return 'insufficient';
  const rowsPerSecond = totalRows / (totalMs / 1000);
  return rowsPerSecond >= DOUBLED_RATE_FLOOR ? 'doubled' : 'undoubled';
}
