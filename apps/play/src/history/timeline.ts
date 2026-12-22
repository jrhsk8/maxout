/** Puts puzzles, solo games and matches in one list, newest first. */

import {
  type AttemptHistoryEntry,
  type DuelMatchRecord,
  duelOutcomeFor,
  type SoloGameRecord,
} from '@trainer/data';
import { decodeGameType } from '@trainer/game';

import { activityCopy } from '../copy/activity.js';
import { historyCopy } from '../copy/history.js';
import { tagDisplay } from '../tags/tag-vocab.js';

export function gameTypeChipLabel(gameType: string | null): string | null {
  if (!gameType) return null;
  // PAL is stored in the same place but isn't a Gym mode.
  if (gameType === 'pal') return historyCopy.gameTypePal;
  const decoded = decodeGameType(gameType);
  if (!decoded) return null;
  switch (decoded.kind) {
    case 'floor':
      return historyCopy.gameTypeFloor(decoded.height);
    case 'drought':
      return historyCopy.gameTypeDrought(decoded.modifier);
    case 'tspins':
      return historyCopy.gameTypeTspins;
    case 'garbage':
      return historyCopy.gameTypeGarbage(decoded.style);
    case 'transition':
      return historyCopy.gameTypeTransition(decoded.modifier);
    case 'lowstack':
      return historyCopy.gameTypeLowStack(decoded.modifier);
    case 'crunch':
      return historyCopy.gameTypeCrunch(decoded.modifier);
    case 'btype':
      return historyCopy.gameTypeBType(decoded.height);
    case 'qtap':
      return historyCopy.gameTypeTaps(decoded.modifier);
    case 'tapqty':
      return historyCopy.gameTypeTapQuantity(decoded.modifier);
    case 'setups':
      return historyCopy.gameTypeSetups(decoded.preset);
    case 'pace':
      return historyCopy.gameTypePace(decoded.modifier);
  }
}

export function puzzleRatingDeltas(
  attempts: readonly Pick<
    AttemptHistoryEntry,
    'id' | 'createdAt' | 'ratingBefore' | 'ratingAfter'
  >[],
): Map<string, number | null> {
  const deltas = new Map<string, number | null>();
  const chronological = attempts.slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  let prev: number | null = null;
  for (const a of chronological) {
    const before = a.ratingBefore ?? prev;
    deltas.set(a.id, before !== null && a.ratingAfter !== null ? a.ratingAfter - before : null);
    if (a.ratingAfter !== null) prev = a.ratingAfter;
  }
  return deltas;
}

export type ActivityAttempt = Pick<
  AttemptHistoryEntry,
  'id' | 'createdAt' | 'solved' | 'ratingBefore' | 'ratingAfter' | 'tags'
>;

export type ActivitySoloGame = Pick<
  SoloGameRecord,
  'id' | 'playedAt' | 'score' | 'startLevel' | 'gameType'
> & {
  testGame?: boolean;
};

/** The feed's three sources in their minimal shapes, plus the viewed player. */
export interface ActivitySources {
  attempts: readonly ActivityAttempt[];
  solo: readonly ActivitySoloGame[];
  duels: readonly DuelMatchRecord[];
  userId: string;
}

export interface ActivityRow {
  kind: 'puzzle' | 'solo' | 'duel';
  id: string;
  title: string;
  meta: string;
  delta: number | null;
  /** True when this is the game that set the player's personal best. */
  pb: boolean;
  /** ISO timestamp, the newest-first ordering key. */
  timestamp: string;
}

function duelTitle(outcome: string): string {
  switch (outcome) {
    case 'win':
      return activityCopy.duelWon;
    case 'loss':
      return activityCopy.duelLost;
    case 'draw':
      return activityCopy.duelDrew;
    case 'abandoned':
      return activityCopy.duelAbandoned;
    case 'void':
      return activityCopy.duelVoid;
    default:
      return activityCopy.duelPending;
  }
}

/** The newest `limit` events as compact presentation rows. */
export function recentActivity(
  sources: ActivitySources,
  limit: number,
  personalBest?: number | null,
): ActivityRow[] {
  const { attempts, solo, duels, userId } = sources;

  const puzzleDelta = puzzleRatingDeltas(attempts);

  // We only load the last 50 matches, so compare with the real best.
  const soloScores = solo.filter((g) => !g.testGame && g.gameType == null).map((g) => g.score);
  const duelScores = duels
    .map((d) => duelOutcomeFor(d, userId).mine?.score)
    .filter((s): s is number => s != null);
  const pbScore =
    personalBest !== undefined ? (personalBest ?? 0) : Math.max(0, ...soloScores, ...duelScores);

  // Only the first game to reach it, so ties don't all say "New personal best".
  let pbSetterId: string | null = null;
  if (pbScore > 0) {
    let earliest: string | null = null;
    const consider = (id: string, score: number, at: string) => {
      if (score === pbScore && (earliest === null || at.localeCompare(earliest) < 0)) {
        earliest = at;
        pbSetterId = id;
      }
    };
    for (const g of solo) {
      if (!g.testGame && g.gameType == null) consider(g.id, g.score, g.playedAt);
    }
    for (const d of duels) {
      const mine = duelOutcomeFor(d, userId).mine;
      if (mine) consider(d.match.id, mine.score, d.match.createdAt);
    }
  }

  const rows: ActivityRow[] = [
    ...attempts.map<ActivityRow>((e) => {
      const tags = e.tags
        .slice(0, 2)
        .map((t) => tagDisplay(t).label)
        .join(' · ');
      return {
        kind: 'puzzle',
        id: e.id,
        title: e.solved ? activityCopy.solvedPuzzle : activityCopy.missedPuzzle,
        meta: tags || activityCopy.untagged,
        delta: puzzleDelta.get(e.id) ?? null,
        pb: false,
        timestamp: e.createdAt,
      };
    }),
    ...solo.map<ActivityRow>((g) => {
      const isPB = g.id === pbSetterId;
      // Name the mode, so practice doesn't look like a normal game.
      const practice = gameTypeChipLabel(g.gameType);
      return {
        kind: 'solo',
        id: g.id,
        title: isPB
          ? activityCopy.newPersonalBest
          : practice
            ? activityCopy.soloPracticeGame(practice)
            : activityCopy.soloGame,
        meta: activityCopy.soloMeta(g.score, g.startLevel),
        delta: null,
        pb: isPB,
        timestamp: g.playedAt,
      };
    }),
    ...duels.map<ActivityRow>((record) => {
      const view = duelOutcomeFor(record, userId);
      const mine = view.mine;
      const oppScore = view.theirs?.score ?? record.match.botScore ?? null;
      const meta = mine
        ? oppScore != null
          ? `${mine.score.toLocaleString()} - ${oppScore.toLocaleString()}`
          : mine.score.toLocaleString()
        : '-';
      const ratings = record.match.ratings;
      const pre = userId === record.match.playerA ? ratings?.a?.rating : ratings?.b?.rating;
      const delta =
        mine && mine.ratingAfter != null && pre != null ? Math.round(mine.ratingAfter - pre) : null;
      const isPB = record.match.id === pbSetterId;
      return {
        kind: 'duel',
        id: record.match.id,
        title: duelTitle(view.outcome),
        meta,
        delta,
        pb: isPB,
        timestamp: record.match.createdAt,
      };
    }),
  ];

  return rows.sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, limit);
}
