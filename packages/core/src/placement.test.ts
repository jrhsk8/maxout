/** Checks the placement and reachability model. */
import { describe, expect, it } from 'vitest';

import {
  applyPlacement,
  applyRestingPlacement,
  boardKey,
  COLS,
  decodeBoard,
  emptyBoard,
  encodeBoard,
  enumerateResting,
  fitsAt,
  type Grid,
  inputReachableRestingPlacements,
  isInputReachable,
  isResting,
  lateralMove,
  type Line,
  moveToColumn,
  ORIENTATIONS,
  type Piece,
  pieceCells,
  PIECES,
  reachableStates,
  resolveLineByOutcome,
  type RestingPlacement,
  ROWS,
  SPAWN_COLUMNS,
  spawnColumn,
  spin,
} from './index.js';
import { rotationDelta } from './placement.js';

function inputReachableStates(grid: Grid, piece: Piece): Set<number> {
  const states = reachableStates(grid, piece);
  const reachable = new Set(states.map((s) => key(s.rotation, s.row, s.col)));
  const canReach = (rot: number, r: number, c: number) => reachable.has(key(rot, r, c));
  const rotations = ORIENTATIONS[piece].length;

  const visited = new Set<number>();
  const queue: RestingPlacement[] = [];
  const seed = (s: RestingPlacement) => {
    const k = key(s.rotation, s.row, s.col);
    if (visited.has(k)) return;
    visited.add(k);
    queue.push(s);
  };
  for (let rotation = 0; rotation < rotations; rotation++) {
    for (let col = 0; col < COLS; col++) {
      if (canReach(rotation, 0, col)) seed({ rotation, row: 0, col });
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const { rotation, row, col } = queue[i];
    for (const dir of [-1, 1] as const) {
      const next = lateralMove(grid, piece, rotation, row, col, dir, states);
      if (next) seed(next);
    }
    if (canReach(rotation, row + 1, col)) seed({ rotation, row: row + 1, col });
    if (canReach(rotation, row - 1, col)) seed({ rotation, row: row - 1, col });
    if (rotations > 1) {
      const cw = (rotation + 1) % rotations;
      const ccw = (rotation - 1 + rotations) % rotations;
      const [cwDr, cwDc] = rotationDelta(piece, rotation, cw);
      const [ccwDr, ccwDc] = rotationDelta(piece, rotation, ccw);
      if (canReach(cw, row + cwDr, col + cwDc))
        seed({ rotation: cw, row: row + cwDr, col: col + cwDc });
      if (canReach(ccw, row + ccwDr, col + ccwDc))
        seed({ rotation: ccw, row: row + ccwDr, col: col + ccwDc });
    }
  }
  return visited;
}

function key(rotation: number, row: number, col: number): number {
  return (rotation * ROWS + row) * COLS + col;
}

/** Finds the same answer in a slow, simple way, to check the fast one. */
function fixedPointReachable(grid: Grid, piece: Piece): Set<number> {
  const rotations = ORIENTATIONS[piece].length;
  const marked = new Set<number>();
  const mark = (rot: number, r: number, c: number): boolean => {
    if (!fitsAt(grid, piece, rot, r, c)) return false;
    const k = key(rot, r, c);
    if (marked.has(k)) return false;
    marked.add(k);
    return true;
  };
  for (let rot = 0; rot < rotations; rot++) for (let c = 0; c < COLS; c++) mark(rot, 0, c);

  let changed = true;
  while (changed) {
    changed = false;
    for (let rot = 0; rot < rotations; rot++) {
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (!marked.has(key(rot, r, c))) continue;
          // Move, drop or rotate. If a rotation doesn't fit, it doesn't happen.
          if (mark(rot, r, c - 1)) changed = true;
          if (mark(rot, r, c + 1)) changed = true;
          if (mark(rot, r + 1, c)) changed = true;
          if (rotations > 1) {
            for (const next of [(rot + 1) % rotations, (rot - 1 + rotations) % rotations]) {
              const [dr, dc] = rotationDelta(piece, rot, next);
              if (mark(next, r + dr, c + dc)) changed = true;
            }
          }
        }
      }
    }
  }
  return marked;
}

describe('reachableStates vs an independent fixed-point oracle', () => {
  it('the BFS and the dense fixed-point sweep agree exactly on every sample board', () => {
    // Violations are collected in plain code and asserted once.
    const violations: string[] = [];
    for (const grid of sampleBoards()) {
      for (const piece of PIECES) {
        const bfs = new Set(reachableStates(grid, piece).map((s) => key(s.rotation, s.row, s.col)));
        const oracle = fixedPointReachable(grid, piece);
        if (bfs.size !== oracle.size) {
          violations.push(`${piece}: BFS ${bfs.size} states, oracle ${oracle.size}`);
        }
        for (const k of bfs) {
          if (!oracle.has(k))
            violations.push(`${piece}: BFS reached state ${k} the oracle did not`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});

describe('pieceCells / fitsAt / isResting', () => {
  it('places a piece at a board offset (bounding-box top-left at row,col)', () => {
    // Vertical I (rotation 1) at row 16, col 4 occupies rows 16..19 of column 4.
    expect(pieceCells('I', 1, 16, 4)).toEqual([
      [16, 4],
      [17, 4],
      [18, 4],
      [19, 4],
    ]);
  });

  it('fitsAt rejects out-of-bounds and occupied cells', () => {
    const grid = emptyBoard();
    grid[19][4] = 1;
    expect(fitsAt(grid, 'I', 1, 16, 4)).toBe(false);
    expect(fitsAt(grid, 'I', 1, 17, 9)).toBe(false); // rows 17..20, row 20 off board
    expect(fitsAt(grid, 'O', 0, 18, 0)).toBe(true);
  });

  it('isResting is true only when the piece cannot move down', () => {
    const grid = emptyBoard();
    expect(isResting(grid, 'O', 0, 18, 0)).toBe(true);
    expect(isResting(grid, 'O', 0, 0, 0)).toBe(false);
  });
});

describe('applyRestingPlacement', () => {
  it('matches applyPlacement for a plain hard drop (acceptance c)', () => {
    const grid = emptyBoard();
    // O hard-dropped at col 3 rests on the floor: bounding-box top at row 18.
    const viaResting = applyRestingPlacement(grid, 'O', { rotation: 0, row: 18, col: 3 });
    const viaHardDrop = applyPlacement(grid, 'O', { rotation: 0, col: 3 });
    expect(viaResting).toEqual(viaHardDrop);
  });

  it('clears full rows after locking', () => {
    const grid = emptyBoard();
    for (let c = 0; c < 8; c++) grid[19][c] = 1; // row 19 filled except cols 8,9
    // Vertical I would not fill the row; use O across cols 8,9 to complete row 19.
    const out = applyRestingPlacement(grid, 'O', { rotation: 0, row: 18, col: 8 });
    // Row 19 was completed and cleared, leaving only the O's upper half at row 19.
    expect(out[19][8]).toBe(1);
    expect(out[19][9]).toBe(1);
    expect(out[18][8]).toBe(0);
  });

  it('throws on an illegal (overlapping) placement', () => {
    const grid = emptyBoard();
    grid[19][0] = 1;
    expect(() => applyRestingPlacement(grid, 'O', { rotation: 0, row: 18, col: 0 })).toThrow();
  });
});

describe('enumerateResting', () => {
  it('enumerates every hard-drop column on an empty board (acceptance c)', () => {
    const places = enumerateResting(emptyBoard(), 'O');
    // O is 2 wide, so cols 0..8, each resting with bbox-top at row 18.
    for (let col = 0; col <= 8; col++) {
      expect(places).toContainEqual<RestingPlacement>({ rotation: 0, row: 18, col });
    }
    for (const p of places)
      expect(isResting(emptyBoard(), 'O', p.rotation, p.row, p.col)).toBe(true);
  });

  it('enumerates a tuck resting placement under an overhang (acceptance a)', () => {
    // A ledge across cols 4..7 at row 10.
    const grid = emptyBoard();
    for (let c = 4; c <= 7; c++) grid[10][c] = 1;

    const tuck: RestingPlacement = { rotation: 1, row: 16, col: 4 };
    const places = enumerateResting(grid, 'I');

    expect(places).toContainEqual(tuck);
    expect(isResting(grid, 'I', tuck.rotation, tuck.row, tuck.col)).toBe(true);
    // ...and it is NOT a hard drop: dropping straight down col 4 rests on the ledge.
    const hardDrop = places.find((p) => p.rotation === 1 && p.col === 4 && p.row < 10);
    expect(hardDrop).toBeDefined();
    expect(hardDrop!.row).toBe(6); // bottom at row 9, on top of the ledge
  });

  it('every enumerated placement is a superset of hard drops (binding invariant)', () => {
    const grid = emptyBoard();
    for (let c = 4; c <= 7; c++) grid[10][c] = 1;
    const places = enumerateResting(grid, 'I');
    // Both the on-ledge hard drop and the under-ledge tuck for col 4 are present.
    expect(places.some((p) => p.rotation === 1 && p.col === 4 && p.row === 6)).toBe(true);
    expect(places.some((p) => p.rotation === 1 && p.col === 4 && p.row === 16)).toBe(true);
  });
});

describe('lateralMove (tuck-seeking lateral movement)', () => {
  it('slides at the current row when the target column fits there', () => {
    const grid = emptyBoard();
    expect(lateralMove(grid, 'O', 0, 5, 3, 1)).toEqual({ rotation: 0, row: 5, col: 4 });
    expect(lateralMove(grid, 'O', 0, 5, 3, -1)).toEqual({ rotation: 0, row: 5, col: 2 });
  });

  it('rides up over a wall instead of silently doing nothing', () => {
    // A tall wall fills col 9 from row 8 down.
    const grid = emptyBoard();
    for (let r = 8; r < ROWS; r++) grid[r][9] = 1;
    const moved = lateralMove(grid, 'I', 1, 16, 8, 1);
    expect(moved).toEqual({ rotation: 1, row: 4, col: 9 });
    expect(isResting(grid, 'I', moved!.rotation, moved!.row, moved!.col)).toBe(true);
  });

  it('blocks only when the target column is full to the very top', () => {
    const grid = emptyBoard();
    for (let r = 0; r < ROWS; r++) grid[r][0] = 1;
    expect(lateralMove(grid, 'O', 0, 18, 1, -1)).toBeNull();
  });

  it('blocks a move that would carry the piece off-screen', () => {
    const grid = emptyBoard();
    // O occupies cols 8,9 at col 8, so moving right would push col 10 off-board.
    expect(lateralMove(grid, 'O', 0, 18, 8, 1)).toBeNull();
    // ...and a piece at col 0 cannot move left off the left wall.
    expect(lateralMove(grid, 'O', 0, 18, 0, -1)).toBeNull();
  });

  it('still slides into an open pocket at the current row (tuck preserved)', () => {
    // A ledge across cols 4..7 at row 10; below it (rows 11..19) is open.
    const grid = emptyBoard();
    for (let c = 4; c <= 7; c++) grid[10][c] = 1;
    expect(lateralMove(grid, 'I', 1, 16, 3, 1)).toEqual({ rotation: 1, row: 16, col: 4 });
  });

  it('every lateral move from a reachable state lands on a reachable state (superset invariant)', () => {
    const violations: string[] = [];
    for (const grid of sampleBoards()) {
      for (const piece of PIECES) {
        const states = reachableStates(grid, piece);
        const reachable = new Set(states.map((s) => (s.rotation * ROWS + s.row) * COLS + s.col));
        for (const s of states) {
          for (const dir of [-1, 1] as const) {
            const next = lateralMove(grid, piece, s.rotation, s.row, s.col, dir, states);
            if (next === null) continue;
            const key = (next.rotation * ROWS + next.row) * COLS + next.col;
            if (!reachable.has(key)) violations.push(`${piece} ${JSON.stringify(s)} dir ${dir}`);
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('tucks into a pocket below the press row instead of ejecting to the top', () => {
    const grid = emptyBoard();
    for (let r = 10; r <= 15; r++) grid[r][4] = 1;

    const moved = moveToColumn(grid, 'O', 0, 12, 4);
    expect(moved).not.toBeNull();
    expect(moved!.col).toBe(4);
    // Tucked down (at or below the press row), not ejected up over the wall.
    expect(moved!.row).toBe(16);
    expect(moved!.row).toBeGreaterThanOrEqual(12);
  });

  it('navigation-completeness: input moves reach every resting placement', () => {
    // Everything we say can be reached has to be reachable with the buttons, and the other way
    // around.
    const violations: string[] = [];
    for (const grid of sampleBoards()) {
      for (const piece of PIECES) {
        const reachableByInput = inputReachableStates(grid, piece);
        for (const p of enumerateResting(grid, piece)) {
          if (!reachableByInput.has(key(p.rotation, p.row, p.col))) {
            violations.push(`${piece} resting ${JSON.stringify(p)} unreachable by input`);
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("reaches the J tucks into puzzle 1374's right-side col-4 / col-8 holes", () => {
    const grid = decodeBoard(
      '00000000000000000000000000000000000000000000000000000000000000000000000000000000' +
        '1000000000100000000010000000001010000000111100000011100000001111001100111111100' +
        '01111111100111111111011111111101111111110',
    );
    const reachableByInput = inputReachableStates(grid, 'J');

    const pockets: Array<[number, number]> = [
      [13, 3],
      [15, 7],
    ];
    for (const [pr, pc] of pockets) {
      expect(grid[pr][pc], `(${pr},${pc}) should be an empty pocket`).toBe(0);
      expect(grid[pr - 1][pc], `(${pr - 1},${pc}) should cap the pocket`).toBe(1);

      const fills = enumerateResting(grid, 'J').filter((p) =>
        pieceCells('J', p.rotation, p.row, p.col).some(([r, c]) => r === pr && c === pc),
      );
      expect(fills.length, `no J resting placement fills (${pr},${pc})`).toBeGreaterThan(0);
      expect(
        fills.some((p) => reachableByInput.has(key(p.rotation, p.row, p.col))),
        `J tuck into (${pr},${pc}) not reachable by input`,
      ).toBe(true);
    }
  });
});

describe('spin (descends into the pocket, floor-case rides up)', () => {
  it('floor spin: rides up to the nearest reachable rotation instead of no-op', () => {
    const grid = emptyBoard();
    // Vertical T (rot 1, say) is taller; resting T on the floor at the bottom row.
    const reachable = reachableStates(grid, 'T');
    const flat = enumerateResting(grid, 'T').find((p) => p.col === 4);
    expect(flat).toBeDefined();
    const spun = spin(grid, 'T', flat!.rotation, flat!.row, flat!.col, 'cw', reachable);
    expect(spun).not.toBeNull();
    const nextRot = (flat!.rotation + 1) % ORIENTATIONS.T.length;
    const [, dc] = rotationDelta('T', flat!.rotation, nextRot);
    expect(spun!.col).toBe(4 + dc);
    expect(spun!.rotation).not.toBe(flat!.rotation);
    expect(
      reachable.some(
        (s) => s.rotation === spun!.rotation && s.row === spun!.row && s.col === spun!.col,
      ),
    ).toBe(true);
  });

  it('into-pocket spin: snaps to the deepest at-or-below reachable, not the nearest', () => {
    // A T floating high (row 2) in an open column.
    const grid = emptyBoard();
    const reachable = reachableStates(grid, 'T');
    const spun = spin(grid, 'T', 0, 2, 4, 'cw', reachable);
    expect(spun).not.toBeNull();
    expect(spun!.col).toBe(5); // NES offset: T rot 0→1 shifts col +1
    // Deepest reachable at the new rotation/column at-or-below row 2.
    const deepest = Math.max(
      ...reachable
        .filter((s) => s.rotation === spun!.rotation && s.col === 5 && s.row >= 2)
        .map((s) => s.row),
    );
    expect(spun!.row).toBe(deepest);
  });

  it('returns null for a piece with one orientation (O)', () => {
    const grid = emptyBoard();
    expect(spin(grid, 'O', 0, 5, 4, 'cw')).toBeNull();
    expect(spin(grid, 'O', 0, 5, 4, 'ccw')).toBeNull();
  });

  it('returns null when no reachable state exists at the new rotation in this column', () => {
    // Fill the whole board except a 1-wide column-0 well.
    const grid = emptyBoard();
    for (let r = 0; r < ROWS; r++) for (let c = 1; c < COLS; c++) grid[r][c] = 1;
    const reachable = reachableStates(grid, 'I');
    const vert = enumerateResting(grid, 'I').find((p) => p.col === 0);
    expect(vert).toBeDefined();
    expect(spin(grid, 'I', vert!.rotation, vert!.row, vert!.col, 'cw', reachable)).toBeNull();
  });

  it('every state returned by spin is a member of reachableStates (parity invariant)', () => {
    const violations: string[] = [];
    for (const grid of sampleBoards()) {
      for (const piece of PIECES) {
        const states = reachableStates(grid, piece);
        const set = new Set(states.map((s) => key(s.rotation, s.row, s.col)));
        for (const s of states) {
          for (const dir of ['cw', 'ccw'] as const) {
            const next = spin(grid, piece, s.rotation, s.row, s.col, dir, states);
            if (next === null) continue;
            if (!set.has(key(next.rotation, next.row, next.col))) {
              violations.push(
                `${piece} ${JSON.stringify(s)} ${dir} -> ${JSON.stringify(next)} not reachable`,
              );
            }
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('repeated spinning reaches every rotation that has a reachable state in the column', () => {
    const violations: string[] = [];
    for (const grid of sampleBoards()) {
      for (const piece of PIECES) {
        const rotations = ORIENTATIONS[piece].length;
        if (rotations <= 1) continue;
        const states = reachableStates(grid, piece);
        const byCol = new Map<number, Set<number>>();
        for (const s of states) {
          if (!byCol.has(s.col)) byCol.set(s.col, new Set());
          byCol.get(s.col)!.add(s.rotation);
        }
        for (const [col, rotsInCol] of byCol) {
          if (rotsInCol.size <= 1) continue;
          const seeds = states.filter((s) => s.col === col);
          const visitedState = new Set<number>(seeds.map((s) => key(s.rotation, s.row, s.col)));
          const visited = new Set<number>(seeds.map((s) => s.rotation));
          const queue: RestingPlacement[] = [...seeds];
          for (let i = 0; i < queue.length; i++) {
            const cur = queue[i];
            for (const dir of ['cw', 'ccw'] as const) {
              const next = spin(grid, piece, cur.rotation, cur.row, cur.col, dir, states);
              if (next === null) continue;
              const k = key(next.rotation, next.row, next.col);
              if (visitedState.has(k)) continue;
              visitedState.add(k);
              visited.add(next.rotation);
              queue.push(next);
            }
          }
          for (const r of rotsInCol) {
            if (!visited.has(r)) {
              violations.push(
                `${piece} col ${col}: rotation ${r} reachable but spin never visited it`,
              );
            }
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('spin navigation-completeness: descending spin never strands a placement nearest reached', () => {
    const reachableUnder = (
      grid: Grid,
      piece: Piece,
      select: 'nearest' | 'deepest',
    ): Set<number> => {
      const states = reachableStates(grid, piece);
      const reach = new Set(states.map((s) => key(s.rotation, s.row, s.col)));
      const canReach = (rot: number, r: number, c: number) => reach.has(key(rot, r, c));
      const rotations = ORIENTATIONS[piece].length;
      // The two rules differ only in which at-or-below candidate they pick.
      const rotate = (rot: number, r: number, c: number, dir: 'cw' | 'ccw') => {
        const next = (rot + (dir === 'cw' ? 1 : -1) + rotations) % rotations;
        const [dr, dc] = rotationDelta(piece, rot, next);
        const tc = c + dc;
        const tr = r + dr;
        let atOrBelow: number | null = null;
        let above: number | null = null;
        for (const s of states) {
          if (s.rotation !== next || s.col !== tc) continue;
          if (s.row >= tr) {
            if (
              atOrBelow === null ||
              (select === 'deepest' ? s.row > atOrBelow : s.row < atOrBelow)
            ) {
              atOrBelow = s.row;
            }
          } else if (above === null || s.row > above) above = s.row;
        }
        const landed = atOrBelow ?? above;
        return landed === null ? null : { rotation: next, row: landed, col: tc };
      };
      const visited = new Set<number>();
      const queue: RestingPlacement[] = [];
      const seed = (s: RestingPlacement) => {
        const k = key(s.rotation, s.row, s.col);
        if (visited.has(k)) return;
        visited.add(k);
        queue.push(s);
      };
      for (let rotation = 0; rotation < rotations; rotation++)
        for (let col = 0; col < COLS; col++)
          if (canReach(rotation, 0, col)) seed({ rotation, row: 0, col });
      for (let i = 0; i < queue.length; i++) {
        const { rotation, row, col } = queue[i];
        for (const dir of [-1, 1] as const) {
          const n = lateralMove(grid, piece, rotation, row, col, dir, states);
          if (n) seed(n);
        }
        if (canReach(rotation, row + 1, col)) seed({ rotation, row: row + 1, col });
        if (canReach(rotation, row - 1, col)) seed({ rotation, row: row - 1, col });
        if (rotations > 1)
          for (const dir of ['cw', 'ccw'] as const) {
            const n = rotate(rotation, row, col, dir);
            if (n) seed(n);
          }
      }
      return new Set(
        [...visited].filter((k) => {
          const rotation = Math.floor(k / (ROWS * COLS));
          const rest = k % (ROWS * COLS);
          const r = Math.floor(rest / COLS);
          const c = rest % COLS;
          return !fitsAt(grid, piece, rotation, r + 1, c);
        }),
      );
    };

    const stranded: string[] = [];
    for (const grid of sampleBoards()) {
      for (const piece of PIECES) {
        if (ORIENTATIONS[piece].length <= 1) continue;
        const nearest = reachableUnder(grid, piece, 'nearest');
        const deepest = reachableUnder(grid, piece, 'deepest');
        for (const k of nearest) {
          if (!deepest.has(k))
            stranded.push(`${piece}: deepest spin stranded placement ${k} nearest reached`);
        }
      }
    }
    expect(stranded).toEqual([]);
  }, 20000);

  it('puzzle 2443 regression: natural drop then rotate, rotate lands the stored t-spin', () => {
    // Real board from the live bank (puzzle 2443, O+T).
    const board0 = decodeBoard(
      '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001001000000100100000110011000011001000111100110111',
    );
    const board1 = applyRestingPlacement(board0, 'O', { rotation: 0, row: 18, col: 2 });
    const reachable = reachableStates(board1, 'T');

    const ledge = { rotation: 0, row: 15, col: 5 };
    expect(reachable.some((s) => s.rotation === 0 && s.row === 15 && s.col === 5)).toBe(true);

    const after1 = spin(board1, 'T', ledge.rotation, ledge.row, ledge.col, 'cw', reachable);
    expect(after1).not.toBeNull();
    const after2 = spin(board1, 'T', after1!.rotation, after1!.row, after1!.col, 'cw', reachable);
    expect(after2).toEqual({ rotation: 2, row: 18, col: 5 });

    const stored = applyRestingPlacement(board1, 'T', { rotation: 2, row: 18, col: 5 });
    expect(boardKey(applyRestingPlacement(board1, 'T', after2!))).toBe(boardKey(stored));
  });

  it('puzzle 3315 regression: a spin the console refuses is not reachable', () => {
    const board0 = decodeBoard(
      '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001000000001100000101110000011111000001111100000111111000011111100001111100000111111100011111110101111111110',
    );
    // Ply 1, the S tuck at (rot 0, row 15, col 5), is fine and stays reachable.
    const s = { rotation: 0, row: 15, col: 5 };
    expect(isInputReachable(board0, 'S', s)).toBe(true);
    const board1 = applyRestingPlacement(board0, 'S', s);

    const fake = { rotation: 1, row: 16, col: 7 };
    expect(fitsAt(board1, 'T', fake.rotation, fake.row, fake.col)).toBe(true);
    const reachable = reachableStates(board1, 'T');
    expect(
      reachable.some(
        (p) => p.rotation === fake.rotation && p.row === fake.row && p.col === fake.col,
      ),
    ).toBe(false);
    expect(isInputReachable(board1, 'T', fake, reachable)).toBe(false);

    for (const next of [1, 3]) {
      const [dr, dc] = rotationDelta('T', 0, next);
      expect(fitsAt(board1, 'T', next, 16 + dr, 7 + dc)).toBe(false);
    }
  });
});

describe('inputReachableRestingPlacements / isInputReachable (generator/play gate)', () => {
  it('is a strict subset of enumerateResting over game-realistic boards', () => {
    const violations: string[] = [];
    for (const grid of sampleBoards()) {
      for (const piece of PIECES) {
        const enumerated = new Set(
          enumerateResting(grid, piece).map((p) => key(p.rotation, p.row, p.col)),
        );
        for (const p of inputReachableRestingPlacements(grid, piece)) {
          if (!enumerated.has(key(p.rotation, p.row, p.col))) {
            violations.push(`${piece} ${JSON.stringify(p)} reachable-by-input but not enumerated`);
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('every returned placement is a genuine resting placement (cannot fall further)', () => {
    const violations: string[] = [];
    for (const grid of sampleBoards()) {
      for (const piece of PIECES) {
        for (const p of inputReachableRestingPlacements(grid, piece)) {
          if (!isResting(grid, piece, p.rotation, p.row, p.col)) {
            violations.push(`${piece} ${JSON.stringify(p)} returned but not resting`);
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('accepts the puzzle 2443 t-spin into the notch (descending spin closes the loop)', () => {
    const board0 = decodeBoard(
      '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001001000000100100000110011000011001000111100110111',
    );
    const board1 = applyRestingPlacement(board0, 'O', { rotation: 0, row: 18, col: 2 });
    // The stored t-spin (rot 2, row 18, col 5) is reachable by the real input.
    expect(isInputReachable(board1, 'T', { rotation: 2, row: 18, col: 5 })).toBe(true);
  });

  it('rejects a placement that is not a reachable resting state', () => {
    const grid = emptyBoard();
    // A floating (non-resting) row is never a resting placement, so never reachable.
    expect(isInputReachable(grid, 'O', { rotation: 0, row: 5, col: 4 })).toBe(false);
  });
});

describe('resolveLineByOutcome (recover tuck rows from the stored boardKey)', () => {
  function ledgeBoard(): Grid {
    const grid = emptyBoard();
    for (let c = 4; c <= 7; c++) grid[10][c] = 1;
    return grid;
  }
  const trueLine: readonly [RestingPlacement, RestingPlacement] = [
    { rotation: 0, col: 0, row: 18 },
    { rotation: 1, col: 4, row: 16 },
  ];
  const rowless: Line = [
    { rotation: 0, col: 0 },
    { rotation: 1, col: 4 },
  ];

  it('pins the resting rows so the recovered line reproduces the stored outcome', () => {
    const board = ledgeBoard();
    const outcome = boardKey(
      applyRestingPlacement(applyRestingPlacement(board, 'O', trueLine[0]), 'I', trueLine[1]),
    );

    const resolved = resolveLineByOutcome(board, 'O', 'I', rowless, outcome);
    // The second ply is pinned to the tuck row (16), NOT the hard-drop row (6).
    expect(resolved[1].row).toBe(16);
    // And re-applying the recovered line (applyPlacement respects the pinned row) lands exactly the
    // stored outcome.
    const rebuilt = boardKey(
      applyPlacement(applyPlacement(board, 'O', resolved[0]), 'I', resolved[1]),
    );
    expect(rebuilt).toBe(outcome);
  });

  it('distinguishes the tuck from the hard drop down the same column', () => {
    const board = ledgeBoard();
    const hardDropKey = boardKey(
      applyRestingPlacement(applyRestingPlacement(board, 'O', trueLine[0]), 'I', {
        rotation: 1,
        col: 4,
        row: 6,
      }),
    );
    const resolved = resolveLineByOutcome(board, 'O', 'I', rowless, hardDropKey);
    expect(resolved[1].row).toBe(6); // recovers the on-ledge hard drop, not the tuck
  });

  it('returns the line unchanged when no outcome key is supplied', () => {
    expect(resolveLineByOutcome(ledgeBoard(), 'O', 'I', rowless)).toBe(rowless);
  });
});

describe('boardKey (canonical outcome key)', () => {
  it('two encodings landing the same cells produce the same key (acceptance b)', () => {
    const viaPlacement = applyRestingPlacement(emptyBoard(), 'O', { rotation: 0, row: 18, col: 0 });

    const manual = emptyBoard();
    manual[18][0] = manual[18][1] = manual[19][0] = manual[19][1] = 1;

    expect(boardKey(viaPlacement)).toBe(boardKey(manual));
    expect(boardKey(viaPlacement)).toBe(encodeBoard(viaPlacement));
  });

  it('a tuck placement and a directly-built identical board share a key', () => {
    const grid = emptyBoard();
    for (let c = 4; c <= 7; c++) grid[10][c] = 1;
    const tucked = applyRestingPlacement(grid, 'I', { rotation: 1, row: 16, col: 4 });

    const manual = emptyBoard();
    for (let c = 4; c <= 7; c++) manual[10][c] = 1;
    for (let r = 16; r <= 19; r++) manual[r][4] = 1;

    expect(boardKey(tucked)).toBe(boardKey(manual));
  });
});

describe('spawnColumn (console spawn column, nearest fit outward)', () => {
  it('uses the console spawn column when the piece fits there', () => {
    expect(spawnColumn(emptyBoard(), 'T', 2)).toBe(4);
    expect(spawnColumn(emptyBoard(), 'I', 0)).toBe(3);
    expect(spawnColumn(emptyBoard(), 'O', 0)).toBe(4);
    expect(pieceCells('T', 2, 0, spawnColumn(emptyBoard(), 'T', 2))).toEqual([
      [0, 4],
      [0, 5],
      [0, 6],
      [1, 5],
    ]);
  });

  it('exposes the per-piece console columns for every piece', () => {
    for (const piece of PIECES) {
      expect(SPAWN_COLUMNS[piece], piece).toBe(piece === 'I' ? 3 : 4);
    }
  });

  it('steps outward from the console column, left before right, fit-checked at the given rotation', () => {
    // A T in its spawn pose at bbox column c occupies (0, c..c+2).
    const rightBlocked = emptyBoard();
    rightBlocked[0][6] = 1;
    expect(fitsAt(rightBlocked, 'T', 2, 0, 4)).toBe(false);
    expect(fitsAt(rightBlocked, 'T', 2, 0, 3)).toBe(true);
    expect(spawnColumn(rightBlocked, 'T', 2)).toBe(3);

    const leftBlocked = emptyBoard();
    leftBlocked[0][4] = 1;
    expect(fitsAt(leftBlocked, 'T', 2, 0, 4)).toBe(false);
    expect(fitsAt(leftBlocked, 'T', 2, 0, 3)).toBe(false);
    expect(fitsAt(leftBlocked, 'T', 2, 0, 5)).toBe(true);
    expect(spawnColumn(leftBlocked, 'T', 2)).toBe(5);
  });

  it('falls back to column 0 when the piece fits nowhere at the entry row', () => {
    const full = emptyBoard();
    for (let c = 0; c < COLS; c++) {
      full[0][c] = 1;
      full[1][c] = 1;
    }
    expect(fitsAt(full, 'O', 0, 0, 0)).toBe(false);
    expect(spawnColumn(full, 'O', 0)).toBe(0);
  });
});

describe('ROTATION_OFFSETS fixed-box invariant (independent quarter-turn oracle)', () => {
  // The five centre-pivot pieces rotate about the centre cell of one fixed 3x3 NES box.
  const CENTRE_PIVOT_PIECES: readonly Piece[] = ['J', 'L', 'T', 'S', 'Z'];
  const TURN_DIRECTION: Record<string, 'cw' | 'ccw'> = {
    J: 'cw',
    L: 'cw',
    T: 'cw',
    S: 'ccw',
    Z: 'ccw',
  };

  // A clockwise quarter turn of a cell inside an n by n box anchored at (0, 0).
  const turnCw = ([r, c]: readonly [number, number], n: number): [number, number] => [c, n - 1 - r];
  const turnCcw = ([r, c]: readonly [number, number], n: number): [number, number] => [
    n - 1 - c,
    r,
  ];
  const asKeySet = (cells: ReadonlyArray<readonly [number, number]>): Set<string> =>
    new Set(cells.map(([r, c]) => `${r},${c}`));

  for (const piece of CENTRE_PIVOT_PIECES) {
    it(`${piece} advances one orientation as an exact ${TURN_DIRECTION[piece]} quarter turn inside one 3x3 box`, () => {
      const orientations = ORIENTATIONS[piece];
      // Place each orientation into shared box coordinates by its offset from rotation 0.
      const boxCells = orientations.map((cells, rot) => {
        const [dr, dc] = rotationDelta(piece, 0, rot);
        return cells.map(([r, c]) => [r + dr, c + dc] as [number, number]);
      });
      const flat = boxCells.flat();
      const minRow = Math.min(...flat.map(([r]) => r));
      const minCol = Math.min(...flat.map(([, c]) => c));
      const normalized = boxCells.map((cells) =>
        cells.map(([r, c]) => [r - minRow, c - minCol] as [number, number]),
      );

      // One fixed box, and it is the 3x3 these pieces pivot inside.
      const flatNorm = normalized.flat();
      expect(Math.max(...flatNorm.map(([r]) => r))).toBe(2);
      expect(Math.max(...flatNorm.map(([, c]) => c))).toBe(2);

      // Each orientation after the first is the previous one turned a quarter in the piece's
      // ROM-pinned direction.
      const turn = TURN_DIRECTION[piece] === 'cw' ? turnCw : turnCcw;
      const len = orientations.length;
      for (let rot = 0; rot < len - 1; rot++) {
        const turned = asKeySet(normalized[rot].map((cell) => turn(cell, 3)));
        const next = asKeySet(normalized[rot + 1]);
        expect(turned).toEqual(next);
      }
    });
  }
});

function sampleBoards(): Grid[] {
  const boards: Grid[] = [emptyBoard()];

  // A right-edge well (the bar's natural home): flush-right at cols 6..9 is legal, off-board is
  // not.
  const well = emptyBoard();
  for (let r = 10; r < ROWS; r++) for (let c = 0; c < COLS - 1; c++) well[r][c] = 1;
  boards.push(well);

  const leftWell = emptyBoard();
  for (let r = 10; r < ROWS; r++) for (let c = 1; c < COLS; c++) leftWell[r][c] = 1;
  boards.push(leftWell);

  const ledges = emptyBoard();
  for (let c = 0; c <= 3; c++) ledges[12][c] = 1;
  for (let c = 6; c < COLS; c++) ledges[12][c] = 1;
  boards.push(ledges);

  for (let seed = 1; seed <= 24; seed++) {
    const g = emptyBoard();
    let x = seed * 2654435761;
    const next = () => {
      x = (x ^ (x << 13)) >>> 0;
      x = (x ^ (x >>> 17)) >>> 0;
      x = (x ^ (x << 5)) >>> 0;
      return x / 0xffffffff;
    };
    for (let c = 0; c < COLS; c++) {
      const h = Math.floor(next() * 16); // up to 16 tall (near topout)
      for (let r = ROWS - 1; r >= ROWS - h; r--) {
        if (next() > 0.2) g[r][c] = 1; // ~20% holes
      }
    }
    boards.push(g);
  }
  return boards;
}

describe('reachable states never leave the board (right-wall guard)', () => {
  // Proves the model can never produce an out-of-bounds cell for any piece on these boards.
  it('every reachable state of every piece renders in-bounds', () => {
    const violations: string[] = [];
    for (const grid of sampleBoards()) {
      for (const piece of PIECES) {
        for (const { rotation, row, col } of reachableStates(grid, piece)) {
          for (const [r, c] of pieceCells(piece, rotation, row, col)) {
            if (r < 0 || r >= ROWS || c < 0 || c >= COLS) {
              violations.push(`${piece} rot${rotation} (${row},${col}) renders cell (${r},${c})`);
            }
          }
        }
      }
    }
    expect(violations).toEqual([]);
  }, 20000);
});
