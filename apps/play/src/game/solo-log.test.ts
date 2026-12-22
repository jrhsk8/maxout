/**
 * Checks solo-log: local PBs upload once per as backfilled rows, a second user on the same
 * browser still migrates, a failed upload retries on the next visit, and live games log as is.
 */
import { describe, expect, it } from 'vitest';

import type { NewSoloGame, SoloGameRecord } from '@trainer/data';

import { createFakeDataAccess } from '../test/fake-data-access.js';
import { logSoloGame, migrateLocalPbs } from './solo-log.js';
import type { StorageLike } from './solo-pbs.js';

function memoryStorage(seed: Record<string, string> = {}): StorageLike {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
  };
}

function fakeDb(fail = false) {
  const inserted: NewSoloGame[] = [];
  const db = createFakeDataAccess({
    async insertSoloGame(game: NewSoloGame): Promise<SoloGameRecord> {
      if (fail) throw new Error('offline');
      inserted.push(game);
      return {
        ...game,
        source: game.source ?? 'clone',
        backfilled: game.backfilled ?? false,
        testGame: game.testGame ?? false,
        gameType: game.gameType ?? null,
        recording: game.recording ?? null,
        id: `id-${inserted.length}`,
        playedAt: '2026-07-04T00:00:00Z',
      };
    },
  });
  return { db, inserted };
}

const LOCAL_PBS = JSON.stringify({
  18: { score: 700000, lines: 150, seed: 'AB12CD' },
  9: { score: 120000, lines: 90, seed: '00FF00' },
});

describe('solo game log migration', () => {
  it('uploads each local PB once as a backfilled row, then never again', async () => {
    const storage = memoryStorage({ 'solo-pbs': LOCAL_PBS });
    const { db, inserted } = fakeDb();

    expect(await migrateLocalPbs(db, storage, 'u1')).toBe(2);
    expect(inserted).toHaveLength(2);
    expect(inserted.every((g) => g.backfilled)).toBe(true);
    const l18 = inserted.find((g) => g.startLevel === 18)!;
    expect(l18).toMatchObject({ userId: 'u1', score: 700000, lines: 150, seed: 'AB12CD' });

    expect(await migrateLocalPbs(db, storage, 'u1')).toBe(0);
    expect(inserted).toHaveLength(2);
  });

  it('migrates again for a different user on the same browser', async () => {
    const storage = memoryStorage({ 'solo-pbs': LOCAL_PBS });
    const { db, inserted } = fakeDb();
    await migrateLocalPbs(db, storage, 'u1');
    expect(await migrateLocalPbs(db, storage, 'u2')).toBe(2);
    expect(inserted).toHaveLength(4);
    expect(await migrateLocalPbs(db, storage, 'u1')).toBe(0);
  });

  it('leaves the migration unmarked when the upload fails, so it retries', async () => {
    const storage = memoryStorage({ 'solo-pbs': LOCAL_PBS });
    await expect(migrateLocalPbs(fakeDb(true).db, storage, 'u1')).rejects.toThrow('offline');
    const { db } = fakeDb();
    expect(await migrateLocalPbs(db, storage, 'u1')).toBe(2);
  });

  it('is a no-op with no local PBs, but still marks the user migrated', async () => {
    const storage = memoryStorage();
    const { db, inserted } = fakeDb();
    expect(await migrateLocalPbs(db, storage, 'u1')).toBe(0);
    expect(await migrateLocalPbs(db, storage, 'u1')).toBe(0);
    expect(inserted).toHaveLength(0);
  });
});

describe('live solo game logging', () => {
  it('logs a finished game verbatim under the given user', async () => {
    const { db, inserted } = fakeDb();
    await logSoloGame(db, 'u9', {
      startLevel: 18,
      score: 810000,
      lines: 190,
      level: 29,
      seed: 'FACE01',
    });
    expect(inserted[0]).toMatchObject({
      userId: 'u9',
      startLevel: 18,
      score: 810000,
      level: 29,
    });
    expect(inserted[0].backfilled).toBeUndefined();
  });
});
