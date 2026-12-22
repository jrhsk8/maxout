/**
 * Capture debug recording (console-capture reliability, phase 1): stores a real console session as
 * the exact pixels the OCR pipeline reads, per frame, so a flaky capture becomes a reproducible,
 * replayable artifact and a fixture factory.
 */

import { isPiece, type Piece } from '@trainer/core';

import { packBoard, unpackBoard } from './board-codec.js';
import { type FullCalibration, parseCalibration } from './calibration.js';
import type { DigitReading } from './digits.js';
import { DEFAULT_LEVEL, type FrameLike, type FrameQuality, type Region } from './ocr.js';
import {
  boardEdgeProbePoints,
  cellCenterPoint,
  cellEdgeRescuePoint,
  cellShinePoint,
  DIGIT_GRID,
  digitCellPoint,
  QUALITY_GRID,
  wholeFrameGridPoint,
} from './probe-geometry.js';
import { digitizeFrame, type FrameReading } from './read-frame.js';

/** Digit cells sampled per strip: score is 6 wide, lines 3. */
const SCORE_DIGITS = 6;
const LINES_DIGITS = 3;
const LEVEL_DIGITS = 2;

/** Has to match the spots ocr.ts looks at. */
const NEXT_PROBES: ReadonlyArray<readonly [number, number]> = [
  [0, 4],
  [24, 4],
  [4, 0],
  [12, 0],
  [20, 0],
  [4, 8],
  [12, 8],
  [20, 8],
  [8, 0],
  [16, 0],
  [8, 8],
  [16, 8],
];

export interface RecordedFrame {
  /** Milliseconds since recording start (the video's monotonic mediaTime). */
  t: number;
  /** The colors in the middle and corner of every cell. */
  board: string;
  /** Base64 next-box probe patches, RGB, one 3x3 per NEXT_PROBES entry. */
  next: string;
  /** Base64 just-outside-the-board patches, RGB, for frameQuality's rescue probes. */
  edges: string;
  /** The spots used when the board region is slightly off. */
  rescue: string;
  /** Base64 score-strip glyph grids, RGB (empty when uncalibrated). */
  score: string;
  /** Base64 lines-strip glyph grids, RGB (empty when uncalibrated). */
  lines: string;
  /** Base64 level-strip glyph grids, RGB (empty when uncalibrated). */
  level: string;
  /** Base64 16x16 whole-frame RGB grid for the no-signal check. */
  thumb: string;
  baseline: FrameReading;
}

export interface CaptureRecording {
  v: number;
  frameW: number;
  frameH: number;
  level: number;
  calibration: FullCalibration;
  frames: RecordedFrame[];
}

export interface ReplayedFrame {
  t: number;
  reading: FrameReading;
  baseline: FrameReading;
}

export interface CaptureRecorder {
  /** Store one frame at `t` ms since recording start. */
  observe(frame: FrameLike, t: number): void;
  /** Frames captured so far. */
  frameCount(): number;
  /** The recording so far (live, before encoding). */
  recording(): CaptureRecording;
}

const RECORDING_VERSION = 1;

export function createCaptureRecorder(
  calibration: FullCalibration,
  options: { level?: number } = {},
): CaptureRecorder {
  const level = options.level ?? DEFAULT_LEVEL;
  const frames: RecordedFrame[] = [];
  let frameW = 0;
  let frameH = 0;

  return {
    observe(frame, t) {
      frameW = frame.width;
      frameH = frame.height;
      frames.push({
        t,
        board: toBase64(extractBoard(frame, calibration.board)),
        next: toBase64(extractNext(frame, calibration.next)),
        edges: toBase64(extractEdges(frame, calibration.board)),
        rescue: toBase64(extractRescue(frame, calibration.board)),
        score: calibration.score
          ? toBase64(extractStrip(frame, calibration.score, SCORE_DIGITS))
          : '',
        lines: calibration.lines
          ? toBase64(extractStrip(frame, calibration.lines, LINES_DIGITS))
          : '',
        level: calibration.level
          ? toBase64(extractStrip(frame, calibration.level, LEVEL_DIGITS))
          : '',
        thumb: toBase64(extractThumb(frame)),
        baseline: digitizeFrame(frame, calibration, { level }),
      });
    },
    frameCount: () => frames.length,
    recording: () => ({ v: RECORDING_VERSION, frameW, frameH, level, calibration, frames }),
  };
}

// --- sample extraction: the exact points ocr.ts / digits.ts read ---

function extractPatch(
  frame: FrameLike,
  fx: number,
  fy: number,
  out: Uint8Array,
  off: number,
): number {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const [r, g, b] = pixel(frame, fx + dx, fy + dy);
      out[off++] = r;
      out[off++] = g;
      out[off++] = b;
    }
  }
  return off;
}

function pixel(frame: FrameLike, fx: number, fy: number): [number, number, number] {
  const px = Math.round(fx);
  const py = Math.round(fy);
  if (px < 0 || py < 0 || px >= frame.width || py >= frame.height) return [0, 0, 0];
  const i = (py * frame.width + px) * 4;
  return [frame.data[i], frame.data[i + 1], frame.data[i + 2]];
}

/** Center then shine patch of every board cell (readBoardCells' sample points). */
function extractBoard(frame: FrameLike, board: Region): Uint8Array {
  const out = new Uint8Array(200 * 18 * 3);
  let off = 0;
  for (let row = 0; row < 20; row++) {
    for (let col = 0; col < 10; col++) {
      const center = cellCenterPoint(board, 10, 20, col, row);
      const shine = cellShinePoint(board, 10, 20, col, row);
      off = extractPatch(frame, center.x, center.y, out, off);
      off = extractPatch(frame, shine.x, shine.y, out, off);
    }
  }
  return out;
}

function extractNext(frame: FrameLike, next: Region): Uint8Array {
  const out = new Uint8Array(NEXT_PROBES.length * 9 * 3);
  let off = 0;
  for (const [nx, ny] of NEXT_PROBES) {
    off = extractPatch(
      frame,
      next.x + ((nx + 0.5) / 32) * next.w,
      next.y + ((ny + 0.5) / 16) * next.h,
      out,
      off,
    );
  }
  return out;
}

/** The spots just outside the board that frameQuality checks. */
function edgePoints(board: Region): Array<[number, number]> {
  return boardEdgeProbePoints(board).map((p): [number, number] => [p.x, p.y]);
}

function extractEdges(frame: FrameLike, board: Region): Uint8Array {
  const pts = edgePoints(board);
  const out = new Uint8Array(pts.length * 9 * 3);
  let off = 0;
  for (const [fx, fy] of pts) off = extractPatch(frame, fx, fy, out, off);
  return out;
}

/** The edge-column rescue patches (classifyDarkCell's fallback sample points). */
function extractRescue(frame: FrameLike, board: Region): Uint8Array {
  const out = new Uint8Array(20 * 2 * 9 * 3);
  let off = 0;
  for (let row = 0; row < 20; row++) {
    for (const col of [0, 9]) {
      const p = cellEdgeRescuePoint(board, 10, 20, col, row)!;
      off = extractPatch(frame, p.x, p.y, out, off);
    }
  }
  return out;
}

function extractStrip(frame: FrameLike, strip: Region, count: number): Uint8Array {
  const out = new Uint8Array(count * DIGIT_GRID * DIGIT_GRID * 3);
  let off = 0;
  for (let index = 0; index < count; index++) {
    for (let gy = 0; gy < DIGIT_GRID; gy++) {
      for (let gx = 0; gx < DIGIT_GRID; gx++) {
        const p = digitCellPoint(strip, count, index, gx, gy);
        const [r, g, b] = pixel(frame, p.x, p.y);
        out[off++] = r;
        out[off++] = g;
        out[off++] = b;
      }
    }
  }
  return out;
}

/** Sample the frame at frameQuality's 16x16 grid points into an RGB thumbnail. */
function extractThumb(frame: FrameLike): Uint8Array {
  const out = new Uint8Array(QUALITY_GRID * QUALITY_GRID * 3);
  let off = 0;
  for (let sy = 0; sy < QUALITY_GRID; sy++) {
    for (let sx = 0; sx < QUALITY_GRID; sx++) {
      const p = wholeFrameGridPoint(frame, QUALITY_GRID, sx, sy);
      const [r, g, b] = pixel(frame, p.x, p.y);
      out[off++] = r;
      out[off++] = g;
      out[off++] = b;
    }
  }
  return out;
}

// --- reconstruction: paint the stored pixels back at their exact positions ---

function paintPatch(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  fx: number,
  fy: number,
  src: Uint8Array,
  off: number,
): number {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      off = paintPixel(data, w, h, fx + dx, fy + dy, src, off);
    }
  }
  return off;
}

function paintPixel(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  fx: number,
  fy: number,
  src: Uint8Array,
  off: number,
): number {
  const px = Math.round(fx);
  const py = Math.round(fy);
  if (px >= 0 && py >= 0 && px < w && py < h) {
    const di = (py * w + px) * 4;
    data[di] = src[off];
    data[di + 1] = src[off + 1];
    data[di + 2] = src[off + 2];
    data[di + 3] = 255;
  }
  return off + 3;
}

/** Only has the pixels the reader looks at. Everything else is black. */
function reconstructFrame(rec: CaptureRecording, frame: RecordedFrame): FrameLike {
  const w = rec.frameW;
  const h = rec.frameH;
  const data = new Uint8ClampedArray(w * h * 4);
  const cal = rec.calibration;

  const thumb = fromBase64(frame.thumb);
  let off = 0;
  for (let sy = 0; sy < QUALITY_GRID; sy++) {
    for (let sx = 0; sx < QUALITY_GRID; sx++) {
      const p = wholeFrameGridPoint({ width: w, height: h }, QUALITY_GRID, sx, sy);
      off = paintPixel(data, w, h, p.x, p.y, thumb, off);
    }
  }

  const board = fromBase64(frame.board);
  off = 0;
  for (let row = 0; row < 20; row++) {
    for (let col = 0; col < 10; col++) {
      const center = cellCenterPoint(cal.board, 10, 20, col, row);
      const shine = cellShinePoint(cal.board, 10, 20, col, row);
      off = paintPatch(data, w, h, center.x, center.y, board, off);
      off = paintPatch(data, w, h, shine.x, shine.y, board, off);
    }
  }

  const next = fromBase64(frame.next);
  off = 0;
  for (const [nx, ny] of NEXT_PROBES) {
    off = paintPatch(
      data,
      w,
      h,
      cal.next.x + ((nx + 0.5) / 32) * cal.next.w,
      cal.next.y + ((ny + 0.5) / 16) * cal.next.h,
      next,
      off,
    );
  }

  const edges = fromBase64(frame.edges);
  off = 0;
  for (const [fx, fy] of edgePoints(cal.board)) off = paintPatch(data, w, h, fx, fy, edges, off);

  if (frame.rescue) {
    const rescue = fromBase64(frame.rescue);
    off = 0;
    for (let row = 0; row < 20; row++) {
      for (const col of [0, 9]) {
        const p = cellEdgeRescuePoint(cal.board, 10, 20, col, row)!;
        off = paintPatch(data, w, h, p.x, p.y, rescue, off);
      }
    }
  }

  if (cal.score && frame.score)
    paintStrip(data, w, h, cal.score, SCORE_DIGITS, fromBase64(frame.score));
  if (cal.lines && frame.lines)
    paintStrip(data, w, h, cal.lines, LINES_DIGITS, fromBase64(frame.lines));
  if (cal.level && frame.level)
    paintStrip(data, w, h, cal.level, LEVEL_DIGITS, fromBase64(frame.level));

  return { width: w, height: h, data };
}

function paintStrip(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  strip: Region,
  count: number,
  src: Uint8Array,
): void {
  let off = 0;
  for (let index = 0; index < count; index++) {
    for (let gy = 0; gy < DIGIT_GRID; gy++) {
      for (let gx = 0; gx < DIGIT_GRID; gx++) {
        const p = digitCellPoint(strip, count, index, gx, gy);
        off = paintPixel(data, w, h, p.x, p.y, src, off);
      }
    }
  }
}

export function replayFrame(rec: CaptureRecording, frame: RecordedFrame): ReplayedFrame {
  return {
    t: frame.t,
    reading: digitizeFrame(reconstructFrame(rec, frame), rec.calibration, { level: rec.level }),
    baseline: frame.baseline,
  };
}

export function replayRecording(rec: CaptureRecording): ReplayedFrame[] {
  return rec.frames.map((frame) => replayFrame(rec, frame));
}

// --- storage codec: a self-contained JSON blob the browser downloads ---

interface EncodedReading {
  readable: boolean;
  reason: FrameQuality['reason'];
  /** Packed 200-cell board, or null when unreadable. */
  board: string | null;
  next: string;
  score: number | null;
  lines: number | null;
  level: number | null;
}

interface EncodedFrame {
  t: number;
  board: string;
  next: string;
  edges: string;
  rescue: string;
  score: string;
  lines: string;
  level: string;
  thumb: string;
  baseline: EncodedReading;
}

const REASONS = new Set<FrameQuality['reason']>(['ok', 'no-signal', 'no-contrast']);

export function encodeRecording(rec: CaptureRecording): string {
  const frames: EncodedFrame[] = rec.frames.map((f) => ({
    t: f.t,
    board: f.board,
    next: f.next,
    edges: f.edges,
    rescue: f.rescue,
    score: f.score,
    lines: f.lines,
    level: f.level,
    thumb: f.thumb,
    baseline: encodeReading(f.baseline),
  }));
  return JSON.stringify({
    v: rec.v,
    frameW: rec.frameW,
    frameH: rec.frameH,
    level: rec.level,
    calibration: rec.calibration,
    frames,
  });
}

function encodeReading(r: FrameReading): EncodedReading {
  return {
    readable: r.quality.readable,
    reason: r.quality.reason,
    board: r.board ? packBoard(r.board) : null,
    next: r.next ?? '',
    score: r.digits?.score ?? null,
    lines: r.digits?.lines ?? null,
    level: r.digits?.level ?? null,
  };
}

/** Decode a recording; null when malformed or an unknown version. */
export function decodeRecording(json: string): CaptureRecording | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  const rec = parsed as Partial<CaptureRecording> & { frames?: unknown };
  const calibration = parseCalibration(rec.calibration);
  if (
    rec.v !== RECORDING_VERSION ||
    typeof rec.frameW !== 'number' ||
    typeof rec.frameH !== 'number' ||
    typeof rec.level !== 'number' ||
    !calibration ||
    !Array.isArray(rec.frames)
  ) {
    return null;
  }
  const frames: RecordedFrame[] = [];
  for (const raw of rec.frames) {
    const f = raw as unknown as Partial<EncodedFrame>;
    if (
      typeof f.t !== 'number' ||
      typeof f.board !== 'string' ||
      typeof f.next !== 'string' ||
      typeof f.edges !== 'string' ||
      typeof f.score !== 'string' ||
      typeof f.lines !== 'string' ||
      typeof f.thumb !== 'string' ||
      !f.baseline
    ) {
      return null;
    }
    const baseline = decodeReading(f.baseline);
    if (!baseline) return null;
    frames.push({
      t: f.t,
      board: f.board,
      next: f.next,
      edges: f.edges,
      // Older recordings don't have these.
      rescue: typeof f.rescue === 'string' ? f.rescue : '',
      score: f.score,
      lines: f.lines,
      // Older recordings don't have the level.
      level: typeof f.level === 'string' ? f.level : '',
      thumb: f.thumb,
      baseline,
    });
  }
  return {
    v: RECORDING_VERSION,
    frameW: rec.frameW,
    frameH: rec.frameH,
    level: rec.level,
    calibration,
    frames,
  };
}

function decodeReading(e: EncodedReading): FrameReading | null {
  // Someone may have edited this by hand, so check everything.
  if (typeof e.readable !== 'boolean' || !REASONS.has(e.reason)) return null;
  if (typeof e.next !== 'string' || (e.next !== '' && !isPiece(e.next))) return null;
  if (e.board != null && typeof e.board !== 'string') return null;
  if (e.score != null && typeof e.score !== 'number') return null;
  if (e.lines != null && typeof e.lines !== 'number') return null;
  if (e.level != null && typeof e.level !== 'number') return null;
  let board: Uint8Array | null = null;
  if (e.board != null) {
    try {
      board = unpackBoard(e.board);
    } catch {
      return null;
    }
  }
  const digits: DigitReading | null =
    board === null
      ? null
      : { score: e.score ?? null, lines: e.lines ?? null, level: e.level ?? null };
  return {
    quality: { readable: e.readable, reason: e.reason },
    board,
    next: e.next === '' ? null : (e.next as Piece),
    digits,
  };
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function fromBase64(s: string): Uint8Array {
  const binary = atob(s);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
