/** New games write the replay format (offline-extract.test.ts covers extraction now). */

import { describe, expect, it } from 'vitest';

import type { ExtractedPlacement } from '../analysis/index.js';
import { encodeCapturePlacements } from './placement-extract.fixture.js';
import { decodeCapturePlacements } from './placement-extract.js';

const occupancy = (board: ArrayLike<number>) =>
  Array.from({ length: 200 }, (_, i) => (board[i] ? 1 : 0));

function placement(over: Partial<ExtractedPlacement> = {}): ExtractedPlacement {
  const before = new Uint8Array(200);
  before[190] = 1;
  const after = new Uint8Array(200);
  after[190] = 1;
  after[191] = 2;
  return {
    index: 1,
    boardBefore: before,
    piece: 'O',
    nextPiece: 'I',
    level: 18,
    lines: 3,
    score: 1200,
    boardAfter: after,
    scoreAfter: 1240,
    frame: 0,
    ...over,
  };
}

describe('legacy capture-analysis codec', () => {
  it('round-trips placements exactly (boards, pieces, counters)', () => {
    const placements = [placement(), placement({ index: 2, piece: 'T', lines: 4 })];
    const decoded = decodeCapturePlacements(encodeCapturePlacements(placements));
    expect(decoded).not.toBeNull();
    expect(decoded!.length).toBe(2);
    for (let i = 0; i < placements.length; i++) {
      expect(decoded![i].piece).toBe(placements[i].piece);
      expect(decoded![i].nextPiece).toBe(placements[i].nextPiece);
      expect(decoded![i].level).toBe(placements[i].level);
      expect(decoded![i].lines).toBe(placements[i].lines);
      expect(decoded![i].score).toBe(placements[i].score);
      expect(occupancy(decoded![i].boardBefore)).toEqual(occupancy(placements[i].boardBefore));
      expect(occupancy(decoded![i].boardAfter)).toEqual(occupancy(placements[i].boardAfter));
    }
  });

  it('round-trips a gap marker and the diagnostics trail, and still decodes v1', () => {
    const encoded = encodeCapturePlacements(
      [placement({ gapBefore: 'capture resumed mid-game: earlier placements were not seen' })],
      [{ read: 5, kind: 'mid-game-resume', detail: 'seeded from a 12-cell stack' }],
    );
    const decoded = decodeCapturePlacements(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded![0].gapBefore).toMatch(/resume/i);
    expect(JSON.parse(encoded).diag.length).toBeGreaterThan(0);

    // The oldest records still open.
    const v1 = JSON.stringify({
      v: 1,
      kind: 'capture-analysis',
      placements: [[''.padEnd(50, '0'), 'O', '', 18, 0, 0, ''.padEnd(50, '0'), 100]],
    });
    const old = decodeCapturePlacements(v1);
    expect(old).not.toBeNull();
    expect(old![0].piece).toBe('O');
    expect(old![0].gapBefore).toBeUndefined();
  });

  it('rejects malformed stored records', () => {
    expect(decodeCapturePlacements('{broken')).toBeNull();
    expect(decodeCapturePlacements('{"v":9,"kind":"nope"}')).toBeNull();
    expect(
      decodeCapturePlacements('{"v":2,"kind":"capture-analysis","placements":[[1,2]]}'),
    ).toBeNull();
  });
});
