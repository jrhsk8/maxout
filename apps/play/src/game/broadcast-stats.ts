/** Tetris rate and drought for a live board. */

import type { NesGameSnapshot } from '@trainer/game';

import { soloCopy } from '../copy/solo.js';

/** Players call it a drought at 13 pieces without a longbar. */
const DROUGHT_MIN = 13;

/** The display values of one board's broadcast rail. */
export interface BroadcastStatsView {
  /** The part of your lines that came from tetrises. Null until you clear something. */
  trt: number | null;
  /** Null when there's no drought. */
  drought: number | null;
}

/** The score difference read as tetrises, at that board's current level. */
export function tetrisEquivalent(diff: number, level: number): string {
  const perTetris = 1200 * (Math.max(0, level) + 1);
  const value = diff / perTetris;
  const sign = value >= 0 ? '+' : '-';
  return `${sign}${Math.abs(value).toFixed(2)} ${soloCopy.tetrisUnit}`;
}

/** One board's stats tracker: observe every frame, read the display values. */
export interface BroadcastStatsTracker {
  /** Feed the board's latest snapshot (a null frame is ignored). */
  observe(snapshot: NesGameSnapshot | null): void;
  read(): BroadcastStatsView;
}

export function createBroadcastStats(): BroadcastStatsTracker {
  let lastLines: number | null = null;
  let lastSpawn: number | null = null;
  let totalLines = 0;
  let tetrisLines = 0;
  let sinceI = 0;
  // The piece can be missing for a frame while it locks, so count it once it shows up.
  let pendingSpawns = 0;

  const reset = () => {
    lastLines = null;
    lastSpawn = null;
    totalLines = 0;
    tetrisLines = 0;
    sinceI = 0;
    pendingSpawns = 0;
  };

  return {
    observe(snapshot) {
      if (!snapshot) return;
      if (
        lastLines !== null &&
        (snapshot.lines < lastLines || (lastSpawn !== null && snapshot.spawnCount < lastSpawn))
      ) {
        reset();
      }
      if (lastLines === null || lastSpawn === null) {
        // Start counting from here, in case we came in partway through.
        lastLines = snapshot.lines;
        lastSpawn = snapshot.spawnCount;
        return;
      }
      const clearedNow = snapshot.lines - lastLines;
      if (clearedNow > 0) {
        totalLines += clearedNow;
        if (clearedNow === 4) tetrisLines += 4;
      }
      lastLines = snapshot.lines;
      pendingSpawns += snapshot.spawnCount - lastSpawn;
      lastSpawn = snapshot.spawnCount;
      if (pendingSpawns > 0) {
        const piece = snapshot.piece?.piece ?? snapshot.sprite?.piece ?? null;
        if (piece) {
          sinceI = piece === 'I' ? 0 : sinceI + pendingSpawns;
          pendingSpawns = 0;
        }
      }
    },
    read() {
      return {
        trt: totalLines > 0 ? tetrisLines / totalLines : null,
        drought: sinceI >= DROUGHT_MIN ? sinceI : null,
      };
    },
  };
}
