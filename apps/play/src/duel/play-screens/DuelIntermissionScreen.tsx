/** The break between games in a set. */

import { duelCopy } from '../../copy/duel.js';
import { heartsGlyphs } from '../../game/screen-format.js';
import type { DuelSessionState } from '../duel-session.js';

export interface DuelIntermissionScreenProps {
  ui: DuelSessionState;
  nextGameReadied: boolean;
  onReadyForNextGame: () => void;
  onReset: () => void;
}

export function DuelIntermissionScreen({
  ui,
  nextGameReadied,
  onReadyForNextGame,
  onReset,
}: DuelIntermissionScreenProps) {
  const set = ui.set;
  const won = ui.verdict?.outcome === 'win';
  return (
    <div data-testid="duel-intermission" className="duel-page">
      <div className="screen-heading">
        <div className="screen-kicker">
          {duelCopy.setKicker(ui.match?.rated !== false, set ? set.target * 2 - 1 : 3)}
        </div>
        <h1 className="screen-title">
          {won ? duelCopy.youTakeGame : duelCopy.opponentTakesGame(ui.opponent?.username)}{' '}
          {set ? set.gameNumber : ''}
        </h1>
      </div>
      {set ? (
        <div className="set-standing" data-testid="duel-set-standing">
          <span className="set-hearts">{heartsGlyphs({ won: set.myWins, of: set.target })}</span>
          <span className="set-score">
            {set.myWins} - {set.oppWins}
          </span>
          <span className="set-hearts is-opp">
            {heartsGlyphs({ won: set.oppWins, of: set.target })}
          </span>
        </div>
      ) : null}
      {ui.verdict?.rating ? (
        <p className="muted">
          {duelCopy.ratingLinePrefix}
          {Math.round(ui.verdict.rating.before)}
          {duelCopy.ratingArrow}
          {Math.round(ui.verdict.rating.after)}
          {duelCopy.ratingSuffixPerGame}
        </p>
      ) : null}
      {ui.verdict?.myScoreCapped ? (
        <p data-testid="duel-score-capped" className="note-warn">
          {duelCopy.scoreCappedNote}
        </p>
      ) : null}
      <div className="info-banner">
        {duelCopy.firstToWinsPrefix}
        {set?.target ?? 2}
        {duelCopy.firstToWinsSuffix}
      </div>
      <div className="duel-ready">
        <button
          type="button"
          data-testid="duel-next-game-ready"
          className="cta-primary"
          data-pad-start
          disabled={nextGameReadied}
          onClick={onReadyForNextGame}
        >
          {duelCopy.readyForGame((set?.gameNumber ?? 1) + 1)}
        </button>
        {nextGameReadied ? (
          <p className="muted">{duelCopy.readyWaitingOpponent}</p>
        ) : (
          <p className="muted">{duelCopy.nextGameHint}</p>
        )}
      </div>
      <div className="duel-actions">
        <button
          type="button"
          className="cta-ghost"
          data-pad-back
          title={duelCopy.leaveEndsSetTitle}
          onClick={onReset}
        >
          {duelCopy.leaveEndsSetButton}
        </button>
      </div>
    </div>
  );
}
