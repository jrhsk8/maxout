/** Checks the ruled per-puzzle outcome of the StackRabbit switch. */

import { describe, expect, it } from 'vitest';

import type { RegradeRow } from './engine-regrade.js';
import { switchAction } from './engine-switch-apply.js';

function row(over: Partial<RegradeRow>): RegradeRow {
  return {
    number: 1,
    id: 'a',
    timeline: 'X.....',
    reason: null,
    crownKey: 'k1',
    correctKeys: ['k1'],
    storedCrownKey: 'k1',
    storedCorrectKeys: ['k1'],
    patch: {},
    ...over,
  };
}

describe('engine switch outcome', () => {
  it('keeps the line when the new crown is the stored crown', () => {
    expect(switchAction(row({}))).toBe('retable');
  });

  it('recrowns a near-tie flip whose old answer is still Correct', () => {
    expect(switchAction(row({ crownKey: 'k2', correctKeys: ['k1', 'k2'] }))).toBe('recrown');
  });

  it('pulls when the old answer is no longer Correct or the new answer fails the checks', () => {
    expect(switchAction(row({ crownKey: 'k2', correctKeys: ['k2'] }))).toBe('pull');
    expect(switchAction(row({ reason: 'rank1-holey', crownKey: null, patch: undefined }))).toBe(
      'pull',
    );
  });
});
