/**
 * Checks the URL codec: every page lives at a real path, the path vocabulary is the player
 * vocabulary, bare section paths canonicalize to their first tab, and anything outside the tree
 * decodes to the not-found route at its own address.
 */
import { describe, expect, it } from 'vitest';

import { pathToRoute, placeRoute, type Route, routeToPath } from './route.js';

describe('pathToRoute', () => {
  it('maps every section and page path onto its view', () => {
    expect(pathToRoute('/')).toEqual(placeRoute('home'));
    expect(pathToRoute('/solo')).toEqual(placeRoute('solo'));
    expect(pathToRoute('/puzzles/play')).toEqual(placeRoute('puzzles', 'play'));
    expect(pathToRoute('/puzzles/drill')).toEqual(placeRoute('puzzles', 'drill'));
    expect(pathToRoute('/puzzles/review')).toEqual(placeRoute('puzzles', 'review'));
    expect(pathToRoute('/console')).toEqual(placeRoute('console'));
    expect(pathToRoute('/leaderboard')).toEqual(placeRoute('leaderboard'));
    expect(pathToRoute('/profile')).toEqual(placeRoute('profile'));
    expect(pathToRoute('/controls')).toEqual(placeRoute('controls'));
    expect(pathToRoute('/about')).toEqual(placeRoute('about'));
    expect(pathToRoute('/help')).toEqual(placeRoute('help'));
    expect(pathToRoute('/pro')).toEqual(placeRoute('pro'));
    expect(pathToRoute('/pro', '?checkout=success')).toEqual(placeRoute('pro'));
    expect(routeToPath(placeRoute('pro'))).toBe('/pro');
  });

  it('maps /signup and /signin onto the signup view, with the door as authMode', () => {
    expect(pathToRoute('/signup')).toEqual(
      placeRoute('signup', 'play', 'puzzle', null, 'solo', 'signup'),
    );
    expect(pathToRoute('/signin')).toEqual(
      placeRoute('signup', 'play', 'puzzle', null, 'solo', 'signin'),
    );
  });

  it('speaks the player vocabulary: /ranked is the duels section, never /duels', () => {
    expect(pathToRoute('/ranked')).toEqual(placeRoute('duels'));
    expect(pathToRoute('/duels')).toEqual({ kind: 'notFound', path: '/duels' });
  });

  it('maps the history tabs, plural puzzles path onto the puzzle mode', () => {
    expect(pathToRoute('/history/puzzles')).toEqual(placeRoute('history', 'play', 'puzzle'));
    expect(pathToRoute('/history/solo')).toEqual(placeRoute('history', 'play', 'solo'));
    expect(pathToRoute('/history/ranked')).toEqual(placeRoute('history', 'play', 'ranked'));
    expect(pathToRoute('/history/puzzle')).toEqual({ kind: 'notFound', path: '/history/puzzle' });
  });

  it('maps the leaderboard boards, plural puzzles path onto the puzzle board', () => {
    expect(pathToRoute('/leaderboard/solo')).toEqual(
      placeRoute('leaderboard', 'play', 'puzzle', null, 'solo'),
    );
    expect(pathToRoute('/leaderboard/ranked')).toEqual(
      placeRoute('leaderboard', 'play', 'puzzle', null, 'ranked'),
    );
    expect(pathToRoute('/leaderboard/puzzles')).toEqual(
      placeRoute('leaderboard', 'play', 'puzzle', null, 'puzzle'),
    );
    expect(pathToRoute('/leaderboard/puzzle')).toEqual({
      kind: 'notFound',
      path: '/leaderboard/puzzle',
    });
  });

  it('maps a player public history address onto its tab, plural puzzles (2026-07-29)', () => {
    expect(pathToRoute('/player/stack-cannon/solo')).toEqual({
      kind: 'playerHistory',
      username: 'stack-cannon',
      mode: 'solo',
    });
    expect(pathToRoute('/player/stack-cannon/ranked')).toEqual({
      kind: 'playerHistory',
      username: 'stack-cannon',
      mode: 'ranked',
    });
    expect(pathToRoute('/player/stack-cannon/puzzles')).toEqual({
      kind: 'playerHistory',
      username: 'stack-cannon',
      mode: 'puzzle',
    });
    // The singular segment is not an address, matching /history/puzzle.
    expect(pathToRoute('/player/stack-cannon/puzzle')).toEqual({
      kind: 'notFound',
      path: '/player/stack-cannon/puzzle',
    });
    expect(routeToPath({ kind: 'playerHistory', username: 'stack-cannon', mode: 'puzzle' })).toBe(
      '/player/stack-cannon/puzzles',
    );
    expect(routeToPath({ kind: 'playerHistory', username: 'stack-cannon', mode: 'ranked' })).toBe(
      '/player/stack-cannon/ranked',
    );
  });

  it('carries the console hand-off mode as a query', () => {
    expect(pathToRoute('/console', '?mode=solo')).toEqual(
      placeRoute('console', 'play', 'puzzle', 'solo'),
    );
    expect(pathToRoute('/console', '?mode=duels')).toEqual(
      placeRoute('console', 'play', 'puzzle', 'duels'),
    );
    expect(pathToRoute('/console')).toEqual(placeRoute('console'));
    expect(pathToRoute('/console', '?mode=nonsense')).toEqual(placeRoute('console'));
  });

  it('opens bare section paths on their first tab', () => {
    expect(pathToRoute('/puzzles')).toEqual(placeRoute('puzzles', 'play'));
    expect(pathToRoute('/history')).toEqual(placeRoute('history', 'play', 'puzzle'));
    expect(pathToRoute('/leaderboard')).toEqual(placeRoute('leaderboard'));
  });

  it('tolerates a trailing slash', () => {
    expect(pathToRoute('/solo/')).toEqual(placeRoute('solo'));
    expect(pathToRoute('/puzzles/drill/')).toEqual(placeRoute('puzzles', 'drill'));
  });

  it('decodes anything outside the tree to not-found at that address', () => {
    for (const path of [
      '/nonsense',
      '/puzzles/nonsense',
      '/solo/extra',
      '/home',
      '/puzzles/play/deep',
      // Screenshot submission is deprecated: the retired tab falls through to not-found rather than
      // resolving.
      '/puzzles/submit',
    ]) {
      expect(pathToRoute(path)).toEqual({ kind: 'notFound', path });
    }
  });
});

describe('share paths', () => {
  it('decodes /puzzle/N with the same number rules as the old ?puzzle param', () => {
    expect(pathToRoute('/puzzle/309')).toEqual({ kind: 'puzzle', number: 309 });
    for (const bad of ['/puzzle/abc', '/puzzle/0', '/puzzle/-3', '/puzzle/12x', '/puzzle/']) {
      expect(pathToRoute(bad).kind).toBe('notFound');
    }
  });

  it('decodes /match/ID with the shared token rules', () => {
    expect(pathToRoute('/match/abcd-1234')).toEqual({ kind: 'match', id: 'abcd-1234' });
    expect(pathToRoute('/match/!!').kind).toBe('notFound');
    expect(pathToRoute('/match/ab').kind).toBe('notFound');
  });

  it('decodes /set/ID with the shared token rules', () => {
    expect(pathToRoute('/set/abcd-1234')).toEqual({ kind: 'set', id: 'abcd-1234' });
    expect(pathToRoute('/set/!!').kind).toBe('notFound');
    expect(pathToRoute('/set/ab').kind).toBe('notFound');
  });

  it('decodes /game/ID with the shared token rules', () => {
    expect(pathToRoute('/game/8f14e45f-ceea-467f-ab00-1c0f1c0f1c0f')).toEqual({
      kind: 'game',
      id: '8f14e45f-ceea-467f-ab00-1c0f1c0f1c0f',
    });
    expect(pathToRoute('/game/abcd', '?piece=37')).toEqual({ kind: 'game', id: 'abcd', piece: 37 });
    expect(pathToRoute('/game/abcd', '?piece=-1')).toEqual({ kind: 'game', id: 'abcd' });
    expect(pathToRoute('/game/!!').kind).toBe('notFound');
    expect(pathToRoute('/game/ab').kind).toBe('notFound');
  });

  it('decodes /challenge/TOKEN with the level riding as a query, clamped like before', () => {
    expect(pathToRoute('/challenge/tok-en99', '?level=9')).toEqual({
      kind: 'challenge',
      token: 'tok-en99',
      level: 9,
      pal: false,
      cap: null,
      format: 'bo1',
    });
    expect(pathToRoute('/challenge/tok-en99')).toEqual({
      kind: 'challenge',
      token: 'tok-en99',
      level: 18,
      pal: false,
      cap: null,
      format: 'bo1',
    });
    expect(pathToRoute('/challenge/tok-en99', '?level=99')).toEqual({
      kind: 'challenge',
      token: 'tok-en99',
      level: 18,
      pal: false,
      cap: null,
      format: 'bo1',
    });
  });

  it('decodes a PAL challenge link: pal=1 is PAL, anything else reads NTSC', () => {
    expect(pathToRoute('/challenge/tok-en99', '?level=19&pal=1')).toEqual({
      kind: 'challenge',
      token: 'tok-en99',
      level: 19,
      pal: true,
      cap: null,
      format: 'bo1',
    });
    expect(pathToRoute('/challenge/tok-en99', '?level=19&pal=yes')).toEqual({
      kind: 'challenge',
      token: 'tok-en99',
      level: 19,
      pal: false,
      cap: null,
      format: 'bo1',
    });
  });

  it('decodes a capped friendly link: only the two DKS caps exist, anything else is uncapped', () => {
    expect(pathToRoute('/challenge/tok-en99', '?level=18&cap=39')).toEqual({
      kind: 'challenge',
      token: 'tok-en99',
      level: 18,
      pal: false,
      cap: 39,
      format: 'bo1',
    });
    expect(pathToRoute('/challenge/tok-en99', '?level=19&pal=1&cap=29')).toEqual({
      kind: 'challenge',
      token: 'tok-en99',
      level: 19,
      pal: true,
      cap: 29,
      format: 'bo1',
    });
    expect(pathToRoute('/challenge/tok-en99', '?cap=31')).toEqual({
      kind: 'challenge',
      token: 'tok-en99',
      level: 18,
      pal: false,
      cap: null,
      format: 'bo1',
    });
  });

  it('decodes a best-of friendly link: fmt names the format, anything else reads single game', () => {
    for (const fmt of ['bo3', 'bo5', 'bo7'] as const) {
      expect(pathToRoute('/challenge/tok-en99', `?level=18&fmt=${fmt}`)).toEqual({
        kind: 'challenge',
        token: 'tok-en99',
        level: 18,
        pal: false,
        cap: null,
        format: fmt,
      });
    }
    expect(pathToRoute('/challenge/tok-en99', '?fmt=bo9').kind === 'challenge').toBe(true);
    expect(pathToRoute('/challenge/tok-en99', '?fmt=bo9')).toMatchObject({ format: 'bo1' });
  });

  it('decodes /bot/KEY, rejecting a key outside the bot_personas pattern', () => {
    expect(pathToRoute('/bot/mekk')).toEqual({ kind: 'bot', key: 'mekk' });
    expect(pathToRoute('/bot/dig-master-9')).toEqual({ kind: 'bot', key: 'dig-master-9' });
    for (const bad of ['/bot/A', '/bot/UPPER', '/bot/way-too-long-a-key-for-the-column', '/bot/']) {
      expect(pathToRoute(bad).kind).toBe('notFound');
    }
  });

  it('decodes /bot/KEY/ranked, rejecting bad keys and stray third segments', () => {
    expect(pathToRoute('/bot/mekk/ranked')).toEqual({ kind: 'botRanked', key: 'mekk' });
    for (const bad of ['/bot/UPPER/ranked', '/bot/mekk/history', '/bot/mekk/ranked/extra']) {
      expect(pathToRoute(bad).kind).toBe('notFound');
    }
  });

  it('decodes /player/USERNAME', () => {
    expect(pathToRoute('/player/stack-cannon')).toEqual({
      kind: 'player',
      username: 'stack-cannon',
    });
    expect(pathToRoute('/player/').kind).toBe('notFound');
  });

  it('decodes the dev harness paths', () => {
    expect(pathToRoute('/dev/game')).toEqual({ kind: 'devGame' });
    expect(pathToRoute('/dev/nonsense').kind).toBe('notFound');
  });

  it('encodes every share form back to its address', () => {
    expect(routeToPath({ kind: 'puzzle', number: 42 })).toBe('/puzzle/42');
    expect(routeToPath({ kind: 'match', id: 'abcd' })).toBe('/match/abcd');
    expect(routeToPath({ kind: 'set', id: 'abcd' })).toBe('/set/abcd');
    expect(routeToPath({ kind: 'game', id: 'abcd' })).toBe('/game/abcd');
    expect(routeToPath({ kind: 'game', id: 'abcd', piece: 37 })).toBe('/game/abcd?piece=37');
    expect(
      routeToPath({
        kind: 'challenge',
        token: 'tok1',
        level: 15,
        pal: false,
        cap: null,
        format: 'bo1',
      }),
    ).toBe('/challenge/tok1?level=15');
    expect(
      routeToPath({
        kind: 'challenge',
        token: 'tok1',
        level: 19,
        pal: true,
        cap: null,
        format: 'bo1',
      }),
    ).toBe('/challenge/tok1?level=19&pal=1');
    expect(
      routeToPath({
        kind: 'challenge',
        token: 'tok1',
        level: 18,
        pal: false,
        cap: 39,
        format: 'bo1',
      }),
    ).toBe('/challenge/tok1?level=18&cap=39');
    expect(
      routeToPath({
        kind: 'challenge',
        token: 'tok1',
        level: 19,
        pal: true,
        cap: 29,
        format: 'bo1',
      }),
    ).toBe('/challenge/tok1?level=19&pal=1&cap=29');
    expect(
      routeToPath({
        kind: 'challenge',
        token: 'tok1',
        level: 18,
        pal: false,
        cap: null,
        format: 'bo7',
      }),
    ).toBe('/challenge/tok1?level=18&fmt=bo7');
    expect(routeToPath({ kind: 'player', username: 'somebody' })).toBe('/player/somebody');
    expect(routeToPath({ kind: 'bot', key: 'mekk' })).toBe('/bot/mekk');
    expect(routeToPath({ kind: 'botRanked', key: 'mekk' })).toBe('/bot/mekk/ranked');
    expect(routeToPath({ kind: 'devGame' })).toBe('/dev/game');
  });
});

describe('routeToPath', () => {
  it('encodes every place to its canonical path', () => {
    expect(routeToPath(placeRoute('home'))).toBe('/');
    expect(routeToPath(placeRoute('duels'))).toBe('/ranked');
    expect(routeToPath(placeRoute('puzzles', 'drill'))).toBe('/puzzles/drill');
    expect(routeToPath(placeRoute('history', 'play', 'puzzle'))).toBe('/history/puzzles');
    expect(routeToPath(placeRoute('history', 'play', 'ranked'))).toBe('/history/ranked');
    expect(routeToPath(placeRoute('leaderboard', 'play', 'puzzle', null, 'ranked'))).toBe(
      '/leaderboard/ranked',
    );
    expect(routeToPath(placeRoute('leaderboard', 'play', 'puzzle', null, 'puzzle'))).toBe(
      '/leaderboard/puzzles',
    );
    expect(routeToPath(placeRoute('console'))).toBe('/console');
    expect(routeToPath(placeRoute('console', 'play', 'puzzle', 'solo'))).toBe('/console?mode=solo');
    expect(routeToPath(placeRoute('signup'))).toBe('/signup');
    expect(routeToPath(placeRoute('signup', 'play', 'puzzle', null, 'solo', 'signin'))).toBe(
      '/signin',
    );
  });

  it('keeps a not-found route at its own address', () => {
    const lost: Route = { kind: 'notFound', path: '/somewhere/lost' };
    expect(routeToPath(lost)).toBe('/somewhere/lost');
  });

  it('round-trips every canonical path through decode and encode', () => {
    for (const path of [
      '/',
      '/solo',
      '/ranked',
      '/puzzles/play',
      '/puzzles/drill',
      '/puzzles/review',
      '/history/puzzles',
      '/history/solo',
      '/history/ranked',
      '/leaderboard/solo',
      '/leaderboard/ranked',
      '/leaderboard/puzzles',
      '/console',
      '/profile',
      '/controls',
      '/about',
      '/help',
      '/signup',
      '/signin',
    ]) {
      expect(routeToPath(pathToRoute(path))).toBe(path);
    }
  });

  it('canonicalizes bare section paths, so the hook can replace-normalize', () => {
    expect(routeToPath(pathToRoute('/puzzles'))).toBe('/puzzles/play');
    expect(routeToPath(pathToRoute('/history'))).toBe('/history/puzzles');
    expect(routeToPath(pathToRoute('/leaderboard'))).toBe('/leaderboard/solo');
    expect(routeToPath(pathToRoute('/solo/'))).toBe('/solo');
  });
});
