/** The win or loss screen. */

import { duelCopy, OUTCOME_LABEL } from '../copy/duel.js';
import type { DuelSessionState } from './duel-session.js';

export interface DuelRevealOverlayProps {
  ui: DuelSessionState;
  showResult: boolean;
  /** True once the big YOU WIN or YOU LOSE has played. */
  revealDone: boolean;
  onRevealDone(): void;
}

export function DuelRevealOverlay({
  ui,
  showResult,
  revealDone,
  onRevealDone,
}: DuelRevealOverlayProps) {
  const v = ui.verdict;
  if (!v || !showResult || revealDone || v.outcome === 'void') return null;
  const word =
    v.outcome === 'win'
      ? duelCopy.revealWin
      : v.outcome === 'loss'
        ? duelCopy.revealLoss
        : duelCopy.revealDraw;
  const tone = v.outcome === 'win' ? 'is-win' : v.outcome === 'loss' ? 'is-loss' : 'is-neutral';
  return (
    <div data-testid="duel-reveal" className={`duel-reveal ${tone}`} onClick={onRevealDone}>
      <span className="duel-reveal-word">{word}</span>
      <span className="duel-reveal-scores">
        {v.myScore.toLocaleString()} - {(v.opponentScore ?? 0).toLocaleString()}
      </span>
    </div>
  );
}

export interface DuelVerdictBannerProps {
  ui: DuelSessionState;
  showResult: boolean;
  revealDone: boolean;
  onRematch(botKey: string): void;
  onHumanRematch(): void;
  onReset(): void;
}

export function DuelVerdictBanner({
  ui,
  showResult,
  revealDone,
  onRematch,
  onHumanRematch,
  onReset,
}: DuelVerdictBannerProps) {
  const v = ui.verdict;
  if (!v || !showResult || !revealDone) return null;
  // At the end of a set, the set's result comes first.
  if (ui.set !== null && !ui.set.decided) return null;
  const set = ui.set;
  const setOver = set !== null && set.decided;
  const setWon = setOver && set.myWins > set.oppWins;
  const label = setOver
    ? setWon
      ? duelCopy.youTakeSet(set.myWins, set.oppWins)
      : duelCopy.opponentTakesSet(ui.opponent?.username, set.oppWins, set.myWins)
    : v.outcome === 'win'
      ? duelCopy.youWin
      : v.outcome === 'loss'
        ? duelCopy.opponentWins(ui.opponent?.username)
        : v.outcome === 'draw'
          ? OUTCOME_LABEL.draw
          : v.voidReason === 'opponent-unverified'
            ? duelCopy.voidOpponentUnverified
            : duelCopy.voidOpponentLeft;
  const tone = (setOver ? setWon : v.outcome === 'win')
    ? 'is-win'
    : (setOver ? !setWon : v.outcome === 'loss')
      ? 'is-loss'
      : 'is-neutral';
  return (
    <div data-testid="duel-verdict" className="verdict-banner">
      <span className={`verdict-word ${tone}`}>{label}</span>
      {v.rating ? (
        <span data-testid="duel-rating-change">
          {duelCopy.ratingLinePrefix}
          {Math.round(v.rating.before)}
          {duelCopy.ratingArrow}
          {Math.round(v.rating.after)} ({v.rating.delta >= 0 ? '+' : ''}
          {Math.round(v.rating.delta)})
          {v.rating.placement ? (
            <span
              data-testid="duel-placement-badge"
              className="placement-pill"
              title={duelCopy.placementTooltip}
            >
              {duelCopy.placementBadge(v.rating.capped)}
            </span>
          ) : v.rating.capped ? (
            <span
              data-testid="duel-capped-badge"
              className="placement-pill"
              title={duelCopy.cappedTooltip}
            >
              {duelCopy.maxMoveBadge}
            </span>
          ) : null}
        </span>
      ) : !v.recorded ? (
        <span data-testid="duel-unrecorded" className="note-warn">
          {duelCopy.unrecordedNotice}
        </span>
      ) : v.ratingPending ? (
        <span data-testid="duel-rating-pending" className="muted">
          {duelCopy.ratingPendingNotice}
        </span>
      ) : ui.match?.rated === false ? (
        // A casual match never had a rating coming.
        <span data-testid="duel-casual-note" className="muted">
          {duelCopy.casualNoRatingNote}
        </span>
      ) : v.outcome !== 'void' ? (
        <span className="muted">{duelCopy.ratingUnavailable}</span>
      ) : null}
      {v.myScoreCapped ? (
        <span data-testid="duel-score-capped" className="note-warn">
          {duelCopy.scoreCappedNote}
        </span>
      ) : null}
      {ui.opponentWantsRematch ? (
        <span data-testid="duel-rematch-offer" className="muted">
          {duelCopy.rematchOfferNote(ui.opponent?.username)}
        </span>
      ) : null}
      {ui.oppIsBot && ui.botKey ? (
        <button
          type="button"
          className="cta-primary"
          data-pad-start
          onClick={() => onRematch(ui.botKey!)}
        >
          {duelCopy.rematchButton(ui.opponent?.username)}
        </button>
      ) : ui.match ? (
        <button
          type="button"
          data-testid="duel-human-rematch"
          className="cta-primary"
          data-pad-start
          onClick={onHumanRematch}
        >
          {duelCopy.rematchButton(ui.opponent?.username)}
        </button>
      ) : null}
      <button type="button" className="cta-ghost" data-pad-back onClick={onReset}>
        {ui.oppIsBot && ui.match?.rated === false ? duelCopy.back : duelCopy.backToQueue}
      </button>
    </div>
  );
}
