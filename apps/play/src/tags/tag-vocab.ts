/** Each puzzle type's name, color and explanation. */

import type { PuzzleTag } from '@trainer/core';

import { PUZZLE_TAG_TEXT } from '../copy/tags.js';

/** A tag's color family (maps to a CSS class `tag-<kind>`). */
export type TagKind = 'clear' | 'maneuver' | 'stack' | 'avoid' | 'waste';

export interface TagDisplay {
  label: string;
  kind: TagKind;
  blurb: string;
}

export const TAG_VOCAB: Record<PuzzleTag, TagDisplay> = {
  burn: { ...PUZZLE_TAG_TEXT.burn, kind: 'clear' },
  tetris: { ...PUZZLE_TAG_TEXT.tetris, kind: 'clear' },
  'tetris-ready': { ...PUZZLE_TAG_TEXT['tetris-ready'], kind: 'clear' },
  dig: { ...PUZZLE_TAG_TEXT.dig, kind: 'clear' },
  tuck: { ...PUZZLE_TAG_TEXT.tuck, kind: 'maneuver' },
  spin: { ...PUZZLE_TAG_TEXT.spin, kind: 'maneuver' },
  spintuck: { ...PUZZLE_TAG_TEXT.spintuck, kind: 'maneuver' },
  't-spin': { ...PUZZLE_TAG_TEXT['t-spin'], kind: 'maneuver' },
  's-spin': { ...PUZZLE_TAG_TEXT['s-spin'], kind: 'maneuver' },
  'z-spin': { ...PUZZLE_TAG_TEXT['z-spin'], kind: 'maneuver' },
  'l-spin': { ...PUZZLE_TAG_TEXT['l-spin'], kind: 'maneuver' },
  'j-spin': { ...PUZZLE_TAG_TEXT['j-spin'], kind: 'maneuver' },
  'clean-stacking': { ...PUZZLE_TAG_TEXT['clean-stacking'], kind: 'stack' },
  'well-maintenance': { ...PUZZLE_TAG_TEXT['well-maintenance'], kind: 'stack' },
  'no-accommodation': { ...PUZZLE_TAG_TEXT['no-accommodation'], kind: 'waste' },
  'avoid-i-dependency': { ...PUZZLE_TAG_TEXT['avoid-i-dependency'], kind: 'avoid' },
  'avoid-s-dependency': { ...PUZZLE_TAG_TEXT['avoid-s-dependency'], kind: 'avoid' },
  'avoid-z-dependency': { ...PUZZLE_TAG_TEXT['avoid-z-dependency'], kind: 'avoid' },
  'avoid-j-dependency': { ...PUZZLE_TAG_TEXT['avoid-j-dependency'], kind: 'avoid' },
  'avoid-l-dependency': { ...PUZZLE_TAG_TEXT['avoid-l-dependency'], kind: 'avoid' },
};

export function tagDisplay(tag: PuzzleTag): TagDisplay {
  return TAG_VOCAB[tag] ?? { label: String(tag), kind: 'maneuver', blurb: '' };
}
