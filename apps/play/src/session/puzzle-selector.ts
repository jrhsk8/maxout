/** Decides which puzzle comes next. */

import { dominantTag, type PuzzleTag } from '@trainer/core';
import {
  ANTISTREAK_WINDOW,
  type DataAccess,
  dueMisses,
  type Puzzle,
  RECENT_PUZZLE_WINDOW,
  shouldInjectMiss,
} from '@trainer/data';

export type SelectorDb = Pick<
  DataAccess,
  | 'getPuzzleByNumber'
  | 'pickPuzzleByTags'
  | 'getMatchmadePuzzle'
  | 'getPuzzle'
  | 'getRecentAttemptedPuzzleIds'
  | 'getMissPuzzleIds'
>;

export interface SelectionConfig {
  userId: string;
  /** Review-misses mode: serve unsolved puzzles oldest-first, no band/window. */
  reviewMode: boolean;
  drillTags?: readonly PuzzleTag[];
  /** RNG in `[0, 1)` for the ~1-in-10 miss injection; defaults to `Math.random`. */
  random?: () => number;
}

export interface SelectionState {
  /** A shared puzzle number to open first, consumed once; else null. */
  pendingNumber: number | null;
  /** The anti-repeat window: served ids newest-first, capped; hydrated lazily. */
  recent: string[];
  recentLoaded: boolean;
  /** Puzzles served this session, including ones not attempted yet. */
  sessionRecent: string[];
  /** Unsolved puzzle ids, oldest first; hydrated once and updated after attempts. */
  misses: string[];
  missesLoaded: boolean;
  /** The anti-streak window: served headline types newest-first, capped. */
  recentTags: string[];
  reviewServed: Set<string>;
  drillServed: Set<string>;
}

export type ServeMode = 'shared' | 'drill' | 'review' | 'play';

/** The puzzle is null when there's nothing left. */
export interface Serve {
  puzzle: Puzzle | null;
  mode: ServeMode;
}

export function initialSelectionState(pendingNumber: number | null = null): SelectionState {
  return {
    pendingNumber,
    recent: [],
    recentLoaded: false,
    sessionRecent: [],
    misses: [],
    missesLoaded: false,
    recentTags: [],
    reviewServed: new Set(),
    drillServed: new Set(),
  };
}

export function updateAttemptSets(state: SelectionState, puzzleId: string, solved: boolean): void {
  if (solved) {
    state.misses = state.misses.filter((id) => id !== puzzleId);
  } else if (!state.misses.includes(puzzleId)) {
    state.misses.push(puzzleId);
  }
}

/** Also updates `state`. */
export async function selectNextPuzzle(
  db: SelectorDb,
  config: SelectionConfig,
  state: SelectionState,
): Promise<Serve> {
  const random = config.random ?? Math.random;
  const drill = (config.drillTags?.length ?? 0) > 0;

  // 1.
  const wanted = state.pendingNumber;
  state.pendingNumber = null;
  let next = wanted != null ? await db.getPuzzleByNumber(wanted) : null;
  let mode: ServeMode = 'shared';

  // No repeats until they've seen them all.
  if (!next && drill) {
    const tags = config.drillTags ?? [];
    next = await db.pickPuzzleByTags(tags, { excludeIds: [...state.drillServed], random });
    if (!next && state.drillServed.size > 0) {
      state.drillServed.clear();
      next = await db.pickPuzzleByTags(tags, { random });
    }
    if (next) state.drillServed.add(next.id);
    return { puzzle: next, mode: 'drill' };
  }

  if (!next) {
    mode = config.reviewMode ? 'review' : 'play';
    // Load this once, so even the first puzzle isn't one they've just seen.
    if (!state.recentLoaded) {
      try {
        state.recent = await db.getRecentAttemptedPuzzleIds(config.userId, RECENT_PUZZLE_WINDOW);
      } catch {
        // If this doesn't load they might see one again.
      }
      state.recentLoaded = true;
    }
    if (!state.missesLoaded) {
      try {
        state.misses = await db.getMissPuzzleIds(config.userId);
      } catch {
        // If this doesn't load they won't get any they missed.
      }
      state.missesLoaded = true;
    }

    if (config.reviewMode) {
      // 3.
      let missId = state.misses.find((id) => !state.reviewServed.has(id));
      if (!missId && state.misses.length > 0) {
        state.reviewServed.clear();
        missId = state.misses[0];
      }
      if (missId) {
        state.reviewServed.add(missId);
        next = await db.getPuzzle(missId);
      }
    } else {
      // 4.
      try {
        const due = dueMisses(state.misses, state.recent);
        if (shouldInjectMiss(random(), due.length)) {
          next = await db.getPuzzle(due[0]);
        }
      } catch {
        // If this doesn't load, just give them a new one.
      }
      // The database picks it, because it knows the ratings. We tell it what they've seen since the
      // page opened.
      if (!next) {
        next = await db.getMatchmadePuzzle({
          userId: config.userId,
          recentIds: state.sessionRecent,
          recentTags: state.recentTags,
        });
      }
    }
  }

  if (next) {
    const served = next.id;
    state.recent = [served, ...state.recent.filter((id) => id !== served)].slice(
      0,
      RECENT_PUZZLE_WINDOW,
    );
    state.sessionRecent = [served, ...state.sessionRecent.filter((id) => id !== served)].slice(
      0,
      RECENT_PUZZLE_WINDOW,
    );
    state.recentTags = [dominantTag(next.tags), ...state.recentTags].slice(0, ANTISTREAK_WINDOW);
  }
  return { puzzle: next, mode };
}
