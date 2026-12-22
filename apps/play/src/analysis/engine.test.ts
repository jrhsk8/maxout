/** The rate-move value selection, the doomed-rating detector, and the best-move board selection. */
import { describe, expect, it } from 'vitest';

import {
  type AnalysisQuery,
  isDoomedRating,
  parseRateMoveJson,
  rateRefusalOf,
  RateRefusedError,
  selectBestMove,
  selectRating,
  type TopMove,
} from './engine.js';
import { boardCharString, reconstructPlacementBoard } from './top-moves.js';

describe('rateRefusalOf', () => {
  it('tells apart an unreachable played move, a finished position, and anything else', () => {
    expect(rateRefusalOf('Error: player move not found')).toBe('played-move-unreachable');
    expect(rateRefusalOf('Error: no legal moves found')).toBe('position-over');
    expect(rateRefusalOf('Error: malformed input')).toBe('engine-error');
  });
});

describe('parseRateMoveJson', () => {
  it('parses a full adjusted body and a no-adjustment body', () => {
    expect(
      parseRateMoveJson(
        '{"playerMoveNoAdjustment":15.2,"bestMoveNoAdjustment":15.2,"playerMoveAfterAdjustment":11.4,"bestMoveAfterAdjustment":12.0}',
      ),
    ).toEqual({
      playerMoveNoAdjustment: 15.2,
      bestMoveNoAdjustment: 15.2,
      playerMoveAfterAdjustment: 11.4,
      bestMoveAfterAdjustment: 12.0,
    });
    expect(parseRateMoveJson('{"playerMoveNoAdjustment":3.5,"bestMoveNoAdjustment":4.0}')).toEqual({
      playerMoveNoAdjustment: 3.5,
      bestMoveNoAdjustment: 4.0,
      playerMoveAfterAdjustment: undefined,
      bestMoveAfterAdjustment: undefined,
    });
  });

  it('refuses cleanly with an engine-error rather than letting a bad shape become the rating', () => {
    // Each malformed body must throw a RateRefusedError('engine-error'), not slip an undefined or
    // NaN value into selectRating.
    for (const bad of [
      'not json at all',
      '',
      'null',
      '[1,2,3]',
      '{"playerMoveNoAdjustment":1}',
      '{"playerMoveNoAdjustment":"x","bestMoveNoAdjustment":2}', // player not a number
      '{"playerMoveNoAdjustment":1,"bestMoveNoAdjustment":2,"playerMoveAfterAdjustment":"nan"}',
    ]) {
      let thrown: unknown;
      try {
        parseRateMoveJson(bad);
      } catch (err) {
        thrown = err;
      }
      expect(thrown).toBeInstanceOf(RateRefusedError);
      expect((thrown as RateRefusedError).refusal).toBe('engine-error');
    }
  });
});

describe('selectRating', () => {
  it('uses the adjusted values when present', () => {
    const rating = selectRating({
      playerMoveNoAdjustment: 15.2,
      bestMoveNoAdjustment: 15.2,
      playerMoveAfterAdjustment: 11.4,
      bestMoveAfterAdjustment: 12.0,
    });
    expect(rating).toEqual({ playerValue: 11.4, bestValue: 12.0 });
  });

  it('uses the no-adjustment values when no adjustment fields exist (no next piece)', () => {
    const rating = selectRating({ playerMoveNoAdjustment: 3.5, bestMoveNoAdjustment: 4.0 });
    expect(rating).toEqual({ playerValue: 3.5, bestValue: 4.0 });
  });

  it('passes a dead player adjustment through untouched (a real doomed placement)', () => {
    // With the engine's use-after-free fixed, this shape is truthful.
    const rating = selectRating({
      playerMoveNoAdjustment: 15.204693,
      bestMoveNoAdjustment: 15.204693,
      playerMoveAfterAdjustment: -1000000000.0,
      bestMoveAfterAdjustment: 11.404425,
    });
    expect(rating).toEqual({ playerValue: -1000000000.0, bestValue: 11.404425 });
    expect(isDoomedRating(rating)).toBe(true);
  });
});

describe('isDoomedRating', () => {
  it('is true only for a dead player value beside a surviving best', () => {
    expect(isDoomedRating({ playerValue: -1000000000.0, bestValue: 8.0 })).toBe(true);
    expect(isDoomedRating({ playerValue: 11.4, bestValue: 12.0 })).toBe(false);
    // Both sides dead is the position-over shape, not a doomed placement.
    expect(isDoomedRating({ playerValue: -1000000000.0, bestValue: -1000000000.0 })).toBe(false);
  });
});

describe('selectBestMove', () => {
  const query: AnalysisQuery = {
    board: new Uint8Array(200),
    currentPiece: 'O',
    nextPiece: 'T',
    level: 18,
    lines: 0,
    timeline: 'X....',
  };

  function rankedMove(overrides: Partial<TopMove> = {}): TopMove {
    return {
      firstPlacement: [0, 0, 15],
      playoutScore: 30,
      breakdown: {},
      ...overrides,
    };
  }

  it('returns the first placement alone, never the engine best move two-piece line', () => {
    const onePieceBoard = reconstructPlacementBoard(query.board, 'O', [0, 0, 15])!;
    const twoPieceLine = boardCharString(
      reconstructPlacementBoard(onePieceBoard, 'T', [0, 2, 15])!,
    );
    const picked = selectBestMove(query, [rankedMove()]);
    expect(picked.resultingBoard).toBe(boardCharString(onePieceBoard));
    expect(picked.resultingBoard).not.toBe(twoPieceLine);
  });

  it('returns null when the position has no ranked moves', () => {
    expect(selectBestMove(query, []).resultingBoard).toBeNull();
  });

  it('returns null rather than guessing when the placement encoding is malformed', () => {
    // Rotation 7 does not exist for any piece, so the cells cannot decode.
    const picked = selectBestMove(query, [rankedMove({ firstPlacement: [7, 0, 15] })]);
    expect(picked.resultingBoard).toBeNull();
  });
});
