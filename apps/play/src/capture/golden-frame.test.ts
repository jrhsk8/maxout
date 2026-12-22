/**
 * Real-hardware acceptance: pins digit OCR and next-piece classification against the golden
 * capture-card frame, which must read back what the screen actually showed.
 */

import { describe, expect, it } from 'vitest';

import { readDigits } from './digits.js';
import { GOLDEN, GOLDEN_THRESHOLD, goldenFrame } from './golden-frame.fixture.js';
import { classifyNextPieceAt } from './ocr.js';

describe('golden capture frame (HD60 Pro, upscaled console output)', () => {
  it('reads the TOP score digits: 543018', () => {
    const crop = GOLDEN.top;
    expect(readDigits(goldenFrame(crop), crop.region, 6, GOLDEN_THRESHOLD)).toBe(543018);
  });

  it('reads the SCORE digits: 003235', () => {
    const crop = GOLDEN.score;
    expect(readDigits(goldenFrame(crop), crop.region, 6, GOLDEN_THRESHOLD)).toBe(3235);
  });

  it('reads the LINES digits: 028', () => {
    const crop = GOLDEN.lines;
    expect(readDigits(goldenFrame(crop), crop.region, 3, GOLDEN_THRESHOLD)).toBe(28);
  });

  it('classifies the next piece: O', () => {
    const crop = GOLDEN.next;
    expect(classifyNextPieceAt(goldenFrame(crop), crop.region, GOLDEN_THRESHOLD)).toBe('O');
  });
});
