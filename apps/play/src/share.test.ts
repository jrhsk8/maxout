/** Checks building a /puzzle/N share link. */
import { describe, expect, it } from 'vitest';

import { puzzleShareUrl } from './share.js';

describe('puzzleShareUrl', () => {
  it('builds a clean path link at the given origin', () => {
    expect(puzzleShareUrl(123, 'https://maxout.art')).toBe('https://maxout.art/puzzle/123');
  });

  it('works for any origin', () => {
    expect(puzzleShareUrl(42, 'http://localhost:4180')).toBe('http://localhost:4180/puzzle/42');
  });
});
