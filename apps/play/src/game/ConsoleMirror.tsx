/** Shows the game you're playing on your console. */

import { useEffect, useRef, useState } from 'react';

import type { NesGameSnapshot } from '@trainer/game';
import { nesLevelForLines } from '@trainer/game';

import {
  appendExecSample,
  attachExecTrack,
  createAlignmentGuard,
  createGymDisplayReader,
  createReplayRecorder,
  digitizeFrame,
  type ExecSample,
  flattenReading,
  type FrameLike,
  type FullCalibration,
  type GymDisplayReader,
  LEVEL_STRIP_GLITCH,
  type ReplayRecorder,
  type ReplayStream,
  type VideoSource,
} from '../capture/index.js';
import { soloCopy } from '../copy/solo.js';
import {
  type CaptureClaim,
  type CaptureRecorder,
  captureSnapshot,
  createCaptureRecorder,
  OCR_READ_INTERVAL_MS,
} from '../duel/index.js';
import { useLatestRef } from '../hooks/useLatestRef.js';
import { usePrefs } from '../prefs/PrefsContext.js';
import { BroadcastGameScreen } from './BroadcastGameScreen.js';
import { drawGame } from './draw.js';
import { startBackgroundAwareLoop } from './frame-driver.js';

/** After the picture hasn't changed for this long, stop looking for pieces. */
const STALE_FEED_MS = 1_200;

/** After this long, tell the player the video stopped. */
const OVERLAY_IDLE_MS = 6_000;

function frameSig(frame: { data: Uint8ClampedArray }): number {
  const d = frame.data;
  const n = d.length;
  const step = n > 4096 ? Math.floor(n / 4096) : 1;
  let h = 2166136261;
  for (let i = 0; i < n; i += step) {
    h ^= d[i];
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface ConsoleMirrorProps {
  video: VideoSource;
  /** The Console view's saved calibration, digit strips included. */
  calibration: FullCalibration;
  onPlayClone?: () => void;
  pal?: boolean;
  /** Runs once for each finished game. */
  onGameOver?: (finals: CaptureClaim, startLevel: number, replay: ReplayStream) => void;
  /**
   * Overlay idle threshold override (defaults to `OVERLAY_IDLE_MS`); tests inject a short value.
   */
  overlayIdleMs?: number;
}

interface CaptureSession {
  recorder: CaptureRecorder;
  replay: ReplayRecorder;
  gymReader: GymDisplayReader;
  execSamples: ExecSample[];
  epoch: number;
  lastRecorderReadT: number;
  startLevel: number;
}

export function ConsoleMirror({
  video,
  calibration,
  onPlayClone,
  pal = false,
  onGameOver,
  overlayIdleMs = OVERLAY_IDLE_MS,
}: ConsoleMirrorProps) {
  const [snapshot, setSnapshot] = useState<NesGameSnapshot | null>(null);
  const [ended, setEnded] = useState(false);
  // The capture card froze or a cable came loose.
  const [feedIdle, setFeedIdle] = useState(false);
  const feedIdleRef = useRef(false);
  // The board region was slightly off and we fixed it, so tell them.
  const [realigned, setRealigned] = useState(false);
  const realignedRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // In a ref, so a new function doesn't restart the reader in the middle of a game.
  const onGameOverRef = useRef(onGameOver);
  onGameOverRef.current = onGameOver;
  // In a ref, so changing it doesn't restart the reader.
  const { tetrisFlash } = usePrefs();
  const flashRef = useLatestRef(tetrisFlash);
  // The last game's result stays up until the next one starts.
  const finishedRef = useRef<NesGameSnapshot | null>(null);

  // In a ref. When this restarted in the middle of a game, the first half got lost.
  const sessionRef = useRef<CaptureSession | null>(null);
  // In refs for the same reason.
  const lastSigRef = useRef(Number.NaN);
  const lastFreshAtRef = useRef(0);
  // The picture has changed at least once.
  const sawMotionRef = useRef(false);
  // We've seen a real game, not only menus.
  const sawLiveGameRef = useRef(false);
  const readFrame = video.readFrame;
  const videoActive = video.active;

  useEffect(() => {
    // Fixes the board region if it turns out to be slightly off.
    const guard = createAlignmentGuard(calibration.board);
    realignedRef.current = false;
    setRealigned(false);

    /** The topout curtain is one flat color, so it has to be read anyway. */
    const digitizeAndDeriveLevel = (frame: FrameLike) => {
      const knownLines = sessionRef.current?.recorder.live()?.lines;
      const derivedLevel =
        sessionRef.current && knownLines != null
          ? nesLevelForLines(sessionRef.current.startLevel, knownLines)
          : null;
      const stripUntrusted = derivedLevel !== null && derivedLevel >= LEVEL_STRIP_GLITCH;
      const read = digitizeFrame(
        frame,
        { ...calibration, board: guard.board() },
        {
          throughReasons: ['no-contrast'],
          ...(stripUntrusted ? { levelOverride: derivedLevel } : {}),
        },
      );
      const stripLevel = read.digits?.level ?? null;
      const ocrLevel = stripUntrusted ? derivedLevel : stripLevel;
      if (read.digits?.score != null && read.digits?.lines != null) {
        sawLiveGameRef.current = true;
      }
      return { read, ocrLevel, stripLevel };
    };

    const newSession = (startLevel: number, opts?: { resume?: boolean }): CaptureSession => ({
      recorder: createCaptureRecorder({
        startLevel,
        capLevel: Infinity,
        ...(opts?.resume ? { resume: true } : {}),
      }),
      replay: createReplayRecorder({ startLevel }),
      gymReader: createGymDisplayReader(calibration),
      execSamples: [],
      epoch: performance.now(),
      lastRecorderReadT: -Infinity,
      startLevel,
    });

    const ensureSession = (ocrLevel: number | null): CaptureSession => {
      if (!sessionRef.current) {
        sessionRef.current = newSession(ocrLevel ?? 18, { resume: true });
      }
      return sessionRef.current;
    };

    const trackFeedFreshness = (frame: FrameLike, now: number, hidden: boolean) => {
      const sig = frameSig(frame);
      if (sig !== lastSigRef.current) {
        if (!Number.isNaN(lastSigRef.current)) sawMotionRef.current = true;
        lastSigRef.current = sig;
        lastFreshAtRef.current = now;
      }
      const staleByTime = now - lastFreshAtRef.current > STALE_FEED_MS;
      const feedStale = hidden || staleByTime;
      const staleForOverlay = now - lastFreshAtRef.current > overlayIdleMs;
      return { feedStale, staleForOverlay };
    };

    /** Saves every board. The recorder only looks a few times a second. */
    const recordLiveFrame = (
      session: CaptureSession,
      frame: FrameLike,
      read: ReturnType<typeof digitizeFrame>,
      stripLevel: number | null,
      t: number,
      feedStale: boolean,
    ) => {
      const { recorder, replay } = session;
      if (recorder.started() && !recorder.claim() && !feedStale) {
        replay.observe(flattenReading(read, stripLevel), t);
        appendExecSample(session.execSamples, session.gymReader.read(frame, t));
      }
    };

    const syncIdleOverlay = (
      staleForOverlay: boolean,
      hidden: boolean,
      recorder: CaptureRecorder,
    ) => {
      const idle =
        staleForOverlay &&
        !hidden &&
        sawMotionRef.current &&
        recorder.started() &&
        !recorder.claim() &&
        !finishedRef.current;
      if (idle !== feedIdleRef.current) {
        feedIdleRef.current = idle;
        setFeedIdle(idle);
      }
    };

    const tickRecorderAndDetectEnd = (
      session: CaptureSession,
      read: ReturnType<typeof digitizeFrame>,
      t: number,
      options: { startLevel: number; capLevel: number },
      ocrLevel: number | null,
    ): boolean => {
      const { recorder, replay } = session;
      if (t - session.lastRecorderReadT >= OCR_READ_INTERVAL_MS) {
        session.lastRecorderReadT = t;
        recorder.observe(flattenReading(read), t);
        const claim = recorder.claim();
        if (claim && !finishedRef.current) {
          finishedRef.current = captureSnapshot(recorder.live(), {
            ...options,
            gameOver: true,
            endReason: claim.endReason,
          });
          if (finishedRef.current && ocrLevel != null) finishedRef.current.level = ocrLevel;
          const stream = replay.stream();
          attachExecTrack(stream, session.execSamples, session.gymReader);
          onGameOverRef.current?.(claim, session.startLevel, stream);
          const nextStart = ocrLevel ?? session.startLevel;
          sessionRef.current = newSession(nextStart);
          // Wait for the next game, so Gym's menus don't show up as a board.
          sawLiveGameRef.current = false;
          return true;
        }
      }
      return false;
    };

    const paintFrame = (
      session: CaptureSession,
      read: ReturnType<typeof digitizeFrame>,
      ocrLevel: number | null,
      options: { startLevel: number; capLevel: number },
    ) => {
      const { recorder } = session;
      if (finishedRef.current && !recorder.started()) {
        setEnded(true);
        setSnapshot(finishedRef.current);
        drawGame(canvasRef.current, finishedRef.current, flashRef.current);
        return;
      }
      finishedRef.current = null;
      setEnded(false);
      if (!sawLiveGameRef.current) {
        setSnapshot(null);
        return;
      }
      const live = captureSnapshot(recorder.live(), options);
      if (live && read.board) {
        live.board = read.board;
        live.displayBoard = read.board;
      }
      if (live && ocrLevel != null) live.level = ocrLevel;
      setSnapshot(live);
      if (live) drawGame(canvasRef.current, live, flashRef.current);
    };

    // Draw every frame so it looks like the real game. The recorder only gets some of them.
    const loop = (hidden: boolean) => {
      if (!videoActive) return;
      const frame = readFrame();
      if (!frame) return;
      const { read, ocrLevel, stripLevel } = digitizeAndDeriveLevel(frame);
      const session = ensureSession(ocrLevel);
      const options = { startLevel: session.startLevel, capLevel: Infinity };
      const now = performance.now();
      const t = now - session.epoch;
      guard.observe(frame, {
        board: read.board,
        lines: read.digits?.lines ?? null,
        level: ocrLevel ?? 18,
        t: now,
      });
      if (guard.relocked() && !realignedRef.current) {
        realignedRef.current = true;
        setRealigned(true);
      }
      const { feedStale, staleForOverlay } = trackFeedFreshness(frame, now, hidden);
      recordLiveFrame(session, frame, read, stripLevel, t, feedStale);
      syncIdleOverlay(staleForOverlay, hidden, session.recorder);
      if (tickRecorderAndDetectEnd(session, read, t, options, ocrLevel)) return;
      paintFrame(session, read, ocrLevel, options);
    };
    const driver = startBackgroundAwareLoop(loop);
    return () => driver.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the frame loop must arm exactly once per session; flashRef is stable and overlayIdleMs is read fresh inside the loop.
  }, [videoActive, readFrame, calibration]);

  return (
    <div data-testid="console-mirror" className="game-screen">
      <BroadcastGameScreen
        snapshot={snapshot}
        canvasRef={canvasRef}
        overlay={
          ended ? (
            <div data-testid="mirror-game-over" className="nes-board-overlay">
              <b>{soloCopy.gameOverLabel}</b>
              <span className="muted">{soloCopy.mirrorWatchingLabel}</span>
            </div>
          ) : feedIdle ? (
            <div data-testid="mirror-feed-idle" className="nes-board-overlay">
              <b>{soloCopy.mirrorWaitingFeedTitle}</b>
              <span className="muted">{soloCopy.mirrorWaitingFeedBody}</span>
            </div>
          ) : !snapshot ? (
            <div data-testid="mirror-waiting" className="nes-board-overlay">
              <span>{soloCopy.mirrorStartPrompt}</span>
            </div>
          ) : null
        }
        aside={
          <div className="game-sidenotes">
            {pal ? (
              <span className="category-chip chip-pal pal-tag" data-testid="pal-tag">
                {soloCopy.palAsideTag}
              </span>
            ) : null}
            <div>{soloCopy.mirrorDescription}</div>
            <div className="muted">{soloCopy.mirrorLevelNote}</div>
            {realigned ? (
              <div className="muted" data-testid="mirror-realigned">
                {soloCopy.mirrorRealignedNote}
              </div>
            ) : null}
            {onPlayClone ? (
              <button type="button" onClick={onPlayClone}>
                {soloCopy.playCloneButton}
              </button>
            ) : null}
          </div>
        }
      />
    </div>
  );
}
