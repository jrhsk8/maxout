/** Saves where the board is in the video, so you only set it up once. */

import type { StorageLike } from '../game/solo-pbs.js';
import type { DigitCalibration } from './digits.js';
import { type CaptureCalibration, DEFAULT_THRESHOLD, type Region } from './ocr.js';

export type FullCalibration = CaptureCalibration & DigitCalibration;

const KEY = 'capture-calibration';

function validRegion(value: unknown): value is Region {
  const region = value as Partial<Region> | null;
  return (
    typeof region?.x === 'number' &&
    typeof region.y === 'number' &&
    typeof region.w === 'number' &&
    typeof region.h === 'number' &&
    region.w > 0 &&
    region.h > 0
  );
}

/** Null when the board or next box is missing or doesn't make sense. */
export function parseCalibration(value: unknown): FullCalibration | null {
  const parsed = value as Partial<FullCalibration> | null;
  if (!parsed || !validRegion(parsed.board) || !validRegion(parsed.next)) return null;
  return {
    board: parsed.board,
    next: parsed.next,
    threshold:
      typeof parsed.threshold === 'number' && parsed.threshold > 0
        ? parsed.threshold
        : DEFAULT_THRESHOLD,
    score: validRegion(parsed.score) ? parsed.score : undefined,
    lines: validRegion(parsed.lines) ? parsed.lines : undefined,
    level: validRegion(parsed.level) ? parsed.level : undefined,
  };
}

/** The saved calibration, or null when absent/corrupt. */
export function loadCalibration(storage: StorageLike): FullCalibration | null {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    return parseCalibration(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveCalibration(storage: StorageLike, calibration: FullCalibration): void {
  try {
    storage.setItem(KEY, JSON.stringify(calibration));
  } catch {
    // Storage blocked: calibration lives for this session only.
  }
}
