/** Checks the shared offensive-username filter. */

import { describe, expect, it } from 'vitest';

import { isBannedUsername, normalizeUsername } from './username-filter.js';

describe('normalizeUsername', () => {
  it('lowercases, strips separators, and collapses leet digits', () => {
    expect(normalizeUsername('ShIt')).toBe('shit');
    expect(normalizeUsername('s-h-i-t')).toBe('shit');
    expect(normalizeUsername('s_h_i_t')).toBe('shit');
    expect(normalizeUsername('sh1t')).toBe('shit');
    expect(normalizeUsername('a55hole')).toBe('asshole');
    // Digits without a clean letter shape pass through unchanged.
    expect(normalizeUsername('level29')).toBe('level29');
  });
});

describe('isBannedUsername', () => {
  it('blocks a listed term through every evasion the spec names', () => {
    for (const evasion of ['shit', 'Sh1t', 's-h-i-t', 's_h_i_t', 'ShIt', 'xXshitXx']) {
      expect(isBannedUsername(evasion)).toBe(true);
    }
  });

  it('blocks compound obscenities whose bare stems are intentionally not listed', () => {
    expect(isBannedUsername('asshole')).toBe(true);
    expect(isBannedUsername('a55hole')).toBe(true);
    expect(isBannedUsername('dickhead')).toBe(true);
  });

  it('passes innocent usernames that merely contain an awkward substring', () => {
    // `ass`/`cock`/`dick` are omitted from the list precisely so these pass.
    for (const clean of [
      'classic',
      'passenger',
      'peacock',
      'cocktail',
      'shiitake',
      'grasshopper',
    ]) {
      expect(isBannedUsername(clean)).toBe(false);
    }
  });
});
