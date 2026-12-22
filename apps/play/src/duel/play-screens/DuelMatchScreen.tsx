/**
 * The live duel match screen: statusline, verdict banner, both boards, and the input chrome. Split
 * out of DuelPlay.tsx; exported for its focused test (duel-console-scroll.test.tsx), with DuelPlay
 * as the one real consumer.
 */

import { type ReactNode, useEffect } from 'react';

import type { PlayerTag } from '@trainer/data';
import type { NesGameSnapshot } from '@trainer/game';

import { duelCopy } from '../../copy/duel.js';
import type { BroadcastStatsView } from '../../game/broadcast-stats.js';
import type { BroadcastHearts } from '../../game/BroadcastGameScreen.js';
import {
  OnscreenControlsToggle,
  TouchControls,
  TouchLockToggle,
} from '../../game/TouchControls.js';
import type { GameInput } from '../../game/useGameInput.js';
import { CountryFlag } from '../../identity/CountryFlag.js';
import { PlayerBadge } from '../../tags/PlayerBadge.js';
import type { DuelSessionState } from '../duel-session.js';
import { DuelRevealOverlay, DuelVerdictBanner } from '../DuelVerdict.js';
import { GamePanel } from '../GamePanel.js';

export interface DuelMatchScreenProps {
  ui: DuelSessionState;
  username: string;
  tags: PlayerTag[];
  myCountry: string | null;
  oppCountry: string | null;
  myAccent: string | null;
  oppAccent: string | null;
  showResult: boolean;
  revealDone: boolean;
  onRevealDone: () => void;
  onRematch: (botKey: string) => void;
  onHumanRematch: () => void;
  onReset: () => void;
  onSkipReveal: () => void;
  onDeclareGameOver: () => void;
  resumeSecsLeft: number | null;
  backgroundSecs: number | null;
  onDismissBackgroundNotice: () => void;
  onscreenAvailable: boolean;
  onscreenVisible: boolean;
  onOnscreenToggle: () => void;
  myClone: boolean;
  myGameLive: boolean;
  input: GameInput;
  meSnap: NesGameSnapshot | null;
  oppSnap: NesGameSnapshot | null;
  myCanvas: React.RefObject<HTMLCanvasElement | null>;
  oppCanvas: React.RefObject<HTMLCanvasElement | null>;
  myDiff: number | null;
  myStats: BroadcastStatsView;
  oppStats: BroadcastStatsView;
  myHearts: BroadcastHearts;
  oppHearts: BroadcastHearts;
  feedPanel: ReactNode;
}

export function DuelMatchScreen({
  ui,
  username,
  tags,
  myCountry,
  oppCountry,
  myAccent,
  oppAccent,
  showResult,
  revealDone,
  onRevealDone,
  onRematch,
  onHumanRematch,
  onReset,
  onSkipReveal,
  onDeclareGameOver,
  resumeSecsLeft,
  backgroundSecs,
  onDismissBackgroundNotice,
  onscreenAvailable,
  onscreenVisible,
  onOnscreenToggle,
  myClone,
  myGameLive,
  input,
  meSnap,
  oppSnap,
  myCanvas,
  oppCanvas,
  myDiff,
  myStats,
  oppStats,
  myHearts,
  oppHearts,
  feedPanel,
}: DuelMatchScreenProps) {
  // A console player sees the boards for the first time when the game starts. Scroll to them, so
  // they don't lose time doing it.
  useEffect(() => {
    if (ui.mySource !== 'capture') return;
    const canvas = oppCanvas.current;
    (canvas?.closest('.bcast-screen') ?? canvas)?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only on purpose: the screen mounts at GO (and again per Bo3 game), exactly the moments to reveal the board.
  }, []);
  return (
    <div data-testid="duel-match" className="duel-page">
      <div className="duel-statusline">
        <span>
          {duelCopy.statuslineSeedLabel}
          <b>{ui.match?.seed}</b>
          {duelCopy.statuslineLevelLabel}
          <b>{ui.match?.startLevel}</b>
          {ui.match?.rated === false ? duelCopy.casualSuffix : ''}{' '}
          {ui.match?.region === 'pal' ? (
            <span className="category-chip chip-pal" data-testid="duel-pal-tag">
              {duelCopy.palGameTitle}
            </span>
          ) : null}
        </span>
        <span>
          {duelCopy.vsLabel}
          <b>{ui.opponent?.username}</b> ({ui.opponent?.rating})
          {ui.oppIsBot ? duelCopy.botSuffix : ''}
        </span>
        {(ui.phase === 'awaiting-opponent' && !ui.verdict) ||
        (ui.phase === 'complete' && !showResult) ? (
          <span>{duelCopy.gameDoneOpponentPlaying}</span>
        ) : null}
        {ui.phase === 'complete' && !showResult ? (
          <button
            type="button"
            data-testid="duel-skip-reveal"
            className="cta-ghost cta-ghost-sm"
            onClick={onSkipReveal}
          >
            {duelCopy.skipToResult}
          </button>
        ) : null}
        {ui.mySource === 'capture' && ui.phase === 'playing' && !ui.myCapture?.started ? (
          <span data-testid="duel-capture-waiting" className="note-warn">
            {duelCopy.waitingConsoleFreshGame}
          </span>
        ) : null}
        {ui.mySource === 'capture' && ui.phase === 'playing' && ui.myCapture?.started ? (
          <button
            type="button"
            className="cta-ghost cta-ghost-sm"
            title={duelCopy.myGameEndedTitle}
            onClick={onDeclareGameOver}
          >
            {duelCopy.myGameEndedButton}
          </button>
        ) : null}
      </div>
      {resumeSecsLeft !== null && ui.set && !ui.set.decided ? (
        <div data-testid="duel-resume-window" className="notice notice-info" role="status">
          <p>
            <b>{ui.opponent?.username ?? duelCopy.yourOpponentFallback}</b>
            {duelCopy.resumeWindowMid}
            <b>{resumeSecsLeft}s</b>
            {duelCopy.resumeWindowClose}
            {ui.set.myWins} - {ui.set.oppWins}
            {duelCopy.resumeWindowEnd}
          </p>
          <div className="duel-actions">
            <button
              type="button"
              className="cta-ghost cta-ghost-sm"
              title={duelCopy.endsSetNowTitle}
              onClick={onReset}
            >
              {duelCopy.leaveEndsSetButton}
            </button>
          </div>
        </div>
      ) : null}
      <DuelVerdictBanner
        ui={ui}
        showResult={showResult}
        revealDone={revealDone}
        onRematch={onRematch}
        onHumanRematch={onHumanRematch}
        onReset={onReset}
      />
      {backgroundSecs !== null ? (
        <div data-testid="duel-background-notice" className="notice notice-info" role="status">
          <p>
            {duelCopy.backgroundNoticePrefix}
            <b>
              {backgroundSecs >= 90
                ? duelCopy.backgroundMinutes(Math.round(backgroundSecs / 60))
                : duelCopy.backgroundSeconds(backgroundSecs)}
            </b>
            {duelCopy.backgroundNoticeSuffix}
          </p>
          <div className="duel-actions">
            <button
              type="button"
              className="cta-ghost cta-ghost-sm"
              onClick={onDismissBackgroundNotice}
            >
              {duelCopy.gotItButton}
            </button>
          </div>
        </div>
      ) : null}
      {onscreenAvailable && myClone ? (
        <div className="game-stage-bar duel-controls-bar">
          {onscreenVisible ? <TouchLockToggle /> : null}
          <OnscreenControlsToggle visible={onscreenVisible} onToggle={onOnscreenToggle} />
        </div>
      ) : null}
      <div className="duel-boards">
        <DuelRevealOverlay
          ui={ui}
          showResult={showResult}
          revealDone={revealDone}
          onRevealDone={onRevealDone}
        />
        <GamePanel
          label={`${username}${ui.mySource === 'capture' ? duelCopy.consoleSuffix : ''}`}
          badge={<PlayerBadge tags={tags} mode="top" />}
          flag={<CountryFlag code={myCountry} />}
          accent={myAccent}
          snapshot={meSnap}
          canvasRef={myCanvas}
          broadcast={{ rating: null }}
          scoreDiff={myDiff}
          stats={myStats}
          hearts={myHearts}
        />
        <GamePanel
          label={
            ui.opponent
              ? `${ui.opponent.username}${ui.oppIsBot ? duelCopy.botSuffix : ''}${ui.oppSource === 'capture' ? duelCopy.consoleSuffix : ''}`
              : duelCopy.opponentFallbackLower
          }
          variant="mini"
          badge={
            ui.opponent && !ui.oppIsBot ? (
              <PlayerBadge tags={ui.opponent.tags} mode="top" />
            ) : undefined
          }
          flag={ui.opponent && !ui.oppIsBot ? <CountryFlag code={oppCountry} /> : undefined}
          accent={ui.opponent && !ui.oppIsBot ? oppAccent : null}
          snapshot={oppSnap}
          canvasRef={oppCanvas}
          broadcast={{
            rating: ui.opponent?.rating != null ? Math.round(ui.opponent.rating) : null,
          }}
          scoreDiff={myDiff != null ? -myDiff : null}
          stats={oppStats}
          hearts={oppHearts}
        />
        {ui.mySource === 'capture' ? <div className="duel-feed-slot">{feedPanel}</div> : null}
      </div>
      {onscreenVisible && myGameLive ? <TouchControls input={input} /> : null}
      <div className="muted duel-input-note">
        {ui.mySource === 'capture' ? duelCopy.inputNoteCapture : duelCopy.inputNoteClone}
      </div>
    </div>
  );
}
