/**
 * Checks board-judgment's pure primitives: placement enumeration and its burn/safe/bail heuristics,
 * the reach model that gates self-chosen placements by tap speed against gravity, the
 * structural-debt board-health model, and the resulting-board matchers that bridge StackRabbit's
 * move space back into ROM orientation IDs.
 */
import { describe, expect, it } from 'vitest';

import {
  afterHardDrop,
  bailPlacement,
  burnPlacement,
  type Cells,
  COLS,
  enumeratePlacements,
  extraShafts,
  isReachable,
  matchHardDrop,
  matchResting,
  PIECE_ORIENTATIONS,
  type ReachContext,
  readyRows,
  restRow,
  ROWS,
  safePlacement,
  splitReadyColumns,
  stackMetrics,
  structureDebt,
  structureFixPlacement,
} from './board-judgment.js';

/** Build Cells from an ASCII picture (rows top→bottom, '#' filled). */
function cellsOf(...rows: string[]): Cells {
  const out = new Uint8Array(200);
  const offset = ROWS - rows.length;
  rows.forEach((row, i) => {
    for (let c = 0; c < COLS; c++) if (row[c] === '#') out[(offset + i) * COLS + c] = 1;
  });
  return out;
}

const FREE: ReachContext = { spawnX: 5, framesPerRow: 48, tapPeriod: 2, delayFrames: 0 };

describe('stack metrics and ready rows', () => {
  it('measures height and covered holes per column', () => {
    const cells = cellsOf(
      '#.........',
      '..........', // hole under the col-0 cap
      '##########'.replace('#', '#'), // full floor (does not clear, just cells)
    );
    const m = stackMetrics(cells);
    expect(m.height).toBe(3);
    expect(m.holes).toBe(1);
  });

  it('counts rows one cell short of clearing', () => {
    const cells = cellsOf('#########.', '.#########');
    expect(readyRows(cells)).toBe(2);
  });
});

describe('placements: enumerate / burn / safe / bail', () => {
  it('burnPlacement clears a ready row with the least new damage', () => {
    // One ready row missing col 9; a vertical I in col 9 clears it cleanly.
    const cells = cellsOf('#########.', '#########.', '#########.', '#########.');
    const burn = burnPlacement(cells, 'I', FREE);
    expect(burn).not.toBeNull();
    expect(burn!.clears).toBe(4);
    expect(burn!.newHoles).toBeLessThanOrEqual(0);
  });

  it('safePlacement never buries a hole when a clean spot exists', () => {
    const cells = cellsOf('####......');
    const safe = safePlacement(cells, 'O', FREE);
    expect(safe).not.toBeNull();
    expect(safe!.newHoles).toBe(0);
  });

  it('bailPlacement minimizes resulting height above all else', () => {
    const rowsTall = Array.from({ length: 12 }, () => '##........');
    const cells = cellsOf(...rowsTall);
    const bail = bailPlacement(cells, 'O', FREE);
    expect(bail).not.toBeNull();
    expect(bail!.height).toBe(12); // did not stack the tower higher
  });

  it('enumeratePlacements respects the reach model: a slow hand misses far columns', () => {
    // Level-19-ish gravity with a slow tap and a long think delay.
    const slow: ReachContext = { spawnX: 5, framesPerRow: 2, tapPeriod: 10, delayFrames: 30 };
    const empty = new Uint8Array(200) as Cells;
    const xs = enumeratePlacements(empty, 'O', slow).map((p) => p.x);
    expect(Math.min(...xs)).toBeGreaterThan(-2);
    expect(isReachable(empty, PIECE_ORIENTATIONS.O[0], 0, slow)).toBe(false);
    expect(isReachable(empty, PIECE_ORIENTATIONS.O[0], 5, slow)).toBe(true);
  });
});

describe('the structural-debt board-health model', () => {
  it('a healthy single-well board scores 1 (its own well)', () => {
    const rows = Array.from({ length: 5 }, () => '#########.');
    expect(structureDebt(cellsOf(...rows))).toBe(1);
  });

  it('a split board (ready rows stuck on two columns) scores 2+', () => {
    const cells = cellsOf(
      '#########.', // missing col 9
      '####.#####', // missing col 4
      '####.#####',
      '#########.',
      '#########.',
    );
    expect(splitReadyColumns(cells)).toBeGreaterThanOrEqual(2);
  });

  it('detects rogue deep shafts outside the well', () => {
    // A 5-deep 1-wide shaft at col 2 beside tall neighbours + a right well.
    const cells = cellsOf('##.######.', '##.######.', '##.######.', '##.######.', '##.######.');
    expect(extraShafts(cells)).toBeGreaterThanOrEqual(1);
    const fix = structureFixPlacement(cells, 'I', FREE);
    expect(fix).not.toBeNull();
    const after = afterHardDrop(cells, fix!.orient, fix!.x)!;
    expect(structureDebt(after)).toBeLessThanOrEqual(structureDebt(cells));
  });
});

describe('resulting-board matching (the StackRabbit bridge)', () => {
  it('recovers the (orient, x) of a hard drop from its resulting board', () => {
    const cells = cellsOf('####......');
    for (const orient of PIECE_ORIENTATIONS.T) {
      const x = 6;
      if (restRow(cells, orient, x) === null) continue;
      const after = afterHardDrop(cells, orient, x)!;
      const match = matchHardDrop(cells, 'T', after);
      expect(match).not.toBeNull();
      // The match reproduces the same board (orient/x may alias only if boards equal).
      expect(afterHardDrop(cells, match!.orient, match!.x)).toEqual(after);
    }
  });

  it('locates a tuck resting spot a hard drop cannot reproduce', () => {
    const cells = cellsOf('...####...', '..........', '..........', '.####..###');
    // Simulate the engine's "resulting board": lock an O into the pocket (cols 5-6, bottom rows).
    const locked = cells.slice();
    for (const [r, c] of [
      [ROWS - 2, 5],
      [ROWS - 2, 6],
      [ROWS - 1, 5],
      [ROWS - 1, 6],
    ]) {
      locked[r * COLS + c] = 1;
    }
    expect(matchHardDrop(cells, 'O', locked as Cells)).toBeNull(); // not a hard drop
    const resting = matchResting(cells, 'O', locked as Cells);
    expect(resting).not.toBeNull();
    expect(resting!.y).toBe(ROWS - 2);
  });
});
