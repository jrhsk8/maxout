/** Checks the local-to-account per-level PB merge. */
import { describe, expect, it } from 'vitest';

import { createFakeDataAccess } from '../test/fake-data-access.js';
import { mergeLocalLevelPbs } from './level-pb-sync.js';
import type { StorageLike } from './solo-pbs.js';

function memoryStorage(seed: Record<string, string> = {}): StorageLike {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
  };
}

const LOCAL_PBS = JSON.stringify({
  18: { score: 700000, lines: 150, seed: 'AB12CD' },
  9: { score: 120000, lines: 90, seed: '00FF00' },
});

describe('local-to-account per-level PB merge', () => {
  it('pushes every local PB through the claim seam', async () => {
    const claims: Array<{ startLevel: number; score: number; lines: number; seed: string | null }> =
      [];
    const db = createFakeDataAccess({
      async upsertLevelPbClaim(_userId, claim) {
        claims.push(claim);
      },
    });

    await mergeLocalLevelPbs(db, memoryStorage({ 'solo-pbs': LOCAL_PBS }), 'u1');

    expect(claims).toHaveLength(2);
    expect(claims.find((c) => c.startLevel === 18)).toEqual({
      startLevel: 18,
      score: 700000,
      lines: 150,
      seed: 'AB12CD',
    });
    expect(claims.find((c) => c.startLevel === 9)).toEqual({
      startLevel: 9,
      score: 120000,
      lines: 90,
      seed: '00FF00',
    });
  });

  it('is a no-op with no local PBs', async () => {
    let calls = 0;
    const db = createFakeDataAccess({
      async upsertLevelPbClaim() {
        calls++;
      },
    });

    await mergeLocalLevelPbs(db, memoryStorage(), 'u1');

    expect(calls).toBe(0);
  });
});
