/** Real-hardware acceptance for letter score reads. */

import { describe, expect, it } from 'vitest';

import { readDigits } from './digits.js';
import { goldenFrame } from './golden-frame.fixture.js';
import { MAXOUT_STRIPS, MAXOUT_THRESHOLD } from './maxout-strip.fixture.js';

describe('maxout crossing strips (real HD60 Pro pixels)', () => {
  it('reads the Classic letter score exactly', () => {
    for (const crop of MAXOUT_STRIPS) {
      const frame = goldenFrame(crop);
      expect(readDigits(frame, crop.region, 6, MAXOUT_THRESHOLD, { leadingLetters: true })).toBe(
        crop.value,
      );
    }
  });

  it('is exactly the strip the digit-only reader dropped', () => {
    for (const crop of MAXOUT_STRIPS) {
      const frame = goldenFrame(crop);
      expect(readDigits(frame, crop.region, 6, MAXOUT_THRESHOLD)).toBeNull();
    }
  });
});
