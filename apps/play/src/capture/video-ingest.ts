/** Finds the games in an uploaded video and turns them into replays. */

import { autoCalibrate } from './autocal.js';
import { countFilledCells } from './board-codec.js';
import type { FullCalibration } from './calibration.js';
import {
  appendExecSample,
  attachExecTrack,
  createGymDisplayReader,
  type ExecSample,
  type GymDisplayReader,
} from './gym-display.js';
import { DEFAULT_LEVEL, type FrameLike } from './ocr.js';
import { digitizeFrame, flattenReading } from './read-frame.js';
import { createReplayRecorder, type ReplayRecorder } from './replay-recorder.js';
import type { ReplayStream } from './replay-stream.js';

export interface IngestedGame {
  /** The game's replay stream, execution track included when displays read. */
  stream: ReplayStream;
  startLevel: number | null;
  firstT: number;
  lastT: number;
}

export interface IngestProgress {
  calibrated: boolean;
  gamesFound: number;
}

export interface VideoIngest {
  frame(frame: FrameLike, tMs: number): void;
  finish(): IngestedGame[];
  progress(): IngestProgress;
}

const PROBE_EVERY_MS = 250;

/** A new game has almost no blocks and 0 lines. */
const FRESH_BOARD_CELLS = 4;

/** Shorter than this isn't a game. */
const MIN_GAME_FRAMES = 100;

export function createVideoIngest(): VideoIngest {
  interface GameRun {
    recorder: ReplayRecorder;
    reader: GymDisplayReader;
    startLevel: number | null;
    firstT: number;
    lastT: number;
    samples: ExecSample[];
  }

  let calibration: FullCalibration | null = null;
  let clickGrid: { x: number; y: number }[] | null = null;
  let lastProbeT = -Infinity;
  const games: GameRun[] = [];
  let current: GameRun | null = null;

  // Spots to try clicking to find the board.
  function gridFor(frame: FrameLike): { x: number; y: number }[] {
    const grid: { x: number; y: number }[] = [];
    for (let fx = 0.3; fx <= 0.7; fx += 0.05) {
      for (let fy = 0.25; fy <= 0.85; fy += 0.1) {
        grid.push({ x: Math.round(fx * frame.width), y: Math.round(fy * frame.height) });
      }
    }
    return grid;
  }

  function closeGame(run: GameRun): IngestedGame {
    const stream = run.recorder.stream();
    attachExecTrack(stream, run.samples, run.reader);
    return { stream, startLevel: run.startLevel, firstT: run.firstT, lastT: run.lastT };
  }

  return {
    frame(frame, tMs) {
      if (!calibration) {
        // It needs the start of a game anyway, so a few tries a second is enough.
        if (tMs - lastProbeT < PROBE_EVERY_MS) return;
        lastProbeT = tMs;
        clickGrid ??= gridFor(frame);
        for (const click of clickGrid) {
          const outcome = autoCalibrate(frame, click);
          if (outcome.ok) {
            calibration = outcome.calibration;
            break;
          }
        }
        if (!calibration) return;
      }

      const reading = digitizeFrame(frame, calibration, { throughReasons: ['no-contrast'] });
      if (!reading.board) return;
      const occupied = countFilledCells(reading.board);
      const lines = reading.digits?.lines ?? null;
      if (
        occupied <= FRESH_BOARD_CELLS &&
        lines === 0 &&
        (!current || current.recorder.frameCount() > MIN_GAME_FRAMES)
      ) {
        if (current) games.push(current);
        current = {
          recorder: createReplayRecorder({ startLevel: reading.digits?.level ?? DEFAULT_LEVEL }),
          reader: createGymDisplayReader(calibration),
          startLevel: reading.digits?.level ?? null,
          firstT: tMs,
          lastT: tMs,
          samples: [],
        };
      }
      if (current) {
        current.recorder.observe(flattenReading(reading, reading.digits?.level ?? null), tMs);
        current.lastT = tMs;
        appendExecSample(current.samples, current.reader.read(frame, tMs));
      }
    },
    finish() {
      if (current) {
        games.push(current);
        current = null;
      }
      return games.map(closeGame);
    },
    progress: () => ({
      calibrated: calibration !== null,
      gamesFound: games.length + (current ? 1 : 0),
    }),
  };
}
