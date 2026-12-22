/** Which pixels get read for each cell, digit and piece. */

import type { Region } from './ocr.js';

export interface FramePoint {
  x: number;
  y: number;
}

export function cellCenterPoint(
  region: Region,
  cols: number,
  rows: number,
  col: number,
  row: number,
): FramePoint {
  return {
    x: region.x + ((col + 0.5) * region.w) / cols,
    y: region.y + ((row + 0.5) * region.h) / rows,
  };
}

/** The "shine" dot offset of one cell's sample patch. */
export function cellShinePoint(
  region: Region,
  cols: number,
  rows: number,
  col: number,
  row: number,
): FramePoint {
  return {
    x: region.x + ((col + 0.0625) * region.w) / cols,
    y: region.y + ((row + 0.0625) * region.h) / rows,
  };
}

/** Edge columns get a second spot further in, in case the board region is slightly off. */
export function cellEdgeRescuePoint(
  region: Region,
  cols: number,
  rows: number,
  col: number,
  row: number,
): FramePoint | null {
  if (col !== 0 && col !== cols - 1) return null;
  const frac = col === 0 ? 0.72 : 0.28;
  return {
    x: region.x + ((col + frac) * region.w) / cols,
    y: region.y + ((row + 0.5) * region.h) / rows,
  };
}

const EDGE_MARGIN_X = 0.03;
const EDGE_MARGIN_Y = 0.015;

export const EDGE_PROBE_TS = [0.1, 0.3, 0.5, 0.7, 0.9] as const;

/** Used to tell a dark screen from no signal. */
export function boardEdgeProbePoints(board: Region): FramePoint[] {
  const mx = board.w * EDGE_MARGIN_X;
  const my = board.h * EDGE_MARGIN_Y;
  const pts: FramePoint[] = [];
  for (const t of EDGE_PROBE_TS) {
    pts.push({ x: board.x + t * board.w, y: board.y - my });
    pts.push({ x: board.x + t * board.w, y: board.y + board.h + my });
    pts.push({ x: board.x - mx, y: board.y + t * board.h });
    pts.push({ x: board.x + board.w + mx, y: board.y + t * board.h });
  }
  return pts;
}

/** Samples per digit cell: the 8x8 occupancy grid digits.ts template-matches glyphs against. */
export const DIGIT_GRID = 8;

export const QUALITY_GRID = 16;

/**
 * One point of the `grid`x`grid` whole-frame sampling grid frameQuality's no-signal check reads.
 */
export function wholeFrameGridPoint(
  frame: { width: number; height: number },
  grid: number,
  sx: number,
  sy: number,
): FramePoint {
  return {
    x: ((sx + 0.5) * frame.width) / grid,
    y: ((sy + 0.5) * frame.height) / grid,
  };
}

export function digitCellPoint(
  strip: Region,
  count: number,
  index: number,
  gx: number,
  gy: number,
): FramePoint {
  const cellW = strip.w / count;
  const x0 = strip.x + index * cellW;
  return {
    x: x0 + ((gx + 0.5) * cellW) / DIGIT_GRID,
    y: strip.y + ((gy + 0.5) * strip.h) / DIGIT_GRID,
  };
}

export function shiftRegion(region: Region, dx: number, dy: number): Region {
  return { ...region, x: region.x + dx, y: region.y + dy };
}

export function mapNesRect(nesRef: Region, calibratedRef: Region, nesRect: Region): Region {
  const scaleX = calibratedRef.w / nesRef.w;
  const scaleY = calibratedRef.h / nesRef.h;
  return {
    x: calibratedRef.x + (nesRect.x - nesRef.x) * scaleX,
    y: calibratedRef.y + (nesRect.y - nesRef.y) * scaleY,
    w: nesRect.w * scaleX,
    h: nesRect.h * scaleY,
  };
}
