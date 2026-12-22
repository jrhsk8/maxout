/** Reads the board and next piece from a video frame, and says so when it can't make them out. */

import type { Piece } from '@trainer/core';

// Imported from the file itself, or the files import each other in a circle.
import { paletteForLevel } from '../board/nes.js';
import {
  boardEdgeProbePoints,
  cellCenterPoint,
  cellEdgeRescuePoint,
  cellShinePoint,
  QUALITY_GRID,
  wholeFrameGridPoint,
} from './probe-geometry.js';

export interface FrameLike {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CaptureCalibration {
  /** The 10x20 playfield. */
  board: Region;
  /** The next-piece box (4x2 tiles of piece area). */
  next: Region;
  /** 0 to 255. Brighter than this is a block. */
  threshold: number;
}

/** The background is under 40 and blocks are over 90. */
export const DEFAULT_THRESHOLD = 60;

/** Used when we can't read the level. */
export const DEFAULT_LEVEL = 18;

/** Luminance (0-255, Rec. 601) of one pixel; 0 outside the frame. */
export function luminanceAt(frame: FrameLike, x: number, y: number): number {
  const px = Math.round(x);
  const py = Math.round(y);
  if (px < 0 || py < 0 || px >= frame.width || py >= frame.height) return 0;
  const i = (py * frame.width + px) * 4;
  return 0.299 * frame.data[i] + 0.587 * frame.data[i + 1] + 0.114 * frame.data[i + 2];
}

/** J and S are dark in the middle, so check the shine dot in the corner too. */
function cellLuminance(
  frame: FrameLike,
  region: Region,
  cols: number,
  rows: number,
  col: number,
  row: number,
): number {
  const c = cellCenterPoint(region, cols, rows, col, row);
  const s = cellShinePoint(region, cols, rows, col, row);
  return Math.max(patchLuminance(frame, c.x, c.y), patchLuminance(frame, s.x, s.y));
}

/** The 10x20 board's per-cell luminance, row-major, one `cellLuminance` read each. */
function boardLuminanceGrid(frame: FrameLike, board: Region): number[] {
  const grid = new Array<number>(200);
  for (let row = 0; row < 20; row++) {
    for (let col = 0; col < 10; col++) {
      grid[row * 10 + col] = cellLuminance(frame, board, 10, 20, col, row);
    }
  }
  return grid;
}

/** 0 is empty and 1 to 3 are colors, so count the ones above 0. */
export function readBoardCells(
  frame: FrameLike,
  calibration: CaptureCalibration,
  level = DEFAULT_LEVEL,
  luminance?: readonly number[],
): Uint8Array {
  const palette = paletteCandidates(level);
  const grid = luminance ?? boardLuminanceGrid(frame, calibration.board);
  const out = new Uint8Array(200);
  for (let row = 0; row < 20; row++) {
    for (let col = 0; col < 10; col++) {
      const luma = grid[row * 10 + col];
      if (luma > calibration.threshold) {
        out[row * 10 + col] = classifyCellGroup(frame, calibration.board, col, row, palette);
      } else {
        // A dark cell can still be a block, on the glitch levels or a dim capture card.
        out[row * 10 + col] = classifyDarkCell(frame, calibration.board, col, row, palette);
      }
    }
  }
  return out;
}

/** The level palette's three fills as RGB, indexed by color group 1-3. */
function paletteCandidates(level: number): [number, number, number][] {
  const palette = paletteForLevel(level);
  return [palette[1], palette[2], palette[3]].map((hex) => [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ]);
}

const DARK_MATCH_DIST = 80 * 80;
const DARK_MIN_SIGNAL = 32 * 32;
/** A dim capture card can make colors this much darker. */
const DIM_SCALE_MIN = 0.35;
const DIM_SCALE_MAX = 1.25;

function nearestFill(
  r: number,
  g: number,
  b: number,
  palette: [number, number, number][],
): { group: 1 | 2 | 3; dist: number } {
  let best: 1 | 2 | 3 = 1;
  let bestDist = Infinity;
  for (let i = 0; i < 3; i++) {
    const [pr, pg, pb] = palette[i];
    const dist = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = (i + 1) as 1 | 2 | 3;
    }
  }
  return { group: best, dist: bestDist };
}

/**
 * A dim capture card darkens every color the same way, so compare the color and not the brightness.
 */
function dimLineMatch(
  r: number,
  g: number,
  b: number,
  palette: [number, number, number][],
): { group: 0 | 1 | 2 | 3; residual: number } {
  let dimBest: 0 | 1 | 2 | 3 = 0;
  let dimResidual = Infinity;
  for (let i = 0; i < 3; i++) {
    const [pr, pg, pb] = palette[i];
    const mag = pr * pr + pg * pg + pb * pb;
    if (mag === 0) continue;
    const scale = (r * pr + g * pg + b * pb) / mag;
    if (scale < DIM_SCALE_MIN || scale > DIM_SCALE_MAX) continue;
    // Squared distance from the cell color to the fill's brightness line.
    const residual = r * r + g * g + b * b - scale * scale * mag;
    if (residual < dimResidual) {
      dimResidual = residual;
      dimBest = (i + 1) as 1 | 2 | 3;
    }
  }
  return { group: dimBest, residual: dimResidual };
}

function classifyDarkCell(
  frame: FrameLike,
  region: Region,
  col: number,
  row: number,
  palette: [number, number, number][],
): 0 | 1 | 2 | 3 {
  const center = cellCenterPoint(region, 10, 20, col, row);
  const fromCenter = darkGroupAt(frame, center.x, center.y, palette);
  if (fromCenter !== 0) return fromCenter;
  const rescue = cellEdgeRescuePoint(region, 10, 20, col, row);
  return rescue ? darkGroupAt(frame, rescue.x, rescue.y, palette) : 0;
}

function darkGroupAt(
  frame: FrameLike,
  x: number,
  y: number,
  palette: [number, number, number][],
): 0 | 1 | 2 | 3 {
  const [r, g, b] = patchColor(frame, x, y);
  const dBlack = r * r + g * g + b * b;
  if (dBlack < DARK_MIN_SIGNAL) return 0;
  // It also has to look more like a block than like the black background.
  const near = nearestFill(r, g, b, palette);
  if (near.dist < DARK_MATCH_DIST && near.dist < dBlack) return near.group;
  const dim = dimLineMatch(r, g, b, palette);
  return dim.residual < DARK_MATCH_DIST ? dim.group : 0;
}

function classifyCellGroup(
  frame: FrameLike,
  region: Region,
  col: number,
  row: number,
  palette: [number, number, number][],
): 1 | 2 | 3 {
  const center = cellCenterPoint(region, 10, 20, col, row);
  const [r, g, b] = patchColor(frame, center.x, center.y);
  const near = nearestFill(r, g, b, palette);
  if (near.dist < DARK_MATCH_DIST) return near.group;
  // The picture is dim, so ignore the brightness.
  const dim = dimLineMatch(r, g, b, palette);
  return dim.residual < DARK_MATCH_DIST && dim.group !== 0 ? dim.group : near.group;
}

/** Mean RGB of the 3x3 patch around a frame point. */
function patchColor(frame: FrameLike, fx: number, fy: number): [number, number, number] {
  let r = 0;
  let g = 0;
  let b = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const px = Math.round(fx + dx);
      const py = Math.round(fy + dy);
      if (px < 0 || py < 0 || px >= frame.width || py >= frame.height) continue;
      const i = (py * frame.width + px) * 4;
      r += frame.data[i];
      g += frame.data[i + 1];
      b += frame.data[i + 2];
    }
  }
  return [r / 9, g / 9, b / 9];
}

/** Mean luminance of the 3x3 patch around a frame point. */
function patchLuminance(frame: FrameLike, fx: number, fy: number): number {
  let sum = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) sum += luminanceAt(frame, fx + dx, fy + dy);
  }
  return sum / 9;
}

/** Null when the box is empty or changing. */
export function classifyNextPieceAt(
  frame: FrameLike,
  next: Region,
  threshold: number,
): Piece | null {
  const dot = (nx: number, ny: number): boolean =>
    patchLuminance(
      frame,
      next.x + ((nx + 0.5) / 32) * next.w,
      next.y + ((ny + 0.5) / 16) * next.h,
    ) > threshold;

  // Only the longbar is this wide.
  if (dot(0, 4) && dot(24, 4)) return 'I';

  // J, L and T: which of the top blocks are lit, then the bottom ones.
  const top = [dot(4, 0), dot(12, 0), dot(20, 0)];
  if (top[0] && top[1] && top[2]) {
    if (dot(4, 8)) return 'L';
    if (dot(12, 8)) return 'T';
    if (dot(20, 8)) return 'J';
    return null;
  }
  if (top[1] && top[2] && dot(4, 8) && dot(12, 8)) return 'S';
  if (top[0] && top[1] && dot(12, 8) && dot(20, 8)) return 'Z';

  // O: a tile-aligned 2x2 in the middle.
  if (dot(8, 0) && dot(16, 0) && dot(8, 8) && dot(16, 8)) return 'O';
  return null;
}

export function countCenterFillMatches(
  frame: FrameLike,
  board: Region,
  col: number,
  level: number,
): number {
  const palette = paletteCandidates(level);
  let matches = 0;
  for (let row = 0; row < 20; row++) {
    const center = cellCenterPoint(board, 10, 20, col, row);
    if (darkGroupAt(frame, center.x, center.y, palette) !== 0) matches++;
  }
  return matches;
}

/** Why a frame was rejected, for the calibration-drift feedback (story 37). */
export interface FrameQuality {
  readable: boolean;
  reason: 'ok' | 'no-signal' | 'no-contrast';
}

/** False when nothing on the screen is bright, so the capture card isn't sending anything. */
function hasSignal(frame: FrameLike, calibration: CaptureCalibration): boolean {
  let frameMax = 0;
  for (let sy = 0; sy < QUALITY_GRID; sy++) {
    for (let sx = 0; sx < QUALITY_GRID; sx++) {
      const p = wholeFrameGridPoint(frame, QUALITY_GRID, sx, sy);
      frameMax = Math.max(frameMax, luminanceAt(frame, p.x, p.y));
    }
  }
  if (frameMax < 16) {
    for (const p of boardEdgeProbePoints(calibration.board)) {
      frameMax = Math.max(frameMax, patchLuminance(frame, p.x, p.y));
    }
  }
  return frameMax >= 16;
}

function contrastVerdict(grid: readonly number[]): FrameQuality {
  let min = 255;
  let max = 0;
  for (let i = 0; i < 200; i++) {
    min = Math.min(min, grid[i]);
    max = Math.max(max, grid[i]);
  }
  if (max - min < 24 && min > 40) return { readable: false, reason: 'no-contrast' };
  return { readable: true, reason: 'ok' };
}

/** A black or flat picture isn't an empty board. */
export function frameQuality(frame: FrameLike, calibration: CaptureCalibration): FrameQuality {
  return frameQualityWithGrid(frame, calibration).quality;
}

/** Also returns the brightness it measured, so the board reader doesn't have to do it again. */
export function frameQualityWithGrid(
  frame: FrameLike,
  calibration: CaptureCalibration,
): { quality: FrameQuality; luminance: number[] | null } {
  if (!hasSignal(frame, calibration)) {
    return { quality: { readable: false, reason: 'no-signal' }, luminance: null };
  }
  const luminance = boardLuminanceGrid(frame, calibration.board);
  return { quality: contrastVerdict(luminance), luminance };
}
