/** Reads the score, lines and level off the screen. */

import { type CaptureCalibration, type FrameLike, luminanceAt, type Region } from './ocr.js';
import { DIGIT_GRID, digitCellPoint } from './probe-geometry.js';

/** 8 row-bytes per glyph, MSB = leftmost pixel (standard CHR row order). */
export const GLYPHS: Record<string, number[]> = {
  '0': [0x38, 0x4c, 0xc6, 0xc6, 0xc6, 0x64, 0x38, 0x00],
  '1': [0x18, 0x38, 0x18, 0x18, 0x18, 0x18, 0x7e, 0x00],
  '2': [0x7c, 0xc6, 0x0e, 0x3c, 0x78, 0xe0, 0xfe, 0x00],
  '3': [0x7e, 0x0c, 0x18, 0x3c, 0x06, 0xc6, 0x7c, 0x00],
  '4': [0x1c, 0x3c, 0x6c, 0xcc, 0xfe, 0x0c, 0x0c, 0x00],
  '5': [0xfc, 0xc0, 0xfc, 0x06, 0x06, 0xc6, 0x7c, 0x00],
  '6': [0x3c, 0x60, 0xc0, 0xfc, 0xc6, 0xc6, 0x7c, 0x00],
  '7': [0xfe, 0xc6, 0x0c, 0x18, 0x30, 0x30, 0x30, 0x00],
  '8': [0x7c, 0xc6, 0xc6, 0x7c, 0xc6, 0xc6, 0x7c, 0x00],
  '9': [0x7c, 0xc6, 0xc6, 0x7e, 0x06, 0x0c, 0x78, 0x00],
};

/** A glyph's row-bytes as 64 booleans, row-major (MSB = leftmost pixel). */
export function glyphPixels(rows: readonly number[]): boolean[] {
  const out: boolean[] = [];
  for (const row of rows) {
    for (let bit = 7; bit >= 0; bit--) out.push(((row >> bit) & 1) === 1);
  }
  return out;
}

/** Past 999,999 the first digit turns into a letter. */
export const LETTER_GLYPHS: Record<string, number[]> = {
  A: [0x38, 0x6c, 0xc6, 0xc6, 0xfe, 0xc6, 0xc6, 0x00],
  B: [0xfc, 0xc6, 0xc6, 0xfc, 0xc6, 0xc6, 0xfc, 0x00],
  C: [0x3c, 0x66, 0xc0, 0xc0, 0xc0, 0x66, 0x3c, 0x00],
  D: [0xf8, 0xcc, 0xc6, 0xc6, 0xc6, 0xcc, 0xf8, 0x00],
  E: [0xfe, 0xc0, 0xc0, 0xfc, 0xc0, 0xc0, 0xfe, 0x00],
  F: [0xfe, 0xc0, 0xc0, 0xfc, 0xc0, 0xc0, 0xc0, 0x00],
};

const TEMPLATES: ReadonlyArray<{ digit: number; pixels: boolean[] }> = Object.entries(GLYPHS).map(
  ([digit, rows]) => ({ digit: Number(digit), pixels: glyphPixels(rows) }),
);

const LETTER_TEMPLATES: ReadonlyArray<{ digit: number; pixels: boolean[] }> = Object.values(
  LETTER_GLYPHS,
).map((rows, index) => ({ digit: 10 + index, pixels: glyphPixels(rows) }));

/** Minimum pixel agreement (of 64) to accept a match. */
export const MIN_AGREEMENT = 55;

/** A letter has to win by a lot, because 8 and B look alike on a dim picture. */
export const LETTER_OVER_DIGIT_MARGIN = 3;

/** Sample one digit cell of a strip onto an 8x8 on/off grid. */
function sampleCell(
  frame: FrameLike,
  strip: Region,
  count: number,
  index: number,
  threshold: number,
): { pixels: boolean[]; onCount: number } {
  const pixels: boolean[] = [];
  let onCount = 0;
  for (let gy = 0; gy < DIGIT_GRID; gy++) {
    for (let gx = 0; gx < DIGIT_GRID; gx++) {
      const p = digitCellPoint(strip, count, index, gx, gy);
      const luma = luminanceAt(frame, p.x, p.y);
      const on = luma > threshold;
      pixels.push(on);
      if (on) onCount++;
    }
  }
  return { pixels, onCount };
}

function bestMatch(
  pixels: boolean[],
  pool: ReadonlyArray<{ digit: number; pixels: boolean[] }>,
): { digit: number; agree: number } {
  let best = -1;
  let bestScore = -1;
  for (const { digit, pixels: template } of pool) {
    let agree = 0;
    for (let i = 0; i < 64; i++) if (pixels[i] === template[i]) agree++;
    if (agree > bestScore) {
      bestScore = agree;
      best = digit;
    }
  }
  return { digit: best, agree: bestScore };
}

/** Match one sampled cell against the glyph templates; null below confidence. */
function matchDigit(pixels: boolean[], onCount: number, withLetters: boolean): number | null {
  if (onCount < 6) return null;
  const digit = bestMatch(pixels, TEMPLATES);
  if (withLetters) {
    const letter = bestMatch(pixels, LETTER_TEMPLATES);
    if (letter.agree >= MIN_AGREEMENT && letter.agree - digit.agree >= LETTER_OVER_DIGIT_MARGIN) {
      return letter.digit;
    }
  }
  return digit.agree >= MIN_AGREEMENT ? digit.digit : null;
}

/** Null if any digit isn't clear. Half a number is worse than none. */
export function readDigits(
  frame: FrameLike,
  strip: Region,
  count: number,
  threshold: number,
  options: { leadingLetters?: boolean } = {},
): number | null {
  let value = 0;
  let sawDigit = false;
  for (let i = 0; i < count; i++) {
    const { pixels, onCount } = sampleCell(frame, strip, count, i, threshold);
    if (onCount < 6) {
      // Blank cell: acceptable as leading padding only.
      if (sawDigit) return null;
      continue;
    }
    const digit = matchDigit(pixels, onCount, options.leadingLetters === true && i === 0);
    if (digit === null) return null;
    sawDigit = true;
    value = value * 10 + digit;
  }
  return sawDigit ? value : null;
}

export interface DigitCalibration {
  /** The score readout (6 digits on stock layouts). */
  score?: Region;
  /** The lines readout (3 digits). */
  lines?: Region;
  level?: Region;
}

/** One frame's numeric readings; null per field = unreadable this frame. */
export interface DigitReading {
  score: number | null;
  lines: number | null;
  /** The console's own level counter, so play needs no start-level pick. */
  level: number | null;
}

export function readGameDigits(
  frame: FrameLike,
  calibration: CaptureCalibration & DigitCalibration,
): DigitReading {
  return {
    score: calibration.score
      ? readDigits(frame, calibration.score, 6, calibration.threshold, { leadingLetters: true })
      : null,
    lines: calibration.lines
      ? readDigits(frame, calibration.lines, 3, calibration.threshold, { leadingLetters: true })
      : null,
    level: calibration.level
      ? readDigits(frame, calibration.level, 2, calibration.threshold)
      : null,
  };
}
