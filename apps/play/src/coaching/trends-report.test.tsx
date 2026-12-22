/** The trends report view at the DOM level. */

// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { emptyBoard } from '@trainer/core';

import type { CoachReport } from './build-report.js';
import {
  type Category,
  type FiveTapStats,
  type GameStats,
  type GradedPlacement,
  LENSES,
  type SpeedReadinessData,
  type Tier,
} from './index.js';
import { type TrendsGameEntry, TrendsReport } from './TrendsReport.js';

import '@testing-library/jest-dom/vitest';

function baseFiveTaps(): FiveTapStats {
  const seg = () => ({
    whole: 0,
    bySegment: { 'pre-transition': null, '19-28': null, '29+': null },
  });
  return { cameUp: seg(), attempted: seg(), landed: seg() };
}

function baseStats(): GameStats {
  const seg = { 'pre-transition': null, '19-28': null, '29+': null };
  return {
    levelReached: 18,
    tetrisRatePct: { whole: null, bySegment: { ...seg } },
    burnedLines: { whole: 0, bySegment: { ...seg } },
    meanLoss: { whole: null, bySegment: { ...seg } },
    mistakeCounts: { whole: 0, bySegment: { ...seg } },
    burns: { heightMedian: null, heightMin: null, heightMax: null, bySize: [0, 0, 0] },
    cleanMeanLoss: null,
    troubleMeanLoss: null,
    lowStackMeanLoss: null,
    highStackMeanLoss: null,
    transitionWindow: null,
    droughts: 0,
    longestDrought: 0,
    closeCalls: 0,
    timeHighSharePct: 0,
    deathContext: null,
  };
}

function baseReadiness(): SpeedReadinessData {
  return {
    at19: 0,
    at29: 0,
    bursts19Count: 0,
    bursts19Median: null,
    meeting19SharePct: null,
    earlyCount: 0,
    earlyMean: 0,
    lateCount: 0,
    lateMean: 0,
    bestHeld: null,
    gap: 'no-19-play',
  };
}

function clearPlacement(cleared: number, loss: number, scoreAfter: number): GradedPlacement {
  return {
    placement: {
      index: 1,
      boardBefore: emptyBoard(),
      piece: 'T',
      nextPiece: null,
      level: 18,
      lines: cleared,
      score: scoreAfter,
      boardAfter: emptyBoard(),
      scoreAfter,
      spawnT: 0,
    },
    boardBefore: emptyBoard(),
    boardAfterPlayer: emptyBoard(),
    playerLanding: null,
    playerCleared: cleared,
    bestLanding: null,
    boardAfterBest: null,
    bestCleared: 0,
    loss,
    lossCapped: false,
    gradeNote: null,
    tier: null,
    categories: [],
    wellKill: null,
    attribution: null,
    attributionWhy: null,
    scrambled: false,
  };
}

function missPlacement(category: Category, tier: Tier): GradedPlacement {
  return { ...clearPlacement(0, 40, 0), tier, categories: [category] };
}

function makeReport(graded: GradedPlacement[], overrides: Partial<CoachReport> = {}): CoachReport {
  return {
    label: 'Solo · L18 · 33,060',
    lens: LENSES[0],
    evidenceGrade: 'none',
    hzReadRate: null,
    firstT: null,
    graded,
    execs: [],
    escapes: [],
    judged: graded.filter((g) => g.tier !== null),
    scramble: [],
    studyBoards: [],
    slightMisses: [],
    topCategories: [],
    shapeOnlyCount: 0,
    biggestMiss: null,
    decidedAt: null,
    stats: baseStats(),
    fiveTaps: baseFiveTaps(),
    readiness: baseReadiness(),
    ...overrides,
  };
}

function entry(id: string, report: CoachReport): TrendsGameEntry {
  return { id, label: report.label, input: { label: report.label } };
}

afterEach(cleanup);

describe('TrendsReport', () => {
  it('under 6 games: renders a claimed habit with its Train-this link, the below-bar line, no halves table, and no praise', () => {
    const game1 = makeReport([
      missPlacement('avoidable hole', 'notable'),
      missPlacement('avoidable hole', 'notable'),
      missPlacement('avoidable hole', 'notable'),
      missPlacement('unnecessary burn', 'slight'),
      clearPlacement(1, 40, 1000),
    ]);
    const game2 = makeReport([
      missPlacement('avoidable hole', 'notable'),
      missPlacement('avoidable hole', 'notable'),
      clearPlacement(4, 40, 2000),
    ]);
    const cachedReports = new Map([
      ['g1', game1],
      ['g2', game2],
    ]);
    const onFocusTags = vi.fn();
    render(
      <TrendsReport
        games={[entry('g1', game1), entry('g2', game2)]}
        cachedReports={cachedReports}
        onReportBuilt={() => {}}
        onFocusTags={onFocusTags}
        historyReaches29={false}
        onClose={() => {}}
      />,
    );

    expect(screen.getByTestId('trends-report')).toBeInTheDocument();
    const habit = screen.getByTestId('trends-habit-avoidable hole');
    expect(habit).toHaveTextContent(
      'Work on this first: created 5 avoidable holes across all 2 games.',
    );
    fireEvent.click(screen.getByTestId('trends-train-avoidable hole'));
    expect(onFocusTags).toHaveBeenCalledWith(['clean-stacking']);

    expect(screen.getByTestId('trends-below-bar')).toHaveTextContent('unnecessary burn (1)');

    // Fewer than TREND_MIN_BODY (6) games: no halves view, no earned praise.
    expect(screen.getByText(/Pick 6 games or more/)).toBeInTheDocument();
    expect(screen.queryByTestId('trends-halves-table')).not.toBeInTheDocument();
    expect(screen.queryByTestId('trends-praise-line')).not.toBeInTheDocument();

    expect(screen.getByTestId('trends-per-game-table')).toBeInTheDocument();

    // Pooled speed readiness stands on the real numbers (nothing here reached 19).
    expect(screen.getByText(/No taps at 19 yet/)).toBeInTheDocument();
    expect(screen.getByText(/You haven't gotten to 19 here/)).toBeInTheDocument();
    // Neither history nor this pool reaches 29, so the 29 read stays out.
    expect(screen.queryByText(/At 29 speed:/)).not.toBeInTheDocument();
  });

  it('at 6+ games: the halves table reads its trend words off the margin, and praise appears only for what genuinely improved', () => {
    const earlier = [1, 2, 3].map((i) => makeReport([clearPlacement(1, 50, i * 1000)]));
    const later = [4, 5, 6].map((i) => makeReport([clearPlacement(4, 50, i * 1000)]));
    const games = [...earlier, ...later];
    const ids = games.map((_, i) => `g${i + 1}`);
    const cachedReports = new Map(ids.map((id, i) => [id, games[i]]));

    render(
      <TrendsReport
        games={ids.map((id, i) => entry(id, games[i]))}
        cachedReports={cachedReports}
        onReportBuilt={() => {}}
        historyReaches29={false}
        onClose={() => {}}
      />,
    );

    const halves = screen.getByTestId('trends-halves-table');
    const rows = halves.querySelectorAll('tbody tr');
    const tetrisRow = Array.from(rows).find((r) => r.textContent?.startsWith('Tetris rate'));
    expect(tetrisRow).toHaveTextContent('0%');
    expect(tetrisRow).toHaveTextContent('100%');
    expect(tetrisRow).toHaveTextContent('Improving');
    const lossRow = Array.from(rows).find((r) => r.textContent?.startsWith('Average points lost'));
    expect(lossRow).toHaveTextContent('Steady');

    expect(screen.getByTestId('trends-praise-line')).toHaveTextContent(
      'Getting better over these games: your tetris rate.',
    );
  });

  it('shows a report immediately (no lens picker) when every picked game already has a cached report', () => {
    const report = makeReport([clearPlacement(1, 10, 100)]);
    const other = makeReport([clearPlacement(4, 10, 200)]);
    render(
      <TrendsReport
        games={[entry('a', report), entry('b', other)]}
        cachedReports={
          new Map([
            ['a', report],
            ['b', other],
          ])
        }
        onReportBuilt={() => {}}
        historyReaches29={false}
        onClose={() => {}}
      />,
    );
    expect(screen.queryByTestId('trends-lens-picker')).not.toBeInTheDocument();
    expect(screen.getByTestId('trends-report')).toBeInTheDocument();
    expect(screen.getByText('Five-tap success (share of tries)').closest('tr')!).toHaveTextContent(
      'None tried',
    );
  });

  it('shows the lens picker when a picked game has no cached report yet', () => {
    const report = makeReport([clearPlacement(1, 10, 100)]);
    render(
      <TrendsReport
        games={[entry('a', report), entry('b', report)]}
        cachedReports={new Map([['a', report]])}
        onReportBuilt={() => {}}
        historyReaches29={false}
        onClose={() => {}}
      />,
    );
    expect(screen.getByTestId('trends-lens-picker')).toBeInTheDocument();
  });
});
