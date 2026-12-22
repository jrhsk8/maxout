/**
 * Checks the authentic stack-color rendering and the flanking dashboard layout: board centred,
 * rating rail on the left, next-piece box on the right.
 */

// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { applyPlacement, boardMetrics, emptyBoard, encodeBoard, type Line } from '@trainer/core';
import type { Puzzle } from '@trainer/data';

import { PuzzleSession, type SessionDb } from './PuzzleSession.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

function makePuzzle(): Puzzle {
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

const noopDb: SessionDb = {
  async settlePuzzleSkillAttempt() {
    throw new Error('not used');
  },
  async insertAttempt() {
    throw new Error('not used');
  },
  async getPuzzleSolveStats() {
    return { total: 0, solved: 0 };
  },
};

describe('Authentic stack colors', () => {
  it('renders the stored color grid: a filled stack cell shows its NES color group', () => {
    // A board with one filled cell at row 19, col 0, colored group 2 (Z/L red).
    const board = '0'.repeat(190) + '1' + '0'.repeat(9);
    const colors = '0'.repeat(190) + '2' + '0'.repeat(9);
    const puzzle: Puzzle = { ...makePuzzle(), board, colors };

    render(<PuzzleSession puzzle={puzzle} userId="u1" db={noopDb} />);

    const cell = screen.getByTestId('cell-19-0');
    expect(decodeURIComponent(cell.style.backgroundImage)).toContain('#d82800');
  });
});

describe('Play screen flanking layout', () => {
  it('renders the board in the centre with the rating rail on the left and the next box on the right', () => {
    render(
      <PuzzleSession
        puzzle={makePuzzle()}
        userId="u1"
        db={noopDb}
        flankExtras={<div data-testid="rating-rail">rating</div>}
      />,
    );

    const leftRail = screen.getByRole('complementary', { name: 'rating rail' });
    expect(leftRail).toContainElement(screen.getByTestId('rating-rail'));

    const center = screen.getByTestId('board-center');
    expect(center).toContainElement(screen.getByRole('grid', { name: 'board' }));

    // The next piece is shown in the right flank during placement 1.
    const rightRail = screen.getByRole('complementary', { name: 'next piece' });
    expect(rightRail).toContainElement(screen.getByTestId('next-piece'));
  });
});
