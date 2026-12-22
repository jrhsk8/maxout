/** Checks the puzzle type-tag classifier. */

import { describe, expect, it } from 'vitest';

import {
  ALL_PUZZLE_TAGS,
  applyRestingPlacement,
  boardKey,
  COLS,
  type ComboEntry,
  type ComboTable,
  decodeBoard,
  DOMINANT_TAG_PRIORITY,
  dominantTag,
  emptyBoard,
  fitsAt,
  type Grid,
  hasNoAccommodation,
  isSpintuck,
  maneuver,
  type Piece,
  restingLineForEntry,
  type RestingPlacement,
  ROWS,
  SPIN_TAG,
  tagPuzzle,
} from './index.js';
import {
  AVOID_DEPENDENCY_TAG,
  singlePieceDependencies,
  tetrisReady,
  tetrisReadyWellAt,
  TRAP_BAND_MAX,
  TRAP_BAND_MIN,
} from './tags.js';

function board(cells: Array<[number, number]>): Grid {
  const g = emptyBoard();
  for (const [r, c] of cells) g[r][c] = 1;
  return g;
}

function fillRows(g: Grid, r0: number, r1: number, cols: number[]): Grid {
  for (let r = r0; r <= r1; r++) for (const c of cols) g[r][c] = 1;
  return g;
}

function hardDrop(g: Grid, piece: Piece, rotation: number, col: number): RestingPlacement {
  let row = 0;
  while (fitsAt(g, piece, rotation, row + 1, col)) row++;
  return { rotation, row, col };
}

/** Build a rank-1 combo entry pinning the two-piece outcome by its boardKey. */
function entryFor(
  start: Grid,
  piece1: Piece,
  p1: RestingPlacement,
  piece2: Piece,
  p2: RestingPlacement,
): ComboEntry {
  const b1 = applyRestingPlacement(start, piece1, p1);
  const b2 = applyRestingPlacement(b1, piece2, p2);
  return {
    rot1: p1.rotation,
    col1: p1.col,
    rot2: p2.rotation,
    col2: p2.col,
    score: 100,
    boardKey: boardKey(b2),
  };
}

describe('dominantTag (headline type for anti-streak de-clustering)', () => {
  it('returns "plain" for an untagged puzzle', () => {
    expect(dominantTag([])).toBe('plain');
  });

  it('prefers a maneuver over the clear goal and the stacking shape', () => {
    expect(dominantTag(['burn', 'tuck'])).toBe('tuck');
    expect(dominantTag(['clean-stacking', 'spin'])).toBe('spin');
    expect(dominantTag(['tetris-ready', 'dig'])).toBe('dig');
  });

  it('reads a spintuck (tuck+spin+spintuck) as "spintuck", and a t-spin as "t-spin"', () => {
    expect(dominantTag(['tuck', 'spin', 'spintuck', 't-spin'])).toBe('spintuck');
    expect(dominantTag(['spin', 't-spin'])).toBe('t-spin');
  });

  it('falls back through clear, then stack, then avoid when no maneuver is present', () => {
    expect(dominantTag(['tetris', 'tetris-ready'])).toBe('tetris');
    expect(dominantTag(['clean-stacking'])).toBe('clean-stacking');
    expect(dominantTag(['avoid-i-dependency'])).toBe('avoid-i-dependency');
  });

  it('is deterministic regardless of input tag order', () => {
    expect(dominantTag(['t-spin', 'tuck', 'spin'])).toBe(dominantTag(['spin', 'tuck', 't-spin']));
  });

  it('headlines no-accommodation below maneuvers and above clear goals', () => {
    expect(dominantTag(['no-accommodation', 'tuck'])).toBe('tuck');
    expect(dominantTag(['no-accommodation', 'dig', 'burn'])).toBe('no-accommodation');
    expect(dominantTag(['no-accommodation', 'clean-stacking'])).toBe('no-accommodation');
  });
});

describe('hasNoAccommodation', () => {
  it('is true for S and Z on a flat surface: every placement buries a hole', () => {
    // S and Z always leave a hole on a flat board.
    expect(hasNoAccommodation(emptyBoard(), 'S')).toBe(true);
    expect(hasNoAccommodation(emptyBoard(), 'Z')).toBe(true);
  });

  it('is false when a clean home exists (O anywhere; S/Z given a matching step)', () => {
    expect(hasNoAccommodation(emptyBoard(), 'O')).toBe(false);
    // A single 1-high step: one of S/Z seats flush against it.
    const step = fillRows(emptyBoard(), ROWS - 1, ROWS - 1, [0, 1, 2, 3, 4]);
    expect(hasNoAccommodation(step, 'S') && hasNoAccommodation(step, 'Z')).toBe(false);
  });

  it('counts a hole-free line clear as accommodation (a burn is a home)', () => {
    // Bottom row filled except cols 9-10: an O completes and clears it, ending with no new holes.
    const start = fillRows(emptyBoard(), ROWS - 1, ROWS - 1, [0, 1, 2, 3, 4, 5, 6, 7]);
    expect(hasNoAccommodation(start, 'O')).toBe(false);
  });
});

describe('tagPuzzle', () => {
  it('clean-stacking: two flat O drops on an empty board, no clears, no holes', () => {
    const start = emptyBoard();
    const p1 = hardDrop(start, 'O', 0, 0);
    const b1 = applyRestingPlacement(start, 'O', p1);
    const p2 = hardDrop(b1, 'O', 0, 2);
    const entry = entryFor(start, 'O', p1, 'O', p2);
    expect(tagPuzzle(start, 'O', 'O', entry)).toEqual(['clean-stacking']);
  });

  it('tetris: a vertical I clears 4 in a depth-4 well', () => {
    const start = fillRows(emptyBoard(), 16, 19, [0, 1, 2, 3, 4, 5, 6, 7, 8]); // col 9 well
    const p1: RestingPlacement = { rotation: 1, row: 16, col: 9 };
    const b1 = applyRestingPlacement(start, 'I', p1);
    const p2 = hardDrop(b1, 'O', 0, 0);
    const entry = entryFor(start, 'I', p1, 'O', p2);
    const tags = tagPuzzle(start, 'I', 'O', entry);
    expect(tags).toContain('tetris');
    expect(tags).not.toContain('burn');
    // A board already tetris-ready at start is not tagged tetris-ready.
    expect(tags).not.toContain('tetris-ready');
  });

  it('burn + dig: clearing a row removes a covered hole (multi-tag)', () => {
    const start = emptyBoard();
    fillRows(start, 19, 19, [1, 2, 3, 4, 5, 6, 7, 8, 9]); // row 19 full except col 0 (the hole)
    fillRows(start, 18, 18, [0, 1, 2, 3, 4, 5, 6, 7]); // row 18 missing cols 8,9
    const p1 = hardDrop(start, 'O', 0, 8); // fills (18,8),(18,9) -> row 18 clears
    const b1 = applyRestingPlacement(start, 'O', p1);
    const p2 = hardDrop(b1, 'O', 0, 4);
    const entry = entryFor(start, 'O', p1, 'O', p2);
    const tags = tagPuzzle(start, 'O', 'O', entry);
    expect(tags).toContain('burn');
    expect(tags).toContain('dig');
    expect(tags).not.toContain('tetris');
    expect(tags).not.toContain('clean-stacking');
  });

  it('tetris-ready: an unready board becomes ready (vertical-I-clears-4)', () => {
    const start = emptyBoard();
    fillRows(start, 17, 19, [0, 1, 2, 3, 4, 5, 6, 7, 8]); // 3 full-in-0..8 rows over col-9 well
    fillRows(start, 16, 16, [0, 1, 2, 3, 4, 5, 6]); // row 16 missing cols 7,8 (and col 9 well)
    const p1 = hardDrop(start, 'O', 0, 7); // fills (16,7),(16,8) -> row 16 ready (col 9 still open)
    const b1 = applyRestingPlacement(start, 'O', p1);
    const p2 = hardDrop(b1, 'O', 0, 0);
    const entry = entryFor(start, 'O', p1, 'O', p2);
    const tags = tagPuzzle(start, 'O', 'O', entry);
    expect(tags).toContain('tetris-ready');
  });

  it('tuck: a pre-rotated vertical I slid one column under a lip (not a spintuck)', () => {
    const start = board([
      [10, 4],
      [10, 5],
      [10, 6],
      [10, 7],
    ]);
    const p1: RestingPlacement = { rotation: 1, row: 16, col: 4 };
    const b1 = applyRestingPlacement(start, 'I', p1);
    const p2 = hardDrop(b1, 'O', 0, 0);
    const entry = entryFor(start, 'I', p1, 'O', p2);
    expect(restingLineForEntry(start, 'I', 'O', entry)).not.toBeNull();
    const tags = tagPuzzle(start, 'I', 'O', entry);
    expect(tags).toContain('tuck');
    expect(tags).not.toContain('spintuck');
  });

  it('spin: a T rotated at depth into a pocket (not translation-reachable)', () => {
    const start = decodeBoard(
      '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001000000000100001000010000100001000010000100101000000010100001011000000101100010100110100011011110101110011010',
    );
    const p1: RestingPlacement = { rotation: 3, row: 15, col: 6 };
    const b1 = applyRestingPlacement(start, 'T', p1);
    const p2 = hardDrop(b1, 'O', 0, 7);
    const entry = entryFor(start, 'T', p1, 'O', p2);
    expect(restingLineForEntry(start, 'T', 'O', entry)).not.toBeNull();
    const tags = tagPuzzle(start, 'T', 'O', entry);
    expect(tags).toContain('spin');
    expect(tags).toContain('t-spin'); // per-piece spin tag
    expect(tags).not.toContain('tuck');
  });

  it('spintuck: a tuck that also rotated (J pointing down, slid under a lip) reads as spintuck plus spin plus tuck plus j-spin', () => {
    // A J rotates to "pointing down" and slides left under the row-12 lip into the 2-deep notch.
    let start = emptyBoard();
    start = fillRows(start, 11, 11, [0, 1]);
    start = fillRows(start, 12, 12, [0, 1, 2, 3]);
    start = fillRows(start, 13, 13, [0, 1]);
    start = fillRows(start, 14, 14, [0, 1, 2, 3]);
    start = fillRows(start, 15, 16, [0, 1, 2, 3, 4, 5, 6]);
    start = fillRows(start, 17, 17, [0, 1, 2, 3, 4, 5, 6, 7]);
    start = fillRows(start, 18, 19, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const p1: RestingPlacement = { rotation: 2, row: 13, col: 2 };
    expect(maneuver(start, 'J', p1)).toBe('tuck');
    expect(isSpintuck(start, 'J', p1)).toBe(true);

    const b1 = applyRestingPlacement(start, 'J', p1);
    const p2 = hardDrop(b1, 'O', 0, 0);
    const entry = entryFor(start, 'J', p1, 'O', p2);
    expect(restingLineForEntry(start, 'J', 'O', entry)).not.toBeNull();
    const tags = tagPuzzle(start, 'J', 'O', entry);
    expect(tags).toContain('spintuck');
    expect(tags).toContain('spin');
    expect(tags).toContain('tuck');
    expect(tags).toContain('j-spin'); // and the per-piece spin tag
  });

  it('a pure spin (rotate straight down a pocket) is not a spintuck', () => {
    const start = decodeBoard(
      '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001000000000100001000010000100001000010000100101000000010100001011000000101100010100110100011011110101110011010',
    );
    const p1: RestingPlacement = { rotation: 3, row: 15, col: 6 };
    expect(maneuver(start, 'T', p1)).toBe('spin');
    expect(isSpintuck(start, 'T', p1)).toBe(false); // a spin (no lateral tuck) is never a spintuck
  });

  it('a horizontal I that would need a multi-cell slide under a wide roof is not a spintuck', () => {
    let start = emptyBoard();
    start = fillRows(start, 15, 15, [0, 1, 2, 3]);
    start = fillRows(start, 19, 19, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const pl: RestingPlacement = { rotation: 0, row: 18, col: 0 }; // 4-wide, fully under the roof
    expect(maneuver(start, 'I', pl)).toBe('tuck');
    // At 19 speed it needs 4 under-roof shifts and no rotation seats a horizontal I there.
    expect(isSpintuck(start, 'I', pl)).toBe(false);
  });

  it('hard-drops are never spintucks', () => {
    const start = emptyBoard();
    expect(isSpintuck(start, 'O', hardDrop(start, 'O', 0, 0))).toBe(false);
  });

  it('SPIN_TAG maps each spinnable piece to its <piece>-spin tag', () => {
    expect(SPIN_TAG.T).toBe('t-spin');
    expect(SPIN_TAG.S).toBe('s-spin');
    expect(SPIN_TAG.Z).toBe('z-spin');
    expect(SPIN_TAG.L).toBe('l-spin');
    expect(SPIN_TAG.J).toBe('j-spin');
    expect(SPIN_TAG.O).toBeNull();
    expect(SPIN_TAG.I).toBeNull(); // not a meaningful spin piece
  });

  describe('well-maintenance', () => {
    const ready = () => fillRows(emptyBoard(), 16, 19, [0, 1, 2, 3, 4, 5, 6, 7, 8]);

    /** Rank-1 entry: two O's stacked far from the well, preserving it. */
    const preservingEntry = (start: Grid) => {
      const p1 = hardDrop(start, 'O', 0, 0);
      const b1 = applyRestingPlacement(start, 'O', p1);
      const p2 = hardDrop(b1, 'O', 0, 2);
      return entryFor(start, 'O', p1, 'O', p2);
    };

    /** An alt outcome that dumps an O over the well (cols 8-9), blocking it. */
    const blockingKey = (start: Grid) => {
      const p = hardDrop(start, 'O', 0, 8);
      return boardKey(applyRestingPlacement(start, 'O', p));
    };

    const tableWith = (rank1: ComboEntry, altKey: string, altScore: number): ComboTable => ({
      entries: [rank1, { rot1: 0, col1: 8, rot2: 0, col2: 8, score: altScore, boardKey: altKey }],
      total: 2,
    });

    it('tags when the optimal preserves a tetris-ready well a near-optimal alt blocks', () => {
      const start = ready();
      const rank1 = preservingEntry(start);
      const table = tableWith(rank1, blockingKey(start), 95);
      expect(tagPuzzle(start, 'O', 'O', rank1, table)).toContain('well-maintenance');
    });

    it('does NOT tag an open well that is not tetris-ready (depth 3, rows incomplete)', () => {
      const start = fillRows(emptyBoard(), 17, 19, [0, 1, 2, 3, 4, 5, 6, 7, 8]); // depth-3 well
      const rank1 = preservingEntry(start);
      const table = tableWith(rank1, blockingKey(start), 95);
      expect(tagPuzzle(start, 'O', 'O', rank1, table)).not.toContain('well-maintenance');
    });

    it('does NOT tag when no near-optimal alternative blocks the well', () => {
      const start = ready();
      const rank1 = preservingEntry(start);
      // The alt preserves the well too (same outcome as rank-1).
      const table = tableWith(rank1, rank1.boardKey!, 95);
      expect(tagPuzzle(start, 'O', 'O', rank1, table)).not.toContain('well-maintenance');
    });

    it('does NOT tag when the blocking alt is outside the near-optimal band', () => {
      const start = ready();
      const rank1 = preservingEntry(start);
      expect(
        tagPuzzle(start, 'O', 'O', rank1, tableWith(rank1, blockingKey(start), 97)),
      ).not.toContain('well-maintenance');
      expect(
        tagPuzzle(start, 'O', 'O', rank1, tableWith(rank1, blockingKey(start), 89)),
      ).not.toContain('well-maintenance');
    });

    it('does NOT tag when the optimal itself burns the well', () => {
      const start = ready();
      const p1 = hardDrop(start, 'I', 1, 9);
      const b1 = applyRestingPlacement(start, 'I', p1);
      const p2 = hardDrop(b1, 'O', 0, 0);
      const rank1 = entryFor(start, 'I', p1, 'O', p2);
      const table = tableWith(rank1, blockingKey(start), 95);
      expect(tagPuzzle(start, 'I', 'O', rank1, table)).not.toContain('well-maintenance');
    });

    it('never tags without a combo table (the temptation is unverifiable)', () => {
      const start = ready();
      const rank1 = preservingEntry(start);
      expect(tagPuzzle(start, 'O', 'O', rank1)).not.toContain('well-maintenance');
    });
  });

  it('a hole-burying S on a flat board reads as no-accommodation, nothing else', () => {
    const start = emptyBoard();
    const p1 = hardDrop(start, 'S', 0, 0);
    const b1 = applyRestingPlacement(start, 'S', p1);
    const p2 = hardDrop(b1, 'S', 0, 4);
    const entry = entryFor(start, 'S', p1, 'S', p2);
    expect(tagPuzzle(start, 'S', 'S', entry)).toEqual(['no-accommodation']);
  });

  it('zero tags: a neutral hole-free stack with an accommodated piece matches nothing', () => {
    const start = board([[ROWS - 1, 1]]); // a lone floor cell at col 1
    const p1 = hardDrop(start, 'O', 0, 0); // rests on the cell, leaving a hole at col 0
    const b1 = applyRestingPlacement(start, 'O', p1);
    const p2 = hardDrop(b1, 'O', 0, 4);
    const entry = entryFor(start, 'O', p1, 'O', p2);
    const tags = tagPuzzle(start, 'O', 'O', entry);
    expect(tags).not.toContain('no-accommodation');
    expect(tags).not.toContain('clean-stacking');
    expect(tags).toEqual([]);
  });

  it('returns [] when the line cannot be reconstructed (legacy unrecoverable entry)', () => {
    const start = emptyBoard();
    const entry: ComboEntry = {
      rot1: 0,
      col1: 0,
      rot2: 0,
      col2: 0,
      score: 100,
      boardKey: 'x'.repeat(200),
    };
    expect(tagPuzzle(start, 'O', 'O', entry)).toEqual([]);
  });
});

// One board for each piece that something could depend on.
const DEP_I =
  '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000100000000000010000001000001000101100101010111111101011101110100';
const DEP_S =
  '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000010000010001000001001110000100111100010011110000001001001011';
const DEP_Z =
  '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001100000001110000000111000000011111100110011101011111111101111';
const DEP_J =
  '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001000000000101100100110111010011111111';
const DEP_L =
  '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000100000011010010011101001001111100000111110010011011101000101110100';
// A trap alt board with TWO distinct dependencies (S at col 4, L at col 8).
const DEP_MULTI =
  '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000010000000001010000010111000100111000011110100011011111101111011110';
// A flat board: zero single-piece dependencies (the clean rank-1 outcome).
const CLEAN =
  '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000011111111111111111111';

describe('singlePieceDependencies', () => {
  it('returns the forcing piece for each of I/S/Z/J/L', () => {
    const pieceOf = (s: string): Piece[] => [
      ...new Set(singlePieceDependencies(decodeBoard(s)).map((d) => d.piece)),
    ];
    expect(pieceOf(DEP_I)).toContain('I');
    expect(pieceOf(DEP_S)).toContain('S'); // depth-1 staircase
    expect(pieceOf(DEP_Z)).toContain('Z');
    expect(pieceOf(DEP_J)).toContain('J');
    expect(pieceOf(DEP_L)).toContain('L');
  });

  it('returns nothing for a flat board, a T-slot, and a tetris-ready well', () => {
    const flat = decodeBoard(CLEAN);
    expect(singlePieceDependencies(flat)).toEqual([]);

    // T-slot: a centre-low 1-deep notch only a T (excluded) could fill.
    const tslot = emptyBoard();
    for (const c of [0, 1, 2, 3, 4, 6, 7, 8, 9]) {
      tslot[18][c] = 1;
      tslot[19][c] = 1;
    }
    tslot[19][5] = 1; // col 5 one shallower than both neighbours
    expect(singlePieceDependencies(tslot)).toEqual([]);

    // Tetris-ready well: a depth-4 well whose vertical-I fill clears, not a dependency.
    const well = emptyBoard();
    for (let r = 16; r <= 19; r++) for (let c = 0; c <= 8; c++) well[r][c] = 1;
    expect(singlePieceDependencies(well)).toEqual([]);
  });

  it('ignores an edge depth-1 notch but keeps the same notch in the interior', () => {
    const shiftLeft = (g: Grid): Grid => {
      const n = emptyBoard();
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS - 1; c++) n[r][c] = g[r][c + 1];
      return n;
    };
    const interior = singlePieceDependencies(decodeBoard(DEP_J));
    expect(interior.some((d) => d.col === 1 && d.piece === 'J')).toBe(true);

    const edge = singlePieceDependencies(shiftLeft(decodeBoard(DEP_J)));
    expect(edge.some((d) => d.col === 0)).toBe(false); // edge depth-1 ignored
  });

  it('O and T carry no dependency tag (single source of truth)', () => {
    expect(AVOID_DEPENDENCY_TAG.O).toBeNull();
    expect(AVOID_DEPENDENCY_TAG.T).toBeNull();
    expect(AVOID_DEPENDENCY_TAG.S).toBe('avoid-s-dependency');
  });
});

describe('tagPuzzle avoid-<piece>-dependency trap', () => {
  // A combo table whose rank-1 outcome is clean and whose rank-2 alt outcome is `altBoard`, scoring
  // `altScore`.
  const trapTable = (altBoard: string, altScore: number, rank = 2): ComboTable => {
    const entries: ComboEntry[] = [
      { rot1: 0, col1: 0, rot2: 0, col2: 0, score: 100, boardKey: CLEAN },
    ];
    while (entries.length < rank - 1) {
      entries.push({ rot1: 0, col1: 1, rot2: 0, col2: 1, score: 98, boardKey: CLEAN });
    }
    entries.push({ rot1: 1, col1: 1, rot2: 1, col2: 1, score: altScore, boardKey: altBoard });
    return { entries, total: entries.length };
  };
  const avoidTags = (table: ComboTable): string[] =>
    tagPuzzle(emptyBoard(), 'O', 'O', table.entries[0], table).filter((t) =>
      t.startsWith('avoid-'),
    );

  it('emits the avoid tag when a rank-2 alt in [90,97) creates a dependency', () => {
    expect(avoidTags(trapTable(DEP_S, 95))).toEqual(['avoid-s-dependency']);
  });

  it('emits one tag per distinct dependency piece a trap alt creates (multi-tag)', () => {
    const tags = avoidTags(trapTable(DEP_MULTI, 94));
    expect(tags).toContain('avoid-s-dependency');
    expect(tags).toContain('avoid-l-dependency');
  });

  it('respects the score band boundaries (96.9 qualifies, 97.0 does not)', () => {
    expect(avoidTags(trapTable(DEP_S, TRAP_BAND_MAX - 0.1))).toEqual(['avoid-s-dependency']);
    expect(avoidTags(trapTable(DEP_S, TRAP_BAND_MAX))).toEqual([]); // >= 97 graded right
    expect(avoidTags(trapTable(DEP_S, TRAP_BAND_MIN))).toEqual(['avoid-s-dependency']);
    expect(avoidTags(trapTable(DEP_S, TRAP_BAND_MIN - 0.1))).toEqual([]); // < 90 too low
  });

  it('only rank-2 / rank-3 alts spring the trap (rank 4 ignored)', () => {
    expect(avoidTags(trapTable(DEP_S, 95, 3))).toEqual(['avoid-s-dependency']);
    expect(avoidTags(trapTable(DEP_S, 95, 4))).toEqual([]); // beyond rank 3
  });

  it('no tag when the rank-1 outcome itself carries a dependency (not clean)', () => {
    const entries: ComboEntry[] = [
      { rot1: 0, col1: 0, rot2: 0, col2: 0, score: 100, boardKey: DEP_S }, // rank-1 not clean
      { rot1: 1, col1: 1, rot2: 1, col2: 1, score: 95, boardKey: DEP_L },
    ];
    expect(avoidTags({ entries, total: 2 })).toEqual([]);
  });

  it('does not regress the rank-1 tags when a combo table is supplied', () => {
    // A reconstructable clean-stacking rank-1 (two flat O's) plus a trap alt.
    const start = emptyBoard();
    const p1 = hardDrop(start, 'O', 0, 0);
    const b1 = applyRestingPlacement(start, 'O', p1);
    const p2 = hardDrop(b1, 'O', 0, 2);
    const rank1 = entryFor(start, 'O', p1, 'O', p2);
    const table: ComboTable = {
      entries: [rank1, { rot1: 1, col1: 1, rot2: 1, col2: 1, score: 95, boardKey: DEP_S }],
      total: 2,
    };
    const tags = tagPuzzle(start, 'O', 'O', rank1, table);
    expect(tags).toContain('clean-stacking'); // rank-1 tag intact
    expect(tags).toContain('avoid-s-dependency');
  });
});

describe('DOMINANT_TAG_PRIORITY totality (anti-streak headline coverage)', () => {
  it('ranks every tag in the closed set exactly once', () => {
    // TypeScript can't check that this list has every type, so check it here.
    expect([...DOMINANT_TAG_PRIORITY].sort()).toEqual([...ALL_PUZZLE_TAGS].sort());
    expect(new Set(DOMINANT_TAG_PRIORITY).size).toBe(DOMINANT_TAG_PRIORITY.length);
  });
});

describe('tetrisReady / tetrisReadyWellAt agreement', () => {
  const allCols = Array.from({ length: COLS }, (_, c) => c);
  const anyColReady = (g: Grid) => allCols.some((c) => tetrisReadyWellAt(g, c));

  it('agrees on a right-well tetris: the well column reads ready and so does the board', () => {
    const g = fillRows(emptyBoard(), ROWS - 4, ROWS - 1, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(tetrisReadyWellAt(g, 9)).toBe(true);
    expect(tetrisReadyWellAt(g, 5)).toBe(false); // a filled column is not a ready well
    expect(tetrisReady(g)).toBe(true);
    expect(anyColReady(g)).toBe(true);
  });

  it('agrees on a middle-column well', () => {
    const g = fillRows(emptyBoard(), ROWS - 4, ROWS - 1, [0, 1, 2, 3, 4, 6, 7, 8, 9]); // well at col 5
    expect(tetrisReadyWellAt(g, 5)).toBe(true);
    expect(tetrisReady(g)).toBe(true);
  });

  it('agrees that a three-row stack is not tetris-ready anywhere', () => {
    // Only three complete-but-one rows: a vertical I clears three, not four.
    const g = fillRows(emptyBoard(), ROWS - 3, ROWS - 1, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(tetrisReady(g)).toBe(false);
    expect(tetrisReadyWellAt(g, 9)).toBe(false);
    expect(anyColReady(g)).toBe(false);
  });

  it('never disagrees: the board is tetris-ready exactly when some column is a ready well', () => {
    const boards = [
      emptyBoard(),
      fillRows(emptyBoard(), ROWS - 4, ROWS - 1, [0, 1, 2, 3, 4, 5, 6, 7, 8]), // well col 9
      fillRows(emptyBoard(), ROWS - 4, ROWS - 1, [1, 2, 3, 4, 5, 6, 7, 8, 9]), // well col 0
      fillRows(emptyBoard(), ROWS - 4, ROWS - 1, [0, 1, 2, 3, 4, 6, 7, 8, 9]), // well col 5
      fillRows(emptyBoard(), ROWS - 3, ROWS - 1, [0, 1, 2, 3, 4, 5, 6, 7, 8]), // only 3 rows
    ];
    for (const g of boards) {
      expect(tetrisReady(g)).toBe(anyColReady(g));
    }
  });
});
