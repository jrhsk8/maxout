/** Checks the Bring-a-video panel. */
// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { NewSoloGame, SoloGameRecord } from '@trainer/data';
import { BUTTON, createNesGame, gunzipInputs, type NesGameSnapshot } from '@trainer/game';

import {
  createReplayRecorder,
  type DecodedGame,
  decodeReplayStream,
  encodeReplayStream,
  extractPlacementsOffline,
  type ReplayStream,
  type VideoDecodeDone,
  type VideoDecodeError,
  type VideoDecodeProgress,
} from '../capture/index.js';
import { VideoAnalyzePanel } from './VideoAnalyzePanel.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

function readingFrom(s: NesGameSnapshot) {
  const cells = new Uint8Array(200);
  for (let i = 0; i < 200; i++) cells[i] = s.displayBoard[i] ? 1 : 0;
  if (s.sprite) for (const [row, col] of s.sprite.cells) if (row >= 0) cells[row * 10 + col] = 1;
  const lines = s.lines + (s.clearing ? s.clearing.rows.length : 0);
  return { readable: true, board: cells, next: s.nextPiece, score: s.score, lines, level: s.level };
}

/**
 * A crude greedy pilot: walk each piece to the lowest column and soft-drop (mirrors
 * offline-extract.test.ts).
 */
function pilot(s: NesGameSnapshot, frame: number): number {
  if (!s.sprite) return 0;
  const heights = Array.from({ length: 10 }, (_, c) => {
    for (let r = 0; r < 20; r++) if (s.board[r * 10 + c]) return 20 - r;
    return 0;
  });
  let target = 0;
  for (let c = 1; c < 10; c++) if (heights[c] < heights[target]) target = c;
  const cols = s.sprite.cells.map(([, col]) => col);
  const center = Math.round(cols.reduce((a, b) => a + b, 0) / cols.length);
  if (center < target) return frame % 2 ? BUTTON.RIGHT : 0;
  if (center > target) return frame % 2 ? BUTTON.LEFT : 0;
  return BUTTON.DOWN;
}

function playRealisticStream(seed: string, startLevel: number): ReplayStream {
  const game = createNesGame({ seed, startLevel });
  const rec = createReplayRecorder({ startLevel });
  let t = 0;
  const feed = () => rec.observe(readingFrom(game.state()), t++);
  feed();
  for (let frame = 0; frame < 60 * 45 && !game.state().gameOver; frame++) {
    game.advanceFrame(pilot(game.state(), frame));
    feed();
  }
  for (let i = 0; i < 30; i++) feed();
  return rec.stream();
}

function buildHealthyGame(): DecodedGame {
  const stream = playRealisticStream('CAFE81', 18);
  const encodedStream = encodeReplayStream(stream);
  const placements = extractPlacementsOffline(stream);
  expect(placements.length).toBeGreaterThanOrEqual(5);
  const last = placements[placements.length - 1];
  return {
    encodedStream,
    startLevel: 18,
    firstT: stream.frames[0].t,
    lastT: stream.frames[stream.frames.length - 1].t,
    frameCount: stream.frames.length,
    hasExec: true,
    placements: placements.length,
    consistency: 1,
    finalScore: last?.scoreAfter ?? 0,
    finalLines: last?.lines ?? 0,
    finalLevel: last?.level ?? 18,
  };
}

/** A too-short row: the panel must skip it (placements < 5) with no actions. */
function buildSkippedGame(): DecodedGame {
  return {
    encodedStream: encodeReplayStream({ v: 4, startLevel: 18, frames: [] }),
    startLevel: 18,
    firstT: 500,
    lastT: 800,
    frameCount: 2,
    hasExec: false,
    placements: 2,
    consistency: 1,
    finalScore: 0,
    finalLines: 0,
    finalLevel: 18,
  };
}

function fakeSoloRecord(game: NewSoloGame): SoloGameRecord {
  return {
    id: 'saved-1',
    userId: game.userId,
    startLevel: game.startLevel,
    score: game.score,
    lines: game.lines,
    level: game.level,
    seed: game.seed,
    source: game.source ?? 'clone',
    backfilled: game.backfilled ?? false,
    testGame: game.testGame ?? false,
    gameType: game.gameType ?? null,
    recording: game.recording ?? null,
    playedAt: '2026-07-13T00:00:00.000Z',
  };
}

describe('VideoAnalyzePanel', () => {
  it('drives an injected decode: progress, then rows (one shown, one skipped), Analyze, and Save', async () => {
    const user = userEvent.setup();
    const healthy = buildHealthyGame();
    const skipped = buildSkippedGame();

    let progressCb!: (p: VideoDecodeProgress) => void;
    let resolveDecode!: (v: VideoDecodeDone) => void;
    const decodePromise = new Promise<VideoDecodeDone>((resolve) => {
      resolveDecode = resolve;
    });
    const decode = vi.fn((_file: File, onProgress: (p: VideoDecodeProgress) => void) => {
      progressCb = onProgress;
      return decodePromise;
    });

    const insertSoloGame = vi.fn((game: NewSoloGame) => Promise.resolve(fakeSoloRecord(game)));
    const onAnalyze = vi.fn();
    const onSaved = vi.fn();

    render(
      <VideoAnalyzePanel
        userId="u1"
        insertSoloGame={insertSoloGame}
        onAnalyze={onAnalyze}
        onSaved={onSaved}
        onClose={() => {}}
        decode={decode}
      />,
    );

    const file = new File([new Uint8Array([0, 0, 0, 0])], 'game.mp4', { type: 'video/mp4' });
    const input = screen.getByLabelText('Video file');
    await user.upload(input, file);

    expect(decode).toHaveBeenCalledWith(file, expect.any(Function));

    progressCb({
      type: 'progress',
      decodedFrames: 25,
      totalFrames: 100,
      calibrated: true,
      gamesFound: 1,
    });
    await waitFor(() => expect(screen.getByTestId('video-progress')).toHaveTextContent('25%'));
    expect(screen.getByTestId('video-progress')).toHaveTextContent('Game screen found');

    resolveDecode({ type: 'done', sourceFps: 60, games: [healthy, skipped] });

    await waitFor(() => expect(screen.getAllByTestId('video-row')).toHaveLength(2));
    const rows = screen.getAllByTestId('video-row');

    expect(within(rows[0]).getByText('Inputs read')).toBeInTheDocument();
    expect(within(rows[0]).getByRole('button', { name: 'Analyze' })).toBeInTheDocument();
    expect(within(rows[0]).getByRole('button', { name: 'Save' })).toBeInTheDocument();

    expect(within(rows[1]).getByText('Skipped')).toBeInTheDocument();
    expect(within(rows[1]).queryByRole('button')).not.toBeInTheDocument();

    // Analyze offline-extracts from the row's own stream (not a canned result).
    await user.click(within(rows[0]).getByRole('button', { name: 'Analyze' }));
    expect(onAnalyze).toHaveBeenCalledTimes(1);
    const target = onAnalyze.mock.calls[0][0];
    expect(target.startLevel).toBe(18);
    expect(target.label).toContain('· video');
    expect(target.placements.length).toBeGreaterThanOrEqual(5);
    expect(decodeReplayStream(healthy.encodedStream)).toEqual(target.replay);

    // Save gzips the row's own stream and inserts a seedless video game row.
    await user.click(within(rows[0]).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(insertSoloGame).toHaveBeenCalledTimes(1));
    const saved = insertSoloGame.mock.calls[0][0];
    expect(saved.userId).toBe('u1');
    expect(saved.seed).toBeNull();
    expect(saved.source).toBe('video');
    expect(saved.startLevel).toBe(18);
    expect(saved.inputsGz).toBeDefined();
    const rawStream = await gunzipInputs(saved.inputsGz!);
    expect(new TextDecoder().decode(rawStream)).toBe(healthy.encodedStream);

    await waitFor(() =>
      expect(within(rows[0]).getByRole('button', { name: 'Saved' })).toBeDisabled(),
    );
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('hides Save when no insert seam is given, and maps a decode error to plain copy', async () => {
    const user = userEvent.setup();
    const decode = vi.fn(() =>
      Promise.reject({ type: 'error', reason: 'mkv-needs-remux' } satisfies VideoDecodeError),
    );
    const onAnalyze = vi.fn();

    render(
      <VideoAnalyzePanel userId="u1" onAnalyze={onAnalyze} onClose={() => {}} decode={decode} />,
    );

    const file = new File([new Uint8Array([0, 0, 0, 0])], 'game.mkv', { type: 'video/x-matroska' });
    await user.upload(screen.getByLabelText('Video file'), file);

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Remux Recordings/));
  });

  it('names HEVC in the refusal when the codec probe rejects an HEVC recording', async () => {
    const user = userEvent.setup();
    const decode = vi.fn(() =>
      Promise.reject({
        type: 'error',
        reason: 'codec-unsupported',
        codec: 'hvc1.1.6.L150.b0',
      } satisfies VideoDecodeError),
    );

    render(
      <VideoAnalyzePanel userId="u1" onAnalyze={() => {}} onClose={() => {}} decode={decode} />,
    );

    const file = new File([new Uint8Array([0, 0, 0, 0])], 'game.mp4', { type: 'video/mp4' });
    await user.upload(screen.getByLabelText('Video file'), file);

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/HEVC/));
    expect(screen.getByRole('alert')).toHaveTextContent(/H\.264/);

    // A codec refusal without the HEVC signature keeps the generic line.
    const decode2 = vi.fn(() =>
      Promise.reject({ type: 'error', reason: 'codec-unsupported' } satisfies VideoDecodeError),
    );
    cleanup();
    render(
      <VideoAnalyzePanel userId="u1" onAnalyze={() => {}} onClose={() => {}} decode={decode2} />,
    );
    await user.upload(screen.getByLabelText('Video file'), file);
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/works in every browser/),
    );
    expect(screen.getByRole('alert')).not.toHaveTextContent(/HEVC/);
  });

  it('shows a 60fps caveat below the recorded frame rate, and no Save button without the seam', async () => {
    const user = userEvent.setup();
    const healthy = buildHealthyGame();
    const decode = vi.fn(() =>
      Promise.resolve<VideoDecodeDone>({ type: 'done', sourceFps: 30, games: [healthy] }),
    );

    render(
      <VideoAnalyzePanel userId="u1" onAnalyze={() => {}} onClose={() => {}} decode={decode} />,
    );

    const file = new File([new Uint8Array([0, 0, 0, 0])], 'game.mp4', { type: 'video/mp4' });
    await user.upload(screen.getByLabelText('Video file'), file);

    await waitFor(() => expect(screen.getByText(/30fps/)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
  });
});
