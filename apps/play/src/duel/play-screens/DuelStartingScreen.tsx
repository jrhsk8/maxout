/** Between finding an opponent and GO. */

import { type ReactNode, useEffect, useState } from 'react';

import { duelCopy } from '../../copy/duel.js';
import { MODE_WORDS } from '../../copy/shared.js';
import { CallingCard } from '../../identity/CallingCard.js';
import type { DuelSessionState } from '../duel-session.js';
import type { CallingCardData } from '../useCallingCardData.js';

export interface DuelStartingScreenProps {
  ui: DuelSessionState;
  /** Null until both players are ready. */
  secondsLeft: number | null;
  onConfirmReady: () => void;
  onReset: () => void;
  feedPanel: ReactNode;
  /** This player's username, for their reveal card. */
  myUsername: string;
  myCard: CallingCardData | null;
  oppCard: CallingCardData | null;
}

/** How long the cards show before they close by themselves. */
const PREGAME_REVEAL_HOLD_MS = 4000;

export function DuelStartingScreen({
  ui,
  secondsLeft,
  onConfirmReady,
  onReset,
  feedPanel,
  myUsername,
  myCard,
  oppCard,
}: DuelStartingScreenProps) {
  const [revealDismissed, setRevealDismissed] = useState(false);
  const showReveal = !revealDismissed && myCard !== null && oppCard !== null;
  useEffect(() => {
    if (!showReveal) return;
    const timer = setTimeout(() => setRevealDismissed(true), PREGAME_REVEAL_HOLD_MS);
    return () => clearTimeout(timer);
  }, [showReveal]);
  return (
    <div data-testid="duel-starting" className="duel-page duel-starting">
      <div className="screen-heading">
        <div className="screen-kicker">
          {ui.match?.rated === false ? duelCopy.unratedKicker : MODE_WORDS.ranked}
        </div>
        <h1 className="screen-title">{duelCopy.matchedVs(ui.opponent?.username)}</h1>
      </div>
      {showReveal ? (
        // Click anywhere to close it. It also closes by itself, so nobody needs a mouse.
        <div
          className="duel-reveal"
          data-testid="duel-reveal"
          onClick={() => setRevealDismissed(true)}
        >
          <CallingCard
            className="duel-reveal-card"
            username={myUsername}
            country={myCard.country}
            tags={myCard.tags}
            stats={myCard.stats}
            slots={myCard.slots}
            accent={myCard.accent}
            isPro={myCard.isPro}
          />
          <span className="duel-reveal-vs">{duelCopy.versus}</span>
          <CallingCard
            className="duel-reveal-card"
            username={ui.opponent?.username ?? duelCopy.opponentFallbackLower}
            country={oppCard.country}
            tags={oppCard.tags}
            stats={oppCard.stats}
            slots={oppCard.slots}
            accent={oppCard.accent}
            isPro={oppCard.isPro}
          />
        </div>
      ) : (
        <div className="duel-statusline">
          <span>
            {duelCopy.opponentRatingLabel}
            <b>{ui.opponent?.rating}</b>
          </span>
          {ui.oppSource === 'capture' && ui.mySource !== 'capture' ? (
            <span>{duelCopy.theyPlayFromConsole}</span>
          ) : null}
        </div>
      )}
      {secondsLeft !== null ? (
        <p data-testid="duel-countdown" className="duel-countdown">
          <span>{secondsLeft > 0 ? secondsLeft : duelCopy.goText}</span>
          {ui.mySource === 'capture' ? (
            <span className="duel-countdown-hint">{duelCopy.pressStartOnGo}</span>
          ) : null}
        </p>
      ) : ui.myCapture?.awaitingReady ? (
        <div data-testid="duel-seed-entry" className="duel-setup-grid">
          <div className="duel-setup-col">
            <div className="notice notice-info duel-setup-col-notice">
              <p>
                {duelCopy.seedEntryPrefix}
                <b>{duelCopy.seedEntryMenuWord}</b>
                {duelCopy.seedEntryMid}
              </p>
              <p>
                <span className="seed-chip">{ui.match?.seed}</span>
              </p>
              <p>
                {duelCopy.seedEntryLevelPrefix}
                <b>{ui.match?.startLevel}</b>
                {duelCopy.seedEntryLevelSuffix}
              </p>
              <div className="duel-actions">
                <button type="button" className="cta-primary" onClick={onConfirmReady}>
                  {duelCopy.seedEntryReadyButton}
                </button>
              </div>
            </div>
          </div>
          {feedPanel}
        </div>
      ) : ui.awaitingReady ? (
        <div className="duel-ready">
          <button
            type="button"
            data-testid="duel-ready"
            className="cta-primary"
            data-pad-start
            onClick={onConfirmReady}
          >
            {duelCopy.readyButton}
          </button>
          {/* A bot is always ready. */}
          {ui.oppIsBot ? null : <p className="muted">{duelCopy.countdownHint}</p>}
        </div>
      ) : (
        <p className="muted">
          {ui.oppSource === 'capture'
            ? duelCopy.readyWaitingConsole
            : duelCopy.readyWaitingOpponent}
        </p>
      )}
      <div className="duel-actions">
        <button type="button" className="cta-ghost" data-pad-back onClick={onReset}>
          {duelCopy.leaveButton}
        </button>
      </div>
    </div>
  );
}
