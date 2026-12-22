/** Draws made-up video frames for the capture tests. */

import type { CaptureCalibration, FrameLike, Region } from './ocr.js';

export const TEST_CAL: CaptureCalibration = {
  board: { x: 32, y: 16, w: 160, h: 320 },
  next: { x: 224, y: 96, w: 64, h: 32 },
  threshold: 60,
};

/** A flat frame at the given luma (default: dark, below any threshold). */
export function blankFrame(width = 320, height = 360, luma = 12): FrameLike {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = luma;
    data[i + 3] = 255;
  }
  return { width, height, data };
}

export function fillRect(
  frame: FrameLike,
  x: number,
  y: number,
  w: number,
  h: number,
  luma: number,
) {
  for (let py = y; py < y + h; py++) {
    for (let px = x; px < x + w; px++) {
      if (px < 0 || py < 0 || px >= frame.width || py >= frame.height) continue;
      const i = (py * frame.width + px) * 4;
      frame.data[i] = frame.data[i + 1] = frame.data[i + 2] = luma;
    }
  }
}

export function renderCell(
  frame: FrameLike,
  region: Region,
  cols: number,
  rows: number,
  col: number,
  row: number,
) {
  const w = region.w / cols;
  const h = region.h / rows;
  fillRect(
    frame,
    Math.round(region.x + col * w) + 1,
    Math.round(region.y + row * h) + 1,
    Math.round(w) - 2,
    Math.round(h) - 2,
    180,
  );
}

export function fillRectRgb(
  frame: FrameLike,
  x: number,
  y: number,
  w: number,
  h: number,
  rgb: readonly [number, number, number],
) {
  for (let py = y; py < y + h; py++) {
    for (let px = x; px < x + w; px++) {
      if (px < 0 || py < 0 || px >= frame.width || py >= frame.height) continue;
      const i = (py * frame.width + px) * 4;
      frame.data[i] = rgb[0];
      frame.data[i + 1] = rgb[1];
      frame.data[i + 2] = rgb[2];
    }
  }
}

export function renderCellRgb(
  frame: FrameLike,
  region: Region,
  cols: number,
  rows: number,
  col: number,
  row: number,
  rgb: readonly [number, number, number],
  shine: readonly [number, number, number] = [152, 152, 152],
) {
  const w = region.w / cols;
  const h = region.h / rows;
  const x = Math.round(region.x + col * w);
  const y = Math.round(region.y + row * h);
  fillRectRgb(frame, x + 1, y + 1, Math.round(w) - 2, Math.round(h) - 2, rgb);
  fillRectRgb(frame, x + 1, y + 1, 2, 2, shine);
}

export function boardFrame(
  board: ArrayLike<number>,
  cal: CaptureCalibration = TEST_CAL,
): FrameLike {
  const frame = blankFrame();
  // A real screen is never all dark. That's how we tell an empty board from no signal.
  fillRect(frame, cal.board.x - 6, cal.board.y - 6, cal.board.w + 12, 4, 200);
  fillRect(frame, cal.board.x - 6, cal.board.y + cal.board.h + 2, cal.board.w + 12, 4, 200);
  for (let i = 0; i < 200; i++) {
    if (board[i]) renderCell(frame, cal.board, 10, 20, i % 10, Math.floor(i / 10));
  }
  return frame;
}
