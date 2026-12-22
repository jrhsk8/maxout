/** Upload a video and pick which of its games to save or analyze. */

import { useState } from 'react';

import type { NewSoloGame, SoloGameRecord } from '@trainer/data';
import { gzipInputs } from '@trainer/game';

import {
  type DecodedGame,
  decodeReplayStream,
  extractPlacementsOffline,
  type VideoDecodeDone,
  type VideoDecodeError,
  type VideoDecodeProgress,
  type VideoDecodeRequest,
  type VideoDecodeResponse,
} from '../capture/index.js';
import { analysisCopy } from '../copy/analysis.js';
import { videoAnalyzeCopy } from '../copy/video-analyze.js';
import type { AnalysisTarget } from './analysis-target.js';

/** Fewer pieces than this isn't worth showing. */
const MIN_PLACEMENTS = 5;

const CONSISTENCY_FLOOR = 0.98;

const FPS_CAVEAT_FLOOR = 50;

type SaveState = { status: 'saving' | 'saved' | 'error' };

function decodeWithWorker(
  file: File,
  onProgress: (p: VideoDecodeProgress) => void,
): Promise<VideoDecodeDone> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../capture/video-decode-worker.js', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<VideoDecodeResponse>) => {
      const message = event.data;
      if (message.type === 'progress') {
        onProgress(message);
        return;
      }
      worker.terminate();
      if (message.type === 'done') resolve(message);
      else reject(message);
    };
    worker.postMessage({ file } satisfies VideoDecodeRequest);
  });
}

/** M:ss from a millisecond duration, for the row's length and video-timestamp columns. */
function formatMinSec(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function progressPercent(p: VideoDecodeProgress): number {
  return p.totalFrames > 0 ? Math.round((p.decodedFrames / p.totalFrames) * 100) : 0;
}

function videoRowLabel(startLevel: number, score: number): string {
  return `${analysisCopy.soloGameLabel(startLevel, score)} · video`;
}

export interface VideoAnalyzePanelProps {
  userId: string;
  /** Missing when they aren't signed in. Hides Save. */
  insertSoloGame?: (game: NewSoloGame) => Promise<SoloGameRecord>;
  /** Opens a row's reconstructed game in the existing Analysis view. */
  onAnalyze: (target: AnalysisTarget) => void;
  onSaved?: () => void;
  onClose: () => void;
  decode?: (file: File, onProgress: (p: VideoDecodeProgress) => void) => Promise<VideoDecodeDone>;
}

export function VideoAnalyzePanel({
  userId,
  insertSoloGame,
  onAnalyze,
  onSaved,
  onClose,
  decode = decodeWithWorker,
}: VideoAnalyzePanelProps) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<VideoDecodeProgress | null>(null);
  const [result, setResult] = useState<VideoDecodeDone | null>(null);
  const [decodeError, setDecodeError] = useState<VideoDecodeError | null>(null);
  const [rowStates, setRowStates] = useState<Record<number, SaveState>>({});

  const pickFile = async (file: File) => {
    setBusy(true);
    setProgress(null);
    setResult(null);
    setDecodeError(null);
    setRowStates({});
    try {
      const done = await decode(file, setProgress);
      setResult(done);
    } catch (reason) {
      setDecodeError(reason as VideoDecodeError);
    } finally {
      setBusy(false);
    }
  };

  const analyzeRow = (game: DecodedGame) => {
    const replay = decodeReplayStream(game.encodedStream);
    if (!replay) return;
    const startLevel = game.startLevel ?? 18;
    const score = game.finalScore ?? 0;
    onAnalyze({
      label: videoRowLabel(startLevel, score),
      placements: extractPlacementsOffline(replay),
      startLevel,
      replay,
    });
  };

  const saveRow = async (game: DecodedGame, index: number) => {
    if (!insertSoloGame) return;
    setRowStates((prev) => ({ ...prev, [index]: { status: 'saving' } }));
    try {
      const inputsGz = await gzipInputs(new TextEncoder().encode(game.encodedStream));
      // Check it again, in case nothing could be read.
      const replay = decodeReplayStream(game.encodedStream);
      const kind = replay && extractPlacementsOffline(replay).length > 0 ? 'replay' : 'stub';
      await insertSoloGame({
        userId,
        startLevel: game.startLevel ?? 18,
        score: game.finalScore ?? 0,
        lines: game.finalLines ?? 0,
        level: game.finalLevel ?? 0,
        seed: null,
        source: 'video',
        inputsGz,
        recording: kind,
      });
      setRowStates((prev) => ({ ...prev, [index]: { status: 'saved' } }));
      onSaved?.();
    } catch {
      setRowStates((prev) => ({ ...prev, [index]: { status: 'error' } }));
    }
  };

  return (
    <div className="panel" data-testid="video-analyze-panel">
      <div className="row">
        <div className="panel-title">{videoAnalyzeCopy.title}</div>
        <button type="button" className="cta-ghost cta-ghost-sm" onClick={onClose}>
          {videoAnalyzeCopy.closeButton}
        </button>
      </div>
      <p className="info-banner">{videoAnalyzeCopy.intro}</p>

      <label className="field-label" htmlFor="video-analyze-file">
        {videoAnalyzeCopy.fileFieldLabel}
      </label>
      <div>
        <input
          id="video-analyze-file"
          type="file"
          accept="video/mp4,.mp4,.mkv"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void pickFile(file);
          }}
        />
      </div>

      {decodeError ? (
        <p role="alert" className="notice notice-bad">
          {videoAnalyzeCopy.decodeErrorLine(decodeError)}
        </p>
      ) : null}

      {busy && progress ? (
        <div data-testid="video-progress">
          <div className="margin-bar">
            <div className="margin-fill" style={{ width: `${progressPercent(progress)}%` }} />
            <div className="margin-rest" />
          </div>
          <p className="muted">
            {videoAnalyzeCopy.progressPct(progressPercent(progress))}
            {' · '}
            {progress.calibrated ? videoAnalyzeCopy.calibrated : videoAnalyzeCopy.calibrating}
            {' · '}
            {videoAnalyzeCopy.gamesFoundSoFar(progress.gamesFound)}
          </p>
        </div>
      ) : null}

      {result ? (
        <>
          {result.sourceFps < FPS_CAVEAT_FLOOR ? (
            <p className="note-warn">{videoAnalyzeCopy.fpsCaveat(result.sourceFps)}</p>
          ) : null}
          <div className="panel-hard">
            <table className="record-table" data-testid="video-table">
              <thead>
                <tr>
                  <th>{videoAnalyzeCopy.colStart}</th>
                  <th>{videoAnalyzeCopy.colScore}</th>
                  <th className="cell-center">{videoAnalyzeCopy.colPieces}</th>
                  <th>{videoAnalyzeCopy.colDuration}</th>
                  <th>{videoAnalyzeCopy.colVideoTime}</th>
                  <th className="cell-right">{videoAnalyzeCopy.colActions}</th>
                </tr>
              </thead>
              <tbody>
                {result.games.map((game, index) => {
                  const skip = game.placements < MIN_PLACEMENTS;
                  const state = rowStates[index];
                  return (
                    <tr key={index} data-testid="video-row">
                      <td className="cell-center cell-num">
                        {game.startLevel !== null ? game.startLevel : '-'}
                      </td>
                      <td>
                        {game.finalScore !== null ? game.finalScore.toLocaleString('en-US') : '-'}
                      </td>
                      <td className="cell-center cell-num">{game.placements}</td>
                      <td>{formatMinSec(game.lastT - game.firstT)}</td>
                      <td>{formatMinSec(game.firstT)}</td>
                      <td className="cell-right">
                        {skip ? (
                          <span className="row-inline">
                            <span className="chip-tag">{videoAnalyzeCopy.skipped}</span>
                            <span className="faint">{videoAnalyzeCopy.skippedReason}</span>
                          </span>
                        ) : (
                          <span className="row-inline">
                            {game.hasExec ? (
                              <span className="chip-tag">{videoAnalyzeCopy.execTag}</span>
                            ) : null}
                            {game.consistency < CONSISTENCY_FLOOR ? (
                              <span className="note-warn">{videoAnalyzeCopy.gapsNote}</span>
                            ) : null}
                            <button
                              type="button"
                              className="cta-ghost cta-ghost-sm"
                              onClick={() => analyzeRow(game)}
                            >
                              {videoAnalyzeCopy.analyze}
                            </button>
                            {insertSoloGame ? (
                              <button
                                type="button"
                                className="cta-ghost cta-ghost-sm"
                                disabled={state?.status === 'saving' || state?.status === 'saved'}
                                onClick={() => void saveRow(game, index)}
                              >
                                {state?.status === 'saving'
                                  ? videoAnalyzeCopy.saving
                                  : state?.status === 'saved'
                                    ? videoAnalyzeCopy.saved
                                    : videoAnalyzeCopy.save}
                              </button>
                            ) : null}
                            {state?.status === 'error' ? (
                              <span className="note-bad">{videoAnalyzeCopy.saveFailed}</span>
                            ) : null}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
