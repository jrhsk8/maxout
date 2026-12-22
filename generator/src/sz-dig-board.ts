/** Constructive S-spin / Z-spin dig board source. */

import {
  applyRestingPlacement,
  boardMetrics,
  cellCount,
  cloneBoard,
  emptyBoard,
  type Grid,
  inputReachableRestingPlacements,
  isBuildableStartBoard,
  isNaturalBoard,
  maneuver,
  ORIENTATIONS,
  type Piece,
  pieceCells,
  type PuzzleTag,
  type RestingPlacement,
  SPIN_TAG,
} from '@trainer/core';

import { carveOGap } from './banks/o-gap.js';
import { pick, randInt, type RandomSource, range, shuffle } from './banks/rand.js';
import { stackShape, towerColumns } from './banks/stack-shape.js';
import { presumedFollowUp } from './pipeline/recipe-aim.js';

const FOLLOW_PIECES: readonly Piece[] = ['O', 'I', 'T', 'J', 'L', 'S', 'Z'];

export type DigFraming = 'dig-first' | 'dig-second';

export interface SZDigSpin {
  board: Grid;
  piece1: Piece;
  piece2: Piece;
  framing: DigFraming;
  /** The digging piece, i.e. `piece1` or `piece2` per `framing`. */
  digPiece: Piece;
  tag: PuzzleTag;
  placement: RestingPlacement;
  /** The other ply's placement: the filler's drop, or the O's refill. */
  fillerPlacement: RestingPlacement;
}

const MAX_HOLES = 6;

export function constructSZDigSpin(random: RandomSource = Math.random): SZDigSpin | null {
  const piece: Piece = random() < 0.5 ? 'S' : 'Z';
  const rotation = randInt(ORIENTATIONS[piece].length, random);
  const shape = ORIENTATIONS[piece][rotation];
  const height = Math.max(...shape.map(([r]) => r)) + 1;
  const width = Math.max(...shape.map(([, c]) => c)) + 1;
  const baseRow = 20 - height; // flush at the floor, so the bottom row is the one that clears
  const baseCol = randInt(10 - width + 1, random);
  const cells = pieceCells(piece, rotation, baseRow, baseCol);
  const filled = new Set(cells.map(([r, c]) => r * 10 + c));
  const cols = [...new Set(cells.map(([, c]) => c))];
  const minCol = Math.min(...cols);
  const maxCol = Math.max(...cols);

  // The column the piece comes down before it rotates in.
  const ventOptions = [minCol - 1, maxCol + 1].filter((c) => c >= 0 && c <= 9);
  if (!ventOptions.length) return null;
  const vent = pick(ventOptions, random);

  const stackCols: number[] = [];
  for (let c = 0; c < 10; c++) if (!cols.includes(c) && c !== vent) stackCols.push(c);

  const base = emptyBoard();
  for (let r = baseRow; r <= 19; r++)
    for (let c = 0; c < 10; c++)
      if (!filled.has(r * 10 + c) && !(c === vent && r < 19)) base[r][c] = 1;

  const extra = stackShape(base, {
    stackCols,
    flanks: [minCol - 1, maxCol + 1].filter((c) => stackCols.includes(c)),
    depth: 1 + randInt(3, random),
    well: random() < 0.5,
    random,
  });
  if (!extra) return null;
  for (const [c, rows] of extra) for (let k = 0; k < rows; k++) base[baseRow - 1 - k][c] = 1;

  // The roof covers the pocket, so the answer is a dig and not a drop.
  const roofRow = baseRow - 1;
  const roofs: number[][] = [];
  if (roofRow >= 0) {
    if ((extra.get(minCol - 1) ?? 0) >= 1)
      for (let end = minCol; end <= maxCol; end++)
        roofs.push(range(minCol, end).filter((c) => c !== vent));
    if ((extra.get(maxCol + 1) ?? 0) >= 1)
      for (let start = maxCol; start >= minCol; start--)
        roofs.push(range(start, maxCol).filter((c) => c !== vent));
  }

  for (const roof of shuffle(
    roofs.filter((r) => r.length > 0),
    random,
  )) {
    const board = cloneBoard(base);
    for (const c of roof) board[roofRow][c] = 1;
    // Every piece adds 4 cells, so a real board always has an even number.
    if (cellCount(board) % 2 !== 0) {
      const tallest = [...extra.entries()].sort((a, b) => b[1] - a[1])[0];
      if (!tallest) continue;
      board[baseRow - 1 - tallest[1]][tallest[0]] = 1;
    }
    if (!isBuildableStartBoard(board)) continue;
    if (!isNaturalBoard(board)) continue;
    // The roof can leave a column sticking up, so check the finished board.
    if (towerColumns(board).length > 0) continue;
    const holes = boardMetrics(board).holes;
    if (holes < 1 || holes > MAX_HOLES) continue;
    // Making the pocket doesn't mean a piece can get in, so check.
    const dig = findDigSpin(board, holes, random);
    if (!dig) continue;
    const framed = random() < 0.5 ? digFirst(board, dig, random) : digSecond(board, dig);
    if (framed) return framed;
    const fallback = digFirst(board, dig, random);
    if (fallback) return fallback;
  }
  return null;
}

/** The answer's two plies in playing order, whichever ply digs. */
export function digLine(dig: SZDigSpin): { p1: RestingPlacement; p2: RestingPlacement } {
  return dig.framing === 'dig-first'
    ? { p1: dig.placement, p2: dig.fillerPlacement }
    : { p1: dig.fillerPlacement, p2: dig.placement };
}

/** The dig as piece 1, with a filler piece stacking after it. */
function digFirst(board: Grid, dig: DigSpin, random: RandomSource): SZDigSpin | null {
  const follow = pick([...FOLLOW_PIECES], random);
  const after = applyRestingPlacement(board, dig.piece, dig.placement);
  // The place a player would put it.
  const fillerPlacement = presumedFollowUp(after, follow);
  if (!fillerPlacement) return null;
  return {
    board,
    piece1: dig.piece,
    piece2: follow,
    framing: 'dig-first',
    digPiece: dig.piece,
    tag: dig.tag,
    placement: dig.placement,
    fillerPlacement,
  };
}

/** The O goes first and fills a hole made for it. */
function digSecond(board: Grid, dig: DigSpin): SZDigSpin | null {
  const footprint = new Set(
    pieceCells(dig.piece, dig.placement.rotation, dig.placement.row, dig.placement.col).map(
      ([r, c]) => r * 10 + c,
    ),
  );
  const carved = carveOGap(board, footprint);
  if (!carved) return null;
  // That can leave a column standing alone, so check again.
  if (towerColumns(carved.board0).length > 0) return null;
  return {
    board: carved.board0,
    piece1: 'O',
    piece2: dig.piece,
    framing: 'dig-second',
    digPiece: dig.piece,
    tag: dig.tag,
    placement: dig.placement,
    fillerPlacement: carved.oPlacement,
  };
}

/** A dig-spin the board hosts, before either framing is chosen. */
interface DigSpin {
  piece: Piece;
  tag: PuzzleTag;
  placement: RestingPlacement;
}

const DIG_SPIN_PIECES: readonly Piece[] = ['S', 'Z'];

function findDigSpin(board: Grid, holes: number, random: RandomSource): DigSpin | null {
  for (const piece of shuffle(DIG_SPIN_PIECES, random)) {
    // Shuffled, or every board would use the same spot.
    for (const placement of shuffle(inputReachableRestingPlacements(board, piece), random)) {
      if (maneuver(board, piece, placement) !== 'spin') continue;
      const after = applyRestingPlacement(board, piece, placement);
      if ((cellCount(board) + 4 - cellCount(after)) / 10 < 1) continue;
      if (boardMetrics(after).holes >= holes) continue;
      return { piece, tag: SPIN_TAG[piece]!, placement };
    }
  }
  return null;
}
