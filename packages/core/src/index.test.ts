/**
 * Checks the piece table export: the seven tetrominoes in a fixed order, and the piece-name type
 * guard.
 */
import { describe, expect, it } from 'vitest';

import { isPiece, PIECES } from './index.js';

describe('@trainer/core', () => {
  it('exposes the seven tetrominoes', () => {
    expect(PIECES).toEqual(['I', 'O', 'T', 'S', 'Z', 'J', 'L']);
  });

  it('recognises valid piece names and rejects others', () => {
    expect(isPiece('T')).toBe(true);
    expect(isPiece('X')).toBe(false);
    expect(isPiece(42)).toBe(false);
  });
});
