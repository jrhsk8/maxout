/** Builds boards where the best move is a spin that clears lines. */

import { pathToFileURL } from 'node:url';

import {
  applyRestingPlacement,
  boardKey,
  cellCount,
  cloneBoard,
  emptyBoard,
  enumerateResting,
  type Grid,
  isBuildableStartBoard,
  isInputReachable,
  isNaturalBoard,
  isResting,
  maneuver,
  ORIENTATIONS,
  type Piece,
  pieceCells,
  type PuzzleTag,
  type RestingPlacement,
  SPIN_TAG,
} from '@trainer/core';

import { pick, randInt, type RandomSource, shuffle } from './banks/rand.js';
import { stackShape, towerColumns } from './banks/stack-shape.js';
import { renderBoard } from './board-display.js';
import { recipeForLine } from './pipeline/recipe.js';
import { presumedFollowUp } from './pipeline/recipe-aim.js';

export const FORCED_SPIN_PIECES: readonly Piece[] = ['T', 'J', 'L'];

export type SpinFraming = 'spin-first' | 'spin-second';

const FILLER_PIECES: readonly Piece[] = ['O', 'I', 'T', 'J', 'L', 'S', 'Z'];

export interface ForcedSpin {
  kind: string; // e.g. 't-spin', 'j-spin', 'l-spin'
  board: Grid;
  piece1: Piece;
  piece2: Piece;
  framing: SpinFraming;
  /** The spinning piece, i.e. `piece1` or `piece2` per `framing`. */
  spinPiece: Piece;
  slotCol: number; // the pocket column, for the per-column variety cap
  p1: RestingPlacement;
  p2: RestingPlacement;
  p1_key: string;
  full_key: string;
  clears: number;
  tag: PuzzleTag; // the per-piece spin tag, e.g. 'j-spin'
}

function twoRowRotations(piece: Piece): number[] {
  const out: number[] = [];
  ORIENTATIONS[piece].forEach((cells, rot) => {
    const rows = new Set(cells.map(([r]) => r));
    if (rows.size === 2) out.push(rot);
  });
  return out;
}

/** For asking for a kind of answer we don't have enough of. */
export interface ForcedSpinOptions {
  framing?: SpinFraming;
  /** Rows the pocket sits below the stack flanking it (1..2). */
  depth?: number;
  well?: boolean;
  random?: RandomSource;
}

/** Null when this try didn't work. */
export function constructForcedSpin(
  spinPiece: Piece,
  opts: ForcedSpinOptions = {},
): ForcedSpin | null {
  const tag = SPIN_TAG[spinPiece];
  const random = opts.random ?? Math.random;
  if (!tag) return null;
  const rots = twoRowRotations(spinPiece);
  if (!rots.length) return null;
  const R = pick(rots, random);
  const shape = ORIENTATIONS[spinPiece][R];
  const w = Math.max(...shape.map(([, c]) => c)) + 1;
  const baseRow = 18; // span rows 18..19 (the two rows that clear)
  const baseCol = randInt(10 - w + 1, random);
  const F = pieceCells(spinPiece, R, baseRow, baseCol);
  const Fkey = new Set(F.map(([r, c]) => r * 10 + c));
  const Fcols = [...new Set(F.map(([, c]) => c))];
  const minC = Math.min(...Fcols);
  const maxC = Math.max(...Fcols);

  const framing = opts.framing ?? (random() < 0.5 ? 'spin-first' : 'spin-second');
  const depth = opts.depth ?? 1 + randInt(2, random);
  const filler = pick([...FILLER_PIECES], random);

  // Two columns for the O to finish the rows.
  let gap: number[] = [];
  if (framing === 'spin-second') {
    const gOpts: number[] = [];
    for (let g = 0; g < 9; g++) if (!Fcols.includes(g) && !Fcols.includes(g + 1)) gOpts.push(g);
    if (!gOpts.length) return null;
    const g = pick(gOpts, random);
    gap = [g, g + 1];
  }

  const open = new Set<number>([...Fcols, ...gap]);
  const stackCols: number[] = [];
  for (let c = 0; c < 10; c++) if (!open.has(c)) stackCols.push(c);
  const flanks = [minC - 1, maxC + 1].filter((c) => c >= 0 && c < 10 && !open.has(c));
  if (!flanks.length) return null;

  const base = emptyBoard();
  for (const rr of [18, 19])
    for (let c = 0; c < 10; c++) if (!Fkey.has(rr * 10 + c) && !gap.includes(c)) base[rr][c] = 1;

  // Fill from the bottom up, so nothing gets covered.
  const extra = stackShape(base, {
    stackCols,
    flanks,
    depth,
    well: opts.well ?? random() < 0.5,
    random,
  });
  if (!extra) return null;
  for (const [c, rows] of extra) for (let k = 0; k < rows; k++) base[17 - k][c] = 1;

  const roofCands: Array<[number, number]> = [];
  for (let c = Math.max(0, minC - 1); c <= Math.min(9, maxC + 1); c++) {
    for (let r = 16; r <= 17; r++) if (!Fkey.has(r * 10 + c) && !base[r][c]) roofCands.push([r, c]);
  }
  const roofs: Array<Array<[number, number]>> = [];
  for (const a of roofCands) roofs.push([a]);
  for (let i = 0; i < roofCands.length; i++)
    for (let j = i + 1; j < roofCands.length; j++) roofs.push([roofCands[i], roofCands[j]]);

  for (const roof of shuffle(roofs, random)) {
    const board = cloneBoard(base);
    for (const [r, c] of roof) board[r][c] = 1;
    if (!isBuildableStartBoard(board)) continue;
    if (!isNaturalBoard(board)) continue; // A roof cell floating off the stack is not a real board.
    // The roof can leave a column sticking up, so check the finished board.
    if (towerColumns(board).length > 0) continue;

    const spin: RestingPlacement = { rotation: R, row: baseRow, col: baseCol };
    if (framing === 'spin-first') {
      if (!isResting(board, spinPiece, spin.rotation, spin.row, spin.col)) continue;
      const board1 = applyRestingPlacement(board, spinPiece, spin);
      const clears = (cellCount(board) + 4 - cellCount(board1)) / 10;
      if (clears < 2) continue;
      if (maneuver(board, spinPiece, spin) !== 'spin') continue;
      if (!isInputReachable(board, spinPiece, spin)) continue;
      // The place a player would put it.
      const p2 = presumedFollowUp(board1, filler);
      if (!p2) continue;
      return {
        kind: tag,
        board,
        piece1: spinPiece,
        piece2: filler,
        framing,
        spinPiece,
        slotCol: baseCol + Math.floor(w / 2),
        p1: spin,
        p2,
        p1_key: boardKey(board1),
        full_key: boardKey(applyRestingPlacement(board1, filler, p2)),
        clears,
        tag,
      };
    }

    // Spin-second: the O hard-drops to the deepest rest in its gap column.
    const p1 = enumerateResting(board, 'O')
      .filter((p) => p.col === gap[0])
      .sort((a, b) => b.row - a.row)[0];
    if (!p1) continue;
    const board1 = applyRestingPlacement(board, 'O', p1);
    if (!isResting(board1, spinPiece, spin.rotation, spin.row, spin.col)) continue;
    const after = applyRestingPlacement(board1, spinPiece, spin);
    const clears = (cellCount(board1) + 4 - cellCount(after)) / 10;
    if (clears < 2) continue;
    if (maneuver(board1, spinPiece, spin) !== 'spin') continue;
    if (!isInputReachable(board1, spinPiece, spin)) continue;

    return {
      kind: tag,
      board,
      piece1: 'O',
      piece2: spinPiece,
      framing,
      spinPiece,
      slotCol: baseCol + Math.floor(w / 2),
      p1,
      p2: spin,
      p1_key: boardKey(board1),
      full_key: boardKey(after),
      clears,
      tag,
    };
  }
  return null;
}

async function main(): Promise<void> {
  const target = Number(process.argv[2] ?? 5);
  for (const piece of FORCED_SPIN_PIECES) {
    let found = 0;
    let tries = 0;
    const samples: ForcedSpin[] = [];
    const classes = new Map<string, number>();
    while (found < target && tries < target * 400) {
      tries++;
      const c = constructForcedSpin(piece);
      if (c) {
        found++;
        const recipe = recipeForLine(c.board, c.piece1, c.piece2, c.p1, c.p2);
        classes.set(recipe, (classes.get(recipe) ?? 0) + 1);
        if (samples.length < 1) samples.push(c);
      }
    }
    console.log(
      `${piece}-spin: ${found}/${target} forced reachable line-clearing spins in ${tries} tries`,
    );
    console.log(`  answer shapes (${classes.size}):`);
    for (const [recipe, n] of [...classes].sort((a, b) => b[1] - a[1]))
      console.log(`    ${String(n).padStart(4)}  ${recipe}`);
    for (const s of samples) {
      console.log(`  ${s.framing} rot${s.p2.rotation} slotCol=${s.slotCol} clears=${s.clears}`);
      console.log(renderBoard(s.board));
    }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
