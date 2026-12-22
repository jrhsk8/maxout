/** Checks the list of puzzles a player saw recently. */

import { describe, expect, it } from 'vitest';

import { distinctRecent } from './matchmaking.js';

describe('distinctRecent (200-window derivation)', () => {
  it('keeps the most-recent distinct ids in newest-first order', () => {
    const stream = ['a', 'b', 'a', 'c', 'b', 'd'];
    expect(distinctRecent(stream, 200)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('caps the window at the limit', () => {
    expect(distinctRecent(['a', 'b', 'c', 'd', 'e'], 3)).toEqual(['a', 'b', 'c']);
  });
});
