/**
 * Checks the T-spin constructor's optional deterministic random seam while its existing callers
 * continue to receive ordinary nondeterministic variety.
 */
import { describe, expect, it } from 'vitest';

import { constructTSpinDouble } from './spin-seed-gen.js';

function sequenceRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = Math.imul(state, 1_664_525) + 1_013_904_223;
    return (state >>> 0) / 4_294_967_296;
  };
}

describe('constructTSpinDouble', () => {
  it('repeats the exact construction when given the same random stream', () => {
    const first = constructTSpinDouble({ random: sequenceRandom(42) });
    const second = constructTSpinDouble({ random: sequenceRandom(42) });

    expect(first).toEqual(second);
  });
});
