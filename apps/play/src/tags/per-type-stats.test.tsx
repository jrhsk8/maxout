/**
 * Checks the per-type aggregation and the shared accuracy chart's rendering of those bars, plus its
 * renamed heading and zero-attempts state.
 */

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PerTypeStats } from './PerTypeStats.js';
import { perTypeStats } from './tag-stats.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

describe('perTypeStats', () => {
  it('aggregates per-tag solve-rate, counting multi-tag puzzles toward each tag', () => {
    const stats = perTypeStats([
      { tags: ['tuck', 'spin'], solved: true },
      { tags: ['tuck'], solved: false },
      { tags: ['spin'], solved: true },
      { tags: ['burn'], solved: true },
    ]);
    const by = Object.fromEntries(stats.map((s) => [s.tag, s]));
    // Tuck: 2 attempts (one multi-tag), 1 solved -> 0.5
    expect(by['tuck']).toMatchObject({ attempts: 2, solved: 1, solveRate: 0.5 });
    // Spin: 2 attempts, both solved -> 1
    expect(by['spin']).toMatchObject({ attempts: 2, solved: 2, solveRate: 1 });
    // Burn: 1 attempt, solved -> 1
    expect(by['burn']).toMatchObject({ attempts: 1, solved: 1, solveRate: 1 });
  });

  it('sorts weakest first (lowest solve-rate, then more attempts)', () => {
    const stats = perTypeStats([
      { tags: ['burn'], solved: true },
      { tags: ['tuck'], solved: false },
      { tags: ['tuck'], solved: true },
      { tags: ['dig'], solved: false },
    ]);
    // Dig 0% then tuck 50% then burn 100%.
    expect(stats.map((s) => s.tag)).toEqual(['dig', 'tuck', 'burn']);
  });

  it('ignores attempts with no tags', () => {
    expect(perTypeStats([{ tags: [], solved: true }])).toEqual([]);
  });
});

describe('PerTypeStats chart', () => {
  it('renders weakest-first accuracy bars under the "Puzzle accuracy by type" heading', () => {
    render(
      <PerTypeStats
        stats={perTypeStats([
          { tags: ['tuck'], solved: false },
          { tags: ['burn'], solved: true },
        ])}
      />,
    );
    expect(screen.getByTestId('per-type-stats')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Puzzle accuracy by type' })).toBeInTheDocument();
    // One bar row per tag, weakest (tuck, 0%) first.
    const rows = screen.getByTestId('per-type-stats').querySelectorAll('[data-tag]');
    expect(rows[0]).toHaveAttribute('data-tag', 'tuck');
    expect(rows[0]).toHaveTextContent('0%');
  });

  it('shows a zero state for a player with no attempts', () => {
    render(<PerTypeStats stats={[]} />);
    expect(screen.getByTestId('per-type-empty')).toBeInTheDocument();
  });
});

describe('PerTypeStats collapse', () => {
  const someStats = () => perTypeStats([{ tags: ['tuck'], solved: false }]);

  beforeEach(() => localStorage.clear());

  it('has no collapse control by default, so the profile hub stays always-open', () => {
    render(<PerTypeStats stats={someStats()} />);
    expect(screen.queryByTestId('per-type-collapse')).not.toBeInTheDocument();
    expect(screen.getByTestId('per-type-stats').querySelector('[data-tag]')).toBeInTheDocument();
  });

  it('folds the bars away and back when collapsible, and remembers the choice', () => {
    render(<PerTypeStats stats={someStats()} collapsible />);
    const toggle = screen.getByTestId('per-type-collapse');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('per-type-stats').querySelector('[data-tag]')).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.getByTestId('per-type-stats').querySelector('[data-tag]'),
    ).not.toBeInTheDocument();
    expect(localStorage.getItem('maxout.puzzleAccCollapsed')).toBe('1');
  });

  it('starts collapsed when the remembered choice is collapsed', () => {
    localStorage.setItem('maxout.puzzleAccCollapsed', '1');
    render(<PerTypeStats stats={someStats()} collapsible />);
    expect(screen.getByTestId('per-type-collapse')).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.getByTestId('per-type-stats').querySelector('[data-tag]'),
    ).not.toBeInTheDocument();
  });
});
