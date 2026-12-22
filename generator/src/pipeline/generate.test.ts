/** Checks the generation pipeline's assembly gates and bank-run orchestration. */
import { describe, expect, it } from 'vitest';

import {
  applyPlacement,
  applyRestingPlacement,
  decodeBoard,
  emptyBoard,
  emptyColorGrid,
  encodeBoard,
  type Grid,
  holes,
  isODoubletuck,
  isPiece,
  type Piece,
  restingLineForEntry,
  tagPuzzle,
} from '@trainer/core';
import type { NewPuzzle, Puzzle } from '@trainer/data';

import type { EngineMove, MoveQuery, RateMoveResult } from '../engine/client.js';
import { DEFAULT_BASE_URL, StackRabbitClient } from '../engine/client.js';
import { PUZZLE_DIFFICULTY_PRIOR } from '../puzzle-rating-prior.js';
import type { BoardSource, Candidate } from '../selfplay/board-source.js';
import { SelfPlayBoardSource } from '../selfplay/self-play.js';
import type { ConsensusJudge, ConsensusVerdict } from './consensus.js';
import { HARD_MAX_ACCEPTS, NEUTRAL_PUZZLE_SEED } from './difficulty.js';
import {
  assemblePuzzle,
  classifyLane,
  DEFAULT_GENERATION_CONFIG,
  generateBank,
  type GeneratorEngine,
} from './generate.js';

// --- Deterministic test doubles (no engine) ---

class FixedSource implements BoardSource {
  private i = 0;
  constructor(private readonly candidates: Candidate[]) {}
  async next(): Promise<Candidate | null> {
    return this.i < this.candidates.length ? this.candidates[this.i++] : null;
  }
}

function comboEngine(opts: { health?: number } = {}): GeneratorEngine {
  return {
    async getBestMove(query: MoveQuery): Promise<EngineMove | null> {
      return {
        rotation: 0,
        x: 0,
        y: 0,
        board: applyPlacement(query.board, query.currentPiece, { rotation: 0, col: 0 }),
        totalValue: opts.health ?? 100,
      };
    },
    async rateMove(_query: MoveQuery, after: Grid): Promise<RateMoveResult> {
      let v = 0;
      for (let r = 0; r < after.length; r++)
        for (let c = 0; c < after[r].length; c++) if (after[r][c]) v += r;
      return { playerValue: v, bestValue: 0 };
    },
  };
}

/** A fake engine that rewards buried holes: `rateMove` returns the resulting board's hole count. */
function holeyEngine(): GeneratorEngine {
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
      return { playerValue: holes(after), bestValue: 0 };
    },
  };
}

/** An engine whose eval-only rating and deeper rating disagree. */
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

function wellCandidate(): Candidate {
  const board: Grid = emptyBoard();
  for (let r = 16; r < 20; r++) for (let c = 0; c < 10; c++) if (c !== 5) board[r][c] = 1;
  return { ...sampleCandidate(), currentPiece: 'I', nextPiece: 'I', board };
}

function tallCandidate(): Candidate {
  const board: Grid = emptyBoard();
  for (let r = 20 - 14; r < 20; r++) for (let c = 0; c < 9; c++) board[r][c] = 1; // 14 tall, no holes
  return { ...sampleCandidate(), board };
}

/**
 * An engine that produces a controllable difficulty band per candidate, keyed off the candidate's
 * `lines`.
 */
function bandEngine(): GeneratorEngine {
  let n = 0;
  return {
    async getBestMove(query: MoveQuery): Promise<EngineMove | null> {
      n = 0;
      return {
        rotation: 0,
        x: 0,
        y: 0,
        board: applyPlacement(query.board, query.currentPiece, { rotation: 0, col: 0 }),
        totalValue: 100,
      };
    },
    async rateMove(query: MoveQuery, _after: Grid): Promise<RateMoveResult> {
      const i = n++;
      const mode = query.lines === 2 ? 'hard' : query.lines === 1 ? 'medium' : 'easy';
      const value =
        mode === 'easy' ? 100 : mode === 'hard' ? (i === 0 ? 1000 : 0) : i < 5 ? 1000 - i : 0;
      return { playerValue: value, bestValue: 0 };
    },
  };
}

function bandCandidate(rows: number, lines: number): Candidate {
  const board: Grid = emptyBoard();
  for (let r = 20 - rows; r < 20; r++) for (let c = 0; c < 10; c++) board[r][c] = 1;
  return { board, colors: emptyColorGrid(), currentPiece: 'O', nextPiece: 'O', level: 18, lines };
}

function recordingDb() {
  const stored: NewPuzzle[] = [];
  const order: string[] = [];
  const db = {
    async insertPuzzles(puzzles: NewPuzzle[]): Promise<Puzzle[]> {
      order.push('insert');
      stored.push(...puzzles);
      return puzzles.map((p, i) => ({
        id: `id-${i}`,
        number: i + 1,
        ...p,
        glicko: { rating: p.glicko?.rating ?? 1500, deviation: 350, volatility: 0.06 },
        colors: p.colors ?? '',
        combos: p.combos ?? { entries: [], total: 0 },
        tags: p.tags ?? [],
        markers: p.markers ?? [],
        acceptCount: p.acceptCount ?? null,
        margin: p.margin ?? null,
      }));
    },
    async deleteAllPuzzles(): Promise<number> {
      order.push('delete');
      return 99;
    },
  };
  return { db, stored, order };
}

const candidateWith = (piece1: Piece, piece2: Piece): Candidate => ({
  board: emptyBoard(),
  colors: emptyColorGrid(),
  currentPiece: piece1,
  nextPiece: piece2,
  level: 18,
  lines: 0,
});

const sampleCandidate = (): Candidate => candidateWith('O', 'O');

function holesCandidate(n: number, piece1: Piece = 'O', piece2: Piece = 'O'): Candidate {
  const board: Grid = emptyBoard();
  for (let c = n; c < 10; c++) board[19][c] = 1;
  for (let c = 0; c < n; c++) board[18][c] = 1;
  return { ...sampleCandidate(), currentPiece: piece1, nextPiece: piece2, board };
}

function holeyCandidate(): Candidate {
  const board: Grid = emptyBoard();
  for (let i = 0; i < 10; i++) {
    const row = 19 - i;
    board[row][0] = 1;
    if (row + 1 < 20) board[row + 1][0] = 0;
    board[row][2] = 1;
  }
  board[19][9] = 1;
  return { ...sampleCandidate(), board };
}

describe('assemblePuzzle combo pipeline', () => {
  it('stores a normalized top-K combo table (with boardKeys) and a difficulty seed rating', async () => {
    const result = await assemblePuzzle(comboEngine(), sampleCandidate());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const puzzle = result.puzzle;

    expect(puzzle.board).toBe(encodeBoard(emptyBoard()));
    expect(puzzle.piece1).toBe('O');
    expect(puzzle.piece2).toBe('O');

    // A ranked, de-duplicated-by-outcome combo table; rank-1 scores exactly 100.
    expect(puzzle.combos!.total).toBeGreaterThan(0);
    expect(puzzle.combos!.entries.length).toBe(Math.min(30, puzzle.combos!.total));
    expect(puzzle.combos!.entries[0].score).toBe(100);
    for (let i = 1; i < puzzle.combos!.entries.length; i++) {
      expect(puzzle.combos!.entries[i - 1].score).toBeGreaterThanOrEqual(
        puzzle.combos!.entries[i].score,
      );
    }
    expect(puzzle.combos!.entries.every((e) => /^[01]{200}$/.test(e.boardKey!))).toBe(true);

    // The optimal line is the rank-1 combo's resting (rotation, col).
    const top = puzzle.combos!.entries[0];
    expect(puzzle.optimalLine[0]).toEqual({ rotation: top.rot1, col: top.col1 });
    expect(puzzle.optimalLine[1]).toEqual({ rotation: top.rot2, col: top.col2 });

    expect(typeof puzzle.acceptCount).toBe('number');
    expect(puzzle.acceptCount!).toBeGreaterThanOrEqual(1);
    expect(typeof puzzle.margin).toBe('number');
    expect(puzzle.glicko!.rating!).toBe(NEUTRAL_PUZZLE_SEED);
    expect(puzzle.glicko!.deviation!).toBe(350);
    expect(puzzle.difficulty).toEqual(
      expect.objectContaining({
        modelVersion: 'student-t-v1',
        priorVersion: PUZZLE_DIFFICULTY_PRIOR.version,
        variance: 1.2,
      }),
    );

    expect(puzzle.colors).toHaveLength(200);

    expect(Array.isArray(puzzle.tags)).toBe(true);
    expect(puzzle.tags).toEqual(
      tagPuzzle(
        decodeBoard(puzzle.board),
        puzzle.piece1,
        puzzle.piece2,
        puzzle.combos!.entries[0],
        puzzle.combos!,
      ),
    );
    expect(puzzle.tags).toContain('clean-stacking');
  });

  it('rejects a candidate below the board-health floor', async () => {
    const result = await assemblePuzzle(comboEngine({ health: -5 }), sampleCandidate(), {
      ...DEFAULT_GENERATION_CONFIG,
      healthFloor: 0,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('board-health-floor');
  });

  it('keeps a playable board under the relaxed (fairness-only) default floor', async () => {
    // Health -5 is far above the relaxed default floor, so the board survives.
    const result = await assemblePuzzle(comboEngine({ health: -5 }), sampleCandidate());
    expect(result.ok).toBe(true);
  });

  it('rejects an obviously garbage board via the geometric pre-filter', async () => {
    const result = await assemblePuzzle(comboEngine(), holeyCandidate());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('geometry-prefilter');
  });

  it('rejects a candidate whose best swept combo buries holes a cleaner line avoids', async () => {
    const result = await assemblePuzzle(holeyEngine(), wellCandidate());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('rank1-holey');
  });

  it('rejects a near-topout start board via the re-tightened floor', async () => {
    const result = await assemblePuzzle(comboEngine(), tallCandidate());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('start-too-tall');
  });

  it('rejects a malformed start board with an odd cell count (a clipped piece)', async () => {
    // Three cells can't happen in a real game.
    const board: Grid = emptyBoard();
    board[19][0] = 1;
    board[19][1] = 1;
    board[19][2] = 1;
    const result = await assemblePuzzle(comboEngine(), { ...sampleCandidate(), board });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('malformed-board');
  });

  function doubletuckCandidate(): Candidate {
    const board: Grid = emptyBoard();
    for (let r = 12; r < 20; r++) for (const c of [0, 1]) board[r][c] = 1;
    for (let r = 13; r < 20; r++) for (let c = 2; c < 9; c++) board[r][c] = 1;
    board[12][8] = 1;
    return { ...sampleCandidate(), currentPiece: 'L', nextPiece: 'O', board };
  }

  it('rejects a candidate whose only best answer is an O doubletuck', async () => {
    // The engine crowns exactly the roofed line, so the doubletuck is the ONLY #1 answer.
    const engine: GeneratorEngine = {
      ...comboEngine(),
      async rateMove(_query: MoveQuery, after: Grid): Promise<RateMoveResult> {
        const cells: Array<[number, number]> = [
          [10, 1],
          [10, 2],
          [10, 3],
          [11, 1],
          [11, 2],
          [11, 3],
          [12, 2],
          [12, 3],
        ];
        const doubletuckLine = cells.every(([r, c]) => after[r][c]);
        return { playerValue: doubletuckLine ? 1000 : 0, bestValue: 0 };
      },
    };
    const result = await assemblePuzzle(engine, doubletuckCandidate());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('o-doubletuck-only-best');
  });

  it('keeps a doubletuck that ties with real answers, but never advertises it as the best', async () => {
    const engine: GeneratorEngine = {
      ...comboEngine(),
      async rateMove(_query: MoveQuery, after: Grid): Promise<RateMoveResult> {
        const pocket: Array<[number, number]> = [
          [11, 2],
          [11, 3],
          [12, 2],
          [12, 3],
        ];
        const pocketFilled = pocket.every(([r, c]) => after[r][c]);
        return { playerValue: pocketFilled ? 1000 : 0, bestValue: 0 };
      },
    };
    const candidate = doubletuckCandidate();
    const result = await assemblePuzzle(engine, candidate);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const line = restingLineForEntry(candidate.board, 'L', 'O', result.puzzle.combos!.entries[0]);
    expect(line).not.toBeNull();
    const board1 = applyRestingPlacement(candidate.board, 'L', line!.p1);
    expect(isODoubletuck(board1, line!.p2)).toBe(false);
    const tiedDoubletucks = result.puzzle.combos!.entries.filter((e) => {
      if (e.score < 100) return false;
      const l = restingLineForEntry(candidate.board, 'L', 'O', e);
      if (!l) return false;
      return isODoubletuck(applyRestingPlacement(candidate.board, 'L', l.p1), l.p2);
    });
    expect(tiedDoubletucks.length).toBeGreaterThan(0);
  });

  it('confirms the eval-only optimal when a deeper search agrees', async () => {
    // This engine says the same thing however far it looks, so nothing changes.
    const evalOnly = await assemblePuzzle(comboEngine(), sampleCandidate(), {
      ...DEFAULT_GENERATION_CONFIG,
      deeperConfirm: null,
    });
    const confirmed = await assemblePuzzle(comboEngine(), sampleCandidate());
    expect(evalOnly.ok && confirmed.ok).toBe(true);
    if (!evalOnly.ok || !confirmed.ok) return;
    expect(confirmed.puzzle.optimalLine).toEqual(evalOnly.puzzle.optimalLine);
  });

  it('rejects an eval-only-quirk optimal that a deeper search contradicts', async () => {
    const result = await assemblePuzzle(quirkEngine(), sampleCandidate());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('deeper-quirk');
  });

  it('accepts the same quirk candidate when the deeper-confirm gate is disabled', async () => {
    const result = await assemblePuzzle(quirkEngine(), sampleCandidate(), {
      ...DEFAULT_GENERATION_CONFIG,
      deeperConfirm: null,
    });
    expect(result.ok).toBe(true);
  });

  it('classifies a strict-clean board (≤1 hole, low bumpiness) into the strict lane', async () => {
    expect(classifyLane(emptyBoard(), DEFAULT_GENERATION_CONFIG)).toBe('strict');
    const result = await assemblePuzzle(comboEngine(), holesCandidate(0));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.lane).toBe('strict');
  });

  it('routes a 2-hole board into the variety lane, not the strict default', async () => {
    expect(classifyLane(holesCandidate(2).board, DEFAULT_GENERATION_CONFIG)).toBe('variety');
    const result = await assemblePuzzle(comboEngine(), holesCandidate(2));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.lane).toBe('variety');
  });

  it('rejects a 2-hole board when no variety lane is configured (strict default)', async () => {
    const result = await assemblePuzzle(comboEngine(), holesCandidate(2), {
      ...DEFAULT_GENERATION_CONFIG,
      varietyLane: null,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('geometry-prefilter');
  });

  it('rejects a board past even the variety lane bounds (≥3 holes)', async () => {
    const result = await assemblePuzzle(comboEngine(), holesCandidate(3));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('geometry-prefilter');
  });
});

describe('generateBank (deterministic)', () => {
  it('stores only surviving puzzles and reports rejections', async () => {
    const { db, stored } = recordingDb();
    const result = await generateBank(
      {
        source: new FixedSource([
          candidateWith('O', 'O'),
          candidateWith('I', 'O'),
          candidateWith('T', 'O'),
        ]),
        engine: comboEngine(),
        db,
      },
      { targetCount: 2, maxCandidates: 10 },
    );

    expect(result.stored).toHaveLength(2);
    expect(stored).toHaveLength(2); // stopped at targetCount, did not try the third
    expect(result.candidatesTried).toBe(2);
    expect(stored[0].combos!.entries[0].score).toBe(100);
  });

  it('rejects a near-duplicate of an already-accepted puzzle', async () => {
    const { db, stored } = recordingDb();
    const result = await generateBank(
      {
        // Two identical candidates (same pieces, same board): the second is a near-duplicate
        // (Hamming 0) and is rejected.
        source: new FixedSource([candidateWith('O', 'O'), candidateWith('O', 'O')]),
        engine: comboEngine(),
        db,
      },
      { targetCount: 2, maxCandidates: 10 },
    );

    expect(stored).toHaveLength(1);
    expect(result.rejections['duplicate']).toBe(1);
  });

  it('rejects a candidate near-identical to the existing bank', async () => {
    const { db, stored } = recordingDb();
    const result = await generateBank(
      {
        source: new FixedSource([candidateWith('O', 'O')]),
        engine: comboEngine(),
        db,
        existingKeys: [{ piece1: 'O', piece2: 'O', board: emptyBoard() }],
      },
      { targetCount: 1, maxCandidates: 10 },
    );

    expect(stored).toHaveLength(0);
    expect(result.rejections['duplicate']).toBe(1);
  });

  it('replaces the bank: deletes existing puzzles after assembling survivors, then inserts', async () => {
    const { db, stored, order } = recordingDb();
    const result = await generateBank(
      {
        source: new FixedSource([candidateWith('O', 'O'), candidateWith('I', 'O')]),
        engine: comboEngine(),
        db,
      },
      { targetCount: 2, maxCandidates: 10, replace: true },
    );

    expect(result.stored).toHaveLength(2);
    expect(stored).toHaveLength(2);
    expect(order).toEqual(['delete', 'insert']);
  });

  it('records the rejection reason when nothing survives', async () => {
    const { db } = recordingDb();
    const result = await generateBank(
      { source: new FixedSource([holeyCandidate()]), engine: comboEngine(), db },
      { targetCount: 5, maxCandidates: 10 },
    );
    expect(result.stored).toHaveLength(0);
    expect(result.rejections['geometry-prefilter']).toBe(1);
  });

  it('reports survivors per difficulty band, summing to the stored count', async () => {
    const { db } = recordingDb();
    const result = await generateBank(
      {
        source: new FixedSource([candidateWith('O', 'O'), candidateWith('T', 'O')]),
        engine: comboEngine(),
        db,
      },
      { targetCount: 2, maxCandidates: 10 },
    );
    const total =
      result.byBand['very-easy'] + result.byBand.easy + result.byBand.medium + result.byBand.hard;
    expect(total).toBe(result.stored.length);
  });

  it('spans easy→hard under per-band quotas, keeping hard puzzles tight', async () => {
    const { db, stored } = recordingDb();
    const result = await generateBank(
      {
        // Distinct flat boards per band so dedup never fires; the engine sets the band from
        // `lines`.
        source: new FixedSource([
          bandCandidate(4, 2),
          bandCandidate(2, 1),
          bandCandidate(0, 0), // very-easy (every combo passes, so many accepts)
        ]),
        engine: bandEngine(),
        db,
      },
      { targetCount: 0, bandQuotas: { 'very-easy': 1, medium: 1, hard: 1 }, maxCandidates: 20 },
    );

    expect(result.byBand).toEqual({ 'very-easy': 1, easy: 0, medium: 1, hard: 1 });
    expect(stored).toHaveLength(3);
    // The hard survivor has a genuinely tight acceptable set (≤ 2).
    const hard = stored.find((p) => p.acceptCount! <= HARD_MAX_ACCEPTS);
    expect(hard).toBeDefined();
    expect(hard!.acceptCount).toBe(1);
  });

  it('caps a band at its quota, rejecting further survivors of a full band', async () => {
    const { db, stored } = recordingDb();
    const result = await generateBank(
      {
        // Very-easy is over-supplied but only has 1 slot.
        source: new FixedSource([bandCandidate(0, 0), bandCandidate(2, 0), bandCandidate(4, 2)]),
        engine: bandEngine(),
        db,
      },
      { targetCount: 0, bandQuotas: { 'very-easy': 1, hard: 1 }, maxCandidates: 20 },
    );

    expect(result.byBand).toEqual({ 'very-easy': 1, easy: 0, medium: 0, hard: 1 });
    expect(stored).toHaveLength(2);
    expect(result.rejections['band-full:very-easy']).toBe(1);
  });

  it('caps the variety lane at ~fraction of the bank, filling the rest strict-clean', async () => {
    const { db, stored } = recordingDb();
    const result = await generateBank(
      {
        // Three variety-lane (2-hole) candidates lead, then strict-clean ones.
        source: new FixedSource([
          holesCandidate(2, 'O', 'O'),
          holesCandidate(2, 'I', 'O'),
          holesCandidate(2, 'T', 'O'),
          holesCandidate(0, 'S', 'O'),
          holesCandidate(0, 'Z', 'O'),
          holesCandidate(0, 'L', 'O'),
          holesCandidate(0, 'J', 'O'),
        ]),
        engine: comboEngine(),
        db,
      },
      { targetCount: 5, maxCandidates: 20 },
    );

    expect(stored).toHaveLength(5);
    expect(result.byLane.variety).toBe(1);
    expect(result.byLane.strict).toBe(4);
    expect(result.rejections['variety-lane-full']).toBe(2);
  });

  it('drops BetaTetris disagreers and tops up to target, storing only consensus puzzles', async () => {
    const { db, stored } = recordingDb();
    const judge: ConsensusJudge = async (rows) =>
      rows.map<ConsensusVerdict>((r) => {
        const keep = r.piece1 !== 'I';
        return {
          number: r.number,
          id: r.id,
          keep,
          reason: keep ? null : 'disagree',
          rank: keep ? 1 : 2,
          p2_agree: keep ? 7 : null,
          p2_of: keep ? 7 : null,
        };
      });

    const result = await generateBank(
      {
        source: new FixedSource([
          candidateWith('O', 'O'),
          candidateWith('I', 'O'),
          candidateWith('T', 'O'),
          candidateWith('S', 'O'),
        ]),
        engine: comboEngine(),
        db,
        consensusJudge: judge,
      },
      { targetCount: 3, maxCandidates: 20 },
    );

    // Exactly the three approved puzzles are stored; the I disagreer never is.
    expect(stored).toHaveLength(3);
    expect(result.stored).toHaveLength(3);
    expect(stored.map((p) => p.piece1).sort()).toEqual(['O', 'S', 'T']);
    expect(stored.some((p) => p.piece1 === 'I')).toBe(false);
    expect(result.rejections['consensus:disagree']).toBe(1);
    expect(result.candidatesTried).toBe(4);
  });

  it('fail-closed: a bt-error verdict drops the puzzle and never stores it', async () => {
    const { db, stored } = recordingDb();
    const judge: ConsensusJudge = async (rows) =>
      rows.map<ConsensusVerdict>((r) => ({
        number: r.number,
        id: r.id,
        keep: false,
        reason: 'bt-error',
        rank: null,
        p2_agree: null,
        p2_of: null,
      }));

    const result = await generateBank(
      {
        source: new FixedSource([candidateWith('O', 'O')]),
        engine: comboEngine(),
        db,
        consensusJudge: judge,
      },
      { targetCount: 1, maxCandidates: 3 },
    );

    expect(stored).toHaveLength(0);
    expect(result.rejections['consensus:bt-error']).toBe(1);
  });

  it('re-opens a band slot freed by a BetaTetris cull, and the admit-time quota still caps it', async () => {
    // The second opinion can drop a puzzle, and then its spot opens up again.
    const { db, stored } = recordingDb();
    let culledFirst = false;
    const judge: ConsensusJudge = async (rows) =>
      rows.map<ConsensusVerdict>((r) => {
        let keep = true;
        if (!culledFirst) {
          culledFirst = true;
          keep = false;
        }
        return {
          number: r.number,
          id: r.id,
          keep,
          reason: keep ? null : 'disagree',
          rank: keep ? 1 : 2,
          p2_agree: keep ? 7 : null,
          p2_of: keep ? 7 : null,
        };
      });

    const result = await generateBank(
      {
        source: new FixedSource([bandCandidate(2, 2), bandCandidate(4, 2), bandCandidate(6, 2)]),
        engine: bandEngine(),
        db,
        consensusJudge: judge,
      },
      { targetCount: 0, bandQuotas: { hard: 1 }, maxCandidates: 20 },
    );

    // Exactly one hard survivor is stored: the slot the cull freed, refilled.
    expect(stored).toHaveLength(1);
    expect(result.byBand.hard).toBe(1);
    expect(result.rejections['consensus:disagree']).toBe(1);
    expect(result.rejections['band-full:hard']).toBe(1);
  });
});

// --- Live integration smoke test (real engine, in-memory db) ---
const baseUrl = process.env.STACKRABBIT_URL ?? DEFAULT_BASE_URL;
const engineUp = await new StackRabbitClient({ baseUrl }).ping();

describe.skipIf(!engineUp)('generateBank (live engine)', () => {
  it('produces a small bank of well-formed v2 combo puzzles', async () => {
    const engine = new StackRabbitClient({ baseUrl });
    const source = new SelfPlayBoardSource(engine, Math.random, {
      minDepth: 6,
      maxDepth: 14,
      noiseRate: 0.2,
    });
    const { db, stored } = recordingDb();

    const result = await generateBank(
      { source, engine, db },
      { targetCount: 2, maxCandidates: 80 },
    );

    expect(result.stored.length).toBeGreaterThan(0);
    for (const puzzle of stored) {
      expect(puzzle.board).toHaveLength(200);
      expect(isPiece(puzzle.piece1)).toBe(true);
      expect(isPiece(puzzle.piece2)).toBe(true);
      expect(puzzle.optimalLine).toHaveLength(2);
      expect(puzzle.optimalMetrics.holes).toBeGreaterThanOrEqual(0);
      expect(/^[0-3]{200}$/.test(puzzle.colors!)).toBe(true);
      const combos = puzzle.combos!;
      expect(combos.entries.length).toBeGreaterThan(0);
      expect(combos.entries.length).toBeLessThanOrEqual(DEFAULT_GENERATION_CONFIG.topK);
      expect(combos.total).toBeGreaterThanOrEqual(combos.entries.length);
      expect(combos.entries[0].score).toBe(100);
      expect(combos.entries.every((e) => /^[01]{200}$/.test(e.boardKey!))).toBe(true);
      const top = combos.entries[0];
      expect(puzzle.optimalLine[0]).toEqual({ rotation: top.rot1, col: top.col1 });
      expect(puzzle.optimalLine[1]).toEqual({ rotation: top.rot2, col: top.col2 });
      // Difficulty signals present; the seed is the neutral 1400.
      expect(typeof puzzle.acceptCount).toBe('number');
      expect(puzzle.glicko!.rating!).toBe(NEUTRAL_PUZZLE_SEED);
    }
  }, 180_000);
});
