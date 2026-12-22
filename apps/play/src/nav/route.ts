/** Turns an address into a page, and back. */

import { type DuelFormat, parseDuelFormat } from '@trainer/data';

import { PUZZLE_TAB_DEFS, type PuzzleTab, SECTION_DEFS, type View } from '../auth/index.js';
import type { HistoryMode } from '../history/index.js';
import type { LeaderboardTab } from '../leaderboard/index.js';

export type ConsoleHandoffMode = 'solo' | 'duels';

export type AuthMode = 'signup' | 'signin';

export interface PlaceRoute {
  kind: 'place';
  view: View;
  /** The active Puzzles tab; meaningful only when `view` is `puzzles`. */
  tab: PuzzleTab;
  /** The active History tab; meaningful only when `view` is `history`. */
  historyTab: HistoryMode;
  /** The active Leaderboard board; meaningful only when `view` is `leaderboard`. */
  leaderboardTab: LeaderboardTab;
  /** Only for `console`. */
  consoleMode: ConsoleHandoffMode | null;
  /** /signup and /signin are the same page. */
  authMode: AuthMode;
}

export interface NotFoundRoute {
  kind: 'notFound';
  path: string;
}

export interface PuzzleShareRoute {
  kind: 'puzzle';
  number: number;
}

/** The match while it's going, and its replay after. */
export interface MatchRoute {
  kind: 'match';
  id: string;
}

/** A finished best-of-N set: opens the set's replay theater. */
export interface SetRoute {
  kind: 'set';
  id: string;
}

export interface ChallengeRoute {
  kind: 'challenge';
  token: string;
  level: number;
  pal: boolean;
  /** 39, or 29 on PAL. */
  cap: number | null;
  /** Bo7 is only for friendlies. */
  format: DuelFormat;
}

/** A shared solo game: /game/ID opens that game's replay in Analysis. */
export interface GameRoute {
  kind: 'game';
  id: string;
  /** The piece Analysis opens on (`?piece=37`); absent opens on the first. */
  piece?: number;
}

export interface PlayerRoute {
  kind: 'player';
  username: string;
}

export interface PlayerHistoryRoute {
  kind: 'playerHistory';
  username: string;
  mode: HistoryMode;
}

/** A bot's public profile by persona key. */
export interface BotRoute {
  kind: 'bot';
  key: string;
}

export interface BotRankedRoute {
  kind: 'botRanked';
  key: string;
}

export interface DevGameRoute {
  kind: 'devGame';
}

export type Route =
  | PlaceRoute
  | NotFoundRoute
  | PuzzleShareRoute
  | MatchRoute
  | SetRoute
  | GameRoute
  | ChallengeRoute
  | PlayerRoute
  | PlayerHistoryRoute
  | BotRoute
  | BotRankedRoute
  | DevGameRoute;

export function placeRoute(
  view: View,
  tab: PuzzleTab = 'play',
  historyTab: HistoryMode = 'puzzle',
  consoleMode: ConsoleHandoffMode | null = null,
  leaderboardTab: LeaderboardTab = 'solo',
  authMode: AuthMode = 'signup',
): PlaceRoute {
  return { kind: 'place', view, tab, historyTab, consoleMode, leaderboardTab, authMode };
}

/** The `duels` section is at /ranked. */
const SECTION_PATHS: Record<string, View> = Object.fromEntries(
  SECTION_DEFS.map(({ section }) => [section === 'duels' ? 'ranked' : section, section]),
);

const PAGE_PATHS: Record<string, View> = {
  profile: 'profile',
  controls: 'controls',
  about: 'about',
  help: 'help',
  console: 'console',
  pro: 'pro',
  reset: 'reset',
  privacy: 'privacy',
  terms: 'terms',
};

/** The Console page's `?mode=` query: which mode a toggle handed it. */
function parseConsoleMode(search: string): ConsoleHandoffMode | null {
  const raw = new URLSearchParams(search).get('mode');
  return raw === 'solo' || raw === 'duels' ? raw : null;
}

const PUZZLE_TABS = new Set<string>(PUZZLE_TAB_DEFS.map((d) => d.tab));

const HISTORY_SEGMENTS: Record<string, HistoryMode> = {
  puzzles: 'puzzle',
  solo: 'solo',
  ranked: 'ranked',
};

/**
 * Leaderboard-tab path segments; `puzzles` serves plural like the mode name (History's convention).
 */
const LEADERBOARD_SEGMENTS: Record<string, LeaderboardTab> = {
  solo: 'solo',
  ranked: 'ranked',
  puzzles: 'puzzle',
};

const TOKEN = /^[A-Za-z0-9-]{4,64}$/;

const BOT_KEY = /^[a-z0-9-]{2,24}$/;

function parsePuzzleNumber(raw: string): number | null {
  const n = Number.parseInt(raw, 10);
  return Number.isInteger(n) && n > 0 && String(n) === raw ? n : null;
}

function parsePiece(search: string): { piece?: number } {
  const raw = new URLSearchParams(search).get('piece');
  return raw !== null && /^[1-9]\d{0,4}$/.test(raw) ? { piece: Number(raw) } : {};
}

/** 0 to 19. Anything else is 18. */
function parseLevel(search: string): number {
  const raw = new URLSearchParams(search).get('level');
  if (raw === null) return 18;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 19 ? n : 18;
}

/** The challenge PAL flag: `pal=1` is PAL, anything else is NTSC. */
function parsePal(search: string): boolean {
  return new URLSearchParams(search).get('pal') === '1';
}

/** Only 39 and 29. Anything else is no limit. */
function parseCap(search: string): number | null {
  const raw = new URLSearchParams(search).get('cap');
  return raw === '39' ? 39 : raw === '29' ? 29 : null;
}

/** Anything we don't know is a single game. */
function parseFormat(search: string): DuelFormat {
  return parseDuelFormat(new URLSearchParams(search).get('fmt'));
}

export function pathToRoute(pathname: string, search = ''): Route {
  const trimmed = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (trimmed === '/' || trimmed === '') return placeRoute('home');
  const segments = trimmed.slice(1).split('/');
  const [head, second] = segments;

  if (segments.length === 2 && second !== '') {
    if (head === 'puzzle') {
      const number = parsePuzzleNumber(second);
      return number ? { kind: 'puzzle', number } : { kind: 'notFound', path: pathname };
    }
    if (head === 'match') {
      return TOKEN.test(second)
        ? { kind: 'match', id: second }
        : { kind: 'notFound', path: pathname };
    }
    if (head === 'set') {
      return TOKEN.test(second)
        ? { kind: 'set', id: second }
        : { kind: 'notFound', path: pathname };
    }
    if (head === 'game') {
      return TOKEN.test(second)
        ? { kind: 'game', id: second, ...parsePiece(search) }
        : { kind: 'notFound', path: pathname };
    }
    if (head === 'challenge') {
      return TOKEN.test(second)
        ? {
            kind: 'challenge',
            token: second,
            level: parseLevel(search),
            pal: parsePal(search),
            cap: parseCap(search),
            format: parseFormat(search),
          }
        : { kind: 'notFound', path: pathname };
    }
    if (head === 'player') return { kind: 'player', username: second };
    if (head === 'bot') {
      return BOT_KEY.test(second)
        ? { kind: 'bot', key: second }
        : { kind: 'notFound', path: pathname };
    }
    if (head === 'dev' && second === 'game') return { kind: 'devGame' };
  }

  if (segments.length === 3 && head === 'player') {
    const mode = HISTORY_SEGMENTS[segments[2]];
    return mode
      ? { kind: 'playerHistory', username: second, mode }
      : { kind: 'notFound', path: pathname };
  }

  // /bot/KEY/ranked: a bot's full ranked history, the feed's Show more door.
  if (segments.length === 3 && head === 'bot' && segments[2] === 'ranked') {
    return BOT_KEY.test(second)
      ? { kind: 'botRanked', key: second }
      : { kind: 'notFound', path: pathname };
  }

  const section = SECTION_PATHS[head];
  if (section === 'puzzles') {
    if (segments.length === 1) return placeRoute('puzzles');
    if (segments.length === 2 && PUZZLE_TABS.has(second))
      return placeRoute('puzzles', second as PuzzleTab);
    return { kind: 'notFound', path: pathname };
  }
  if (section === 'history') {
    if (segments.length === 1) return placeRoute('history');
    const mode = HISTORY_SEGMENTS[second];
    if (segments.length === 2 && mode) return placeRoute('history', 'play', mode);
    return { kind: 'notFound', path: pathname };
  }
  if (section === 'leaderboard') {
    if (segments.length === 1) return placeRoute('leaderboard');
    const board = LEADERBOARD_SEGMENTS[second];
    if (segments.length === 2 && board)
      return placeRoute('leaderboard', 'play', 'puzzle', null, board);
    return { kind: 'notFound', path: pathname };
  }
  if (segments.length === 1) {
    if (section) return placeRoute(section);
    const page = PAGE_PATHS[head];
    if (page === 'console')
      return placeRoute('console', 'play', 'puzzle', parseConsoleMode(search));
    if (page) return placeRoute(page);
    if (head === 'signup') return placeRoute('signup', 'play', 'puzzle', null, 'solo', 'signup');
    if (head === 'signin') return placeRoute('signup', 'play', 'puzzle', null, 'solo', 'signin');
  }
  return { kind: 'notFound', path: pathname };
}

/** Encodes a route's standard address; not-found keeps its own address. */
export function routeToPath(route: Route): string {
  if (route.kind === 'notFound') return route.path;
  if (route.kind === 'puzzle') return `/puzzle/${route.number}`;
  if (route.kind === 'match') return `/match/${route.id}`;
  if (route.kind === 'set') return `/set/${route.id}`;
  if (route.kind === 'game') {
    return route.piece === undefined
      ? `/game/${route.id}`
      : `/game/${route.id}?piece=${route.piece}`;
  }
  if (route.kind === 'challenge')
    return `/challenge/${route.token}?level=${route.level}${route.pal ? '&pal=1' : ''}${route.cap !== null ? `&cap=${route.cap}` : ''}${route.format !== 'bo1' ? `&fmt=${route.format}` : ''}`;
  if (route.kind === 'player') return `/player/${route.username}`;
  if (route.kind === 'playerHistory')
    return `/player/${route.username}/${route.mode === 'puzzle' ? 'puzzles' : route.mode}`;
  if (route.kind === 'bot') return `/bot/${route.key}`;
  if (route.kind === 'botRanked') return `/bot/${route.key}/ranked`;
  if (route.kind === 'devGame') return '/dev/game';
  const { view, tab, historyTab, consoleMode, leaderboardTab, authMode } = route;
  if (view === 'home') return '/';
  if (view === 'duels') return '/ranked';
  if (view === 'puzzles') return `/puzzles/${tab}`;
  if (view === 'history') return `/history/${historyTab === 'puzzle' ? 'puzzles' : historyTab}`;
  if (view === 'leaderboard')
    return `/leaderboard/${leaderboardTab === 'puzzle' ? 'puzzles' : leaderboardTab}`;
  if (view === 'console') return consoleMode ? `/console?mode=${consoleMode}` : '/console';
  if (view === 'signup') return authMode === 'signin' ? '/signin' : '/signup';
  return `/${view}`;
}
