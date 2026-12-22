/**
 * Checks the offline placement extractor: given a whole captured game's saved replay stream, it
 * recovers the same per-piece placements the engine's own extractPlacements derives from the input
 * log.
 */

import { describe, expect, it } from 'vitest';

import { BUTTON, createNesGame, type NesGameSnapshot } from '@trainer/game';

import { extractPlacements } from '../analysis/index.js';
import { PIECE_GROUP } from '../board/index.js';
import { extractPlacementsOffline } from './offline-extract.js';
import { createReplayRecorder } from './replay-recorder.js';
import type { ReplayFrame, ReplayStream } from './replay-stream.js';

function readingFrom(s: NesGameSnapshot) {
  const cells = new Uint8Array(200);
  for (let i = 0; i < 200; i++) cells[i] = s.displayBoard[i] ? 1 : 0;
  if (s.sprite) {
    for (const [row, col] of s.sprite.cells) if (row >= 0) cells[row * 10 + col] = 1;
  }
  // The counter goes up as soon as the rows start to disappear.
  const lines = s.lines + (s.clearing ? s.clearing.rows.length : 0);
  return { readable: true, board: cells, next: s.nextPiece, score: s.score, lines, level: s.level };
}

function coloredReadingFrom(s: NesGameSnapshot) {
  const cells = new Uint8Array(200);
  for (let i = 0; i < 200; i++) cells[i] = s.displayBoard[i] ? s.board[i] || 1 : 0;
  if (s.sprite) {
    const group = PIECE_GROUP[s.sprite.piece];
    for (const [row, col] of s.sprite.cells) if (row >= 0) cells[row * 10 + col] = group;
  }
  const lines = s.lines + (s.clearing ? s.clearing.rows.length : 0);
  return { readable: true, board: cells, next: s.nextPiece, score: s.score, lines, level: s.level };
}

const occupancy = (b: ArrayLike<number>) => Array.from({ length: 200 }, (_, i) => (b[i] ? 1 : 0));

/** A crude greedy pilot: walk each piece to the lowest column and soft-drop. */
function pilot(s: NesGameSnapshot, frame: number): number {
  if (!s.sprite) return 0;
  const heights = Array.from({ length: 10 }, (_, c) => {
    for (let r = 0; r < 20; r++) if (s.board[r * 10 + c]) return 20 - r;
    return 0;
  });
  let target = 0;
  for (let c = 1; c < 10; c++) if (heights[c] < heights[target]) target = c;
  const cols = s.sprite.cells.map(([, col]) => col);
  const center = Math.round(cols.reduce((a, b) => a + b, 0) / cols.length);
  if (center < target) return frame % 2 ? BUTTON.RIGHT : 0;
  if (center > target) return frame % 2 ? BUTTON.LEFT : 0;
  return BUTTON.DOWN;
}

function streamFromGame(
  seed: string,
  startLevel: number,
  script: (frame: number, s: NesGameSnapshot) => number,
  doubleFrames = false,
  read: (s: NesGameSnapshot) => ReturnType<typeof readingFrom> = readingFrom,
) {
  const options = { seed, startLevel };
  const game = createNesGame(options);
  const rec = createReplayRecorder({ startLevel });
  const inputs: number[] = [];
  let t = 0;
  const feed = () => {
    rec.observe(read(game.state()), t++);
    if (doubleFrames) rec.observe(read(game.state()), t++);
  };
  feed();
  for (let frame = 0; frame < 60 * 60 * 5 && !game.state().gameOver; frame++) {
    const buttons = script(frame, game.state());
    inputs.push(buttons);
    game.advanceFrame(buttons);
    feed();
  }
  for (let i = 0; i < 30; i++) feed();
  return { truth: extractPlacements(options, inputs), stream: rec.stream() };
}

function expectMatchesTruth(
  truth: ReturnType<typeof extractPlacements>,
  got: ReturnType<typeof extractPlacementsOffline>,
) {
  // Every emitted placement must match the engine exactly.
  expect(got.length).toBeGreaterThanOrEqual(truth.length - 3);
  for (let i = 0; i < got.length; i++) {
    const t = truth[i];
    const g = got[i];
    expect(g.piece, `piece ${i + 1}`).toBe(t.piece);
    // Every placement's next is the piece that actually spawned after it, read from the board.
    if (i < got.length - 1) expect(g.nextPiece, `next at ${i + 1}`).toBe(t.nextPiece);
    expect(g.lines, `lines at ${i + 1}`).toBe(t.lines);
    expect(g.level, `level at ${i + 1}`).toBe(t.level);
    expect(occupancy(g.boardBefore), `boardBefore ${i + 1}`).toEqual(occupancy(t.boardBefore));
    expect(occupancy(g.boardAfter), `boardAfter ${i + 1}`).toEqual(occupancy(t.boardAfter));
  }
}

describe('extractPlacementsOffline: clone-game oracle', () => {
  it('recovers the engine-derived placements from a level-18 game, clears included', () => {
    const { truth, stream } = streamFromGame('CAFE81', 18, (f, s) => pilot(s, f));
    expect(truth.length).toBeGreaterThan(20);
    expect(truth[truth.length - 1].lines).toBeGreaterThan(0);
    expectMatchesTruth(truth, extractPlacementsOffline(stream));
  });

  it('recovers a level-19 game (faster gravity, different stillness profile)', () => {
    const { truth, stream } = streamFromGame('BEEF02', 19, (f, s) => pilot(s, f));
    expectMatchesTruth(truth, extractPlacementsOffline(stream));
  });

  it('recovers a 30fps capture (every frame read twice), tetris included', () => {
    const { truth, stream } = streamFromGame('CAFE81', 18, (f, s) => pilot(s, f), true);
    expect(truth[truth.length - 1].lines).toBeGreaterThan(0);
    expectMatchesTruth(truth, extractPlacementsOffline(stream));
  });

  it('recovers a slow level-0 game (long gravity rests, many still frames)', () => {
    const { truth, stream } = streamFromGame('D00D03', 0, (f, s) => pilot(s, f));
    expectMatchesTruth(truth, extractPlacementsOffline(stream));
  });
});

describe('extractPlacementsOffline: color is preserved through extraction', () => {
  // The occupancy tests above only compare `cell? 1: 0`.
  const full = (b: ArrayLike<number>) => Array.from({ length: 200 }, (_, i) => b[i]);

  it('reproduces the engine-truth colors instead of just occupancy (S/Z stay blue/red)', () => {
    const { truth, stream } = streamFromGame(
      'CAFE81',
      18,
      (f, s) => pilot(s, f),
      false,
      coloredReadingFrom,
    );
    expect(truth.length).toBeGreaterThan(20);
    const got = extractPlacementsOffline(stream);

    const anyColored = got.some((p) => Array.from(p.boardAfter).some((v) => v > 1));
    expect(anyColored, 'some landed cell keeps a non-white color group').toBe(true);

    for (let i = 0; i < got.length; i++) {
      expect(full(got[i].boardBefore), `boardBefore color ${i + 1}`).toEqual(
        full(truth[i].boardBefore),
      );
      expect(full(got[i].boardAfter), `boardAfter color ${i + 1}`).toEqual(
        full(truth[i].boardAfter),
      );
    }

    for (let i = 1; i < got.length; i++) {
      expect(full(got[i].boardBefore), `spine ${i}`).toEqual(full(got[i - 1].boardAfter));
    }
  });

  it('carries color through a cleared row (a level-18 game with tetrises)', () => {
    const { truth, stream } = streamFromGame(
      'CAFE81',
      18,
      (f, s) => pilot(s, f),
      false,
      coloredReadingFrom,
    );
    expect(truth[truth.length - 1].lines).toBeGreaterThan(0);
    const got = extractPlacementsOffline(stream);
    let clearsSeen = 0;
    for (let i = 1; i < got.length; i++) {
      if (got[i].lines > got[i - 1].lines) {
        clearsSeen++;
        expect(full(got[i - 1].boardAfter), `collapsed colors at clear ${i}`).toEqual(
          full(truth[i - 1].boardAfter),
        );
      }
    }
    expect(clearsSeen).toBeGreaterThan(0);
  });
});

// --- synthetic edge cases: the ambiguities the online extractor got wrong ---

/** A 200-cell occupancy board with the given cells filled. */
function boardWith(cells: number[]): Uint8Array {
  const b = new Uint8Array(200);
  for (const i of cells) b[i] = 1;
  return b;
}

function streamOf(
  startLevel: number,
  entries: Array<[number[], string | null, number]>,
): ReplayStream {
  const frames: ReplayFrame[] = entries.map(([cells, next, lines], k) => ({
    t: k * 100,
    board: boardWith(cells),
    next: next as ReplayFrame['next'],
    score: 0,
    lines,
    level: startLevel,
  }));
  return { v: 3, startLevel, frames };
}

describe('extractPlacementsOffline: synthetic edge cases', () => {
  it('resolves a pause-then-slide to its final position, ignoring the mid-slide pause', () => {
    // A stepped stack: cols 0-4 stand two high (rows 18-19), cols 5-9 are open.
    const OTOP = [4, 5, 14, 15];
    const step: number[] = [];
    for (let c = 0; c < 5; c++) {
      step.push(18 * 10 + c);
      step.push(19 * 10 + c);
    }
    const pause = [164, 165, 174, 175]; // O perched on the step at cols 4-5
    const floor = [186, 187, 196, 197]; // O dropped to the open floor at cols 6-7
    const T = [3, 4, 5, 14];
    const entries: Array<[number[], string | null, number]> = [
      [step, 'O', 0],
      [[...step, ...OTOP], 'O', 0],
      [[...step, ...pause], 'O', 0],
      [[...step, ...floor], 'O', 0],
      [[...step, ...floor, ...T], 'T', 0],
    ];
    const got = extractPlacementsOffline(streamOf(18, entries));
    const o = got.find((p) => p.piece === 'O');
    expect(o, 'an O placement was extracted').toBeTruthy();
    // Its after-board is the floor drop, never the step pause.
    expect(o!.boardAfter[196]).toBeTruthy();
    expect(o!.boardAfter[186]).toBeTruthy();
    expect(o!.boardAfter[164]).toBeFalsy();
  });

  it('recovers back-to-back repeat pieces the next box cannot show', () => {
    // Two O pieces in a row, so the next box never changes.
    const OTOP = [4, 5, 14, 15];
    const O1 = [180, 181, 190, 191]; // first O landed at cols 0-1
    const O2 = [182, 183, 192, 193]; // second O landed at cols 2-3
    const T = [3, 4, 5, 14];
    const entries: Array<[number[], string | null, number]> = [
      [[], 'O', 0],
      [OTOP, 'O', 0],
      [O1, 'O', 0],
      [[...O1, ...OTOP], 'O', 0], // second O at top (box still O)
      [[...O1, ...O2], 'O', 0], // second O landed
      [[...O1, ...O2, ...T], 'T', 0],
    ];
    const got = extractPlacementsOffline(streamOf(18, entries));
    const os = got.filter((p) => p.piece === 'O');
    expect(os.length, 'both O pieces recovered despite the next-box blind spot').toBe(2);
    expect(occupancy(os[1].boardBefore)).toEqual(occupancy(boardWith(O1)));
    expect(occupancy(os[1].boardAfter)).toEqual(occupancy(boardWith([...O1, ...O2])));
  });

  it('recovers a clear whose bare post-collapse board never settles', () => {
    const OTOP = [4, 5, 14, 15];
    const Oa = [180, 181, 190, 191];
    const Ob = [182, 183, 192, 193];
    const Oc = [184, 185, 194, 195];
    const Od = [186, 187, 196, 197];
    const Oe = [188, 189, 198, 199]; // completes rows 18-19
    const T = [3, 4, 5, 14];
    const s1 = Oa;
    const s2 = [...s1, ...Ob];
    const s3 = [...s2, ...Oc];
    const s4 = [...s3, ...Od];
    const entries: Array<[number[], string | null, number]> = [
      [[], 'O', 0],
      [OTOP, 'O', 0],
      [s1, 'O', 0],
      [[...s1, ...OTOP], 'O', 0],
      [s2, 'O', 0],
      [[...s2, ...OTOP], 'O', 0],
      [s3, 'O', 0],
      [[...s3, ...OTOP], 'O', 0],
      [s4, 'O', 0],
      [[...s4, ...OTOP], 'O', 0],
      [[...s4, ...Oe], 'O', 2], // O5 completes the double, counter already reads 2 (no bare pre-collapse frame)
      [OTOP, 'O', 2],
      [Oa, 'O', 2],
      [[...Oa, ...T], 'T', 2],
    ];
    const got = extractPlacementsOffline(streamOf(18, entries));
    expect(got.filter((p) => p.piece === 'O').length).toBe(6);
    const fifth = got[4];
    expect(fifth.lines, 'clear-causing piece recorded before the counter bump').toBe(0);
    expect(occupancy(fifth.boardAfter), 'its after-board is the computed empty collapse').toEqual(
      occupancy(new Uint8Array(200)),
    );
    const sixth = got[5];
    expect(sixth.lines).toBe(2);
    expect(occupancy(sixth.boardBefore)).toEqual(occupancy(new Uint8Array(200)));
    expect(occupancy(sixth.boardAfter)).toEqual(occupancy(boardWith(Oa)));
  });

  it('gaps a piece seen only at spawn instead of fabricating a bottom lock', () => {
    const got = extractPlacementsOffline(
      streamOf(18, [
        [[4, 5, 14, 15], 'O', 0],
        [[3, 4, 5, 14], 'T', 0], // T at the top; the O never seen at rest
      ]),
    );
    // No placement whose after-board fills the floor the stream never showed.
    for (const p of got) {
      for (let i = 180; i < 200; i++) expect(p.boardAfter[i], `fabricated cell ${i}`).toBeFalsy();
    }
  });

  it('picks the game back up after a hole it cannot reconcile', () => {
    const OTOP = [4, 5, 14, 15];
    const O1 = [180, 181, 190, 191]; // pre-hole O landed at cols 0-1
    const TTOP = [3, 4, 5, 14];
    // The post-hole stack: cols 0-4 filled rows 16-19 (no row ever completes).
    const big: number[] = [];
    for (let r = 16; r < 20; r++) for (let c = 0; c < 5; c++) big.push(r * 10 + c);
    const ITOP = [3, 4, 5, 6];
    const IMID = [23, 24, 25, 26];
    const ILAND = [195, 196, 197, 198]; // the I landed on the open floor, col 9 left open
    const TMID = [23, 24, 25, 34];
    const TLAND = [185, 186, 187, 176];
    const entries: Array<[number[], string | null, number]> = [
      [[], 'O', 0],
      [OTOP, 'O', 0],
      [O1, 'O', 0],
      [[...O1, ...TTOP], 'T', 0],
      [[...big, ...ITOP], 'I', 5],
      [[...big, ...ITOP], 'I', 5],
      [[...big, ...IMID], 'I', 5],
      [[...big, ...ILAND], 'I', 5],
      [[...big, ...ILAND, ...TTOP], 'T', 5],
      [[...big, ...ILAND, ...TMID], 'T', 5],
      [[...big, ...ILAND, ...TLAND], 'T', 5],
      [[...big, ...ILAND, ...TLAND], 'T', 5],
      [[...big, ...ILAND, ...TLAND], 'T', 5],
    ];
    const got = extractPlacementsOffline(streamOf(18, entries));
    // The pre-hole O is read, and reading resumes after the hole.
    expect(got.some((p) => p.piece === 'O' && p.lines === 0)).toBe(true);
    const after = got.filter((p) => p.lines === 5);
    expect(after.length, 'placements exist past the hole').toBeGreaterThan(0);
    expect(
      got.some((p) => p.gapBefore),
      'the hole is marked as a gap',
    ).toBe(true);
    const t = after.find((p) => p.piece === 'T');
    expect(t, 'the post-hole T lock is read').toBeTruthy();
    expect(occupancy(t!.boardAfter)).toEqual(occupancy(boardWith([...big, ...ILAND, ...TLAND])));
  });

  it('marks an honest gap where the stream genuinely lost data', () => {
    const OTOP = [4, 5, 14, 15];
    const built = [180, 181, 182, 183, 190, 191, 192, 193];
    const land = [184, 185, 194, 195];
    const T = [3, 4, 5, 14];
    const entries: Array<[number[], string | null, number]> = [
      [built, 'O', 0], // opens mid-game on an 8-cell stack
      [[...built, ...OTOP], 'O', 0],
      [[...built, ...land], 'O', 0],
      [[...built, ...land, ...T], 'T', 0],
    ];
    const got = extractPlacementsOffline(streamOf(18, entries));
    expect(got.length).toBeGreaterThan(0);
    expect(got.some((p) => p.gapBefore)).toBe(true);
  });
});
