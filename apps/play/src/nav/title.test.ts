/**
 * Checks the tab-title codec: every kind of address names its own browser tab, the home page and
 * the dev harnesses keep the wordmark line, and the names are the same words the bar and pages
 * render, so a shared link's tab says what it opens.
 */

import { describe, expect, it } from 'vitest';

import { pathToRoute } from './route.js';
import { routeTitle } from './title.js';

/** Decode a path exactly as the shell would, then title it. */
const titleOf = (path: string, search = '') => routeTitle(pathToRoute(path, search));

describe('the tab-title codec', () => {
  it('titles home and the dev harnesses with the wordmark line', () => {
    expect(titleOf('/')).toBe('Maxout: NES Stacking Trainer');
    expect(titleOf('/dev/game')).toBe('Maxout: NES Stacking Trainer');
  });

  it('titles each section with its player-facing name, the view leading', () => {
    expect(titleOf('/solo')).toBe('Solo · Maxout');
    expect(titleOf('/ranked')).toBe('Duels · Maxout');
    expect(titleOf('/puzzles')).toBe('Puzzles · Maxout');
    expect(titleOf('/puzzles/review')).toBe('Puzzles · Maxout');
    expect(titleOf('/history/solo')).toBe('History · Maxout');
    expect(titleOf('/leaderboard/puzzles')).toBe('Leaderboard · Maxout');
  });

  it('titles the utility pages with the words their doors use', () => {
    expect(titleOf('/controls')).toBe('Settings · Maxout');
    expect(titleOf('/profile')).toBe('Profile · Maxout');
    expect(titleOf('/about')).toBe('About · Maxout');
    expect(titleOf('/help')).toBe('Help · Maxout');
    expect(titleOf('/console')).toBe('Console · Maxout');
    expect(titleOf('/pro')).toBe('MAXOUT Pro · Maxout');
    expect(titleOf('/privacy')).toBe('Privacy · Maxout');
    expect(titleOf('/terms')).toBe('Terms · Maxout');
    expect(titleOf('/signup')).toBe('Sign up · Maxout');
    expect(titleOf('/signin')).toBe('Sign in · Maxout');
  });

  it('titles share addresses with the thing they open', () => {
    expect(titleOf('/puzzle/123')).toBe('Puzzle #123 · Maxout');
    expect(titleOf('/match/abc-123')).toBe('Match · Maxout');
    expect(titleOf('/set/abc-123')).toBe('Set · Maxout');
    expect(titleOf('/challenge/tok-1', '?level=18')).toBe('Challenge · Maxout');
    expect(titleOf('/player/stack-cannon')).toBe('stack-cannon · Maxout');
    expect(titleOf('/bot/overclock')).toBe('overclock · Maxout');
    expect(titleOf('/bot/overclock/ranked')).toBe('overclock · Maxout');
  });

  it('titles a dead address as not found', () => {
    expect(titleOf('/nothing/here')).toBe('Not found · Maxout');
  });
});
