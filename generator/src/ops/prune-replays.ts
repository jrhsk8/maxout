/**
 * Removes old replays from free accounts.
 *
 *   npx tsx generator/src/ops/prune-replays.ts            (dry run, default)
 *   npx tsx generator/src/ops/prune-replays.ts --apply    (actually null logs)
 */

import {
  isProtectedRow,
  type PlayerPbSummary,
  type PrunableDuelResult,
  type PrunableSoloGame,
  type RetentionSubscription,
  shouldPrune,
} from '@trainer/data';

import { createOpsDataAccess, loadRepoEnv } from '../gen-harness.js';

/** More than this makes the address too long. */
const CLEAR_BATCH = 200;

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  loadRepoEnv();
  const { db } = createOpsDataAccess('service');
  const now = new Date();

  const [subscriptions, favorites, soloRows, duelRows] = await Promise.all([
    db.getAllSubscriptions(),
    db.listAllFavorites(),
    db.listPrunableSoloGames(),
    db.listPrunableDuelResults(),
  ]);

  const subByUser = new Map<string, RetentionSubscription>(
    subscriptions.map((s) => [
      s.userId,
      { status: s.status, currentPeriodEnd: s.currentPeriodEnd, cancelAt: s.cancelAt },
    ]),
  );
  const favoriteSolo = new Set(
    favorites.filter((f) => f.soloGameId !== null).map((f) => f.soloGameId!),
  );
  const favoriteDuel = new Set(
    favorites.filter((f) => f.duelMatchId !== null).map((f) => `${f.duelMatchId}:${f.userId}`),
  );

  const userIds = [...new Set([...soloRows, ...duelRows].map((r) => r.userId))];
  const pbByUser = new Map<string, PlayerPbSummary>();
  for (const userId of userIds) {
    const [pbs, linesBest] = await Promise.all([
      db.getPlayerLevelPbs(userId),
      db.getSoloLinesBest(userId),
    ]);
    pbByUser.set(userId, {
      byLevel: new Map(pbs.map((pb) => [pb.startLevel, pb.score])),
      bestLines: linesBest?.lines ?? Number.MAX_SAFE_INTEGER,
    });
  }

  const soloToPrune = soloRows.filter((row: PrunableSoloGame) =>
    shouldPrune(
      {
        createdAt: row.playedAt,
        protected: isProtectedRow(row, favoriteSolo.has(row.id), pbByUser.get(row.userId)),
      },
      subByUser.get(row.userId) ?? null,
      now,
    ),
  );
  const duelToPrune = duelRows.filter((row: PrunableDuelResult) =>
    shouldPrune(
      {
        createdAt: row.createdAt,
        protected: isProtectedRow(
          row,
          favoriteDuel.has(`${row.matchId}:${row.userId}`),
          pbByUser.get(row.userId),
        ),
      },
      subByUser.get(row.userId) ?? null,
      now,
    ),
  );

  console.log(`replay-bearing rows: ${soloRows.length} solo, ${duelRows.length} duel`);
  console.log(`subscriptions: ${subscriptions.length}, favorites: ${favorites.length}`);
  console.log(`to prune: ${soloToPrune.length} solo, ${duelToPrune.length} duel`);

  if (!apply) {
    console.log('dry run: nothing written. Re-run with --apply to null these logs.');
    return;
  }

  for (let i = 0; i < soloToPrune.length; i += CLEAR_BATCH) {
    await db.clearSoloGameLogs(soloToPrune.slice(i, i + CLEAR_BATCH).map((r) => r.id));
  }
  await db.clearDuelResultLogs(duelToPrune.map((r) => ({ matchId: r.matchId, userId: r.userId })));
  console.log(`pruned: ${soloToPrune.length} solo logs, ${duelToPrune.length} duel logs nulled.`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
