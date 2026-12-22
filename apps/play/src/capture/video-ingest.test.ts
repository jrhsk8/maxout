/** Checks the video ingest end to end on synthetic screens. */

import { describe, expect, it } from 'vitest';

import { type Render, renderGymScreen } from './gym-screen.fixture.js';
import { createVideoIngest } from './video-ingest.js';

const STEP = 1000 / 60;

function stackedBoard(n: number): Uint8Array {
  const board = new Uint8Array(200);
  for (let i = 0; i < n; i++) {
    const row = 19 - Math.floor(i / 10);
    board[row * 10 + (i % 10)] = 1;
  }
  return board;
}

function spawnBoard(): Uint8Array {
  const board = new Uint8Array(200);
  board[4] = board[5] = board[6] = board[15] = 1;
  return board;
}

function screenFrame(over: Render) {
  return renderGymScreen({ next: 'T', score: '000000', lines: '000', level: '18', ...over }).frame;
}

describe('video ingest', () => {
  it('calibrates itself, splits games, and carries the execution track', () => {
    const ingest = createVideoIngest();
    let t = 0;
    const feed = (over: Render) => {
      ingest.frame(screenFrame(over), t);
      t += STEP;
    };

    expect(ingest.progress()).toEqual({ calibrated: false, gamesFound: 0 });

    feed({ board: spawnBoard(), gym: { hzInt: '12', hzFrac: '50' } });
    expect(ingest.progress().calibrated).toBe(true);
    for (let i = 0; i < 110; i++) {
      feed({
        board: stackedBoard(5 + i),
        gym: {
          hzInt: '12',
          hzFrac: '50',
          held: { left: i >= 10 && i < 20, right: i >= 30 && i < 40 },
        },
      });
    }
    expect(ingest.progress().gamesFound).toBe(1);

    // Game 2: a fresh board with zeroed lines closes game 1 and starts anew.
    feed({ board: spawnBoard(), gym: { hzInt: '13', hzFrac: '10' } });
    for (let i = 0; i < 5; i++) {
      feed({ board: stackedBoard(5 + i), gym: { hzInt: '13', hzFrac: '10' } });
    }

    const games = ingest.finish();
    expect(games).toHaveLength(2);

    const [first, second] = games;
    expect(first.startLevel).toBe(18);
    expect(first.stream.startLevel).toBe(18);
    expect(first.stream.frames.length).toBeGreaterThan(100);
    expect(first.firstT).toBe(0);
    expect(second.firstT).toBeGreaterThan(first.lastT);

    expect(first.stream.exec).toBeDefined();
    expect(first.stream.hzReadRate).toBeGreaterThan(0.9);
    const exec = first.stream.exec!;
    expect(exec.length).toBeLessThan(20);
    const leftHeld = exec.filter((s) => s.left);
    expect(leftHeld.length).toBeGreaterThan(0);
    expect(exec.some((s) => s.right)).toBe(true);
    expect(exec.some((s) => s.hz === 12.5)).toBe(true);
  });

  it('omits the execution track on a vanilla recording (no displays to read)', () => {
    const ingest = createVideoIngest();
    let t = 0;
    ingest.frame(screenFrame({ board: spawnBoard() }), t);
    for (let i = 0; i < 30; i++) {
      t += STEP;
      ingest.frame(screenFrame({ board: stackedBoard(5 + i) }), t);
    }
    const games = ingest.finish();
    expect(games).toHaveLength(1);
    expect(games[0].stream.exec).toBeUndefined();
    expect(games[0].stream.hzReadRate).toBeUndefined();
  });

  // This one is slow, so it gets more time.
  it('reports no games when the video never calibrates (not a capture)', () => {
    const ingest = createVideoIngest();
    const dark = renderGymScreen({
      board: new Uint8Array(200),
      next: null,
      score: null,
      lines: null,
      level: null,
    });
    for (let i = 0; i < 10; i++) ingest.frame(dark.frame, i * 300);
    expect(ingest.progress()).toEqual({ calibrated: false, gamesFound: 0 });
    expect(ingest.finish()).toHaveLength(0);
  }, 20_000);
});
