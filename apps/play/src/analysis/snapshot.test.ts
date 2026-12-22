/**
 * The Analysis frame derivations: post-placement chrome (lines, level palette) with and without a
 * successor placement, placement-line board coloring, and the getTopMoves response parser.
 */

import { describe, expect, it } from 'vitest';

import { decodeCompactBoard, parseTopMoves } from './engine.js';
import type { ExtractedPlacement } from './extract.js';
import { afterFrame, bestFrame, frameSnapshot, spawnFrame } from './snapshot.js';

function board(cells: number[], group = 1): Uint8Array {
  const b = new Uint8Array(200);
  for (const i of cells) b[i] = group;
  return b;
}

function placement(overrides: Partial<ExtractedPlacement> = {}): ExtractedPlacement {
  return {
    index: 1,
    boardBefore: new Uint8Array(200),
    piece: 'T',
    nextPiece: 'I',
    level: 18,
    lines: 120,
    score: 500_000,
    boardAfter: board([190, 191, 192, 181]),
    scoreAfter: 500_120,
    frame: 100,
    ...overrides,
  };
}

describe('afterFrame chrome', () => {
  it('uses the successor placement verbatim: it is the next spawn state', () => {
    const p = placement();
    const next = placement({ lines: 124, level: 19, score: 501_000 });
    const f = afterFrame(p, next, { startLevel: 18 });
    expect(f.lines).toBe(124);
    expect(f.level).toBe(19);
    expect(f.score).toBe(p.scoreAfter);
    expect(f.board).toBe(p.boardAfter);
  });

  it('derives the final placement from the mass balance and the level-up rule', () => {
    // One line cleared, from 129 to 130, so an 18 start turns 19.
    const before = board(Array.from({ length: 16 }, (_, i) => 180 + i));
    const after = board(Array.from({ length: 10 }, (_, i) => 190 + i));
    const p = placement({ boardBefore: before, boardAfter: after, lines: 129 });
    const f = afterFrame(p, undefined, { startLevel: 18 });
    expect(f.lines).toBe(130);
    expect(f.level).toBe(19);
  });

  it('caps the derived level at the duel cap', () => {
    const before = board(Array.from({ length: 16 }, (_, i) => 180 + i));
    const after = board(Array.from({ length: 10 }, (_, i) => 190 + i));
    const p = placement({ boardBefore: before, boardAfter: after, lines: 129, level: 18 });
    const f = afterFrame(p, undefined, { startLevel: 18, capLevel: 18 });
    expect(f.level).toBe(18);
  });

  it('falls back to the spawn level when no chrome identity is known', () => {
    const before = board(Array.from({ length: 16 }, (_, i) => 180 + i));
    const after = board(Array.from({ length: 10 }, (_, i) => 190 + i));
    const p = placement({ boardBefore: before, boardAfter: after, lines: 129 });
    expect(afterFrame(p, undefined, null).level).toBe(18);
  });
});

describe('bestFrame', () => {
  it('is null when no resulting board is given', () => {
    expect(bestFrame(placement(), null, null)).toBeNull();
  });

  it('keeps existing colors and stamps new cells with the piece group', () => {
    // Two existing group-3 cells survive; the T piece (group 1) fills two new ones.
    const before = board([190, 191], 3);
    const result = Array.from({ length: 200 }, (_, i) =>
      [190, 191, 192, 193].includes(i) ? '1' : '0',
    ).join('');
    const f = bestFrame(placement({ boardBefore: before, piece: 'T' }), result, null)!;
    expect(f.board[190]).toBe(3);
    expect(f.board[191]).toBe(3);
    expect(f.board[192]).toBe(1);
    expect(f.board[193]).toBe(1);
    expect(f.board[0]).toBe(0);
  });

  it('derives cleared lines from the mass balance and keeps the spawn score', () => {
    // One line cleared, from 129 to 130, so an 18 start turns 19.
    const before = board(Array.from({ length: 16 }, (_, i) => 180 + i));
    const result = Array.from({ length: 200 }, (_, i) => (i >= 190 ? '1' : '0')).join('');
    const f = bestFrame(placement({ boardBefore: before, lines: 129 }), result, {
      startLevel: 18,
    })!;
    expect(f.lines).toBe(130);
    expect(f.level).toBe(19);
    expect(f.score).toBe(500_000);
  });
});

describe('frameSnapshot', () => {
  it('renders as a static frame: board doubles as display, nothing animates', () => {
    const s = frameSnapshot(spawnFrame(placement({ nextPiece: null })));
    expect(s.displayBoard).toBe(s.board);
    expect(s.sprite).toBeNull();
    expect(s.tetrisFlash).toBe(false);
    expect(s.clearing).toBeNull();
    expect(s.nextPiece).toBeNull();
  });
});

describe('decodeCompactBoard', () => {
  it('decodes empty-top, letter rows, and right-well bottom rows', () => {
    // Row 18: "qa" = q(16)=10000,a(0)=00000 -> only column 0 filled.
    const decoded = decodeCompactBoard('18,qa,1')!;
    expect(decoded).toHaveLength(200);
    const row18 = decoded.slice(180, 190);
    const row19 = decoded.slice(190, 200);
    expect(row18).toBe('1000000000');
    expect(row19).toBe('1111111110');
    expect(decoded.slice(0, 180)).toBe('0'.repeat(180));
  });

  it('decodes the full alphabet ends: F = 11111', () => {
    // One encoded row of "FF" at the very bottom (19 empty rows above).
    const decoded = decodeCompactBoard('19,FF,0')!;
    expect(decoded.slice(190, 200)).toBe('1111111111');
  });

  it('rejects malformed input instead of guessing', () => {
    expect(decodeCompactBoard('')).toBeNull();
    expect(decodeCompactBoard('18,q,1')).toBeNull();
    expect(decodeCompactBoard('18,qa,2')).toBeNull(); // rows do not sum to 20
    expect(decodeCompactBoard('18,q!,1')).toBeNull();
  });
});

describe('parseTopMoves', () => {
  it('parses a best-first list of ranked placements', () => {
    const body = JSON.stringify([
      { firstPlacement: [3, -5, 18], playoutScore: 30.2 },
      { firstPlacement: [0, 0, 0], playoutScore: 25.6 },
    ]);
    const moves = parseTopMoves(body);
    expect(moves).toHaveLength(2);
    expect(moves[0].firstPlacement).toEqual([3, -5, 18]);
    expect(moves[0].playoutScore).toBe(30.2);
    expect(moves[1].playoutScore).toBe(25.6);
  });

  it('returns an empty list for empty bodies and no-legal-moves bodies', () => {
    expect(parseTopMoves('')).toEqual([]);
    expect(parseTopMoves('No legal moves')).toEqual([]);
    expect(parseTopMoves('[]')).toEqual([]);
  });

  it('drops malformed JSON and skips only the malformed entries, keeping the rest', () => {
    expect(parseTopMoves('not json')).toEqual([]);
    const body = JSON.stringify([
      { firstPlacement: [0, 0, 0], playoutScore: 10, extra: 'ignored' },
      // firstPlacement is not a 3-number tuple: the whole entry is skipped.
      { firstPlacement: 'bogus', playoutScore: 5 },
      { firstPlacement: [1, 2, 3] },
    ]);
    const moves = parseTopMoves(body);
    expect(moves).toHaveLength(1);
    expect(moves[0].firstPlacement).toEqual([0, 0, 0]);
    expect(moves[0].playoutScore).toBe(10);
  });
});
