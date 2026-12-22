/** Checks the list of glitch colors. */

import { expect, it } from 'vitest';

import { GLITCH_LEVEL_MAX, GLITCH_LEVEL_MIN } from '@trainer/data';

import { GLITCH_SETS } from './glitch-sets.js';

it('has all 48, in order, with levels the database allows', () => {
  const levels = GLITCH_SETS.map((set) => set.level);
  expect(levels).toHaveLength(48);
  expect(levels).toEqual([...new Set(levels)].sort((a, b) => a - b));
  expect(levels[0]).toBe(GLITCH_LEVEL_MIN);
  expect(levels[47]).toBe(GLITCH_LEVEL_MAX);
});
