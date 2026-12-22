/** Checks solo personal bests: local, per-start-level, higher score wins. */

import { describe, expect, it } from 'vitest';

import { loadPbs, recordGame, type StorageLike } from './solo-pbs.js';

function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
  };
}

describe('solo personal bests', () => {
  it('records a first game as the PB and only improves on a higher score', () => {
    const storage = memoryStorage();
    const first = recordGame(storage, 18, { score: 120_000, lines: 90, seed: 'CAFE01' });
    expect(first.isNew).toBe(true);

    const worse = recordGame(storage, 18, { score: 80_000, lines: 100, seed: 'BEEF02' });
    expect(worse.isNew).toBe(false);
    expect(worse.pb.score).toBe(120_000);

    const better = recordGame(storage, 18, { score: 300_000, lines: 130, seed: 'AAAA01' });
    expect(better.isNew).toBe(true);
    expect(loadPbs(storage)[18]).toEqual({ score: 300_000, lines: 130, seed: 'AAAA01' });
  });

  it('keeps PBs per start level and survives corrupt storage', () => {
    const storage = memoryStorage();
    recordGame(storage, 9, { score: 50_000, lines: 60, seed: 'CAFE01' });
    recordGame(storage, 18, { score: 200_000, lines: 110, seed: 'CAFE02' });
    const pbs = loadPbs(storage);
    expect(pbs[9].score).toBe(50_000);
    expect(pbs[18].score).toBe(200_000);

    storage.setItem('solo-pbs', '{not json');
    expect(loadPbs(storage)).toEqual({});
  });
});
