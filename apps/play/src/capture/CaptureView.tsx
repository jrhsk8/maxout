/**
 * The Console page: pick your capture card, then click an empty part of the board to calibrate.
 */

import { useEffect, useRef, useState } from 'react';

import type { Piece } from '@trainer/core';
import { boardOnlySnapshot, type NesGameSnapshot } from '@trainer/game';

import { captureCopy } from '../copy/capture.js';
import { MODE_WORDS } from '../copy/shared.js';
import { drawGame } from '../game/draw.js';
import { NesGameScreen } from '../game/NesGameScreen.js';
import { type FullCalibration, loadCalibration, saveCalibration } from './calibration.js';
import { type DigitReading } from './digits.js';
import type { FrameQuality } from './ocr.js';
import { digitizeFrame } from './read-frame.js';
import {
  type ChecklistStatus,
  createReadinessTracker,
  type ReadinessSnapshot,
} from './readiness.js';
import { createSequenceTracker, type SequenceStatus, type SequenceTracker } from './sequence.js';
import { useCalibrationOverlay } from './useCalibrationOverlay.js';
import { useCaptureRecording } from './useCaptureRecording.js';
import { useVideoSource } from './useVideoSource.js';

interface LiveReading {
  quality: FrameQuality;
  board: Uint8Array | null;
  next: Piece | null;
  digits: DigitReading | null;
  sequence: SequenceStatus | null;
}

interface CarriedReads {
  score: number;
  lines: number;
  level: number;
  next: Piece | null;
}

/** Draws what the reader sees on the normal solo board. */
function readSnapshot(board: Uint8Array, carried: CarriedReads): NesGameSnapshot {
  return boardOnlySnapshot({
    board,
    nextPiece: carried.next,
    score: carried.score,
    lines: carried.lines,
    level: carried.level,
  });
}

const EMPTY_SNAPSHOT = readSnapshot(new Uint8Array(200), {
  score: 0,
  lines: 0,
  level: 18,
  next: null,
});

const CHECKLIST_ROWS: ReadonlyArray<{
  key: Exclude<keyof ReadinessSnapshot, 'ready'>;
  label: string;
  testId: string;
}> = [
  { key: 'video', label: captureCopy.checklistVideo, testId: 'check-video' },
  { key: 'calibration', label: captureCopy.checklistCalibration, testId: 'check-calibration' },
  { key: 'digits', label: captureCopy.checklistDigits, testId: 'check-digits' },
  { key: 'lineProof', label: captureCopy.checklistLineProof, testId: 'check-line-proof' },
];

const STATUS_GLYPH: Record<ChecklistStatus, string> = {
  pending: '○',
  'in-progress': '…',
  passed: '✓',
  failed: '✗',
};

const STATUS_CLASS: Record<ChecklistStatus, string | undefined> = {
  pending: 'muted',
  'in-progress': 'muted',
  passed: 'note-good',
  failed: 'note-warn',
};

export interface CaptureViewProps {
  /** Set when they came from Solo or Ranked. */
  mode?: 'duels' | 'solo' | null;
  /** Where the Ready banner's confirm button(s) land. */
  onReadyGo?: (dest: 'duels' | 'solo') => void;
}

export function CaptureView({ mode = null, onReadyGo }: CaptureViewProps = {}) {
  const source = useVideoSource();
  const [calibration, setCalibration] = useState<FullCalibration | null>(() =>
    typeof localStorage === 'undefined' ? null : loadCalibration(localStorage),
  );
  const readinessRef = useRef(createReadinessTracker());
  const [readiness, setReadiness] = useState<ReadinessSnapshot>(() =>
    readinessRef.current.status(),
  );
  // Reconnect after a reload.
  const autoConnect = source.autoConnect;
  useEffect(() => {
    void autoConnect();
  }, [autoConnect]);
  const {
    overlayRef,
    frameSizeRef,
    autoArmed,
    setAutoArmed,
    lastOutcome,
    setLastOutcome,
    calibrating,
    setCalibrating,
    dragRegion,
    size,
    pct,
    onAutoClick,
    onMouseDown,
    onMouseMove,
    onMouseUp,
  } = useCalibrationOverlay(source, calibration, setCalibration);
  const [reading, setReading] = useState<LiveReading | null>(null);
  const [seed, setSeed] = useState('');
  const trackerRef = useRef<SequenceTracker | null>(null);
  const boardCanvas = useRef<HTMLCanvasElement | null>(null);
  const carriedRef = useRef<CarriedReads>({ score: 0, lines: 0, level: 18, next: null });
  const [previewSnapshot, setPreviewSnapshot] = useState<NesGameSnapshot | null>(null);
  const { recording, recFrames, startRecording, stopRecording, downloadRecording } =
    useCaptureRecording(source, calibration);

  // `source` is a new object every time, so use these instead or the loop keeps restarting.
  const readFrame = source.readFrame;
  const sourceActive = source.active;

  useEffect(() => {
    if (!sourceActive || !calibration) return;
    let cancelled = false;
    const interval = setInterval(() => {
      if (cancelled) return;
      const frame = readFrame();
      if (!frame) {
        setReadiness(
          readinessRef.current.observe({
            sourceActive: true,
            frameAlive: false,
            calibration,
            reading: null,
          }),
        );
        return;
      }
      frameSizeRef.current = { w: frame.width, h: frame.height };
      const read = digitizeFrame(frame, calibration);
      setReadiness(
        readinessRef.current.observe({
          sourceActive: true,
          frameAlive: true,
          calibration,
          reading: read,
        }),
      );
      if (!read.board) {
        setReading({ ...read, sequence: trackerRef.current?.status() ?? null });
        return;
      }
      const sequence = trackerRef.current ? trackerRef.current.observe(read.next) : null;
      const carried = carriedRef.current;
      if (read.digits?.score != null) carried.score = read.digits.score;
      if (read.digits?.lines != null) carried.lines = read.digits.lines;
      if (read.digits?.level != null) carried.level = read.digits.level;
      if (read.next != null) carried.next = read.next;
      // Between games it stays empty.
      const digitsCalibrated = Boolean(calibration.score && calibration.lines);
      const liveNow =
        !digitsCalibrated || (read.digits?.score != null && read.digits?.lines != null);
      const snap = liveNow ? readSnapshot(read.board, carried) : null;
      drawGame(boardCanvas.current, snap ?? EMPTY_SNAPSHOT);
      setPreviewSnapshot(snap);
      setReading({ ...read, sequence });
    }, 66);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- frameSizeRef is a stable ref; the effect deliberately re-arms on the listed inputs only.
  }, [readFrame, sourceActive, calibration]);

  // The loop below doesn't run without video, so this keeps the list up to date.
  useEffect(() => {
    if (sourceActive && calibration) return;
    const tick = () => {
      const frame = sourceActive ? readFrame() : null;
      setReadiness(
        readinessRef.current.observe({
          sourceActive,
          frameAlive: frame != null,
          calibration,
          reading: null,
        }),
      );
    };
    tick();
    const interval = setInterval(tick, 500);
    return () => clearInterval(interval);
  }, [readFrame, sourceActive, calibration]);

  const beginVerify = () => {
    trackerRef.current = /^[0-9A-F]{6}$/.test(seed.toUpperCase())
      ? createSequenceTracker(seed.toUpperCase())
      : null;
  };

  // Some capture cards are too dark for the automatic setting.
  const nudgeThreshold = (delta: number) => {
    if (!calibration) return;
    const threshold = Math.max(20, Math.min(160, calibration.threshold + delta));
    if (threshold === calibration.threshold) return;
    const next = { ...calibration, threshold };
    setCalibration(next);
    if (typeof localStorage !== 'undefined') saveCalibration(localStorage, next);
  };

  const failure =
    lastOutcome && !lastOutcome.ok ? captureCopy.calibrationFailure[lastOutcome.reason] : null;

  // Without the digits we can't tell if a game is on, so any clear board counts.
  const digitsCalibrated = Boolean(calibration?.score && calibration?.lines);
  const liveGameOnScreen =
    reading != null &&
    reading.quality.readable &&
    reading.board != null &&
    (!digitsCalibrated || (reading.digits?.score != null && reading.digits?.lines != null));

  return (
    <div data-testid="capture-view">
      <h2>{captureCopy.title}</h2>
      {!source.active ? (
        <div data-testid="capture-connect" className="panel">
          <p className="muted capture-connect-intro">{captureCopy.connectIntro}</p>
          <div className="row">
            <select aria-label={captureCopy.videoDeviceLabel} id="capture-device" defaultValue="">
              <option value="">{captureCopy.defaultDevice}</option>
              {source.devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || captureCopy.deviceFallback(d.deviceId.slice(0, 6))}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                const select = document.getElementById(
                  'capture-device',
                ) as HTMLSelectElement | null;
                void source.start(select?.value || undefined);
              }}
            >
              {captureCopy.connectCamera}
            </button>
            <button type="button" onClick={() => void source.startScreen()}>
              {captureCopy.shareEmulator}
            </button>
          </div>
          {source.error ? <p role="alert">{captureCopy.couldNotStartVideo(source.error)}</p> : null}
        </div>
      ) : null}

      <div className="capture-layout" style={{ display: source.active ? 'flex' : 'none' }}>
        <div className="capture-main">
          {/* The video next to what we read from it, so problems are easy to see. */}
          <div className="capture-compare">
            <div
              ref={overlayRef}
              className="capture-stage"
              style={{ cursor: calibrating || autoArmed ? 'crosshair' : 'default' }}
              onClick={onAutoClick}
              onMouseDown={onMouseDown}
              onMouseMove={onMouseMove}
              onMouseUp={onMouseUp}
            >
              <video ref={source.videoRef} muted playsInline />
              {autoArmed && !calibrating ? (
                <div data-testid="capture-instruction" className="capture-hint">
                  {captureCopy.calibrateHint}
                  {failure ? (
                    <div role="alert" className="capture-hint-failure">
                      {failure}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {calibration && size ? (
                <>
                  <div className="cal-region cal-board" style={pct(calibration.board)} />
                  <div className="cal-region cal-next" style={pct(calibration.next)} />
                  {calibration.score ? (
                    <div className="cal-region cal-score" style={pct(calibration.score)} />
                  ) : null}
                  {calibration.lines ? (
                    <div className="cal-region cal-lines" style={pct(calibration.lines)} />
                  ) : null}
                </>
              ) : null}
              {dragRegion && size ? (
                <div className="cal-region cal-drag" style={pct(dragRegion)} />
              ) : null}
            </div>
            {calibration ? (
              <div className="capture-mini-solo" data-testid="capture-mini-solo">
                <NesGameScreen
                  snapshot={liveGameOnScreen ? previewSnapshot : null}
                  canvasRef={boardCanvas}
                  overlay={
                    !liveGameOnScreen ? (
                      <div className="nes-board-overlay" data-testid="capture-digitized-idle">
                        <span>{captureCopy.idleWaiting}</span>
                      </div>
                    ) : null
                  }
                />
              </div>
            ) : null}
          </div>
          <div className="row capture-row-gap">
            {calibration && !autoArmed ? (
              <button
                type="button"
                onClick={() => {
                  setAutoArmed(true);
                  setLastOutcome(null);
                }}
              >
                {captureCopy.recalibrate}
              </button>
            ) : null}
            <button type="button" onClick={() => source.stop()}>
              {captureCopy.disconnect}
            </button>
          </div>
          {calibration ? (
            <div className="row capture-row-gap" data-testid="capture-record-controls">
              {recording ? (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={stopRecording}
                  data-testid="capture-record-stop"
                >
                  {captureCopy.stopRecording(recFrames)}
                </button>
              ) : (
                <button type="button" onClick={startRecording} data-testid="capture-record-start">
                  {captureCopy.startRecording}
                </button>
              )}
              {!recording && recFrames > 0 ? (
                <button
                  type="button"
                  onClick={downloadRecording}
                  data-testid="capture-record-download"
                >
                  {captureCopy.downloadRecording(recFrames)}
                </button>
              ) : null}
              {recording ? <span className="muted">{captureCopy.recordingNote}</span> : null}
            </div>
          ) : null}
          <details className="capture-advanced">
            <summary>{captureCopy.advancedSummary}</summary>
            <div className="row capture-row-gap">
              <button
                type="button"
                onClick={() => setCalibrating('board')}
                disabled={calibrating === 'board'}
              >
                {calibrating === 'board' ? captureCopy.dragOver.board : captureCopy.setRegion.board}
              </button>
              <button
                type="button"
                onClick={() => setCalibrating('next')}
                disabled={calibrating === 'next'}
              >
                {calibrating === 'next' ? captureCopy.dragOver.next : captureCopy.setRegion.next}
              </button>
              <button
                type="button"
                onClick={() => setCalibrating('score')}
                disabled={calibrating === 'score'}
              >
                {calibrating === 'score' ? captureCopy.dragOver.score : captureCopy.setRegion.score}
              </button>
              <button
                type="button"
                onClick={() => setCalibrating('lines')}
                disabled={calibrating === 'lines'}
              >
                {calibrating === 'lines' ? captureCopy.dragOver.lines : captureCopy.setRegion.lines}
              </button>
            </div>
            <p className="muted">{captureCopy.regionLegend}</p>
            {calibration ? (
              // Each button is named for what the player sees going wrong.
              <div data-testid="capture-brightness" className="capture-row-gap">
                <div className="row">
                  <span className="muted">{captureCopy.boardReadingLabel}</span>
                  <button
                    type="button"
                    onClick={() => nudgeThreshold(-10)}
                    data-testid="capture-missing-blocks"
                  >
                    {captureCopy.missingBlocks}
                  </button>
                  <span data-testid="capture-brightness-value">{calibration.threshold}</span>
                  <button
                    type="button"
                    onClick={() => nudgeThreshold(10)}
                    data-testid="capture-phantom-blocks"
                  >
                    {captureCopy.phantomBlocks}
                  </button>
                </div>
                <p className="muted">{captureCopy.brightnessHelp}</p>
              </div>
            ) : null}
          </details>
        </div>

        <div className="panel capture-readout">
          <p className="panel-title">{captureCopy.checklistTitle}</p>
          <ul data-testid="capture-checklist" className="capture-checklist">
            {CHECKLIST_ROWS.map(({ key, label, testId }) => {
              const row = readiness[key];
              return (
                <li key={key} data-testid={testId} data-status={row.status}>
                  <span className={STATUS_CLASS[row.status]}>{STATUS_GLYPH[row.status]}</span>{' '}
                  {label}
                  {row.hint && row.status !== 'passed' ? (
                    <div className="muted capture-checklist-hint">{row.hint}</div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {readiness.ready ? (
            <div data-testid="capture-ready" className="capture-ready" role="status">
              <b className="note-good">{captureCopy.readyBadge}</b>
              {captureCopy.readyDetail}
              <div className="row capture-row-gap">
                {/* One button if we know where they came from, both if we don't. */}
                {mode !== 'solo' ? (
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => onReadyGo?.('duels')}
                  >
                    {MODE_WORDS.ranked}
                  </button>
                ) : null}
                {mode !== 'duels' ? (
                  <button
                    type="button"
                    className={mode === 'solo' ? 'btn-primary' : undefined}
                    onClick={() => onReadyGo?.('solo')}
                  >
                    {captureCopy.soloPlay}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
          {!calibration ? null : (
            <>
              <p className="panel-title capture-section-gap">{captureCopy.liveReadoutTitle}</p>
              <div data-testid="capture-signal">
                {captureCopy.signalLabel}{' '}
                {reading == null ? (
                  <span className="muted">{captureCopy.signalWaiting}</span>
                ) : reading.quality.readable ? (
                  <span className="note-good">{captureCopy.signalOk}</span>
                ) : (
                  <span className="note-warn">
                    {reading.quality.reason === 'no-signal'
                      ? captureCopy.signalNoVideo
                      : captureCopy.signalNoContrast}
                  </span>
                )}
              </div>
              {lastOutcome?.ok && !lastOutcome.digitsReadable ? (
                <div data-testid="capture-digits-warning" className="note-warn capture-note-gap">
                  {captureCopy.digitsWarning}
                </div>
              ) : null}
              {lastOutcome?.ok && lastOutcome.level !== null ? (
                <div data-testid="capture-level-detected" className="note-good capture-note-gap">
                  {captureCopy.levelDetected(lastOutcome.level)}
                </div>
              ) : null}
              <div className="capture-section-gap">
                <label>
                  {captureCopy.gymSeedLabel}{' '}
                  <input
                    aria-label={captureCopy.seedFieldLabel}
                    value={seed}
                    maxLength={6}
                    placeholder={captureCopy.seedPlaceholder}
                    onChange={(e) => setSeed(e.target.value.toUpperCase())}
                  />
                </label>{' '}
                <button type="button" onClick={beginVerify} disabled={!/^[0-9A-F]{6}$/.test(seed)}>
                  {captureCopy.verifySequence}
                </button>
                {reading?.sequence ? (
                  <div data-testid="capture-seed-status" className="capture-seed-status-gap">
                    {reading.sequence.mismatch ? (
                      <span className="note-warn">{captureCopy.sequenceMismatch}</span>
                    ) : reading.sequence.verified ? (
                      <span className="note-good">
                        {captureCopy.sequenceVerified(reading.sequence.matched)}
                      </span>
                    ) : (
                      <span className="muted">
                        {captureCopy.sequenceVerifying(
                          reading.sequence.matched,
                          reading.sequence.observed,
                        )}
                      </span>
                    )}
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
