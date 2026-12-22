/**
 * Checks the right-well canon on the constructed board sources: wells sit in columns 9-10 only,
 * geometry is right-biased, and boards are never mirrored.
 */

import { describe, expect, it } from 'vitest';

import { constructSpintuckBoard } from './spintuck-board.js';
import { CANON_WELL_COLUMNS, variedBoard } from './varied-board.js';

describe('variedBoard — right-well canon', () => {
  it('only ever carves a well in a canon column (floor-row gaps ⊆ cols 9–10)', () => {
    for (let i = 0; i < 300; i++) {
      const b = variedBoard();
      for (let c = 0; c < 10; c++) {
        if (b[19][c] === 0) {
          expect(CANON_WELL_COLUMNS).toContain(c);
        }
      }
    }
  });

  it('tilts the surface left-high (left-to-right stacking habit)', () => {
    const topRow = (b: number[][], c: number): number => {
      for (let r = 0; r < 20; r++) if (b[r][c]) return r;
      return 20;
    };
    let leftTop = 0;
    let rightTop = 0;
    const n = 300;
    for (let i = 0; i < n; i++) {
      const b = variedBoard();
      leftTop += topRow(b, 0);
      rightTop += topRow(b, 7); // col 7: right side but never well-carved
    }
    expect(leftTop / n).toBeLessThan(rightTop / n);
  });
});

describe('constructSpintuckBoard — right-well canon', () => {
  it('never mirrors: wall on the left, empty well at column 10', () => {
    for (let i = 0; i < 100; i++) {
      const b = constructSpintuckBoard();
      if (b.every((row) => row.every((c) => !c))) continue;
      // Column 10 (index 9) is the untouched empty well.
      for (let r = 0; r < 20; r++) expect(b[r][9]).toBe(0);
      // The anchoring wall is on the LEFT (column 1 filled at the floor).
      expect(b[19][0]).toBe(1);
    }
  });
});
