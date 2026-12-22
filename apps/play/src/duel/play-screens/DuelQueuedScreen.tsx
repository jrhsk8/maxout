/** Waiting for an opponent. */

import { type ReactNode } from 'react';

import { duelCopy } from '../../copy/duel.js';
import { MODE_WORDS } from '../../copy/shared.js';
import type { DuelSessionState } from '../duel-session.js';

export interface DuelQueuedScreenProps {
  ui: DuelSessionState;
  challengeLink: string | null;
  rematchUsername: string | null;
  startLevel: number;
  allowBots: boolean;
  onReset: () => void;
  feedPanel: ReactNode;
}

export function DuelQueuedScreen({
  ui,
  challengeLink,
  rematchUsername,
  startLevel,
  allowBots,
  onReset,
  feedPanel,
}: DuelQueuedScreenProps) {
  return (
    <div data-testid="duel-queued" className="duel-page">
      <div className="screen-heading">
        <div className="screen-kicker">{MODE_WORDS.ranked}</div>
        <h1 className="screen-title">
          {rematchUsername !== null
            ? duelCopy.rematchWaitingTitle
            : challengeLink
              ? duelCopy.challengeAFriendTitle
              : duelCopy.findingAMatchTitle}
        </h1>
      </div>
      {rematchUsername !== null ? (
        <div data-testid="duel-rematch-waiting" className="info-banner">
          {duelCopy.rematchWaitingBody(rematchUsername)}
        </div>
      ) : null}
      {ui.notice ? (
        <div data-testid="duel-requeue-notice" className="notice notice-info" role="status">
          <p>{ui.notice}</p>
        </div>
      ) : null}
      {challengeLink ? (
        <div data-testid="duel-challenge-link" className="notice notice-info">
          <p>{duelCopy.sendChallengeLink}</p>
          <p>
            <code>{challengeLink}</code>
          </p>
          <div className="duel-actions">
            <button
              type="button"
              className="cta-ghost cta-ghost-sm"
              // If copying fails, the link is still there to copy by hand.
              onClick={() => void navigator.clipboard?.writeText(challengeLink).catch(() => {})}
            >
              {duelCopy.copyButton}
            </button>
          </div>
        </div>
      ) : rematchUsername !== null ? null : (
        <div className="info-banner">
          {duelCopy.waitingForOpponentPrefix}
          <span className="info-banner-strong">{ui.startLevel ?? startLevel}</span>…{' '}
          {ui.queueSize > 1
            ? duelCopy.queueSizeSuffix(ui.queueSize)
            : allowBots
              ? duelCopy.firstAloneWithBots
              : duelCopy.firstAloneNoBots}
        </div>
      )}
      <div className="duel-setup-grid">
        <div className="duel-setup-col">
          <div className="duel-actions">
            <button type="button" className="cta-ghost" onClick={onReset}>
              {challengeLink || rematchUsername !== null
                ? duelCopy.cancelChallengeButton
                : duelCopy.leaveQueueButton}
            </button>
          </div>
        </div>
        {feedPanel}
      </div>
    </div>
  );
}
