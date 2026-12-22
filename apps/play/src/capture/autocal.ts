/** Finds the board, next box and counters from one click on an empty board. */

import type { Piece } from '@trainer/core';

import type { FullCalibration } from './calibration.js';
import { readDigits } from './digits.js';
import {
  classifyNextPieceAt,
  DEFAULT_THRESHOLD,
  type FrameLike,
  luminanceAt,
  readBoardCells,
  type Region,
} from './ocr.js';
import { mapNesRect, shiftRegion } from './probe-geometry.js';

/** The Gym game screen in NES pixels (256x224). */
const NES = {
  fieldWithBorder: { x: 95, y: 39, w: 81, h: 162 },
  board: { x: 96, y: 40, w: 80, h: 160 },
  next: { x: 192, y: 112, w: 32, h: 16 },
  score: { x: 192, y: 56, w: 48, h: 8 },
  lines: { x: 152, y: 16, w: 24, h: 8 },
  // The two level digits under the next box. Measured from a real HD60 Pro.
  level: { x: 208, y: 160, w: 16, h: 8 },
} as const;

export type AutoCalibrateFailure =
  | 'click-not-dark'
  /** The dark area around the click is not board-shaped. */
  | 'no-board-found'
  /** It found the board, but a game is already going. */
  | 'not-a-fresh-game'
  /** Board locked but the next box never classified a piece. */
  | 'next-unreadable';

export type AutoCalibrateOutcome =
  | {
      ok: true;
      calibration: FullCalibration;
      /** False when the score/lines strips could not be verified (calibration still usable). */
      digitsReadable: boolean;
      nextPiece: Piece;
      /** Null when it couldn't be read. */
      level: number | null;
    }
  | { ok: false; reason: AutoCalibrateFailure };

const MAX_CLICK_LUMA = 90;
/** How much brighter than the spot they clicked a pixel can be and still count as background. */
const FLOOD_HEADROOM = 28;
const MAX_FRESH_CELLS = 15;
const NEXT_NUDGE = 2;
const DIGIT_NUDGE = 4;

/** Works everything out from one click on an empty part of the board. */
export function autoCalibrate(
  frame: FrameLike,
  click: { x: number; y: number },
  maxFreshCells: number = MAX_FRESH_CELLS,
): AutoCalibrateOutcome {
  const cx = Math.round(click.x);
  const cy = Math.round(click.y);
  const clickLuma = luminanceAt(frame, cx, cy);
  if (clickLuma > MAX_CLICK_LUMA) return { ok: false, reason: 'click-not-dark' };

  const field = floodDarkBounds(frame, cx, cy, Math.min(clickLuma + FLOOD_HEADROOM, 96));
  const aspect = field.w / field.h;
  const fillRatio = field.count / (field.w * field.h);
  if (field.w < 40 || aspect < 0.38 || aspect > 0.65 || fillRatio < 0.5) {
    return { ok: false, reason: 'no-board-found' };
  }

  const threshold = pickThreshold(frame, field);
  const board = mapNesRect(NES.fieldWithBorder, field, NES.board);
  const probe: FullCalibration = { board, next: board, threshold };
  const occupied = readBoardCells(frame, probe).reduce((sum, cell) => sum + (cell ? 1 : 0), 0);
  if (occupied > maxFreshCells) return { ok: false, reason: 'not-a-fresh-game' };

  // Try a few pixels either way and check that it really reads before using it.
  let next: Region | null = null;
  let nextPiece: Piece | null = null;
  for (const [dx, dy] of nudgeOffsets(NEXT_NUDGE)) {
    const candidate = shiftRegion(mapNesRect(NES.fieldWithBorder, field, NES.next), dx, dy);
    const piece = classifyNextPieceAt(frame, candidate, threshold);
    if (piece) {
      next = candidate;
      nextPiece = piece;
      break;
    }
  }
  if (!next || !nextPiece) return { ok: false, reason: 'next-unreadable' };

  const score = lockDigitStrip(
    frame,
    mapNesRect(NES.fieldWithBorder, field, NES.score),
    6,
    threshold,
  );
  const lines = lockDigitStrip(
    frame,
    mapNesRect(NES.fieldWithBorder, field, NES.lines),
    3,
    threshold,
  );
  const levelStrip = lockDigitStrip(
    frame,
    mapNesRect(NES.fieldWithBorder, field, NES.level),
    2,
    threshold,
  );
  const level = levelStrip ? readDigits(frame, levelStrip, 2, threshold) : null;

  return {
    ok: true,
    digitsReadable: score !== null && lines !== null,
    nextPiece,
    level,
    calibration: {
      board,
      next,
      threshold,
      score: score ?? undefined,
      lines: lines ?? undefined,
      level: levelStrip ?? undefined,
    },
  };
}

interface DarkBounds extends Region {
  count: number;
}

/** The white frame around the board stops it. */
function floodDarkBounds(frame: FrameLike, sx: number, sy: number, maxLuma: number): DarkBounds {
  const { width, height } = frame;
  const visited = new Uint8Array(width * height);
  const stack: number[] = [sy * width + sx];
  visited[stack[0]] = 1;
  let minX = sx;
  let maxX = sx;
  let minY = sy;
  let maxY = sy;
  let count = 0;
  while (stack.length > 0) {
    const index = stack.pop() as number;
    const x = index % width;
    const y = (index - x) / width;
    if (luminanceAt(frame, x, y) > maxLuma) continue;
    count++;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (x > 0 && !visited[index - 1]) {
      visited[index - 1] = 1;
      stack.push(index - 1);
    }
    if (x < width - 1 && !visited[index + 1]) {
      visited[index + 1] = 1;
      stack.push(index + 1);
    }
    if (y > 0 && !visited[index - width]) {
      visited[index - width] = 1;
      stack.push(index - width);
    }
    if (y < height - 1 && !visited[index + width]) {
      visited[index + width] = 1;
      stack.push(index + width);
    }
  }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, count };
}

/** Halfway between the dark and bright parts of this picture. */
function pickThreshold(frame: FrameLike, field: Region): number {
  const padX = Math.ceil(field.w * 0.08);
  const padY = Math.ceil(field.h * 0.08);
  const lumas: number[] = [];
  let min = 255;
  let max = 0;
  for (let y = field.y - padY; y <= field.y + field.h + padY; y += 2) {
    for (let x = field.x - padX; x <= field.x + field.w + padX; x += 2) {
      if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) continue;
      const luma = luminanceAt(frame, x, y);
      lumas.push(luma);
      if (luma < min) min = luma;
      if (luma > max) max = luma;
    }
  }
  if (max - min < 32) return DEFAULT_THRESHOLD;
  let split = (min + max) / 2;
  for (let i = 0; i < 8; i++) {
    let darkSum = 0;
    let darkCount = 0;
    let brightSum = 0;
    let brightCount = 0;
    for (const luma of lumas) {
      if (luma <= split) {
        darkSum += luma;
        darkCount++;
      } else {
        brightSum += luma;
        brightCount++;
      }
    }
    if (darkCount === 0 || brightCount === 0) break;
    split = (darkSum / darkCount + brightSum / brightCount) / 2;
  }
  return Math.min(150, Math.max(40, Math.round(split)));
}

/** It counts once it reads a real number. */
function lockDigitStrip(
  frame: FrameLike,
  ideal: Region,
  count: number,
  threshold: number,
): Region | null {
  for (const [dx, dy] of nudgeOffsets(DIGIT_NUDGE)) {
    const candidate = shiftRegion(ideal, dx, dy);
    if (readDigits(frame, candidate, count, threshold) !== null) return candidate;
  }
  return null;
}

/** Closest first. */
function nudgeOffsets(radius: number): Array<[number, number]> {
  const offsets: Array<[number, number]> = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) offsets.push([dx, dy]);
  }
  return offsets.sort((a, b) => a[0] * a[0] + a[1] * a[1] - (b[0] * b[0] + b[1] * b[1]));
}
