/**
 * The session now scrolls the Puzzles card into view when it mounts on a narrow screen, so each
 * serve starts with the board and controls framed.
 */

// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { applyPlacement, boardMetrics, emptyBoard, encodeBoard, type Line } from '@trainer/core';
import type { Puzzle } from '@trainer/data';

import { PuzzleSession, type SessionDb } from './PuzzleSession.js';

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

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

function renderInPuzzlesCard(puzzle: Puzzle) {
  return render(
    <div data-testid="view-puzzles">
      <PuzzleSession puzzle={puzzle} userId="u1" db={noopDb} />
    </div>,
  );
}

describe('a phone serve frames the puzzle', () => {
  const scrolled: Element[] = [];
  beforeEach(() => {
    scrolled.length = 0;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('scrolls the Puzzles card into view when a puzzle mounts on a narrow screen', () => {
    stubMatchMedia(true);
    renderInPuzzlesCard(makePuzzle());
    expect(scrolled).toHaveLength(1);
    expect(scrolled[0]!.getAttribute('data-testid')).toBe('view-puzzles');
  });

  it('scrolls again for the next serve: a new puzzle id remounts the session', () => {
    stubMatchMedia(true);
    const { rerender } = renderInPuzzlesCard(makePuzzle());
    rerender(
      <div data-testid="view-puzzles">
        <PuzzleSession
          key="p2"
          puzzle={{ ...makePuzzle(), id: 'p2', number: 2 }}
          userId="u1"
          db={noopDb}
        />
      </div>,
    );
    expect(scrolled).toHaveLength(2);
  });

  it('never scrolls on desktop, where nothing is below the fold', () => {
    stubMatchMedia(false);
    renderInPuzzlesCard(makePuzzle());
    expect(scrolled).toHaveLength(0);
  });
});
