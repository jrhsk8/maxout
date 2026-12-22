/** The form for finding a match or challenging a friend. */

import { type ReactNode } from 'react';

import type { DuelFormat } from '@trainer/data';

import { duelCopy } from '../../copy/duel.js';
import { MODE_WORDS } from '../../copy/shared.js';
import type { SavedBotMatch } from '../duel-session.js';
import { OptionPills } from '../OptionPills.js';
import { RANKED_START_LEVELS } from '../ranked-levels.js';

/** Friendly start levels: any level 0-19. */
const FRIENDLY_START_LEVELS = Array.from({ length: 20 }, (_, i) => i);

export interface DuelQueueFormProps {
  abandonNotice: string | null;
  onDismissAbandonNotice: () => void;
  resumable: SavedBotMatch | null;
  captureCalReady: boolean;
  videoActive: boolean;
  onResume: (saved: SavedBotMatch) => void;
  onAbandonResumable: (saved: SavedBotMatch) => void;
  startLevel: number;
  onStartLevelChange: (level: number) => void;
  /** The levels they can't pick, and the rating that closed each one. */
  lockedLevels: ReadonlyMap<number, number>;
  consoleMode: boolean;
  onConsoleModeChange: (consoleMode: boolean) => void;
  /** Guests can't use a console, so don't show it. */
  isAnonymous: boolean;
  onOpenConsole?: () => void;
  friendlyFormat: DuelFormat;
  onFriendlyFormatChange: (format: DuelFormat) => void;
  allowBots: boolean;
  onAllowBotsChange: (allowBots: boolean) => void;
  palChallenge: boolean;
  onPalChallengeChange: (pal: boolean) => void;
  capChallenge: 'none' | 'dks';
  onCapChallengeChange: (cap: 'none' | 'dks') => void;
  friendly: boolean;
  ranked: boolean;
  onFindMatch: () => void;
  onStartChallenge: () => void;
  feedPanel: ReactNode;
}

export function DuelQueueForm({
  abandonNotice,
  onDismissAbandonNotice,
  resumable,
  captureCalReady,
  videoActive,
  onResume,
  onAbandonResumable,
  startLevel,
  onStartLevelChange,
  lockedLevels,
  consoleMode,
  onConsoleModeChange,
  isAnonymous,
  onOpenConsole,
  friendlyFormat,
  onFriendlyFormatChange,
  allowBots,
  onAllowBotsChange,
  palChallenge,
  onPalChallengeChange,
  capChallenge,
  onCapChallengeChange,
  friendly,
  ranked,
  onFindMatch,
  onStartChallenge,
  feedPanel,
}: DuelQueueFormProps) {
  return (
    <div data-testid="duel-queue-form" className="duel-page">
      {abandonNotice ? (
        <div data-testid="duel-abandon-notice" className="notice notice-warn">
          <p>{abandonNotice}</p>
          <div className="duel-actions">
            <button
              type="button"
              className="cta-ghost cta-ghost-sm"
              onClick={onDismissAbandonNotice}
            >
              {duelCopy.dismissButton}
            </button>
          </div>
        </div>
      ) : null}
      {resumable ? (
        <div data-testid="duel-resume-banner" className="notice notice-info">
          <p>
            {duelCopy.resumeBannerPrefix}
            <b>{resumable.personaName}</b>
            {duelCopy.resumeBannerMid}
            {resumable.startLevel}
            {duelCopy.resumeBannerSuffix}
          </p>
          <div className="duel-actions">
            <button
              type="button"
              className="cta-primary"
              disabled={!captureCalReady || !videoActive}
              onClick={() => onResume(resumable)}
            >
              {duelCopy.resumeMatchButton}
            </button>
            <button
              type="button"
              className="cta-ghost"
              onClick={() => onAbandonResumable(resumable)}
            >
              {duelCopy.abandonItButton}
            </button>
            {!videoActive ? (
              <span className="note-warn">{duelCopy.connectConsoleFirst}</span>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="screen-heading">
        <div className="screen-kicker">{friendly ? duelCopy.tabFriendly : MODE_WORDS.ranked}</div>
        <h1 className="screen-title">
          {friendly ? duelCopy.friendlyTitle : duelCopy.findMatchTitle}
        </h1>
      </div>

      {friendly ? (
        <div className="info-banner">{duelCopy.friendlyBanner}</div>
      ) : (
        <div className="info-banner">
          {duelCopy.infoBannerPrefix}
          <span className="info-banner-strong">{duelCopy.infoBannerStrong}</span>
          {duelCopy.infoBannerSuffix}
        </div>
      )}

      <div className="duel-setup-grid">
        <div className="duel-setup-col">
          {isAnonymous ? null : (
            <div data-testid="duel-play-on" role="radiogroup" aria-label={duelCopy.playOnLabel}>
              <div className="field-label">{duelCopy.playOnLabel}</div>
              <OptionPills
                options={[
                  { id: 'clone', title: duelCopy.inBrowserTitle, desc: duelCopy.inBrowserDesc },
                  {
                    id: 'console',
                    title: duelCopy.fromConsoleTitle,
                    desc:
                      captureCalReady && videoActive
                        ? duelCopy.fromConsoleReadyDesc
                        : duelCopy.fromConsoleDesc,
                  },
                ]}
                selectedId={consoleMode ? 'console' : 'clone'}
                // Only leave the page if the console isn't set up yet.
                onSelect={(id) =>
                  id === 'console'
                    ? captureCalReady && videoActive
                      ? onConsoleModeChange(true)
                      : onOpenConsole?.()
                    : onConsoleModeChange(false)
                }
              />
            </div>
          )}

          <div>
            <div className="field-label">{duelCopy.startLevelLabel}</div>
            <select
              className="duel-select"
              aria-label={duelCopy.startLevelLabel}
              value={startLevel}
              onChange={(e) => onStartLevelChange(Number(e.target.value))}
            >
              {(friendly ? FRIENDLY_START_LEVELS : RANKED_START_LEVELS).map((level) => {
                const closedAt = friendly ? undefined : lockedLevels.get(level);
                return (
                  <option key={level} value={level} disabled={closedAt !== undefined}>
                    {closedAt !== undefined
                      ? duelCopy.levelLockedOption(level, closedAt)
                      : duelCopy.levelOption(level)}
                  </option>
                );
              })}
            </select>
            {!friendly && lockedLevels.size > 0 ? (
              <div data-testid="duel-level-lock-note" className="option-pills-hint">
                {duelCopy.levelLockNote}
              </div>
            ) : null}
          </div>

          {friendly ? (
            <>
              {/* Bo7 is only in friendlies. There's no "any", because the link decides for both
                  of you. */}
              <div
                data-testid="duel-friendly-format"
                role="radiogroup"
                aria-label={duelCopy.formatLabel}
              >
                <div className="field-label">{duelCopy.formatLabel}</div>
                <OptionPills
                  options={[
                    { id: 'bo1', title: duelCopy.singleGameTitle, desc: duelCopy.singleGameDesc },
                    { id: 'bo3', title: duelCopy.bestOf3Title, desc: duelCopy.bestOf3Desc },
                    { id: 'bo5', title: duelCopy.bestOf5Title, desc: duelCopy.bestOf5Desc },
                    { id: 'bo7', title: duelCopy.bestOf7Title, desc: duelCopy.bestOf7Desc },
                  ]}
                  selectedId={friendlyFormat}
                  onSelect={(id) => onFriendlyFormatChange(id as DuelFormat)}
                />
              </div>

              <div
                data-testid="duel-game-type"
                role="radiogroup"
                aria-label={duelCopy.gameTypeLabel}
              >
                <div className="field-label">{duelCopy.gameTypeLabel}</div>
                <OptionPills
                  options={[
                    { id: 'ntsc', title: duelCopy.ntscGameTitle, desc: duelCopy.ntscGameDesc },
                    { id: 'pal', title: duelCopy.palGameTitle, desc: duelCopy.palGameDesc },
                  ]}
                  selectedId={palChallenge ? 'pal' : 'ntsc'}
                  onSelect={(id) => onPalChallengeChange(id === 'pal')}
                />
              </div>

              {/* 39, or 29 on PAL, or no limit. */}
              <div data-testid="duel-cap" role="radiogroup" aria-label={duelCopy.capLabel}>
                <div className="field-label">{duelCopy.capLabel}</div>
                <OptionPills
                  options={[
                    {
                      id: 'none',
                      title: duelCopy.capNoneTitle,
                      desc: palChallenge ? duelCopy.capNoneDescPal : duelCopy.capNoneDesc,
                    },
                    {
                      id: 'dks',
                      title: palChallenge ? duelCopy.cap29Title : duelCopy.cap39Title,
                      desc: palChallenge ? duelCopy.cap29Desc : duelCopy.cap39Desc,
                    },
                  ]}
                  selectedId={capChallenge}
                  onSelect={(id) => onCapChallengeChange(id as 'none' | 'dks')}
                />
              </div>

              <div className="duel-actions">
                <button
                  type="button"
                  className="cta-primary"
                  data-pad-start
                  onClick={onStartChallenge}
                  disabled={
                    (palChallenge && consoleMode) ||
                    (consoleMode && !(captureCalReady && videoActive))
                  }
                >
                  {duelCopy.challengeFriendButton}
                </button>
              </div>
              {palChallenge && consoleMode ? (
                <p className="muted">{duelCopy.palNoConsoleHint}</p>
              ) : null}
            </>
          ) : (
            <>
              {/* Ranked is always one game. */}
              <div
                data-testid="duel-opponent-pref"
                role="radiogroup"
                aria-label={duelCopy.opponentsLabel}
              >
                <div className="field-label">{duelCopy.opponentsLabel}</div>
                <OptionPills
                  options={[
                    {
                      id: 'bots',
                      title: duelCopy.humansAndBotsTitle,
                      desc: duelCopy.humansAndBotsDesc,
                    },
                    {
                      id: 'humans',
                      title: duelCopy.humansOnlyTitle,
                      desc: duelCopy.humansOnlyDesc,
                    },
                  ]}
                  selectedId={allowBots ? 'bots' : 'humans'}
                  onSelect={(id) => onAllowBotsChange(id === 'bots')}
                />
              </div>

              <div className="duel-actions">
                <button
                  type="button"
                  className="cta-primary"
                  data-pad-start
                  onClick={onFindMatch}
                  disabled={!ranked || (consoleMode && !(captureCalReady && videoActive))}
                >
                  {duelCopy.findMatchButton}
                </button>
              </div>
              {!ranked ? <p className="muted">{duelCopy.rankedGateHint}</p> : null}
            </>
          )}
        </div>

        {feedPanel}
      </div>
    </div>
  );
}
