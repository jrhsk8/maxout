/** Reads everything from one video frame. */

import type { Piece } from '@trainer/core';

import type { FullCalibration } from './calibration.js';
import { type DigitReading, readGameDigits } from './digits.js';
import {
  classifyNextPieceAt,
  DEFAULT_LEVEL,
  type FrameLike,
  type FrameQuality,
  frameQualityWithGrid,
  readBoardCells,
} from './ocr.js';
import type { ReplayReading } from './replay-recorder.js';

export interface FrameReading {
  quality: FrameQuality;
  board: Uint8Array | null;
  next: Piece | null;
  digits: DigitReading | null;
}

export interface DigitizeOptions {
  /** Matches read through 'no-contrast', because the topout curtain looks like that. */
  throughReasons?: readonly string[];
  /** Current level, so board cells classify against the right palette (default `DEFAULT_LEVEL`). */
  level?: number;
  /** Used instead of the level on screen, to pick the colors. */
  levelOverride?: number;
}

export function digitizeFrame(
  frame: FrameLike,
  calibration: FullCalibration,
  options: DigitizeOptions = {},
): FrameReading {
  // Checking the picture already measured every cell, so use that again.
  const { quality, luminance } = frameQualityWithGrid(frame, calibration);
  const readThrough =
    quality.reason !== 'no-signal' && (options.throughReasons ?? []).includes(quality.reason);
  if (!quality.readable && !readThrough) {
    return { quality, board: null, next: null, digits: null };
  }
  // Digits are always white, so read them first. The level then tells us which colors to look for.
  const digits = readGameDigits(frame, calibration);
  const level = options.levelOverride ?? digits.level ?? options.level ?? DEFAULT_LEVEL;
  return {
    quality,
    board: readBoardCells(frame, calibration, level, luminance ?? undefined),
    next: classifyNextPieceAt(frame, calibration.next, calibration.threshold),
    digits,
  };
}

export function flattenReading(read: FrameReading, level: number | null = null): ReplayReading {
  return read.board
    ? {
        readable: true,
        board: read.board,
        next: read.next,
        score: read.digits?.score ?? null,
        lines: read.digits?.lines ?? null,
        level,
      }
    : { readable: false, board: null, next: null, score: null, lines: null, level: null };
}
