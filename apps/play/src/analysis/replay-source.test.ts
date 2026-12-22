/**
 * Checks the ReplaySource seam: one uniform frame/time/piece mapping over either a saved console
 * ReplayStream or a browser game regenerated from its input log.
 */

import { describe, expect, it } from 'vitest';

import { createNesGame } from '@trainer/game';

import type { ReplayFrame, ReplayStream } from '../capture/index.js';
import { FRAME_MS } from '../game/draw.js';
import { type ExtractedPlacement, extractPlacements } from './extract.js';
import { cloneReplaySource, consoleReplaySource } from './replay-source.js';

/** Plays a gravity-only game to completion, returning its log. */
function gravityLog(seed: string, startLevel: number): number[] {
  const game = createNesGame({ seed, startLevel });
  const inputs: number[] = [];
  while (!game.state().gameOver && inputs.length < 200_000) {
    game.advanceFrame(0);
    inputs.push(0);
  }
  return inputs;
}

function mkFrame(t: number, fill: number, next: ReplayFrame['next'], score: number): ReplayFrame {
  const board = new Uint8Array(200);
  board[0] = fill;
  return { t, board, next, score, lines: 0, level: 18 };
}

function mkConsolePlacement(index: number, frame: number): ExtractedPlacement {
  return {
    index,
    boardBefore: new Uint8Array(200),
    piece: 'T',
    nextPiece: 'J',
    level: 18,
    lines: 0,
    score: 0,
    boardAfter: new Uint8Array(200),
    scoreAfter: 0,
    frame,
  };
}

describe('cloneReplaySource', () => {
  const inputs = gravityLog('CAFE01', 18);
  const placements = extractPlacements({ seed: 'CAFE01', startLevel: 18 }, inputs);
  const src = cloneReplaySource({ seed: 'CAFE01', startLevel: 18 }, inputs, placements);

  it('spans the input log as its frame range', () => {
    expect(src.totalFrames).toBe(inputs.length);
    expect(src.placements).toBe(placements);
  });

  it('maps time uniformly on the NES frame clock', () => {
    expect(src.timeAtFrame(0)).toBe(0);
    expect(src.timeAtFrame(10)).toBeCloseTo(10 * FRAME_MS, 6);
    expect(src.frameAtTime(0)).toBe(0);
    expect(src.frameAtTime(10 * FRAME_MS)).toBeCloseTo(10, 6);
    expect(src.frameAtTime(src.timeAtFrame(src.totalFrames))).toBeCloseTo(src.totalFrames, 6);
  });

  it('locates the piece active at a frame', () => {
    expect(src.frameForPiece(0)).toBe(placements[0].frame);
    expect(src.frameForPiece(1)).toBe(placements[1].frame);
    expect(src.pieceAtFrame(0)).toBe(0);
    expect(src.pieceAtFrame(placements[1].frame)).toBe(1);
    expect(src.pieceAtFrame(placements[1].frame - 1)).toBe(0);
  });

  it('regenerates the exact frame the engine had', () => {
    const fp0 = src.frameForPiece(0);
    const snap = src.snapshotAtFrame(fp0);
    expect(snap?.frame).toBe(fp0);
    expect(snap?.board.every((c) => c === 0)).toBe(true);
    expect(src.snapshotAtFrame(src.totalFrames)?.frame).toBe(src.totalFrames);
  });
});

describe('consoleReplaySource', () => {
  const frames: ReplayFrame[] = [
    mkFrame(100, 1, 'T', 0),
    mkFrame(200, 2, 'J', 0),
    mkFrame(450, 3, 'J', 40), // non-uniform gap (250ms) after frame 1
    mkFrame(500, 4, 'L', 40),
  ];
  const replay: ReplayStream = { v: 3, startLevel: 18, frames };
  const placements = [mkConsolePlacement(1, 0), mkConsolePlacement(2, 2)];
  const src = consoleReplaySource(replay, placements);

  it('spans the deduped frames as its frame range', () => {
    expect(src.totalFrames).toBe(frames.length - 1); // max frame index = 3
    expect(src.placements).toBe(placements);
  });

  it('normalizes time so frame 0 reads 0', () => {
    expect(src.timeAtFrame(0)).toBe(0);
    expect(src.timeAtFrame(1)).toBe(100);
    expect(src.timeAtFrame(2)).toBe(350);
    expect(src.timeAtFrame(3)).toBe(400);
  });

  it('interpolates fractional frames across non-uniform stamps', () => {
    expect(src.frameAtTime(0)).toBe(0);
    expect(src.frameAtTime(100)).toBeCloseTo(1, 6);
    expect(src.frameAtTime(350)).toBeCloseTo(2, 6);
    // Halfway through the 250ms gap between frame 1 (t-rel 100) and 2 (t-rel 350).
    expect(src.frameAtTime(225)).toBeCloseTo(1.5, 6);
    expect(src.frameAtTime(100)).toBeLessThan(src.frameAtTime(225));
    expect(src.frameAtTime(225)).toBeLessThan(src.frameAtTime(350));
  });

  it('paints the saved board at a frame', () => {
    const snap = src.snapshotAtFrame(2);
    expect(snap?.board[0]).toBe(frames[2].board[0]);
    expect(snap?.score).toBe(40);
    expect(snap?.level).toBe(18);
  });

  it('locates the piece active at a frame', () => {
    expect(src.frameForPiece(0)).toBe(0);
    expect(src.frameForPiece(1)).toBe(2);
    expect(src.pieceAtFrame(0)).toBe(0);
    expect(src.pieceAtFrame(1)).toBe(0);
    expect(src.pieceAtFrame(2)).toBe(1);
    expect(src.pieceAtFrame(3)).toBe(1);
  });
});
