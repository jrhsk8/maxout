/** Reads Gym's hz and input displays off the screen. */

import type { FullCalibration } from './calibration.js';
import { glyphPixels, GLYPHS, LETTER_GLYPHS, readDigits } from './digits.js';
import { type FrameLike, luminanceAt, type Region } from './ocr.js';
import { mapNesRect, shiftRegion } from './probe-geometry.js';
import type { ReplayStream } from './replay-stream.js';

/** What Gym's display showed on one frame. */
export interface ExecSample {
  /** Milliseconds since recording start, on the caller's clock. */
  t: number;
  left: boolean;
  right: boolean;
  down: boolean;
  a: boolean;
  b: boolean;
  /** The latched NN.NN readout, or null when either digit pair failed confidence. */
  hz: number | null;
  /** The live TAP sequence counter (0-15), or null when unread. */
  tap: number | null;
  /** 0 to 15, or negative when the minus is showing. Null when it can't be read. */
  dly: number | null;
}

// --- Gym display geometry ---

const NES_BOARD = { x: 96, y: 40, w: 80, h: 160 };
const HZ_INT = { x: 24, y: 96, w: 16, h: 8 };
const HZ_FRAC = { x: 48, y: 96, w: 16, h: 8 };
const TAP_CELL = { x: 64, y: 128, w: 8, h: 8 };
const DLY_SIGN = { x: 56, y: 144, w: 8, h: 8 };
const DLY_CELL = { x: 64, y: 144, w: 8, h: 8 };

const BUTTONS = {
  left: { x: 19, y: 69, w: 8, h: 8 },
  right: { x: 28, y: 69, w: 8, h: 8 },
  down: { x: 24, y: 74, w: 8, h: 8 },
  b: { x: 59, y: 68, w: 8, h: 8 },
  a: { x: 68, y: 68, w: 8, h: 8 },
} as const;

/** An arrow lights up 20 or more of these. Noise lights almost none. */
const SPRITE_LIT_FLOOR = 6;

const NUDGE = 3;

export interface GymRegions {
  hzInt: Region;
  hzFrac: Region;
  tap: Region;
  dlySign: Region;
  dly: Region;
  buttons: Record<keyof typeof BUTTONS, Region>;
}

export function gymRegionsFor(board: Region): GymRegions {
  return {
    hzInt: mapNesRect(NES_BOARD, board, HZ_INT),
    hzFrac: mapNesRect(NES_BOARD, board, HZ_FRAC),
    tap: mapNesRect(NES_BOARD, board, TAP_CELL),
    dlySign: mapNesRect(NES_BOARD, board, DLY_SIGN),
    dly: mapNesRect(NES_BOARD, board, DLY_CELL),
    buttons: {
      left: mapNesRect(NES_BOARD, board, BUTTONS.left),
      right: mapNesRect(NES_BOARD, board, BUTTONS.right),
      down: mapNesRect(NES_BOARD, board, BUTTONS.down),
      b: mapNesRect(NES_BOARD, board, BUTTONS.b),
      a: mapNesRect(NES_BOARD, board, BUTTONS.a),
    },
  };
}

const CELL_TEMPLATES = [...Object.values(GLYPHS), ...Object.values(LETTER_GLYPHS)].map(glyphPixels);

function cellAgreement(
  frame: FrameLike,
  strip: Region,
  count: number,
  index: number,
  threshold: number,
): number {
  const cellW = strip.w / count;
  const x0 = strip.x + index * cellW;
  const pixels: boolean[] = [];
  let on = 0;
  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 8; gx++) {
      const isOn =
        luminanceAt(frame, x0 + ((gx + 0.5) * cellW) / 8, strip.y + ((gy + 0.5) * strip.h) / 8) >
        threshold;
      pixels.push(isOn);
      if (isOn) on++;
    }
  }
  if (on < 6) return 0;
  let best = 0;
  for (const template of CELL_TEMPLATES) {
    let agree = 0;
    for (let i = 0; i < 64; i++) if (pixels[i] === template[i]) agree++;
    if (agree > best) best = agree;
  }
  return best;
}

function litCount(frame: FrameLike, region: Region, threshold: number): number {
  let lit = 0;
  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 8; gx++) {
      const luma = luminanceAt(
        frame,
        region.x + ((gx + 0.5) * region.w) / 8,
        region.y + ((gy + 0.5) * region.h) / 8,
      );
      if (luma > threshold) lit++;
    }
  }
  return lit;
}

/** Finds where the digits are once and then reads from there. */
export interface GymDisplayReader {
  /** Reads one calibrated frame's execution truth at `t` milliseconds. */
  read(frame: FrameLike, t: number): ExecSample;
  /** True once the cell block's alignment nudge is locked. */
  locked(): boolean;
  hzReadRate(): number;
}

/** Only when something changed. */
export function appendExecSample(track: ExecSample[], sample: ExecSample): void {
  const last = track[track.length - 1];
  if (
    last &&
    last.left === sample.left &&
    last.right === sample.right &&
    last.down === sample.down &&
    last.a === sample.a &&
    last.b === sample.b &&
    last.hz === sample.hz &&
    last.tap === sample.tap &&
    last.dly === sample.dly
  ) {
    return;
  }
  track.push(sample);
}

/** Without the hz number, this many presses means the display really is on. */
const BUTTON_EDGES_FLOOR = 50;

/** Only if the recording showed the display. */
export function attachExecTrack(
  stream: ReplayStream,
  samples: ExecSample[],
  reader: GymDisplayReader,
): void {
  const buttonEdges = samples.filter((s) => s.left || s.right || s.down || s.a || s.b).length;
  if (reader.locked() || buttonEdges >= BUTTON_EDGES_FLOOR) {
    stream.exec = samples;
    stream.hzReadRate = reader.hzReadRate();
  }
}

const LOCK_RETRY_EVERY = 15;

export function createGymDisplayReader(calibration: FullCalibration): GymDisplayReader {
  const regions = gymRegionsFor(calibration.board);
  const threshold = calibration.threshold;
  let cellNudge: { dx: number; dy: number } | null = null;
  let reads = 0;
  let hzReads = 0;

  // The hz digits are always drawn, so line up on those.
  function tryLockCells(frame: FrameLike): void {
    const cut = threshold * 0.5;
    let best = { score: 0, dx: 0, dy: 0 };
    for (let dy = -NUDGE; dy <= NUDGE; dy++) {
      for (let dx = -NUDGE; dx <= NUDGE; dx++) {
        let score = 0;
        for (const strip of [regions.hzInt, regions.hzFrac]) {
          const shifted = shiftRegion(strip, dx, dy);
          score +=
            cellAgreement(frame, shifted, 2, 0, cut) + cellAgreement(frame, shifted, 2, 1, cut);
        }
        if (score > best.score) best = { score, dx, dy };
      }
    }
    // This many of 64 pixels matching means we found it.
    if (best.score >= 58 * 4) cellNudge = { dx: best.dx, dy: best.dy };
  }

  // The hz digits change color with your speed, so try darker settings too.
  function readRecolored(
    frame: FrameLike,
    region: Region,
    count: number,
    options: { leadingLetters?: boolean } = {},
  ): number | null {
    for (const cut of [threshold, threshold * 0.7, threshold * 0.5]) {
      const v = readDigits(frame, region, count, cut, options);
      if (v !== null) return v;
    }
    return null;
  }

  return {
    read(frame, t): ExecSample {
      if (!cellNudge && reads % LOCK_RETRY_EVERY === 0) tryLockCells(frame);
      const nudged = (region: Region) =>
        cellNudge ? shiftRegion(region, cellNudge.dx, cellNudge.dy) : region;
      const hzInt = cellNudge ? readRecolored(frame, nudged(regions.hzInt), 2) : null;
      const hzFrac = cellNudge ? readRecolored(frame, nudged(regions.hzFrac), 2) : null;
      reads++;
      if (hzInt !== null && hzFrac !== null) hzReads++;
      let dly = cellNudge
        ? readRecolored(frame, nudged(regions.dly), 1, { leadingLetters: true })
        : null;
      if (dly !== null && litCount(frame, nudged(regions.dlySign), threshold * 0.5) >= 4) {
        dly = -dly;
      }
      return {
        t,
        left: litCount(frame, regions.buttons.left, threshold) >= SPRITE_LIT_FLOOR,
        right: litCount(frame, regions.buttons.right, threshold) >= SPRITE_LIT_FLOOR,
        down: litCount(frame, regions.buttons.down, threshold) >= SPRITE_LIT_FLOOR,
        a: litCount(frame, regions.buttons.a, threshold) >= SPRITE_LIT_FLOOR,
        b: litCount(frame, regions.buttons.b, threshold) >= SPRITE_LIT_FLOOR,
        hz: hzInt !== null && hzFrac !== null ? hzInt + hzFrac / 100 : null,
        tap: cellNudge
          ? readRecolored(frame, nudged(regions.tap), 1, { leadingLetters: true })
          : null,
        dly,
      };
    },
    locked: () => cellNudge !== null,
    hzReadRate: () => (reads ? hzReads / reads : 0),
  };
}
