/** Groups and sorts games for the History tables. */

import {
  type DuelMatchRecord,
  type DuelOutcome,
  duelOutcomeFor,
  type DuelSet,
  PENDING_VOID_AFTER_MS,
  type PlayerTag,
  type SoloGameRecord,
} from '@trainer/data';

export type RatingDelta = { before: number; after: number };

export interface RankedRow {
  record: DuelMatchRecord;
  opponentId: string;
  opponentUsername: string;
  opponentTags: PlayerTag[];
  isBot: boolean;
  myScore: number | null;
  opponentScore: number | null;
  outcome: DuelOutcome;
  replayable: boolean;
  mineIsCapture: boolean;
  /** This side's rating trajectory; null when unrated or unsettled. */
  rating: RatingDelta | null;
}

export function toRankedRow(
  record: DuelMatchRecord,
  userId: string,
  usernames: Map<string, string>,
  tags: Map<string, PlayerTag[]>,
  botNames: Map<string, string>,
  now: number = Date.now(),
): RankedRow {
  const view = duelOutcomeFor(record, userId, now);
  const bot = record.match.botKey;
  const mySnap = record.match.playerA === userId ? record.match.ratings.a : record.match.ratings.b;
  // Only show a rating change for a game that counted.
  const settled = view.outcome === 'win' || view.outcome === 'loss' || view.outcome === 'draw';
  const ratingAfter = settled ? (view.mine?.ratingAfter ?? null) : null;
  return {
    record,
    opponentId: view.opponentId,
    opponentUsername: bot
      ? (botNames.get(bot) ?? bot)
      : (usernames.get(view.opponentId) ?? '(unknown)'),
    opponentTags: bot ? [] : (tags.get(view.opponentId) ?? []),
    isBot: bot !== null,
    myScore: view.mine?.score ?? null,
    opponentScore: view.theirs?.score ?? record.match.botScore,
    outcome: view.outcome,
    replayable: view.replayable,
    mineIsCapture: record.results.some((r) => r.userId === userId && r.source === 'capture'),
    rating: ratingAfter != null ? { before: mySnap.rating, after: ratingAfter } : null,
  };
}

export function historyReaches29(
  soloGames: readonly SoloGameRecord[],
  rankedRows: readonly RankedRow[],
  userId: string,
): boolean {
  return (
    soloGames.some((g) => g.level >= 29) ||
    rankedRows.some((row) => row.record.results.some((r) => r.userId === userId && r.level >= 29))
  );
}

export type RankedEntry =
  | { kind: 'single'; row: RankedRow }
  | {
      kind: 'set';
      set: DuelSet;
      /** The set's games, game 1 first (the order they were played). */
      rows: RankedRow[];
      myWins: number;
      oppWins: number;
      /** The badge the set row wears; per-game outcomes stay on the games. */
      outcome: DuelOutcome;
      netRating: { before: number; after: number; delta: number } | null;
    };

export function arrangeRankedEntries(
  rows: readonly RankedRow[],
  sets: readonly DuelSet[],
  userId: string,
  now: number = Date.now(),
): RankedEntry[] {
  const bySet = new Map<string, RankedRow[]>();
  const singles: RankedEntry[] = [];
  for (const row of rows) {
    const setId = row.record.match.setId;
    if (setId) {
      const list = bySet.get(setId) ?? [];
      list.push(row);
      bySet.set(setId, list);
    } else {
      singles.push({ kind: 'single', row });
    }
  }
  const setEntries: RankedEntry[] = sets.map((set) => {
    const games = (bySet.get(set.id) ?? [])
      .slice()
      .sort((a, b) => (a.record.match.gameNumber ?? 1) - (b.record.match.gameNumber ?? 1));
    bySet.delete(set.id);
    const iAmA = set.playerA === userId;
    const myWins = iAmA ? set.aWins : set.bWins;
    const oppWins = iAmA ? set.bWins : set.aWins;
    // If nothing has happened for an hour, it doesn't count.
    const liveOutcome: DuelOutcome =
      now - Date.parse(set.updatedAt) > PENDING_VOID_AFTER_MS ? 'void' : 'pending';
    const outcome: DuelOutcome =
      set.status === 'complete'
        ? myWins > oppWins
          ? 'win'
          : 'loss'
        : set.status === 'abandoned'
          ? 'abandoned'
          : set.status === 'voided'
            ? 'void'
            : liveOutcome;
    const rated = games.filter((g): g is RankedRow & { rating: RatingDelta } => g.rating != null);
    const netRating = rated.length
      ? {
          before: rated[0]!.rating.before,
          after: rated[rated.length - 1]!.rating.after,
          delta: Math.round(rated.reduce((sum, g) => sum + (g.rating.after - g.rating.before), 0)),
        }
      : null;
    return { kind: 'set', set, rows: games, myWins, oppWins, outcome, netRating };
  });
  // If a game's set didn't load, show the game by itself.
  for (const orphans of bySet.values()) {
    for (const row of orphans) singles.push({ kind: 'single', row });
  }
  const when = (e: RankedEntry) =>
    e.kind === 'single' ? e.row.record.match.createdAt : e.set.createdAt;
  return [...singles, ...setEntries].sort((a, b) => when(b).localeCompare(when(a)));
}

export function pbSetterIds(games: readonly SoloGameRecord[]): Set<string> {
  const chronological = games
    .filter((g) => !g.testGame && g.gameType == null)
    .slice()
    .sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const setters = new Set<string>();
  let best = 0;
  for (const g of chronological) {
    if (g.score > best) {
      setters.add(g.id);
      best = g.score;
    }
  }
  return setters;
}
