/** Gets boards by playing the engine with some random moves thrown in. */

import {
  applyPlacement,
  applyPlacementColored,
  cloneBoard,
  cloneColorGrid,
  type ColorGrid,
  COLS,
  emptyBoard,
  emptyColorGrid,
  type Grid,
  ORIENTATIONS,
  type Piece,
  PIECE_GROUP,
  PIECES,
  type Placement,
} from '@trainer/core';

import type { EngineMove, MoveQuery } from '../engine/client.js';
import type { BoardSource, Candidate } from './board-source.js';

export function gridsEqual(a: Grid, b: Grid): boolean {
  if (a.length !== b.length) return false;
  for (let row = 0; row < a.length; row++) {
    if (a[row].length !== b[row].length) return false;
    for (let col = 0; col < a[row].length; col++) {
      if (a[row][col] !== b[row][col]) return false;
    }
  }
  return true;
}

export function toHardDropPlacement(before: Grid, piece: Piece, after: Grid): Placement | null {
  const rotations = ORIENTATIONS[piece].length;
  for (let rotation = 0; rotation < rotations; rotation++) {
    for (let col = 0; col < COLS; col++) {
      let result: Grid;
      try {
        result = applyPlacement(before, piece, { rotation, col });
      } catch {
        continue;
      }
      if (gridsEqual(result, after)) return { rotation, col };
    }
  }
  return null;
}

export interface MoveEngine {
  getBestMove(query: MoveQuery): Promise<EngineMove | null>;
}

export interface SelfPlayConfig {
  level: number;
  /** Minimum number of pieces placed before snapshotting. */
  minDepth: number;
  /** Maximum number of pieces placed before snapshotting. */
  maxDepth: number;
  /** How often it makes a mistake on purpose, the way people do. */
  noiseRate: number;
  inputFrameTimeline: string;
}

const DEFAULT_CONFIG: SelfPlayConfig = {
  level: 18,
  minDepth: 6,
  maxDepth: 24,
  // More than this and most boards are too messy to use.
  noiseRate: 0.08,
  inputFrameTimeline: 'X.....',
};

/** A misdrop, a wrong rotation, or a burn that was too early. */
export function humanErrorMove(
  board: Grid,
  piece: Piece,
  intended: Placement | null,
  rng: () => number,
): Placement | null {
  const legal = enumerateLegalMoves(board, piece);
  if (legal.length === 0) return null;
  const pick = (moves: Placement[]): Placement => moves[Math.floor(rng() * moves.length)];
  if (intended) {
    const modes = ['misdrop', 'rotation', 'burn'];
    for (let i = modes.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [modes[i], modes[j]] = [modes[j], modes[i]];
    }
    const cells = (g: Grid): number => g.flat().filter(Boolean).length;
    for (const mode of modes) {
      let candidates: Placement[] = [];
      if (mode === 'misdrop') {
        candidates = legal.filter(
          (m) => m.rotation === intended.rotation && Math.abs(m.col - intended.col) === 1,
        );
      } else if (mode === 'rotation') {
        candidates = legal.filter(
          (m) => m.col === intended.col && m.rotation !== intended.rotation,
        );
      } else {
        const before = cells(board);
        candidates = legal.filter((m) => {
          if (m.rotation === intended.rotation && m.col === intended.col) return false;
          return before + 4 - cells(applyPlacement(board, piece, m)) >= 10; // clears at least one line
        });
      }
      if (candidates.length > 0) return pick(candidates);
    }
  }
  return pick(legal);
}

export function enumerateLegalMoves(board: Grid, piece: Piece): Placement[] {
  const moves: Placement[] = [];
  const rotations = ORIENTATIONS[piece].length;
  for (let rotation = 0; rotation < rotations; rotation++) {
    for (let col = 0; col < COLS; col++) {
      try {
        applyPlacement(board, piece, { rotation, col });
        moves.push({ rotation, col });
      } catch {
        // It doesn't fit there.
      }
    }
  }
  return moves;
}

export class SelfPlayBoardSource implements BoardSource {
  private readonly engine: MoveEngine;
  private readonly rng: () => number;
  private readonly config: SelfPlayConfig;

  constructor(
    engine: MoveEngine,
    rng: () => number = Math.random,
    config: Partial<SelfPlayConfig> = {},
  ) {
    this.engine = engine;
    this.rng = rng;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  private randomPiece(): Piece {
    return PIECES[Math.floor(this.rng() * PIECES.length)];
  }

  private randomLegalMove(board: Grid, piece: Piece): Placement | null {
    const moves = enumerateLegalMoves(board, piece);
    if (moves.length === 0) return null;
    return moves[Math.floor(this.rng() * moves.length)];
  }

  async next(): Promise<Candidate> {
    const { level, minDepth, maxDepth, noiseRate, inputFrameTimeline } = this.config;
    const depth = minDepth + Math.floor(this.rng() * (maxDepth - minDepth + 1));

    // One more, so the board has a next piece.
    const sequence: Piece[] = Array.from({ length: depth + 2 }, () => this.randomPiece());

    let board = emptyBoard();
    let colors: ColorGrid = emptyColorGrid();
    const lines = 0;

    for (let i = 0; i < depth; i++) {
      const current = sequence[i];
      const next = sequence[i + 1];
      const isError = this.rng() < noiseRate;

      // Work out where the piece went, so the colors can follow.
      let intended: Placement | null = null;
      const move = await this.engine.getBestMove({
        board,
        currentPiece: current,
        nextPiece: next,
        level,
        lines,
        inputFrameTimeline,
      });
      if (move) intended = toHardDropPlacement(board, current, move.board);

      const placement = isError
        ? humanErrorMove(board, current, intended, this.rng)
        : (intended ?? this.randomLegalMove(board, current));
      if (!placement) break; // topped out, so snapshot what has been built so far

      const applied = applyPlacementColored(
        board,
        colors,
        current,
        placement,
        PIECE_GROUP[current],
      );
      board = applied.board;
      colors = applied.colors;
    }

    return {
      board: cloneBoard(board),
      colors: cloneColorGrid(colors),
      currentPiece: sequence[sequence.length - 2],
      nextPiece: sequence[sequence.length - 1],
      level,
      lines,
    };
  }
}
