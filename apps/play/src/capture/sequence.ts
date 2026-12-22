/** Checks the pieces on a console against the seed the player was told to enter. */

import type { Piece } from '@trainer/core';
import { gymPieceSequence } from '@trainer/game';

import { createStabilityCounter } from './debounce.js';

/** Consecutive identical frames before a next-piece read is trusted. */
export const STABLE_FRAMES = 3;

/** Pieces that must match before the sequence counts as verified. */
export const VERIFY_PIECES = 4;

/** Longer than any real game. */
const MAX_PIECES = 1000;

export interface SequenceStatus {
  /** Trusted next-piece observations so far. */
  observed: number;
  /** How many matched the seed's expected stream. */
  matched: number;
  /** True once `VERIFY_PIECES` in a row matched from the start. */
  verified: boolean;
  mismatch: boolean;
}

/** Consumes per-frame next-piece reads and reports how well they match the seed. */
export interface SequenceTracker {
  /** Feed one frame's next-piece read (null = unreadable frame, ignored). */
  observe(piece: Piece | null): SequenceStatus;
  status(): SequenceStatus;
}

/** Track a capture's next-piece stream against `seed`. */
export function createSequenceTracker(seed: string): SequenceTracker {
  const expected = gymPieceSequence(seed, MAX_PIECES).slice(1);
  const runs: Piece[] = [];
  for (const piece of expected) if (piece !== runs[runs.length - 1]) runs.push(piece);
  const counter = createStabilityCounter<Piece>(STABLE_FRAMES);
  let observed = 0;
  let matched = 0;
  let mismatch = false;

  const status = (): SequenceStatus => ({
    observed,
    matched,
    verified: !mismatch && matched >= VERIFY_PIECES,
    mismatch,
  });

  return {
    observe(piece) {
      if (piece === null) return status();
      const { stable, justStabilized } = counter.observe(piece);
      if (justStabilized) {
        if (observed < runs.length) {
          if (runs[observed] === stable) matched++;
          else mismatch = true;
        }
        observed++;
      }
      return status();
    },
    status,
  };
}
