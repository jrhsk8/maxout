/**
 * Checks the shared buffered-playback semantics all three surfaces ride on, once instead of as
 * three independently-tuned loops.
 */

import { describe, expect, it } from 'vitest';

import { createInputPlayback, LIVE_OPPONENT_POLICY, SPECTATE_POLICY } from './playback.js';

/** A minimal frame-counting stand-in for NesGame (playback only calls advanceFrame). */
function countingGame() {
  const frames: number[] = [];
  return {
    frames,
    game: { advanceFrame: (b: number) => void frames.push(b) } as never,
  };
}

describe('createInputPlayback', () => {
  it('appends only contiguous chunks (a gap waits for the next sync)', () => {
    const p = createInputPlayback(LIVE_OPPONENT_POLICY);
    expect(p.appendChunk(0, [1, 2, 3])).toBe(true);
    expect(p.appendChunk(5, [9, 9])).toBe(false);
    expect(p.length).toBe(3);
    expect(p.appendChunk(3, [4])).toBe(true);
    expect(p.length).toBe(4);
  });

  it('adoptIfLonger repairs a gap without rewinding; adopt is unconditional', () => {
    const p = createInputPlayback(LIVE_OPPONENT_POLICY);
    p.appendChunk(0, [1, 2, 3]);
    p.adoptIfLonger([1, 2]);
    expect(p.length).toBe(3);
    p.adoptIfLonger([1, 2, 3, 4, 5]);
    expect(p.length).toBe(5);
    p.adopt([1, 2]);
    expect(p.length).toBe(2);
  });

  it('ticks 1 frame at parity and catchupSteps past the backlog threshold', () => {
    const p = createInputPlayback({ catchupBacklog: 3, catchupSteps: 4 });
    const { game, frames } = countingGame();
    p.appendChunk(0, [1, 2]);
    p.tick(game);
    expect(frames).toEqual([1]);
    p.appendChunk(2, [3, 4, 5, 6, 7, 8]);
    p.tick(game); // backlog 7 > 3 → burst of 4
    expect(frames).toEqual([1, 2, 3, 4, 5]);
    expect(p.applied).toBe(5);
  });

  it('never runs past the buffer, and caughtUp reports parity', () => {
    const p = createInputPlayback(SPECTATE_POLICY);
    const { game, frames } = countingGame();
    p.appendChunk(0, [7]);
    p.tick(game);
    p.tick(game);
    expect(frames).toEqual([7]);
    expect(p.caughtUp()).toBe(true);
  });

  it('advanceTo seeks monotonically to an absolute frame (the replay theater)', () => {
    const p = createInputPlayback(SPECTATE_POLICY);
    const { game, frames } = countingGame();
    p.adopt([1, 2, 3, 4]);
    p.advanceTo(game, 2);
    expect(frames).toEqual([1, 2]);
    p.advanceTo(game, 99);
    expect(frames).toEqual([1, 2, 3, 4]);
    expect(p.caughtUp()).toBe(true);
  });

  it('fires onFrame once per applied frame, inside a catch-up burst too', () => {
    // Catching up plays several frames at once, and each one has to be counted.
    const p = createInputPlayback({ catchupBacklog: 3, catchupSteps: 4 });
    const { game, frames } = countingGame();
    const observed: number[] = [];
    p.adopt([1, 2, 3, 4, 5, 6, 7]);
    // Backlog 7 > 3 → a burst of 4, and onFrame fires for every one in order.
    p.tick(game, () => observed.push(frames.length));
    expect(observed).toEqual([1, 2, 3, 4]);
    observed.length = 0;
    // Backlog is now 3, at parity: a single frame, one onFrame call.
    p.tick(game, () => observed.push(frames.length));
    expect(observed).toEqual([5]);
    expect(p.applied).toBe(5);
  });

  it('advanceTo fires onFrame per seeked frame', () => {
    const p = createInputPlayback(SPECTATE_POLICY);
    const { game } = countingGame();
    let calls = 0;
    p.adopt([1, 2, 3, 4]);
    p.advanceTo(game, 3, () => calls++);
    expect(calls).toBe(3);
  });
});
