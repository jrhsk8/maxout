/** Checks that the generator workspace resolves the shared core package. */

import { describe, expect, it } from 'vitest';

import { isPiece, PIECES } from '@trainer/core';

describe('@trainer/generator ↔ @trainer/core', () => {
  it('imports shared puzzle logic from core', () => {
    expect(PIECES).toHaveLength(7);
    expect(isPiece('I')).toBe(true);
  });
});
