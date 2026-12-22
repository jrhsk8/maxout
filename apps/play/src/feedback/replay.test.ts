/** Checks the replay keyframe geometry: spawn/slide/rest transforms and tuck routing. */

import { describe, expect, it } from 'vitest';

import {
  applyPlacement,
  applyRestingPlacement,
  boardKey,
  COLS,
  decodeBoard,
  emptyBoard,
  emptyColorGrid,
  type Grid,
  type Line,
  resolveLineByOutcome,
  restingCells,
  ROWS,
} from '@trainer/core';

import { buildReplay } from './replay.js';

/** The last `translate(x%, y%)` of the overlay frames that animate `piece`. */
function lastTransform(frames: ReturnType<typeof buildReplay>, piece: string): string {
  const overlays = frames.filter((f) => f.overlay?.piece === piece);
  return overlays[overlays.length - 1].overlay!.transform;
}

function settled(
  board0: Grid,
  p1: 'T' | 'O' | 'I' | 'Z' | 'L' | 'J' | 'S',
  p2: typeof p1,
  line: Line,
  base = emptyColorGrid(),
) {
  const frames = buildReplay(board0, p1, p2, line, base);
  return frames[frames.length - 1];
}

describe('buildReplay lookahead stamping', () => {
  const line: Line = [
    { rotation: 0, col: 0 },
    { rotation: 0, col: 5 },
  ];

  it('stamps piece 2 on every first-ply frame and nothing from its entry on', () => {
    const frames = buildReplay(emptyBoard(), 'T', 'L', line);
    const firstP2 = frames.findIndex((f) => f.overlay?.piece === 'L');
    expect(firstP2).toBeGreaterThan(0);
    for (let i = 0; i < firstP2; i++) expect(frames[i].lookahead).toBe('L');
    for (let i = firstP2; i < frames.length; i++) expect(frames[i].lookahead).toBeUndefined();
    expect(frames[frames.length - 1].lookahead).toBeUndefined();
  });
});

describe('buildReplay color tracking', () => {
  // Two independent columns so each piece rests on the original empty board.
  const line: Line = [
    { rotation: 0, col: 0 },
    { rotation: 0, col: 5 },
  ];

  it('paints each dropped piece with its own NES color group in the settled frame', () => {
    const board0 = emptyBoard();
    const frame = settled(board0, 'Z', 'J', line); // Z → group 2, J → group 3
    expect(frame.colorGrid).toBeDefined();

    const zCells = restingCells(board0, 'Z', line[0])!;
    for (const [r, c] of zCells) expect(frame.colorGrid![r][c]).toBe(2);

    const jCells = restingCells(board0, 'J', line[1])!;
    for (const [r, c] of jCells) expect(frame.colorGrid![r][c]).toBe(3);
  });

  it('preserves the pre-existing stack colors (never reverts to white/0)', () => {
    const board0 = emptyBoard();
    board0[ROWS - 1][5] = 1;
    const base = emptyColorGrid();
    base[ROWS - 1][5] = 2; // colored group 2

    const frame = settled(board0, 'I', 'O', line, base);
    expect(frame.colorGrid![ROWS - 1][5]).toBe(2);
  });

  it('tracks colors through a line-clear collapse (color grid matches the binary grid)', () => {
    const board0 = emptyBoard();
    for (let c = 0; c < 8; c++) {
      board0[ROWS - 1][c] = 1;
      board0[ROWS - 2][c] = 1;
    }
    const clearLine: Line = [
      { rotation: 0, col: 8 }, // O completes the bottom two rows at cols 8-9
      { rotation: 0, col: 0 },
    ];
    const frame = settled(board0, 'O', 'O', clearLine);

    // Every filled binary cell has a non-zero color; every empty cell is 0.
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (frame.grid[r][c]) expect(frame.colorGrid![r][c]).toBeGreaterThan(0);
        else expect(frame.colorGrid![r][c]).toBe(0);
      }
    }
  });

  it('omits color grids when no base is supplied (white-fallback compatibility)', () => {
    const frame = buildReplay(emptyBoard(), 'T', 'L', line).slice(-1)[0];
    expect(frame.colorGrid).toBeUndefined();
  });
});

describe('buildReplay tuck animation', () => {
  /** A "translate(x%, y%)" string back into an integer (drow, dcol) board shift. */
  function displace(
    cells: ReadonlyArray<readonly [number, number]>,
    transform: string,
  ): Array<[number, number]> {
    const m = /translate\(([-0-9.]+)%,\s*([-0-9.]+)%\)/.exec(transform)!;
    const dcol = Math.round((Number(m[1]) * COLS) / 100);
    const drow = Math.round((Number(m[2]) * ROWS) / 100);
    return cells.map(([r, c]) => [r + drow, c + dcol] as [number, number]);
  }

  it('routes a tuck around the overhang: no overlay frame clips the stack', () => {
    // A ledge across cols 4..7 at row 10.
    const board = emptyBoard();
    for (let c = 4; c <= 7; c++) board[10][c] = 1;
    const line: Line = [
      { rotation: 0, col: 0 },
      { rotation: 1, col: 4, row: 16 },
    ];

    const frames = buildReplay(board, 'O', 'I', line);

    const overlays = frames.filter((f) => f.overlay && f.overlay.piece === 'I');
    const offsets = overlays.map((f) => {
      const m = /translate\(([-0-9.]+)%,/.exec(f.overlay!.transform)!;
      return Math.round((Number(m[1]) * COLS) / 100);
    });
    expect(offsets.some((dx) => dx !== 0)).toBe(true);

    // No animation frame's overlay cells ever overlap a filled stack cell.
    for (const f of frames) {
      if (!f.overlay) continue;
      for (const [r, c] of displace(f.overlay.cells, f.overlay.transform)) {
        if (r >= 0 && r < ROWS && c >= 0 && c < COLS) {
          expect(f.grid[r][c]).toBe(0);
        }
      }
    }

    const settledFrame = frames[frames.length - 1];
    for (const r of [16, 17, 18, 19]) expect(settledFrame.grid[r][4]).toBe(1);
  });

  function finalOverlayCells(frames: ReturnType<typeof buildReplay>, piece: string): Set<string> {
    const overlays = frames.filter((f) => f.overlay?.piece === piece);
    const last = overlays[overlays.length - 1];
    return new Set(last.overlay!.cells.map(([r, c]) => `${r}-${c}`));
  }
  const keysOf = (cells: ReadonlyArray<readonly [number, number]>) =>
    new Set(cells.map(([r, c]) => `${r}-${c}`));

  it('animates a stored row-less tuck to the resting spot the puzzle says, not a hard drop', () => {
    // Stored answers don't have rows, which is how puzzle 1534's tuck got lost.
    const board = emptyBoard();
    for (let c = 4; c <= 7; c++) board[10][c] = 1;

    const truth: readonly [
      { rotation: number; col: number; row: number },
      { rotation: number; col: number; row: number },
    ] = [
      { rotation: 0, col: 0, row: 18 },
      { rotation: 1, col: 4, row: 16 },
    ];
    const board1 = applyRestingPlacement(board, 'O', truth[0]);
    const truthKey = boardKey(applyRestingPlacement(board1, 'I', truth[1]));
    const tuckCells = restingCells(board1, 'I', truth[1])!;

    const storedRowless: Line = [
      { rotation: 0, col: 0 },
      { rotation: 1, col: 4 },
    ];

    const naive = buildReplay(board, 'O', 'I', storedRowless);
    expect(finalOverlayCells(naive, 'I')).not.toEqual(keysOf(tuckCells));

    const recovered = resolveLineByOutcome(board, 'O', 'I', storedRowless, truthKey);
    const frames = buildReplay(board, 'O', 'I', recovered);

    // The animation's final resting cells equal exactly what the puzzle says...
    expect(finalOverlayCells(frames, 'I')).toEqual(keysOf(tuckCells));
    expect(boardKey(frames[frames.length - 1].grid)).toBe(truthKey);
  });

  it('puzzle 1534: recovers the tuck and the animation ends in place, not to the side', () => {
    const BOARD =
      '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000011000000001100011110111101111111110111111111011111111101111111110';
    const KEY =
      '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001100000001110011000111001100011110111101111111110111111111011111111101111111110';
    const board = decodeBoard(BOARD);
    const rowless: Line = [
      { rotation: 1, col: 0 },
      { rotation: 3, col: 1 },
    ];

    const recovered = resolveLineByOutcome(board, 'Z', 'J', rowless, KEY);
    // Rows were recovered (not left as the row-less hard drop)...
    expect(recovered[0].row).toBeDefined();
    expect(recovered[1].row).toBeDefined();
    expect(
      boardKey(applyPlacement(applyPlacement(board, 'Z', recovered[0]), 'J', recovered[1])),
    ).toBe(KEY);

    const frames = buildReplay(board, 'Z', 'J', recovered);
    // Every piece's animation ends AT its resting cells, never parked to the side.
    expect(lastTransform(frames, 'Z')).toBe('translate(0%, 0%)');
    expect(lastTransform(frames, 'J')).toBe('translate(0%, 0%)');
    // And the settled board is exactly the stored outcome.
    expect(boardKey(frames[frames.length - 1].grid)).toBe(KEY);
  });
});
