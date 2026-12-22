/**
 * Checks the pure pagination helper directly, and round-trips the full DataAccess surface (puzzles,
 * ratings, attempts, misses, star ratings, ops scans) against a real Supabase instance.
 */

import { afterAll, describe, expect, it } from 'vitest';

import { boardMetrics, emptyBoard, encodeBoard, type Line } from '@trainer/core';

import { createDataAccess, createSupabaseClient, SEED_RATING } from './data-access.js';
import { maybeSupabaseCreds } from './env.js';
import { paginateAll } from './pagination.js';

const creds = maybeSupabaseCreds('service');
const configured = Boolean(creds);

const db = creds ? createDataAccess(createSupabaseClient(creds.url, creds.key)) : null;

// Track created rows so cleanup runs regardless of assertion outcomes.
const createdPuzzleIds: string[] = [];
const createdUserIds: string[] = [];

afterAll(async () => {
  if (!configured) return;
  const client = createSupabaseClient(creds!.url, creds!.key);
  for (const id of createdPuzzleIds) {
    await client.from('puzzles').delete().eq('id', id);
  }
  for (const id of createdUserIds) {
    await client.from('user_ratings').delete().eq('user_id', id);
    await client.from('user_prefs').delete().eq('user_id', id);
  }
});

const sampleLine: Line = [
  { rotation: 0, col: 0 },
  { rotation: 1, col: 3 },
];

/** So each one gets a later time. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 15));

describe('paginateAll', () => {
  it('stops at the first short page', async () => {
    const pages = [Array.from({ length: 3 }, (_, i) => i)];
    const calls: Array<[number, number]> = [];
    const rows = await paginateAll<number>(async (from, to) => {
      calls.push([from, to]);
      return pages.shift() ?? [];
    });
    expect(rows).toEqual([0, 1, 2]);
    expect(calls).toEqual([[0, 999]]);
  });

  it('keeps paging through full pages until a short one ends it', async () => {
    const full = Array.from({ length: 1000 }, (_, i) => i);
    const tail = [1000, 1001];
    let call = 0;
    const rows = await paginateAll<number>(async (from, to) => {
      call++;
      expect(from).toBe((call - 1) * 1000);
      expect(to).toBe(call * 1000 - 1);
      return call === 1 ? full : tail;
    });
    expect(rows).toEqual([...full, ...tail]);
    expect(call).toBe(2);
  });

  it('returns empty for an empty set without looping forever', async () => {
    const rows = await paginateAll<number>(async () => []);
    expect(rows).toEqual([]);
  });
});

describe.skipIf(!configured)('DataAccess (live Supabase)', () => {
  it('round-trips a puzzle: insert then read back by id', async () => {
    const board = encodeBoard(emptyBoard());
    const colors = '1'.repeat(200);
    const combos = {
      entries: [
        { rot1: 0, col1: 0, rot2: 1, col2: 3, score: 100, boardKey: '1'.repeat(200) },
        { rot1: 0, col1: 1, rot2: 0, col2: 4, score: 62.5, boardKey: '0'.repeat(200) },
      ],
      total: 17,
    };
    const inserted = await db!.insertPuzzle({
      board,
      piece1: 'T',
      piece2: 'L',
      optimalLine: sampleLine,
      optimalMetrics: boardMetrics(emptyBoard()),
      colors,
      combos,
      tags: ['tetris-ready', 'tuck', 'avoid-s-dependency'],
      acceptCount: 4,
      margin: 12.5,
    });
    createdPuzzleIds.push(inserted.id);

    expect(inserted.glicko.rating).toBe(SEED_RATING);

    const fetched = await db!.getPuzzle(inserted.id);
    expect(fetched).not.toBeNull();
    expect(fetched!.board).toBe(board);
    expect(fetched!.piece1).toBe('T');
    expect(fetched!.optimalLine).toEqual(sampleLine);
    expect(fetched!.optimalMetrics.holes).toBe(0);
    expect(fetched!.colors).toBe(colors);
    expect(fetched!.combos).toEqual(combos);
    expect(fetched!.tags).toEqual(['tetris-ready', 'tuck', 'avoid-s-dependency']);
    expect(fetched!.acceptCount).toBe(4);
    expect(fetched!.margin).toBe(12.5);
  });

  it('auto-assigns a stable number to new puzzles and fetches by it', async () => {
    const inserted = await db!.insertPuzzle({
      board: encodeBoard(emptyBoard()),
      piece1: 'S',
      piece2: 'Z',
      optimalLine: sampleLine,
      optimalMetrics: boardMetrics(emptyBoard()),
    });
    createdPuzzleIds.push(inserted.id);

    // The numbering migration's sequence default assigns a fresh number on insert.
    expect(typeof inserted.number).toBe('number');
    expect(inserted.number!).toBeGreaterThan(0);

    const byNumber = await db!.getPuzzleByNumber(inserted.number!);
    expect(byNumber).not.toBeNull();
    expect(byNumber!.id).toBe(inserted.id);
    expect(byNumber!.number).toBe(inserted.number);

    // A number that does not exist falls back to null (caller: matchmaking).
    expect(await db!.getPuzzleByNumber(2_000_000_000)).toBeNull();
  });

  it('defaults the v2 difficulty columns to null for a puzzle without them', async () => {
    const puzzle = await db!.insertPuzzle({
      board: encodeBoard(emptyBoard()),
      piece1: 'J',
      piece2: 'T',
      optimalLine: sampleLine,
      optimalMetrics: boardMetrics(emptyBoard()),
    });
    createdPuzzleIds.push(puzzle.id);

    const fetched = await db!.getPuzzle(puzzle.id);
    expect(fetched!.acceptCount).toBeNull();
    expect(fetched!.margin).toBeNull();
    // A puzzle inserted without tags reads back as an empty array (the default).
    expect(fetched!.tags).toEqual([]);
  });

  it('counts the puzzles in the bank', async () => {
    expect(await db!.countPuzzles()).toBeGreaterThan(0);
  });

  it('fetches puzzles by tag overlap: any selected tag matches', async () => {
    const base = {
      board: encodeBoard(emptyBoard()),
      piece1: 'T' as const,
      piece2: 'L' as const,
      optimalLine: sampleLine,
      optimalMetrics: boardMetrics(emptyBoard()),
    };
    const onlyBurn = await db!.insertPuzzle({ ...base, tags: ['burn'] });
    const onlySpin = await db!.insertPuzzle({ ...base, tags: ['spin'] });
    const neither = await db!.insertPuzzle({ ...base, tags: ['dig'] });
    createdPuzzleIds.push(onlyBurn.id, onlySpin.id, neither.id);

    for (const r of [0, 0.5, 0.99]) {
      const picked = await db!.pickPuzzleByTags(['burn', 'spin'], { random: () => r });
      expect(picked).not.toBeNull();
      expect(picked!.id).not.toBe(neither.id);
    }

    expect(await db!.pickPuzzleByTags([])).toBeNull();

    for (const r of [0, 0.99]) {
      const excluded = await db!.pickPuzzleByTags(['burn'], {
        excludeIds: [onlyBurn.id],
        random: () => r,
      });
      expect(excluded?.id).not.toBe(onlyBurn.id);
    }
  });

  it('round-trips a user rating via upsert and read', async () => {
    const userId = crypto.randomUUID();
    createdUserIds.push(userId);

    expect(await db!.getUserRating(userId)).toBeNull();

    const saved = await db!.upsertUserRating({
      userId,
      rating: 1620,
      deviation: 180,
      volatility: 0.055,
    });
    expect(saved.rating).toBe(1620);

    const reread = await db!.getUserRating(userId);
    expect(reread).toEqual(saved);

    const updated = await db!.upsertUserRating({ ...saved, rating: 1700 });
    expect(updated.rating).toBe(1700);
  });

  it('records an attempt against a puzzle and reads it back', async () => {
    const puzzle = await db!.insertPuzzle({
      board: encodeBoard(emptyBoard()),
      piece1: 'S',
      piece2: 'Z',
      optimalLine: sampleLine,
      optimalMetrics: boardMetrics(emptyBoard()),
    });
    createdPuzzleIds.push(puzzle.id);

    const userId = crypto.randomUUID();
    const attempt = await db!.insertAttempt({
      userId,
      puzzleId: puzzle.id,
      userLine: sampleLine,
      solved: true,
    });

    expect(attempt.solved).toBe(true);
    expect(attempt.puzzleId).toBe(puzzle.id);
    expect(typeof attempt.createdAt).toBe('string');

    const attempts = await db!.getUserAttempts(userId);
    expect(attempts).toHaveLength(1);
    expect(attempts[0].id).toBe(attempt.id);
  });

  it('reads attempt history joined with the puzzle difficulty', async () => {
    const puzzle = await db!.insertPuzzle({
      board: encodeBoard(emptyBoard()),
      piece1: 'I',
      piece2: 'O',
      optimalLine: sampleLine,
      optimalMetrics: boardMetrics(emptyBoard()),
      glicko: { rating: 1623 },
    });
    createdPuzzleIds.push(puzzle.id);

    const userId = crypto.randomUUID();
    await db!.insertAttempt({ userId, puzzleId: puzzle.id, userLine: sampleLine, solved: false });

    const history = await db!.getUserAttemptHistory(userId);
    expect(history).toHaveLength(1);
    expect(history[0].puzzleId).toBe(puzzle.id);
    expect(history[0].difficulty).toBe(1623);
    expect(history[0].solved).toBe(false);
  });

  it('upserts a 1-5 star rating (one row per user) and aggregates community stats', async () => {
    const puzzle = await db!.insertPuzzle({
      board: encodeBoard(emptyBoard()),
      piece1: 'O',
      piece2: 'I',
      optimalLine: sampleLine,
      optimalMetrics: boardMetrics(emptyBoard()),
    });
    createdPuzzleIds.push(puzzle.id);

    const userA = crypto.randomUUID();
    const userB = crypto.randomUUID();

    expect(await db!.getMyStarRating(userA, puzzle.id)).toBeNull();
    expect(await db!.getStarStats(puzzle.id)).toEqual({ avg: 0, count: 0 });

    // A rates 4, B rates 2: avg 3, count 2.
    await db!.upsertStarRating(userA, puzzle.id, 4);
    await db!.upsertStarRating(userB, puzzle.id, 2);
    expect(await db!.getMyStarRating(userA, puzzle.id)).toBe(4);
    expect(await db!.getStarStats(puzzle.id)).toEqual({ avg: 3, count: 2 });

    // A re-rates 5: one row per user, so count stays 2 and the avg moves to 3.5.
    await db!.upsertStarRating(userA, puzzle.id, 5);
    expect(await db!.getMyStarRating(userA, puzzle.id)).toBe(5);
    expect(await db!.getStarStats(puzzle.id)).toEqual({ avg: 3.5, count: 2 });
  });

  it('derives the miss set (attempted, never solved) oldest-first and exits on solve', async () => {
    const made = [];
    for (const [p1, p2] of [
      ['T', 'L'],
      ['J', 'S'],
    ] as const) {
      const puzzle = await db!.insertPuzzle({
        board: encodeBoard(emptyBoard()),
        piece1: p1,
        piece2: p2,
        optimalLine: sampleLine,
        optimalMetrics: boardMetrics(emptyBoard()),
      });
      createdPuzzleIds.push(puzzle.id);
      made.push(puzzle);
    }
    const [p1, p2] = made;
    const userId = crypto.randomUUID();

    // Miss p1, then miss p2: both are misses, p1 first (oldest).
    await db!.insertAttempt({ userId, puzzleId: p1.id, userLine: sampleLine, solved: false });
    await tick();
    await db!.insertAttempt({ userId, puzzleId: p2.id, userLine: sampleLine, solved: false });
    expect(await db!.getMissPuzzleIds(userId)).toEqual([p1.id, p2.id]);

    await tick();
    await db!.insertAttempt({ userId, puzzleId: p1.id, userLine: sampleLine, solved: true });
    expect(await db!.getMissPuzzleIds(userId)).toEqual([p2.id]);
  });

  it('counts live community solve stats for a puzzle', async () => {
    const puzzle = await db!.insertPuzzle({
      board: encodeBoard(emptyBoard()),
      piece1: 'L',
      piece2: 'J',
      optimalLine: sampleLine,
      optimalMetrics: boardMetrics(emptyBoard()),
    });
    createdPuzzleIds.push(puzzle.id);

    // No attempts yet: 0 of 0.
    expect(await db!.getPuzzleSolveStats(puzzle.id)).toEqual({ total: 0, solved: 0 });

    // Three attempts by distinct users: two solved (A+), one not.
    for (const solved of [true, true, false]) {
      await db!.insertAttempt({
        userId: crypto.randomUUID(),
        puzzleId: puzzle.id,
        userLine: sampleLine,
        solved,
        score: solved ? 99 : 70,
      });
    }
    expect(await db!.getPuzzleSolveStats(puzzle.id)).toEqual({ total: 3, solved: 2 });
  });

  it('derives the persistent anti-repeat window from attempts', async () => {
    const made = [];
    for (const [p1, p2] of [
      ['T', 'L'],
      ['J', 'S'],
      ['Z', 'O'],
    ] as const) {
      const puzzle = await db!.insertPuzzle({
        board: encodeBoard(emptyBoard()),
        piece1: p1,
        piece2: p2,
        optimalLine: sampleLine,
        optimalMetrics: boardMetrics(emptyBoard()),
      });
      createdPuzzleIds.push(puzzle.id);
      made.push(puzzle);
    }
    const [p1, p2, p3] = made;

    const userId = crypto.randomUUID();
    // Insert in order, spacing each so created_at strictly increases.
    for (const pz of [p1, p2, p3, p1]) {
      await db!.insertAttempt({ userId, puzzleId: pz.id, userLine: sampleLine, solved: false });
      await tick();
    }

    const window = await db!.getRecentAttemptedPuzzleIds(userId);
    // Distinct, newest first: p1 (re-attempted last) then p3, p2.
    expect(window).toEqual([p1.id, p3.id, p2.id]);

    expect(await db!.getRecentAttemptedPuzzleIds(userId)).toEqual(window);

    // The limit caps the window (oldest distinct ids fall out).
    expect(await db!.getRecentAttemptedPuzzleIds(userId, 2)).toEqual([p1.id, p3.id]);
  });

  it('round-trips user prefs (key bindings) via upsert and read', async () => {
    const userId = crypto.randomUUID();
    createdUserIds.push(userId);

    expect(await db!.getUserPrefs(userId)).toBeNull();

    const saved = await db!.upsertUserPrefs({
      userId,
      bindings: { 'move-left': 'ArrowLeft', 'rotate-cw': 'k' },
    });
    expect(saved.bindings['rotate-cw']).toBe('k');

    const reread = await db!.getUserPrefs(userId);
    expect(reread).toEqual(saved);

    const updated = await db!.upsertUserPrefs({
      userId,
      bindings: { 'rotate-cw': 'j' },
    });
    expect(updated.bindings['rotate-cw']).toBe('j');
  });

  it('scans puzzles by requested columns and bulk-updates/soft-deletes by id', async () => {
    const base = {
      board: encodeBoard(emptyBoard()),
      piece1: 'T' as const,
      piece2: 'L' as const,
      optimalLine: sampleLine,
      optimalMetrics: boardMetrics(emptyBoard()),
    };
    const a = await db!.insertPuzzle({ ...base, tags: ['burn'] });
    const b = await db!.insertPuzzle({ ...base, tags: ['dig'] });
    createdPuzzleIds.push(a.id, b.id);

    const scanned = await db!.scanPuzzles(['id', 'tags']);
    const byId = new Map(scanned.map((r) => [r.id, r]));
    expect(byId.get(a.id)?.tags).toEqual(['burn']);
    expect(byId.get(b.id)?.tags).toEqual(['dig']);

    const activeOnly = await db!.scanPuzzles(['id'], { active: true });
    expect(activeOnly.some((r) => r.id === a.id)).toBe(true);

    const updatedCount = await db!.bulkSetPuzzlesActive([a.id, b.id], false);
    expect(updatedCount).toBe(2);
    const stillActive = await db!.scanPuzzles(['id'], { active: true });
    expect(stillActive.some((r) => r.id === a.id || r.id === b.id)).toBe(false);

    await db!.bulkSetPuzzlesActive([a.id, b.id], true);
    const restored = await db!.scanPuzzles(['id', 'active'], { active: true });
    expect(restored.some((r) => r.id === a.id)).toBe(true);

    const patched = await db!.bulkUpdatePuzzles([a.id], { tags: ['burn', 'dig'] });
    expect(patched).toBe(1);
    const rePatched = await db!.getPuzzle(a.id);
    expect(rePatched!.tags).toEqual(['burn', 'dig']);
  });

  it('applies per-row patches, reads full rows by id/number, and bulk-deletes', async () => {
    const base = {
      board: encodeBoard(emptyBoard()),
      piece1: 'S' as const,
      piece2: 'O' as const,
      optimalLine: sampleLine,
      optimalMetrics: boardMetrics(emptyBoard()),
    };
    const a = await db!.insertPuzzle({ ...base, tags: ['burn'] });
    const b = await db!.insertPuzzle({ ...base, tags: ['dig'] });
    createdPuzzleIds.push(a.id, b.id);

    // applyPuzzlePatches: a different patch per row (the migration-script write loop), failures
    // collected rather than thrown.
    const { updated, failures } = await db!.applyPuzzlePatches([
      { id: a.id, patch: { tags: ['burn', 'well-maintenance'] } },
      { id: b.id, patch: { tags: ['dig', 'burn'] } },
    ]);
    expect(updated).toBe(2);
    expect(failures).toEqual([]);
    expect((await db!.getPuzzle(a.id))!.tags).toEqual(['burn', 'well-maintenance']);

    const byIds = await db!.getPuzzlesByIds([a.id, b.id]);
    expect(byIds.map((r) => r.id).sort()).toEqual([a.id, b.id].sort());
    expect(await db!.getPuzzlesByIds([])).toEqual([]);
    const byNumbers = await db!.getPuzzlesByNumbers([a.number!, b.number!]);
    expect(byNumbers.map((r) => r.id).sort()).toEqual([a.id, b.id].sort());

    const deleted = await db!.bulkDeletePuzzles([a.id, b.id]);
    expect(deleted).toBe(2);
    expect(await db!.getPuzzle(a.id)).toBeNull();
    expect(await db!.getPuzzle(b.id)).toBeNull();
  });
});
