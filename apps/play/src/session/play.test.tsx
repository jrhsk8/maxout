/** Checks the puzzle loader's core behaviors. */

// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import {
  applyPlacement,
  boardMetrics,
  emptyBoard,
  encodeBoard,
  type Line,
  type Placement,
} from '@trainer/core';
import type { Puzzle } from '@trainer/data';

import { createFakeDataAccess } from '../test/fake-data-access.js';
import { type PlayDb, PuzzlePlay } from './PuzzlePlay.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

function samplePuzzle(): Puzzle {
  const line: Line = [
    { rotation: 0, col: 3 },
    { rotation: 0, col: 6 },
  ];
  const board2 = applyPlacement(applyPlacement(emptyBoard(), 'T', line[0]), 'L', line[1]);
  return {
    id: 'p1',
    number: 1,
    board: encodeBoard(emptyBoard()),
    piece1: 'T',
    piece2: 'L',
    optimalLine: line,
    optimalMetrics: boardMetrics(board2),
    glicko: { rating: 1500, deviation: 350, volatility: 0.06 },
    colors: '',
    combos: { entries: [], total: 0 },
    tags: [],
    markers: [],
    acceptCount: null,
    margin: null,
  };
}

function makeDb(puzzle: Puzzle | null): PlayDb {
  return createFakeDataAccess({
    async getMatchmadePuzzle() {
      return puzzle;
    },
    async getUserRating() {
      return null;
    },
  });
}

async function start() {
  await userEvent.click(await screen.findByRole('button', { name: 'Start' }));
}

async function place(user: ReturnType<typeof userEvent.setup>, target: Placement) {
  const input = () => screen.getByLabelText('placement input');
  for (let i = 0; i < 8 && Number(input().getAttribute('data-rotation')) !== target.rotation; i++) {
    await user.click(screen.getByRole('button', { name: 'Rotate clockwise' }));
  }
  for (let i = 0; i < 20 && Number(input().getAttribute('data-col')) !== target.col; i++) {
    const current = Number(input().getAttribute('data-col'));
    await user.click(
      screen.getByRole('button', { name: current < target.col ? 'Move right' : 'Move left' }),
    );
  }
  input().focus();
  for (let i = 0; i < 22 && input().getAttribute('data-resting') !== 'true'; i++) {
    await user.keyboard('{ArrowDown}');
  }
  await user.click(screen.getByRole('button', { name: 'Confirm placement' }));
}

describe('PuzzlePlay ready screen', () => {
  it('holds the first puzzle behind a ready screen until Start is pressed', async () => {
    render(<PuzzlePlay db={makeDb(samplePuzzle())} userId="u1" />);
    expect(await screen.findByTestId('puzzle-ready')).toBeInTheDocument();
    expect(screen.queryByLabelText('placement input')).not.toBeInTheDocument();
    await start();
    expect(await screen.findByTestId('next-piece')).toHaveTextContent('L');
    expect(screen.queryByTestId('puzzle-ready')).not.toBeInTheDocument();
  });

  it('drill mode skips the ready screen (the type picker is its buffer)', async () => {
    const puzzle = samplePuzzle();
    const db = { ...makeDb(puzzle), pickPuzzleByTags: async () => puzzle };
    render(<PuzzlePlay db={db} userId="u1" drillTags={['spin']} />);
    expect(await screen.findByTestId('next-piece')).toHaveTextContent('L');
    expect(screen.queryByTestId('puzzle-ready')).not.toBeInTheDocument();
  });
});

describe('PuzzlePlay (load a puzzle from the bank)', () => {
  it('loads a random puzzle and presents it', async () => {
    render(<PuzzlePlay db={makeDb(samplePuzzle())} userId="u1" />);
    await start();
    expect(await screen.findByTestId('next-piece')).toHaveTextContent('L');
  });

  it('shows an empty-bank message when there are no puzzles', async () => {
    render(<PuzzlePlay db={makeDb(null)} userId="u1" />);
    await start();
    expect(await screen.findByText(/There aren't any puzzles yet/)).toBeInTheDocument();
  });
});

/** A puzzle with a chosen number so the title distinguishes which one loaded. */
function numbered(n: number): Puzzle {
  return { ...samplePuzzle(), id: `p${n}`, number: n };
}

function trackingDb() {
  const calls: string[] = [];
  const db: PlayDb = createFakeDataAccess({
    async getMatchmadePuzzle() {
      calls.push('matchmade');
      return numbered(99);
    },
    async getPuzzleByNumber(n) {
      calls.push(`byNumber:${n}`);
      return n === 5 ? numbered(5) : null; // only #5 exists
    },
    async getUserRating() {
      return null;
    },
  });
  return { db, calls };
}

describe('PuzzlePlay persistent anti-repeat window', () => {
  it('keeps persisted recency server-side and sends only session serves', async () => {
    let passed: readonly string[] | undefined;
    let hydrated = false;
    const db: PlayDb = createFakeDataAccess({
      async getMatchmadePuzzle(opts) {
        // Only the first call. The next puzzle gets picked in the background right after.
        passed ??= opts.recentIds;
        return samplePuzzle();
      },
      async getRecentAttemptedPuzzleIds() {
        hydrated = true;
        return ['seen-a', 'seen-b'];
      },
      async getUserRating() {
        return null;
      },
    });
    render(<PuzzlePlay db={db} userId="u1" />);
    await start();
    expect(await screen.findByTestId('next-piece')).toHaveTextContent('L');
    expect(hydrated).toBe(true);
    expect(passed).toEqual([]);
  });
});

describe('PuzzlePlay shared-puzzle link', () => {
  it('opens the exact shared puzzle by number, bypassing matchmaking', async () => {
    const { db, calls } = trackingDb();
    render(<PuzzlePlay db={db} userId="u1" initialPuzzleNumber={5} />);
    await start();
    // Matchmaking was not consulted for THIS serve (later calls are the background prefetch of the
    // next one).
    expect(await screen.findByText(/Puzzle #5/)).toBeInTheDocument();
    expect(calls[0]).toBe('byNumber:5');
  });

  it('falls back to matchmaking when no shared number is given', async () => {
    const { db, calls } = trackingDb();
    render(<PuzzlePlay db={db} userId="u1" />);
    await start();
    expect(await screen.findByText(/Puzzle #99/)).toBeInTheDocument();
    expect(calls[0]).toBe('matchmade');
  });

  it('falls back to matchmaking when the shared number does not exist', async () => {
    const { db, calls } = trackingDb();
    render(<PuzzlePlay db={db} userId="u1" initialPuzzleNumber={404} />);
    await start();
    expect(await screen.findByText(/Puzzle #99/)).toBeInTheDocument();
    expect(calls.slice(0, 2)).toEqual(['byNumber:404', 'matchmade']);
  });

  it('a shared open plays unrated: the row logs rated=false and no rating moves', async () => {
    const user = userEvent.setup();
    const writes: string[] = [];
    let logged: { rated?: boolean } | null = null;
    const db: PlayDb = createFakeDataAccess({
      async getPuzzleByNumber() {
        return numbered(5);
      },
      async getMatchmadePuzzle() {
        return numbered(99);
      },
      async settlePuzzleSkillAttempt() {
        writes.push('settlePuzzleSkillAttempt');
        throw new Error('a shared puzzle is never rated');
      },
      async insertAttempt(attempt) {
        writes.push('insertAttempt');
        logged = attempt;
        return {
          id: 'a1',
          createdAt: '2026-01-01T00:00:00Z',
          ratingAfter: attempt.ratingAfter ?? null,
          ...attempt,
          score: attempt.score ?? null,
          rated: attempt.rated ?? true,
        };
      },
      async getPuzzleSolveStats() {
        return { total: 0, solved: 0 };
      },
    });
    render(<PuzzlePlay db={db} userId="u1" initialPuzzleNumber={5} />);
    await start();
    expect(await screen.findByText(/Puzzle #5/)).toBeInTheDocument();

    await place(user, { rotation: 0, col: 3 });
    await place(user, { rotation: 0, col: 6 });

    // The graded feedback shows the plain "not rated" line…
    expect(await screen.findByTestId('not-rated-note')).toBeInTheDocument();
    expect(screen.queryByTestId('rating-change')).not.toBeInTheDocument();
    expect(writes).toEqual(['insertAttempt']);
    expect(logged!.rated).toBe(false);
  });
});

function missDb(opts: { misses?: string[]; window?: string[] } = {}) {
  const calls: string[] = [];
  const numOf = (id: string) => Number(id.replace('m', ''));
  const db: PlayDb = createFakeDataAccess({
    async getMatchmadePuzzle() {
      calls.push('matchmade');
      return numbered(99);
    },
    async getPuzzle(id) {
      calls.push(`getPuzzle:${id}`);
      return numbered(numOf(id));
    },
    async getRecentAttemptedPuzzleIds() {
      return opts.window ?? [];
    },
    async getMissPuzzleIds() {
      return opts.misses ?? [];
    },
    async getUserRating() {
      return null;
    },
  });
  return { db, calls };
}

describe('PuzzlePlay miss replay', () => {
  it('Review-misses mode serves the oldest miss first, bypassing matchmaking', async () => {
    const { db, calls } = missDb({ misses: ['m11', 'm12'] });
    render(<PuzzlePlay db={db} userId="u1" reviewMode />);
    await start();
    expect(await screen.findByText(/Puzzle #11/)).toBeInTheDocument();
    expect(calls[0]).toBe('getPuzzle:m11');
  });

  it('Review-misses mode with no misses explains itself instead of offering Start', async () => {
    const { db } = missDb({ misses: [] });
    render(<PuzzlePlay db={db} userId="u1" reviewMode />);
    const empty = await screen.findByTestId('review-empty');
    expect(empty).toHaveTextContent(/No misses yet/);
    expect(empty).toHaveTextContent(/Puzzles you miss on the Play tab show up here/);
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
  });

  it('Review-misses mode with misses fronts a review-flavored ready card', async () => {
    const { db } = missDb({ misses: ['m11'] });
    render(<PuzzlePlay db={db} userId="u1" reviewMode />);
    const ready = await screen.findByTestId('puzzle-ready');
    expect(ready).toHaveTextContent(/Review misses/);
    expect(ready).toHaveTextContent(/oldest first/i);
  });

  it('drops a solved review puzzle from an already-selected prefetch', async () => {
    const user = userEvent.setup();
    const puzzle = { ...ratedPuzzle(), id: 'm11', number: 11 };
    const db: PlayDb = createFakeDataAccess({
      async getPuzzle() {
        return puzzle;
      },
      async getRecentAttemptedPuzzleIds() {
        return [];
      },
      async getMissPuzzleIds() {
        return [puzzle.id];
      },
      async insertAttempt(attempt) {
        return {
          id: 'attempt-1',
          createdAt: '2026-01-01T00:00:00Z',
          ratingAfter: null,
          ...attempt,
          score: attempt.score ?? null,
          rated: false,
        };
      },
      async getPuzzleSolveStats() {
        return { total: 1, solved: 1 };
      },
      async isAdmin() {
        return false;
      },
      async getMyStarRating() {
        return null;
      },
    });
    render(<PuzzlePlay db={db} userId="u1" reviewMode />);
    await start();
    await place(user, puzzle.optimalLine[0]);
    await place(user, puzzle.optimalLine[1]);
    await user.click(await screen.findByRole('button', { name: /Next puzzle/i }));

    expect(await screen.findByText(/any misses left to review/)).toBeInTheDocument();
  });

  it('normal play auto-injects the oldest DUE miss when the rate fires', async () => {
    const { db, calls } = missDb({ misses: ['m11'], window: [] });
    render(<PuzzlePlay db={db} userId="u1" random={() => 0} />);
    await start();
    expect(await screen.findByText(/Puzzle #11/)).toBeInTheDocument();
    expect(calls[0]).toBe('getPuzzle:m11'); // injected, NOT matchmade
  });

  it('normal play stays fresh when the rate does not fire', async () => {
    const { db, calls } = missDb({ misses: ['m11'], window: [] });
    render(<PuzzlePlay db={db} userId="u1" random={() => 0.9} />);
    await start();
    expect(await screen.findByText(/Puzzle #99/)).toBeInTheDocument();
    expect(calls[0]).toBe('matchmade');
  });

  it('normal play never injects a miss still inside the window (not due)', async () => {
    // M11 IS in the window → not due → no injection even with random 0.
    const { db, calls } = missDb({ misses: ['m11'], window: ['m11'] });
    render(<PuzzlePlay db={db} userId="u1" random={() => 0} />);
    await start();
    expect(await screen.findByText(/Puzzle #99/)).toBeInTheDocument();
    expect(calls[0]).toBe('matchmade');
  });
});

/** A puzzle whose optimal line is a registered rank-1 combo, so playing it grades correct. */
function ratedPuzzle(): Puzzle {
  const board0 = emptyBoard();
  const line: Line = [
    { rotation: 0, col: 3 },
    { rotation: 0, col: 6 },
  ];
  const board1 = applyPlacement(board0, 'T', line[0]);
  const board2 = applyPlacement(board1, 'L', line[1]);
  return {
    id: 'rated-1',
    number: 7,
    board: encodeBoard(board0),
    piece1: 'T',
    piece2: 'L',
    optimalLine: line,
    optimalMetrics: boardMetrics(board2),
    glicko: { rating: 1500, deviation: 350, volatility: 0.06 },
    colors: '',
    combos: {
      entries: [{ rot1: 0, col1: 3, rot2: 0, col2: 6, score: 100, boardKey: encodeBoard(board2) }],
      total: 18,
    },
    tags: [],
    markers: [],
    acceptCount: null,
    margin: null,
  };
}

describe('PuzzlePlay star rating vs a guest', () => {
  function ratedDb(puzzle: Puzzle): PlayDb {
    return createFakeDataAccess({
      async getMatchmadePuzzle() {
        return puzzle;
      },
      async settlePuzzleSkillAttempt(attempt) {
        return {
          attemptId: attempt.attemptId,
          createdAt: '2026-01-01T00:00:00Z',
          ratingBefore: 5000,
          ratingAfter: attempt.solved ? 5012 : 4988,
        };
      },
      async getPuzzleSolveStats() {
        return { total: 0, solved: 0 };
      },
      async isAdmin() {
        return false;
      },
    });
  }

  it('a guest sees a sign-up nudge in place of the star control; playing stays free', async () => {
    const user = userEvent.setup();
    const puzzle = ratedPuzzle();
    render(<PuzzlePlay db={ratedDb(puzzle)} userId="anon1" isAnonymous />);
    await start();

    await place(user, puzzle.optimalLine[0]);
    await place(user, puzzle.optimalLine[1]);

    expect(await screen.findByTestId('grade-banner')).toHaveAttribute('data-correct', 'true');
    expect(screen.getByTestId('star-rating-signup-nudge')).toHaveTextContent(/sign up/i);
    expect(screen.queryByTestId('star-rating')).not.toBeInTheDocument();
  });

  it('a signed-in player sees the real star control, no nudge', async () => {
    const user = userEvent.setup();
    const puzzle = ratedPuzzle();
    render(<PuzzlePlay db={ratedDb(puzzle)} userId="u1" />);
    await start();

    await place(user, puzzle.optimalLine[0]);
    await place(user, puzzle.optimalLine[1]);

    expect(await screen.findByTestId('grade-banner')).toHaveAttribute('data-correct', 'true');
    expect(screen.getByTestId('star-rating')).toBeInTheDocument();
    expect(screen.queryByTestId('star-rating-signup-nudge')).not.toBeInTheDocument();
  });
});
