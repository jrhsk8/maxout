/** Solo while you're playing. */

import type { RefObject } from 'react';

import type { NesGameSnapshot } from '@trainer/game';
import { pacePosition, paceTargetHeadline } from '@trainer/game';

import { soloCopy } from '../copy/solo.js';
import { BroadcastGameScreen } from './BroadcastGameScreen.js';
import type { HzReadout } from './hz-model.js';
import { HzDisplay } from './HzDisplay.js';
import { PaceDisplay } from './PaceDisplay.js';
import { ENDLESS_GAME_TYPES } from './solo-game-type.js';
import type { SoloPb } from './solo-pbs.js';
import { OnscreenControlsToggle, TouchControls, TouchLockToggle } from './TouchControls.js';
import type { GameInput } from './useGameInput.js';
import type { OnscreenControls } from './useOnscreenControls.js';
import type { Run } from './useSoloRun.js';

// How long GO! lingers over the board after the engine starts.
const GO_FLASH_MS = 600;

export interface SoloPlayingScreenProps {
  onscreen: OnscreenControls;
  snapshot: NesGameSnapshot;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  hzDisplay: boolean;
  best: number | null;
  run: Run;
  newBest: boolean;
  onPlayAgain: () => void;
  onBackToSetup: () => void;
  goAt: number | null;
  /** The Ready overlay's press: arms the countdown. */
  onReady: () => void;
  hzReadout: HzReadout | null;
  pb: SoloPb | null;
  input: GameInput;
  /** Guests can't see History, so they get a note about signing up instead of coaching. */
  isAnonymous?: boolean;
}

export function SoloPlayingScreen({
  onscreen,
  snapshot,
  canvasRef,
  hzDisplay,
  best,
  run,
  newBest,
  onPlayAgain,
  onBackToSetup,
  goAt,
  onReady,
  hzReadout,
  pb,
  input,
  isAnonymous = false,
}: SoloPlayingScreenProps) {
  return (
    <div data-testid="solo-game" className="game-screen">
      {onscreen.available ? (
        <div className="game-stage-bar">
          {onscreen.visible ? <TouchLockToggle /> : null}
          <OnscreenControlsToggle visible={onscreen.visible} onToggle={onscreen.toggle} />
        </div>
      ) : null}
      <BroadcastGameScreen
        snapshot={snapshot}
        canvasRef={canvasRef}
        className={hzDisplay ? 'hz-flank' : undefined}
        railNext
        railTop={
          <div className="bcast-stat">
            <div className="bcast-label">{soloCopy.topScoreLabel}</div>
            <span className="bcast-value" data-testid="solo-top">
              {String(best ?? 0).padStart(6, '0')}
            </span>
          </div>
        }
        overlay={
          snapshot.gameOver ? (
            <div data-testid="solo-game-over" className="nes-board-overlay">
              <b>{snapshot.endReason === 'won' ? soloCopy.gameWonLabel : soloCopy.gameOverLabel}</b>
              {newBest ? (
                <span data-testid="solo-new-pb">{soloCopy.newPersonalBestLabel}</span>
              ) : null}
              <button type="button" data-pad-start onClick={onPlayAgain}>
                {soloCopy.playAgainButton}
              </button>
              <button type="button" data-pad-back onClick={onBackToSetup}>
                {soloCopy.changeLevelButton}
              </button>
              {isAnonymous ? (
                <p className="notice" data-testid="solo-postgame-signup-nudge">
                  {soloCopy.postGameSignUpNudge}
                </p>
              ) : null}
            </div>
          ) : goAt === null ? (
            <div data-testid="solo-ready" className="nes-board-overlay">
              <button type="button" className="cta-primary" data-pad-start onClick={onReady}>
                {soloCopy.readyButton}
              </button>
              <span className="muted">{soloCopy.readyHint}</span>
            </div>
          ) : performance.now() < goAt + GO_FLASH_MS ? (
            <div data-testid="solo-countdown" className="nes-board-overlay nes-board-countdown">
              <span>
                {performance.now() < goAt
                  ? Math.ceil((goAt - performance.now()) / 1000)
                  : soloCopy.goFlash}
              </span>
            </div>
          ) : null
        }
        aside={
          <div className="game-aside-stack">
            {run.region === 'pal' ? (
              <span className="category-chip chip-pal pal-tag" data-testid="pal-tag">
                {soloCopy.palAsideTag}
              </span>
            ) : null}
            {hzDisplay ? <HzDisplay readout={hzReadout} /> : null}
            {run.gameType?.kind === 'pace' ? (
              <PaceDisplay
                target={paceTargetHeadline(run.gameType.modifier)}
                delta={pacePosition(run.gameType.modifier, snapshot.score, snapshot.lines)}
              />
            ) : null}
            {run.gameType && ENDLESS_GAME_TYPES.has(run.gameType.kind) && !snapshot.gameOver ? (
              <div className="game-exit" data-testid="solo-endless-exit">
                <p className="game-exit-note">{soloCopy.endlessExitNote}</p>
                <button type="button" className="cta-primary" data-pad-back onClick={onBackToSetup}>
                  {soloCopy.endlessExitButton}
                </button>
              </div>
            ) : null}
            <div className="game-sidenotes">
              {pb ? (
                <div>
                  {soloCopy.asidePbPrefix}
                  {run.startLevel}
                  {soloCopy.asidePbMid}
                  {pb.score}
                </div>
              ) : null}
              <div>
                {soloCopy.asideSeedPrefix}
                <b>{run.seed}</b>
                {soloCopy.asideSeedSuffix}
              </div>
              <div>{soloCopy.asideKeysNote}</div>
            </div>
          </div>
        }
      />
      {onscreen.visible && !snapshot.gameOver ? <TouchControls input={input} /> : null}
    </div>
  );
}
