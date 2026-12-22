/**
 * Broadcast-stats semantics: the tetris rate from lines deltas, the I-piece drought from spawn
 * counting, the capture-stream and fresh-game behaviors, all asserted through the public tracker
 * interface.
 */

import { fromPartial } from '@total-typescript/shoehorn';
import { describe, expect, it } from 'vitest';

import type { Piece } from '@trainer/core';
import type { NesGameSnapshot } from '@trainer/game';

import { createBroadcastStats, tetrisEquivalent } from './broadcast-stats.js';

describe('tetrisEquivalent', () => {
  it('reads the score diff as tetrises at that board level, signed, two decimals', () => {
    // At level 18 one tetris is 1200 * 19 = 22,800.
    expect(tetrisEquivalent(23180, 18)).toBe('+1.02 Tetris');
    expect(tetrisEquivalent(22800, 18)).toBe('+1.00 Tetris');
    expect(tetrisEquivalent(-22800, 18)).toBe('-1.00 Tetris');
    // Level 0 floor keeps the divisor at 1200.
    expect(tetrisEquivalent(600, 0)).toBe('+0.50 Tetris');
  });
});

/** A minimal snapshot carrying only the fields the tracker reads. */
function snap(lines: number, spawnCount: number, piece: Piece | null): NesGameSnapshot {
  return fromPartial<NesGameSnapshot>({
    lines,
    spawnCount,
    piece: piece ? { piece } : null,
    sprite: piece ? { piece } : null,
  });
}

describe('broadcast stats', () => {
  it('reports no tetris rate until a clear is seen, then the tetris fraction', () => {
    const t = createBroadcastStats();
    t.observe(snap(0, 1, 'T'));
    expect(t.read().trt).toBeNull();
    t.observe(snap(4, 2, 'L'));
    expect(t.read().trt).toBe(1);
    t.observe(snap(6, 3, 'S'));
    expect(t.read().trt).toBeCloseTo(4 / 6);
  });

  it('only counts a delta of exactly 4 as tetris lines', () => {
    const t = createBroadcastStats();
    t.observe(snap(0, 1, 'T'));
    t.observe(snap(3, 2, 'T'));
    t.observe(snap(4, 3, 'T'));
    expect(t.read().trt).toBe(0);
  });

  it('baselines on the first observed snapshot, so observation started mid-stream counts nothing before it', () => {
    const t = createBroadcastStats();
    t.observe(snap(40, 90, 'J'));
    expect(t.read().trt).toBeNull();
    t.observe(snap(44, 91, 'J'));
    expect(t.read().trt).toBe(1);
  });

  it('calls a drought only at 13 pieces since the last I, and an I ends it', () => {
    const t = createBroadcastStats();
    t.observe(snap(0, 1, 'I'));
    for (let n = 2; n <= 13; n++) t.observe(snap(0, n, 'T'));
    expect(t.read().drought).toBeNull(); // 12 pieces since the I
    t.observe(snap(0, 14, 'T'));
    expect(t.read().drought).toBe(13);
    t.observe(snap(0, 15, 'S'));
    expect(t.read().drought).toBe(14);
    t.observe(snap(0, 16, 'I'));
    expect(t.read().drought).toBeNull();
  });

  it('defers a spawn whose piece is momentarily hidden to the next visible frame', () => {
    const t = createBroadcastStats();
    t.observe(snap(0, 1, 'T'));
    for (let n = 2; n <= 13; n++) t.observe(snap(0, n, 'T'));
    t.observe(snap(0, 14, null));
    expect(t.read().drought).toBeNull();
    t.observe(snap(0, 14, 'Z'));
    expect(t.read().drought).toBe(13);
  });

  it('never calls a drought on a capture stream (spawnCount frozen at 0)', () => {
    const t = createBroadcastStats();
    t.observe(snap(0, 0, null));
    for (let lines = 4; lines <= 80; lines += 4) t.observe(snap(lines, 0, null));
    expect(t.read().drought).toBeNull();
    expect(t.read().trt).toBe(1);
  });

  it('starts over when a fresh game begins (lines and spawn count drop)', () => {
    const t = createBroadcastStats();
    t.observe(snap(0, 1, 'T'));
    t.observe(snap(4, 20, 'T'));
    expect(t.read().trt).toBe(1);
    t.observe(snap(0, 1, 'T'));
    expect(t.read().trt).toBeNull();
    expect(t.read().drought).toBeNull();
    t.observe(snap(2, 2, 'T'));
    expect(t.read().trt).toBe(0);
  });
});
