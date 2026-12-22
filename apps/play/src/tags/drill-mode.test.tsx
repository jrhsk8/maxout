/**
 * Checks drill mode's type picker, the OR-overlap tag request sent to the bank, and switching back
 * to the picker.
 */

// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { applyPlacement, boardMetrics, emptyBoard, type Line, type PuzzleTag } from '@trainer/core';
import type { Puzzle } from '@trainer/data';

import { createFakeDataAccess } from '../test/fake-data-access.js';
import { makeTestPuzzle } from '../test/fixtures.js';
import { DrillMode } from './DrillMode.js';
import { TAG_VOCAB } from './tag-vocab.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

function samplePuzzle(tags: PuzzleTag[]): Puzzle {
  const line: Line = [
    { rotation: 0, col: 3 },
    { rotation: 0, col: 6 },
  ];
  const board2 = applyPlacement(applyPlacement(emptyBoard(), 'T', line[0]), 'L', line[1]);
  return makeTestPuzzle({ optimalLine: line, optimalMetrics: boardMetrics(board2), tags });
}

function drillDb() {
  const requested: PuzzleTag[][] = [];
  const db = createFakeDataAccess({
    async pickPuzzleByTags(tags: readonly PuzzleTag[]) {
      requested.push([...tags]);
      return samplePuzzle([...tags]);
    },
  });
  return { db, requested };
}

describe('DrillMode', () => {
  it('Start is disabled until at least one type is selected', async () => {
    const user = userEvent.setup();
    const { db } = drillDb();
    render(<DrillMode db={db} userId="u1" />);

    const start = screen.getByRole('button', { name: /start drilling/i });
    expect(start).toBeDisabled();
    await user.click(screen.getByRole('button', { name: TAG_VOCAB['tuck'].label }));
    expect(start).toBeEnabled();
  });

  it('serves drill puzzles matching ANY selected type (OR overlap)', async () => {
    const user = userEvent.setup();
    const { db, requested } = drillDb();
    render(<DrillMode db={db} userId="u1" />);

    await user.click(screen.getByRole('button', { name: TAG_VOCAB['tuck'].label }));
    await user.click(screen.getByRole('button', { name: TAG_VOCAB['burn'].label }));
    await user.click(screen.getByRole('button', { name: /start drilling/i }));

    expect(await screen.findByTestId('drill-play')).toBeInTheDocument();
    await waitFor(() => expect(requested.length).toBeGreaterThan(0));
    expect(new Set(requested[0])).toEqual(new Set(['tuck', 'burn']));
  });

  it('lets the player change types (back to the picker)', async () => {
    const user = userEvent.setup();
    const { db } = drillDb();
    render(<DrillMode db={db} userId="u1" />);

    await user.click(screen.getByRole('button', { name: TAG_VOCAB['spin'].label }));
    await user.click(screen.getByRole('button', { name: /start drilling/i }));
    expect(await screen.findByTestId('drill-play')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /change types/i }));
    expect(screen.getByTestId('drill-picker')).toBeInTheDocument();
  });
});
