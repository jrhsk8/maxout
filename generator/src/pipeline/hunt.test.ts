/**
 * Checks the hunter stage: the trap marker, the lookahead keep, and the hunt-run filter that stores
 * only marked finds, markers riding to the bank.
 */
import { describe, expect, it } from 'vitest';

import { applyPlacement, emptyBoard, emptyColorGrid, type Grid, holes } from '@trainer/core';
import type { NewPuzzle, Puzzle } from '@trainer/data';

import type { EngineMove, MoveQuery, RateMoveResult } from '../engine/client.js';
import type { BoardSource, Candidate } from '../selfplay/board-source.js';
import {
  assemblePuzzle,
  DEFAULT_GENERATION_CONFIG,
  generateBank,
  type GeneratorEngine,
} from './generate.js';
import { stampPuzzle } from './test-support.js';

class FixedSource implements BoardSource {
  private i = 0;
  constructor(private readonly candidates: Candidate[]) {}
  async next(): Promise<Candidate | null> {
    return this.i < this.candidates.length ? this.candidates[this.i++] : null;
  }
}

function recordingDb() {
  const stored: NewPuzzle[] = [];
  const db = {
    async insertPuzzles(puzzles: NewPuzzle[]): Promise<Puzzle[]> {
      stored.push(...puzzles);
      return puzzles.map(stampPuzzle);
    },
  };
  return { db, stored };
}

/** A pocket with a roof, so the obvious drop fails. */
function trapBoard(): Grid {
  const board = emptyBoard();
  for (let r = 15; r < 20; r++) board[r][0] = 1;
  board[16][1] = 1;
  for (let c = 1; c < 9; c++) board[19][c] = 1;
  return board;
}

function holesEngine(): GeneratorEngine {
  return {
    async getBestMove(query: MoveQuery): Promise<EngineMove | null> {
      return {
        rotation: 0,
        x: 0,
        y: 0,
        board: applyPlacement(query.board, query.currentPiece, { rotation: 0, col: 0 }),
        totalValue: 100,
      };
    },
    async rateMove(_query: MoveQuery, after: Grid): Promise<RateMoveResult> {
      return { playerValue: -100 * holes(after), bestValue: 0 };
    },
  };
}

/** Looking ahead gives a completely different answer. */
function quirkEngine(): GeneratorEngine {
  const evalValue = (after: Grid): number => {
    let v = 0;
    for (let r = 0; r < after.length; r++)
      for (let c = 0; c < after[r].length; c++) if (after[r][c]) v += r * 10 + c;
    return v;
  };
  return {
    async getBestMove(query: MoveQuery): Promise<EngineMove | null> {
      return {
        rotation: 0,
        x: 0,
        y: 0,
        board: applyPlacement(query.board, query.currentPiece, { rotation: 0, col: 0 }),
        totalValue: 100,
      };
    },
    async rateMove(_query: MoveQuery, after: Grid, options?): Promise<RateMoveResult> {
      const v = evalValue(after);
      return { playerValue: options?.playoutCount ? -100 * v : v, bestValue: 0 };
    },
  };
}

function candidateOn(board: Grid): Candidate {
  return {
    board,
    colors: emptyColorGrid(),
    currentPiece: 'O',
    nextPiece: 'O',
    level: 18,
    lines: 0,
  };
}

/** A flat 9-wide floor: every line is a plain hard drop, nothing to hunt. */
function flatBoard(): Grid {
  const board = emptyBoard();
  for (let r = 18; r < 20; r++) for (let c = 0; c < 9; c++) board[r][c] = 1;
  return board;
}

describe('trap marker', () => {
  it('marks a puzzle whose naive hard-drop line grades below the accept bar', async () => {
    const result = await assemblePuzzle(holesEngine(), candidateOn(trapBoard()));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.markers).toContain('trap');
      expect(result.puzzle.markers).toContain('trap');
    }
  });

  it('does not mark a board where the best hard-drop line is the answer', async () => {
    const result = await assemblePuzzle(holesEngine(), candidateOn(flatBoard()));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.markers).toEqual([]);
  });
});

describe('lookahead keep', () => {
  it('normal runs still reject the eval-only quirk', async () => {
    const result = await assemblePuzzle(quirkEngine(), candidateOn(flatBoard()));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(['deeper-quirk', 'eval-inversion']).toContain(result.reason);
  });

  it('hunt mode keeps the quirk, marked lookahead', async () => {
    const result = await assemblePuzzle(quirkEngine(), candidateOn(flatBoard()), {
      ...DEFAULT_GENERATION_CONFIG,
      keepLookaheadQuirks: true,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.markers).toContain('lookahead');
      expect(result.puzzle.markers).toContain('lookahead');
    }
  });
});

describe('generateBank requireMarkers', () => {
  it('stores only marked finds; unmarked survivors reject as not-hunted', async () => {
    const { db, stored } = recordingDb();
    const result = await generateBank(
      {
        source: new FixedSource([candidateOn(flatBoard()), candidateOn(trapBoard())]),
        engine: holesEngine(),
        db,
      },
      {
        targetCount: 2,
        maxCandidates: 10,
        requireMarkers: true,
        // The trap board's two covered cells need the looser hole bound.
        config: { maxHoles: 2, varietyLane: null },
      },
    );

    expect(stored).toHaveLength(1);
    expect(stored[0].markers).toContain('trap');
    expect(result.rejections['not-hunted']).toBe(1);
  });
});
