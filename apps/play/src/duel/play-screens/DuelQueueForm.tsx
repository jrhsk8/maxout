/** The form for finding a match, challenging a friend or playing a bot. */

import { type ReactNode, useState } from 'react';

import type { DuelFormat } from '@trainer/data';

import { duelCopy } from '../../copy/duel.js';
import { LevelPicker } from '../../game/LevelPicker.js';
import type { DuelKind } from '../duel-kind.js';
import type { SavedBotMatch } from '../duel-session.js';
import { OptionPills } from '../OptionPills.js';
import { RANKED_START_LEVELS } from '../ranked-levels.js';

const FRIEND_START_LEVELS = Array.from({ length: 20 }, (_, i) => i);

const FORMATS = [
  { id: 'bo1', title: duelCopy.singleGameTitle },
  { id: 'bo3', title: duelCopy.bestOf3Title },
  { id: 'bo5', title: duelCopy.bestOf5Title },
  { id: 'bo7', title: duelCopy.bestOf7Title },
];

const HEADINGS: Record<DuelKind, { title: string; lead: string; start: string }> = {
  ranked: {
    title: duelCopy.findMatchTitle,
    lead: duelCopy.rankedLead,
    start: duelCopy.findMatchButton,
  },
  friend: {
    title: duelCopy.challengeAFriendTitle,
    lead: duelCopy.friendLead,
    start: duelCopy.getLinkButton,
  },
  bot: {
    title: duelCopy.playBotTitle,
    lead: duelCopy.botLead,
    start: duelCopy.startMatchButton,
  },
};

export interface DuelQueueFormProps {
  kind: DuelKind;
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
  format: DuelFormat;
  onFormatChange: (format: DuelFormat) => void;
  allowBots: boolean;
  onAllowBotsChange: (allowBots: boolean) => void;
  pal: boolean;
  onPalChange: (pal: boolean) => void;
  cap: 'none' | 'dks';
  onCapChange: (cap: 'none' | 'dks') => void;
  /** False until they have a username. */
  ranked: boolean;
  /** The bot tab's slider. */
  botPicker: ReactNode;
  botReady: boolean;
  onStart: () => void;
  feedPanel: ReactNode;
}

export function DuelQueueForm({
  kind,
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
  format,
  onFormatChange,
  allowBots,
  onAllowBotsChange,
  pal,
  onPalChange,
  cap,
  onCapChange,
  ranked,
  botPicker,
  botReady,
  onStart,
  feedPanel,
}: DuelQueueFormProps) {
  const [otherLevelOpen, setOtherLevelOpen] = useState(false);
  const heading = HEADINGS[kind];
  const consoleReady = captureCalReady && videoActive;
  const blocked =
    (consoleMode && !consoleReady) ||
    (kind === 'ranked' && !ranked) ||
    (kind === 'friend' && pal && consoleMode) ||
    (kind === 'bot' && !botReady);
  return (
    <div data-testid="duel-queue-form" className="duel-setup">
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
        <h1 className="screen-title">{heading.title}</h1>
        <p className="duel-lead">{heading.lead}</p>
      </div>

      <div>
        <LevelPicker
          label={duelCopy.startLevelLabel}
          levels={RANKED_START_LEVELS}
          value={startLevel}
          onChange={onStartLevelChange}
          locked={
            kind === 'ranked'
              ? new Map([...lockedLevels].map(([level, at]) => [level, duelCopy.levelLocked(at)]))
              : undefined
          }
          other={
            kind === 'friend'
              ? {
                  label: duelCopy.otherLevelButton,
                  levels: FRIEND_START_LEVELS,
                  open: otherLevelOpen,
                  onOpenChange: setOtherLevelOpen,
                }
              : undefined
          }
        />
        {kind === 'ranked' && lockedLevels.size > 0 ? (
          <div data-testid="duel-level-lock-note" className="option-pills-hint">
            {duelCopy.levelLockNote}
          </div>
        ) : null}
      </div>

      {kind === 'bot' ? botPicker : null}

      {kind === 'ranked' ? (
        <div
          data-testid="duel-opponent-pref"
          role="radiogroup"
          aria-label={duelCopy.opponentsLabel}
        >
          <div className="field-label">{duelCopy.opponentsLabel}</div>
          <OptionPills
            options={[
              { id: 'bots', title: duelCopy.humansAndBotsTitle, desc: duelCopy.humansAndBotsDesc },
              { id: 'humans', title: duelCopy.humansOnlyTitle },
            ]}
            selectedId={allowBots ? 'bots' : 'humans'}
            onSelect={(id) => onAllowBotsChange(id === 'bots')}
          />
        </div>
      ) : (
        // Ranked is always one game.
        <div data-testid="duel-format" role="radiogroup" aria-label={duelCopy.formatLabel}>
          <div className="field-label">{duelCopy.formatLabel}</div>
          <OptionPills
            options={FORMATS}
            selectedId={format}
            onSelect={(id) => onFormatChange(id as DuelFormat)}
          />
        </div>
      )}

      {kind === 'friend' ? (
        <>
          <div data-testid="duel-game-type" role="radiogroup" aria-label={duelCopy.gameTypeLabel}>
            <div className="field-label">{duelCopy.gameTypeLabel}</div>
            <OptionPills
              options={[
                { id: 'ntsc', title: duelCopy.ntscGameTitle },
                { id: 'pal', title: duelCopy.palGameTitle },
              ]}
              selectedId={pal ? 'pal' : 'ntsc'}
              onSelect={(id) => onPalChange(id === 'pal')}
            />
          </div>
          {/* 39, or 29 on PAL, or no limit. */}
          <div data-testid="duel-cap" role="radiogroup" aria-label={duelCopy.capLabel}>
            <div className="field-label">{duelCopy.capLabel}</div>
            <OptionPills
              options={[
                { id: 'none', title: pal ? duelCopy.capNoneTitle : duelCopy.capKillscreenTitle },
                { id: 'dks', title: pal ? duelCopy.cap29Title : duelCopy.cap39Title },
              ]}
              selectedId={cap}
              onSelect={(id) => onCapChange(id as 'none' | 'dks')}
            />
          </div>
        </>
      ) : null}

      {isAnonymous ? null : (
        <div data-testid="duel-play-on" role="radiogroup" aria-label={duelCopy.playOnLabel}>
          <div className="field-label">{duelCopy.playOnLabel}</div>
          <OptionPills
            options={[
              { id: 'clone', title: duelCopy.inBrowserTitle },
              { id: 'console', title: duelCopy.fromConsoleTitle },
            ]}
            selectedId={consoleMode ? 'console' : 'clone'}
            // Only leave the page if the console isn't set up yet.
            onSelect={(id) =>
              id === 'console'
                ? consoleReady
                  ? onConsoleModeChange(true)
                  : onOpenConsole?.()
                : onConsoleModeChange(false)
            }
          />
        </div>
      )}
      {feedPanel}

      <div className="duel-actions">
        <button
          type="button"
          className="cta-primary"
          data-pad-start
          onClick={onStart}
          disabled={blocked}
        >
          {heading.start}
        </button>
      </div>
      {kind === 'ranked' && !ranked ? <p className="muted">{duelCopy.rankedGateHint}</p> : null}
      {kind === 'friend' && pal && consoleMode ? (
        <p className="muted">{duelCopy.palNoConsoleHint}</p>
      ) : null}
    </div>
  );
}
