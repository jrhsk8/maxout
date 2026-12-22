/** Plays back a whole set, one game after another. */

import { useEffect, useState } from 'react';

import { type DuelSetRecord, setTargetWins } from '@trainer/data';

import { duelCopy } from '../copy/duel.js';
import { heartsGlyphs } from '../game/screen-format.js';
import { setGameViews, standingThrough } from './duel-set-replay.js';
import { DuelReplay } from './DuelReplay.js';
import type { DuelViewDb } from './DuelView.js';

export interface DuelSetReplayProps {
  setRecord: DuelSetRecord;
  meId: string;
  db: Pick<DuelViewDb, 'getUsernames' | 'getBotGame' | 'listBotPersonas'>;
  onClose: () => void;
}

export function DuelSetReplay({ setRecord, meId, db, onClose }: DuelSetReplayProps) {
  const views = setGameViews(setRecord.games, meId);
  const [index, setIndex] = useState(0);
  // Goes away when they move to another game.
  const [ended, setEnded] = useState(false);
  useEffect(() => setEnded(false), [index]);

  if (views.length === 0) {
    return (
      <div className="duel-page">
        <p>{duelCopy.emptySet}</p>
        <button type="button" className="cta-ghost cta-ghost-sm" onClick={onClose}>
          {duelCopy.back}
        </button>
      </div>
    );
  }

  const clampedIndex = Math.min(index, views.length - 1);
  const current = views[clampedIndex];
  const standing = standingThrough(views, clampedIndex);
  const target = setTargetWins(setRecord.set.format);
  const hasNext = clampedIndex < views.length - 1;

  return (
    <div className="duel-page" data-testid="duel-set-replay">
      <div className="duel-statusline">
        <span>{duelCopy.setGameOfM(clampedIndex + 1, views.length)}</span>
        <span className="set-standing" data-testid="duel-set-replay-standing">
          <span className="set-hearts">{heartsGlyphs({ won: standing.mine, of: target })}</span>
          <span className="set-score">
            {standing.mine} - {standing.theirs}
          </span>
          <span className="set-hearts is-opp">
            {heartsGlyphs({ won: standing.theirs, of: target })}
          </span>
        </span>
        <button
          type="button"
          className="cta-ghost cta-ghost-sm"
          data-testid="duel-set-prev-game"
          disabled={clampedIndex === 0}
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
        >
          {duelCopy.previousGameButton}
        </button>
        {ended && hasNext ? (
          <span className="faint" data-testid="duel-set-end-beat">
            {duelCopy.gameFinishedNote}
          </span>
        ) : null}
        <button
          type="button"
          className="cta-ghost cta-ghost-sm"
          data-testid="duel-set-next-game"
          disabled={!hasNext}
          onClick={() => setIndex((i) => Math.min(views.length - 1, i + 1))}
        >
          {duelCopy.nextGameButton}
        </button>
      </div>
      {current.replayable ? (
        <DuelReplay
          key={current.record.match.id}
          record={current.record}
          meId={meId}
          db={db}
          onClose={onClose}
          onGameEnd={() => setEnded(true)}
        />
      ) : (
        <div>
          <p>{duelCopy.setGameMissingLog}</p>
          <button type="button" className="cta-ghost cta-ghost-sm" onClick={onClose}>
            {duelCopy.backToHistoryButton}
          </button>
        </div>
      )}
    </div>
  );
}
