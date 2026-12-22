/** Another player's history. */

import { useMemo } from 'react';

import type { AttemptHistoryEntry, DataAccess } from '@trainer/data';
import type { NesRegion } from '@trainer/game';

import { historyCopy } from '../copy/history.js';
import { History, type HistoryDb, type HistoryDuelDb, type HistoryMode } from './History.js';

export type PlayerHistoryDb = Pick<
  DataAccess,
  | 'getPlayerPuzzleHistory'
  | 'getPuzzle'
  | 'getPlayerProfileStats'
  | 'getSoloLinesBest'
  | 'getUserSoloGames'
  | 'getSoloGameLog'
>;

export interface PlayerHistoryProps {
  db: PlayerHistoryDb;
  duelDb?: HistoryDuelDb;
  /** The viewed player's resolved uid (Account resolves the username first). */
  userId: string;
  username: string;
  mode: HistoryMode;
  onModeChange: (mode: HistoryMode) => void;
  /** Returns to the player's profile page. */
  onBack: () => void;
  /** Opens a ranked opponent's profile; absent leaves names unlinked. */
  onOpenProfile?: (userId: string, username: string) => void;
  /** Opens a bot opponent's public profile; absent leaves bot names unlinked. */
  onOpenBot?: (key: string) => void;
  /** Launches a solo run on an analyzed game's seed; seeds are public. */
  onPracticeSeed?: (seed: string, startLevel: number, region?: NesRegion) => void;
  /** The person looking, not the player. */
  isPro?: boolean;
  onSeePro?: () => void;
}

export function PlayerHistory({
  db,
  duelDb,
  userId,
  username,
  mode,
  onModeChange,
  onBack,
  onOpenProfile,
  onOpenBot,
  onPracticeSeed,
  isPro = false,
  onSeePro,
}: PlayerHistoryProps) {
  // You can't read someone else's attempts, so this comes from a function that leaves out their
  // moves.
  const historyDb: HistoryDb = useMemo(
    () => ({
      getUserAttemptHistory: async (uid: string): Promise<AttemptHistoryEntry[]> =>
        (await db.getPlayerPuzzleHistory(uid)).map((e) => ({
          id: e.id,
          userId: uid,
          puzzleId: e.puzzleId,
          userLine: [],
          solved: e.solved,
          score: null,
          ratingBefore: e.ratingBefore,
          ratingAfter: e.ratingAfter,
          rated: true,
          createdAt: e.createdAt,
          difficulty: e.difficulty,
          number: e.number,
          tags: e.tags,
        })),
      getPuzzle: (id: string) => db.getPuzzle(id),
      getPlayerProfileStats: (uid: string) => db.getPlayerProfileStats(uid),
      getSoloLinesBest: (uid: string) => db.getSoloLinesBest(uid),
    }),
    [db],
  );

  return (
    <section
      data-testid="view-player-history"
      aria-label={historyCopy.playerHistoryTitle(username)}
    >
      <div className="history-review-bar">
        <button type="button" data-testid="player-history-back" onClick={onBack}>
          {historyCopy.backToPlayerProfile}
        </button>
      </div>
      <h2 data-testid="player-history-title">{historyCopy.playerHistoryTitle(username)}</h2>
      <History
        key={mode}
        foreign
        db={historyDb}
        userId={userId}
        soloDb={{
          getUserSoloGames: (uid: string) => db.getUserSoloGames(uid),
          getSoloGameLog: (id: string) => db.getSoloGameLog(id),
        }}
        duelDb={duelDb}
        onOpenProfile={onOpenProfile}
        onOpenBot={onOpenBot}
        initialMode={mode}
        onModeChange={onModeChange}
        onPracticeSeed={onPracticeSeed}
        isPro={isPro}
        onSeePro={onSeePro}
      />
    </section>
  );
}
