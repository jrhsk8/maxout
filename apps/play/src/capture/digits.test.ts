/**
 * Checks digit OCR plumbing on synthetic strips rendered from the same NES font bitmaps the matcher
 * uses: sampling geometry, blank handling, and the confidence floor.
 */

import { describe, expect, it } from 'vitest';

import { GLYPHS, LETTER_GLYPHS, readDigits } from './digits.js';
import type { FrameLike, Region } from './ocr.js';

const CELL = 16; // 2 frame px per glyph px
const STRIP: Region = { x: 20, y: 20, w: 0, h: CELL }; // width set per test

function frameWithStrip(
  text: string,
  customRows: Record<string, number[]> = {},
): { frame: FrameLike; strip: Region } {
  const strip = { ...STRIP, w: text.length * CELL };
  const width = strip.x + strip.w + 20;
  const height = strip.y + strip.h + 20;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = 10;
    data[i + 3] = 255;
  }
  const put = (x: number, y: number, luma: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = (y * width + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = luma;
  };
  text.split('').forEach((ch, index) => {
    if (ch === ' ') return;
    const rows = customRows[ch] ?? GLYPHS[ch] ?? LETTER_GLYPHS[ch];
    for (let gy = 0; gy < 8; gy++) {
      for (let gx = 0; gx < 8; gx++) {
        if (((rows[gy] >> (7 - gx)) & 1) === 1) {
          const scale = CELL / 8;
          for (let dy = 0; dy < scale; dy++) {
            for (let dx = 0; dx < scale; dx++) {
              put(
                Math.round(strip.x + index * CELL + gx * scale + dx),
                Math.round(strip.y + gy * scale + dy),
                200,
              );
            }
          }
        }
      }
    }
  });
  return { frame: { width, height, data }, strip };
}

describe('readDigits', () => {
  it('reads every digit value from a rendered 6-cell score strip', () => {
    const { frame, strip } = frameWithStrip('123456');
    expect(readDigits(frame, strip, 6, 60)).toBe(123456);
    const zeros = frameWithStrip('000000');
    expect(readDigits(zeros.frame, zeros.strip, 6, 60)).toBe(0);
    const mixed = frameWithStrip('907850');
    expect(readDigits(mixed.frame, mixed.strip, 6, 60)).toBe(907850);
  });

  it('accepts leading blanks as padding but rejects an interior dropout', () => {
    const padded = frameWithStrip('  1234');
    expect(readDigits(padded.frame, padded.strip, 6, 60)).toBe(1234);
    const dropout = frameWithStrip('12 456');
    expect(readDigits(dropout.frame, dropout.strip, 6, 60)).toBeNull();
  });

  it('reads a fully blank strip as null, never zero', () => {
    const { frame, strip } = frameWithStrip('      ');
    expect(readDigits(frame, strip, 6, 60)).toBeNull();
  });
});

describe('leading letter values', () => {
  it('reads a Gym Classic letter score: the leading letter is worth 10-15', () => {
    const a = frameWithStrip('A01040');
    expect(readDigits(a.frame, a.strip, 6, 60, { leadingLetters: true })).toBe(1_001_040);
    const f = frameWithStrip('F99999');
    expect(readDigits(f.frame, f.strip, 6, 60, { leadingLetters: true })).toBe(1_599_999);
  });

  it('reads Gym lines past 999: the letter hundreds cell', () => {
    const lines = frameWithStrip('A07');
    expect(readDigits(lines.frame, lines.strip, 3, 60, { leadingLetters: true })).toBe(1007);
  });

  it('without the option a letter strip stays unreadable', () => {
    const a = frameWithStrip('A01040');
    expect(readDigits(a.frame, a.strip, 6, 60)).toBeNull();
  });

  it('rejects a letter outside the leading cell', () => {
    const bad = frameWithStrip('1A3456');
    expect(readDigits(bad.frame, bad.strip, 6, 60, { leadingLetters: true })).toBeNull();
  });

  it('does not disturb plain digit reads when enabled', () => {
    const s = frameWithStrip('807850');
    expect(readDigits(s.frame, s.strip, 6, 60, { leadingLetters: true })).toBe(807_850);
    const zeros = frameWithStrip('000000');
    expect(readDigits(zeros.frame, zeros.strip, 6, 60, { leadingLetters: true })).toBe(0);
  });
});

describe('the 8-to-B margin', () => {
  // 8 and B differ by only three pixels (the left edge of rows 0, 3, 6).
  it('a blurred 8 whose left edge tips toward B still reads as 8', () => {
    const rows = GLYPHS['8'].slice();
    rows[0] |= 0x80;
    rows[3] |= 0x80;
    const s = frameWithStrip('X23940', { X: rows });
    expect(readDigits(s.frame, s.strip, 6, 60, { leadingLetters: true })).toBe(823_940);
  });

  it('a clean B still reads as the letter (its full three-pixel margin)', () => {
    const s = frameWithStrip('B23940');
    expect(readDigits(s.frame, s.strip, 6, 60, { leadingLetters: true })).toBe(1_123_940);
  });

  it('a blurred B missing an edge pixel reads as the digit, never a coin flip', () => {
    const rows = LETTER_GLYPHS['B'].slice();
    rows[6] &= ~0x80;
    const s = frameWithStrip('X23940', { X: rows });
    expect(readDigits(s.frame, s.strip, 6, 60, { leadingLetters: true })).toBe(823_940);
  });
});
