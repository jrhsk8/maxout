/**
 * Checks the practice-this-seed gate: an exact seed sweep runs only over a long-enough run of clean
 * placements anchored at the true first piece.
 */

import { describe, expect, it } from 'vitest';

import type { Piece } from '@trainer/core';

import type { ExtractedPlacement } from './extract.js';
import { MIN_SEED_PIECES, observedPiecesForSeed } from './practice-seed.js';

const SEQ: Piece[] = [
  'T',
  'J',
  'Z',
  'O',
  'S',
  'L',
  'I',
  'T',
  'J',
  'Z',
  'O',
  'S',
  'L',
  'I',
  'T',
  'J',
  'Z',
  'O',
];

function placements(count: number, gapAt?: number): ExtractedPlacement[] {
  return Array.from({ length: count }, (_, i) => ({
    index: i + 1,
    boardBefore: new Uint8Array(200),
    piece: SEQ[i % SEQ.length],
    nextPiece: SEQ[(i + 1) % SEQ.length],
    level: 18,
    lines: 0,
    score: 0,
    boardAfter: new Uint8Array(200),
    scoreAfter: 0,
    frame: i,
    ...(gapAt === i ? { gapBefore: 'feed dropout' } : {}),
  }));
}

describe('observedPiecesForSeed', () => {
  it('returns the clean anchored run when it is long enough', () => {
    const observed = observedPiecesForSeed(placements(MIN_SEED_PIECES));
    expect(observed).toEqual(SEQ.slice(0, MIN_SEED_PIECES));
  });

  it('blocks when the first piece is not anchored (a gap before it)', () => {
    expect(observedPiecesForSeed(placements(20, 0))).toBeNull();
  });

  it('truncates the run at a mid-capture gap, then fails the length gate', () => {
    // 20 placements but a gap at index 5 leaves only 5 clean anchored pieces.
    expect(observedPiecesForSeed(placements(20, 5))).toBeNull();
  });

  it('blocks a run of fewer than the minimum clean pieces', () => {
    expect(observedPiecesForSeed(placements(MIN_SEED_PIECES - 1))).toBeNull();
  });

  it('returns null for an empty recording', () => {
    expect(observedPiecesForSeed([])).toBeNull();
  });
});
