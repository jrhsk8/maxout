/** The score so far in a set, for playing it back. */

import {
  type DuelMatchRecord,
  type DuelOutcome,
  duelOutcomeFor,
  duelViewerRef,
} from '@trainer/data';

export interface SetGameView {
  record: DuelMatchRecord;
  outcome: DuelOutcome;
  replayable: boolean;
}

export function setGameViews(
  games: readonly DuelMatchRecord[],
  meId: string,
  now?: number,
): SetGameView[] {
  return games
    .slice()
    .sort((a, b) => (a.match.gameNumber ?? 1) - (b.match.gameNumber ?? 1))
    .map((record) => {
      const ref = duelViewerRef(record.match, meId);
      const view = duelOutcomeFor(record, ref, now);
      return { record, outcome: view.outcome, replayable: view.replayable };
    });
}

/** The score of the set after this game. */
export function standingThrough(
  views: readonly SetGameView[],
  uptoIndex: number,
): { mine: number; theirs: number } {
  let mine = 0;
  let theirs = 0;
  for (let i = 0; i <= uptoIndex && i < views.length; i++) {
    if (views[i].outcome === 'win') mine++;
    else if (views[i].outcome === 'loss') theirs++;
  }
  return { mine, theirs };
}
