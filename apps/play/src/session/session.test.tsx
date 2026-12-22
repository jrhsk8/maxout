/** Checks the headline play loop end to end. */

// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  applyPlacement,
  boardMetrics,
  emptyBoard,
  encodeBoard,
  type Line,
  type Placement,
} from '@trainer/core';
import type { Attempt, NewAttempt, Puzzle, PuzzleSkillSettlementInput } from '@trainer/data';

import { createFakeDataAccess } from '../test/fake-data-access.js';
import { PuzzleSession, type SessionDb } from './PuzzleSession.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

function makePuzzle(): Puzzle {
  const board0 = emptyBoard();
  const line: Line = [
    { rotation: 0, col: 3 },
    { rotation: 0, col: 6 },
  ];
  const board1 = applyPlacement(board0, 'T', line[0]);
  const board2 = applyPlacement(board1, 'L', line[1]);
  return {
    id: 'puzzle-1',
    number: 1,
    board: encodeBoard(board0),
    piece1: 'T',
    piece2: 'L',
    optimalLine: line,
    optimalMetrics: boardMetrics(board2),
    glicko: { rating: 1500, deviation: 350, volatility: 0.06 },
    colors: '',
    // The optimal line is the rank-1 combo (score 100); anything else is unranked.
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

/** Keeps what the session saves: rated attempts, and the ones that only get logged. */
function fakeDb() {
  const rated: PuzzleSkillSettlementInput[] = [];
  const logged: NewAttempt[] = [];
  const db: SessionDb = createFakeDataAccess({
    async settlePuzzleSkillAttempt(attempt) {
      rated.push(attempt);
      return {
        attemptId: attempt.attemptId,
        createdAt: '2026-01-01T00:00:00Z',
        ratingBefore: 5000,
        ratingAfter: attempt.solved ? 5012 : 4988,
      };
    },
    async insertAttempt(attempt): Promise<Attempt> {
      logged.push(attempt);
      return {
        id: `attempt-${logged.length}`,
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
  return { db, rated, logged };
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

describe('PuzzleSession (headline play loop)', () => {
  it('plays a puzzle to a solved outcome with a positive rating change, recording the attempt', async () => {
    const user = userEvent.setup();
    const puzzle = makePuzzle();
    const { db, rated, logged } = fakeDb();
    render(<PuzzleSession puzzle={puzzle} userId="u1" db={db} />);

    expect(screen.getByTestId('next-piece')).toHaveTextContent('L');

    await place(user, puzzle.optimalLine[0]);
    await place(user, puzzle.optimalLine[1]); // correct second placement

    expect(await screen.findByTestId('grade-banner')).toHaveAttribute('data-correct', 'true');
    expect(screen.getByTestId('rating-change')).toHaveTextContent('(+');

    // The attempt was recorded with both placements and solved = true.
    expect(rated).toHaveLength(1);
    expect(rated[0].solved).toBe(true);
    expect(rated[0].userLine).toHaveLength(2);
    expect(rated[0].puzzleId).toBe(puzzle.id);
    expect(logged).toHaveLength(0);
  });

  it('still plays both pieces after a wrong first move, grading the combo as Incorrect', async () => {
    const user = userEvent.setup();
    const puzzle = makePuzzle();
    const { db, rated } = fakeDb();
    render(<PuzzleSession puzzle={puzzle} userId="u2" db={db} />);

    // A first placement that is NOT the optimal column 3: no short-circuit.
    await place(user, { rotation: 0, col: 0 });
    // The session advanced to placement 2 (the second piece is now prompted).
    expect(await screen.findByText(/Place the/)).toHaveTextContent('L');
    await place(user, { rotation: 0, col: 6 });

    expect(await screen.findByTestId('grade-banner')).toHaveAttribute('data-correct', 'false');
    expect(screen.getByTestId('rating-change')).toHaveTextContent('(-');

    expect(rated).toHaveLength(1);
    expect(rated[0].solved).toBe(false);
    expect(rated[0].userLine).toHaveLength(2);
  });

  it('undo during placement 2 returns to placement 1 with the lookahead restored', async () => {
    const user = userEvent.setup();
    const puzzle = makePuzzle();
    const { db, rated } = fakeDb();
    render(<PuzzleSession puzzle={puzzle} userId="u5" db={db} />);

    // No undo control during placement 1: there is nothing to take back yet.
    expect(screen.queryByRole('button', { name: 'Undo first piece' })).not.toBeInTheDocument();

    await place(user, { rotation: 0, col: 0 });
    expect(await screen.findByText(/Place the/)).toHaveTextContent('L');
    await user.click(screen.getByRole('button', { name: 'Undo first piece' }));

    expect(await screen.findByText(/Place the/)).toHaveTextContent('T');
    expect(screen.getByTestId('next-piece')).toHaveTextContent('L');

    await place(user, puzzle.optimalLine[0]);
    await place(user, puzzle.optimalLine[1]);
    expect(await screen.findByTestId('grade-banner')).toHaveAttribute('data-correct', 'true');
    expect(rated).toHaveLength(1);
    expect(rated[0].solved).toBe(true);
    expect(rated[0].userLine).toMatchObject(puzzle.optimalLine);
  });

  it('the undo key (Backspace by default) works during placement 2, but never from a form field', async () => {
    const user = userEvent.setup();
    const puzzle = makePuzzle();
    const { db } = fakeDb();
    render(
      <PuzzleSession
        puzzle={puzzle}
        userId="u6"
        db={db}
        flankExtras={<input aria-label="note" />}
      />,
    );

    await place(user, { rotation: 0, col: 0 });
    expect(await screen.findByText(/Place the/)).toHaveTextContent('L');

    // Typing into a rail form field must not trigger the undo.
    screen.getByLabelText('note').focus();
    await user.keyboard('{Backspace}');
    expect(screen.getByText(/Place the/)).toHaveTextContent('L');

    screen.getByLabelText('note').blur();
    await user.keyboard('{Backspace}');
    expect(await screen.findByText(/Place the/)).toHaveTextContent('T');
    expect(screen.getByTestId('next-piece')).toHaveTextContent('L');
  });

  it('shows the verdict the moment Confirm lands, rating line filling in after the writes', async () => {
    const user = userEvent.setup();
    const puzzle = makePuzzle();
    const { db, rated } = fakeDb();
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const gatedDb: SessionDb = {
      ...db,
      settlePuzzleSkillAttempt: async (a) => {
        await gate;
        return db.settlePuzzleSkillAttempt(a);
      },
      getPuzzleSolveStats: async (id) => {
        await gate;
        return db.getPuzzleSolveStats(id);
      },
    };
    render(<PuzzleSession puzzle={puzzle} userId="u7" db={gatedDb} />);

    await place(user, puzzle.optimalLine[0]);
    await place(user, puzzle.optimalLine[1]);

    expect(screen.getByTestId('grade-banner')).toHaveAttribute('data-correct', 'true');
    expect(screen.queryByText('Grading…')).not.toBeInTheDocument();
    expect(screen.queryByTestId('rating-change')).not.toBeInTheDocument();
    expect(rated).toHaveLength(0);

    release();
    expect(await screen.findByTestId('rating-change')).toHaveTextContent('(+');
    expect(rated).toHaveLength(1);
  });

  it('advances to the next puzzle when asked', async () => {
    const user = userEvent.setup();
    const puzzle = makePuzzle();
    const { db } = fakeDb();
    const onNext = vi.fn();
    render(<PuzzleSession puzzle={puzzle} userId="u3" db={db} onNext={onNext} />);

    await place(user, { rotation: 0, col: 0 });
    await place(user, { rotation: 0, col: 6 });
    await user.click(await screen.findByRole('button', { name: 'Next puzzle' }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('drill mode grades + shows feedback but writes NO rating and NO attempt', async () => {
    const user = userEvent.setup();
    const puzzle = makePuzzle();
    const { db, rated, logged } = fakeDb();
    render(<PuzzleSession puzzle={puzzle} userId="u4" db={db} mode="drill" />);

    await place(user, puzzle.optimalLine[0]);
    await place(user, puzzle.optimalLine[1]); // correct second placement

    expect(await screen.findByTestId('grade-banner')).toHaveAttribute('data-correct', 'true');
    expect(screen.getByTestId('drill-note')).toBeInTheDocument();
    expect(screen.queryByTestId('rating-change')).not.toBeInTheDocument();
    expect(rated).toHaveLength(0);
    expect(logged).toHaveLength(0);
  });

  it('an unrated serve logs the attempt marked unrated, moves no rating, and says so', async () => {
    const user = userEvent.setup();
    const puzzle = makePuzzle();
    const { db, rated, logged } = fakeDb();
    render(<PuzzleSession puzzle={puzzle} userId="u5" db={db} mode="unrated" />);

    await place(user, puzzle.optimalLine[0]);
    await place(user, puzzle.optimalLine[1]);

    expect(await screen.findByTestId('grade-banner')).toHaveAttribute('data-correct', 'true');
    // …with the plain "not rated" line where the rating delta would sit.
    expect(screen.getByTestId('not-rated-note')).toBeInTheDocument();
    expect(screen.queryByTestId('rating-change')).not.toBeInTheDocument();
    expect(screen.queryByTestId('drill-note')).not.toBeInTheDocument();
    expect(rated).toHaveLength(0);
    expect(logged).toHaveLength(1);
    expect(logged[0].rated).toBe(false);
  });
});
