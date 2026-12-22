/** Checks that the play app workspace resolves the shared core package. */

import { describe, expect, it } from 'vitest';

import { PIECES } from '@trainer/core';

describe('@trainer/play ↔ @trainer/core', () => {
  it('imports shared puzzle logic from core', () => {
    expect(PIECES).toContain('T');
  });
});
