/** Checks the coaching panel and the full report it embeds. */

// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  COLS,
  emptyBoard,
  encodeBoard,
  enumerateResting,
  type Grid,
  holes,
  lockAndClear,
  type RestingPlacement,
  ROWS,
} from '@trainer/core';

import { AnalysisView } from '../analysis/AnalysisView.js';
import type { AnalysisEngine, ExtractedPlacement } from '../analysis/index.js';
import { coachingCopy, DRILL_ROUTE, topRecommendationLine } from '../copy/coaching.js';
import { proCopy } from '../copy/pro.js';
import {
  type CoachReport,
  type EvidenceGrade,
  recommendationExample,
  topRecommendation,
} from './build-report.js';
import { CoachReportBody } from './CoachingReport.js';
import {
  type FiveTapStats,
  type GameStats,
  type GradedPlacement,
  LENSES,
  type SpeedReadinessData,
} from './index.js';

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

function fillCol(g: Grid, col: number, fromRow: number): Grid {
  for (let r = fromRow; r < 20; r++) g[r][col] = 1;
  return g;
}

function makeMiss(): GradedPlacement {
  const boardBefore = emptyBoard();
  const boardAfterPlayer = fillCol(emptyBoard(), 5, 15);
  const boardAfterBest = fillCol(emptyBoard(), 6, 17);
  const playerLanding: RestingPlacement = { rotation: 0, row: 15, col: 5 };
  const bestLanding: RestingPlacement = { rotation: 0, row: 17, col: 6 };
  return {
    placement: {
      index: 12,
      boardBefore,
      piece: 'L',
      nextPiece: 'I',
      level: 18,
      lines: 30,
      score: 1000,
      boardAfter: boardAfterPlayer,
      scoreAfter: 1000,
      spawnT: 0,
    },
    boardBefore,
    boardAfterPlayer,
    playerLanding,
    playerCleared: 0,
    bestLanding,
    boardAfterBest,
    bestCleared: 0,
    loss: 172.2,
    lossCapped: false,
    gradeNote: null,
    tier: 'notable',
    categories: ['avoidable hole'],
    wellKill: null,
    attribution: 'fingers',
    attributionWhy: "the piece's measured burst ran 15.0hz against a declared 20hz",
    scrambled: false,
  };
}

function makeReport(overrides: Partial<CoachReport> = {}): CoachReport {
  return {
    label: 'Solo · L18 · 33,060',
    lens: LENSES[0],
    evidenceGrade: 'none',
    hzReadRate: null,
    firstT: null,
    graded: [],
    execs: [],
    escapes: [],
    judged: [],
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

afterEach(cleanup);

describe('CoachReportBody', () => {
  it('renders the habit list with a working Train this link', () => {
    const miss = makeMiss();
    const report = makeReport({
      graded: [miss],
      judged: [miss],
      studyBoards: [miss],
      topCategories: [{ category: 'avoidable hole', count: 1 }],
      biggestMiss: miss,
    });
    const onFocusTags = vi.fn();
    render(<CoachReportBody report={report} historyReaches29={false} onFocusTags={onFocusTags} />);

    expect(screen.getByTestId('coach-habit-avoidable hole')).toBeInTheDocument();
    const trainButton = screen.getByTestId('coach-train-avoidable hole');
    trainButton.click();
    expect(onFocusTags).toHaveBeenCalledWith(['clean-stacking']);
  });

  it('renders the move list with real boards, each carrying a next-piece box', () => {
    const miss = makeMiss();
    const report = makeReport({
      graded: [miss],
      judged: [miss],
      studyBoards: [miss],
      topCategories: [{ category: 'avoidable hole', count: 1 }],
    });
    render(<CoachReportBody report={report} historyReaches29={false} />);

    const move = screen.getByTestId('coach-move-12');
    expect(move).toBeInTheDocument();
    expect(screen.getAllByTestId('next-piece')).toHaveLength(2);
  });

  it('renders the five-tap rows in the stats table', () => {
    const report = makeReport({
      fiveTaps: {
        cameUp: { whole: 4, bySegment: { 'pre-transition': 1, '19-28': 3, '29+': null } },
        attempted: { whole: 3, bySegment: { 'pre-transition': 1, '19-28': 2, '29+': null } },
        landed: { whole: 2, bySegment: { 'pre-transition': 1, '19-28': 1, '29+': null } },
      },
    });
    render(<CoachReportBody report={report} historyReaches29={false} />);
    expect(screen.getByText(coachingCopy.fiveTapsCameUpRow)).toBeInTheDocument();
    const landedRow = screen.getByText(coachingCopy.fiveTapsLandedRow).closest('tr')!;
    expect(landedRow).toHaveTextContent('2 of 3');
    expect(landedRow).toHaveTextContent('1 of 2');
  });

  it.each<[EvidenceGrade, string]>([
    ['display', '97'],
    ['native', coachingCopy.evidenceNativeLabel],
    ['none', coachingCopy.evidenceNoneLabel],
  ])('reads the evidence grade for %s', (evidenceGrade, expectedText) => {
    const report = makeReport({
      evidenceGrade,
      hzReadRate: evidenceGrade === 'display' ? 0.97 : null,
    });
    render(<CoachReportBody report={report} historyReaches29={false} />);
    expect(screen.getByTestId('coach-evidence-grade')).toHaveTextContent(new RegExp(expectedText));
  });

  it('shows the engine column in the Digging back out table, saying whether it topped out or was still digging', () => {
    const report = makeReport({
      escapes: [
        {
          pieceIndex: 40,
          kind: 'burned 2',
          playerPieces: 7,
          enginePieces: 3,
          engineToppedOut: false,
        },
        {
          pieceIndex: 60,
          kind: 'burned 1',
          playerPieces: 30,
          enginePieces: null,
          engineToppedOut: false,
        },
        {
          pieceIndex: 80,
          kind: 'covered holes',
          playerPieces: null,
          enginePieces: null,
          engineToppedOut: true,
        },
      ],
    });
    render(<CoachReportBody report={report} historyReaches29={false} />);

    expect(screen.getByText(coachingCopy.columnYouTook)).toBeInTheDocument();
    expect(screen.getByText(coachingCopy.columnEngineNeeded)).toBeInTheDocument();
    const recovered = screen.getByText('Burned 2').closest('tr')!;
    expect(Array.from(recovered.querySelectorAll('td')).map((c) => c.textContent)).toEqual([
      '40',
      'Burned 2',
      '7',
      '3',
    ]);
    const never = screen.getByText('Covered holes').closest('tr')!;
    expect(Array.from(never.querySelectorAll('td')).map((c) => c.textContent)).toEqual([
      '80',
      'Covered holes',
      coachingCopy.neverRecoveredValue,
      coachingCopy.engineToppedOutValue,
    ]);
    const digging = screen.getByText('Burned 1').closest('tr')!;
    expect(digging).toHaveTextContent(coachingCopy.engineStillDiggingValue);
  });

  it('hides the 29-speed read when neither history nor this game reaches 29', () => {
    render(<CoachReportBody report={makeReport()} historyReaches29={false} />);
    expect(screen.queryByText(coachingCopy.readiness29Intro)).not.toBeInTheDocument();
    expect(screen.queryByText(coachingCopy.readiness29NoHeld)).not.toBeInTheDocument();
    // The 19-speed read still stands.
    expect(screen.getByText(coachingCopy.readiness19Intro(false))).toBeInTheDocument();
  });

  it('shows the 29-speed read for a player whose recorded games reach 29', () => {
    render(<CoachReportBody report={makeReport()} historyReaches29 />);
    expect(screen.getByText(coachingCopy.readiness29Intro)).toBeInTheDocument();
  });

  it('shows the 29-speed read when the analyzed game itself reaches 29, whatever history says', () => {
    const report = makeReport({ readiness: { ...baseReadiness(), at29: 12 } });
    render(<CoachReportBody report={report} historyReaches29={false} />);
    expect(screen.getByText(coachingCopy.readiness29Intro)).toBeInTheDocument();
  });
});

/** Flattens a Grid into the 200-cell occupancy array ExtractedPlacement stores. */
function flatten(grid: Grid): Uint8Array {
  const out = new Uint8Array(ROWS * COLS);
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) out[r * COLS + c] = grid[r][c] ? 1 : 0;
  return out;
}

function fillRows(g: Grid, r0: number, r1: number, cols: number[]): Grid {
  for (let r = r0; r <= r1; r++) for (const c of cols) g[r][c] = 1;
  return g;
}

/** True 200-char board string for `board` (the wire format AnalysisEngine speaks). */
function toBoardKey(board: ArrayLike<number>): string {
  let s = '';
  for (let i = 0; i < ROWS * COLS; i++) s += board[i] ? '1' : '0';
  return s;
}

function avoidableHoleGame(): { placements: ExtractedPlacement[]; engine: AnalysisEngine } {
  const before = fillRows(emptyBoard(), 19, 19, [0, 1, 2, 3, 4, 6, 7, 8, 9]);
  const playerLanding = enumerateResting(before, 'L').find((p) => {
    const res = lockAndClear(before, 'L', p);
    return res.cleared === 0 && holes(res.board) > holes(before);
  })!;
  const bestLanding = enumerateResting(before, 'L').find((p) => {
    const res = lockAndClear(before, 'L', p);
    return res.cleared === 0 && holes(res.board) <= holes(before);
  })!;
  const playerAfter = lockAndClear(before, 'L', playerLanding).board;
  const bestAfter = lockAndClear(before, 'L', bestLanding).board;
  const beforeKey = encodeBoard(before);

  const placements: ExtractedPlacement[] = [
    {
      index: 1,
      boardBefore: flatten(before),
      piece: 'L',
      nextPiece: null,
      level: 18,
      lines: 0,
      score: 0,
      boardAfter: flatten(playerAfter),
      scoreAfter: 0,
      frame: 0,
    },
  ];

  const engine: AnalysisEngine = {
    bestMove(query) {
      if (query.currentPiece === 'L' && toBoardKey(query.board) === beforeKey) {
        return { resultingBoard: encodeBoard(bestAfter) };
      }
      return { resultingBoard: null };
    },
    rateMove(query) {
      if (query.currentPiece === 'L' && toBoardKey(query.board) === beforeKey) {
        return { playerValue: 0, bestValue: 150 };
      }
      return { playerValue: 0, bestValue: 0 };
    },
    topMoves() {
      return [];
    },
  };

  return { placements, engine };
}

describe('AnalysisView coaching panel', () => {
  it('auto-builds with no button, leaves readiness on the rail, and expands/collapses the full report (Pro viewer)', async () => {
    const user = userEvent.setup();
    const { placements, engine } = avoidableHoleGame();
    render(
      <AnalysisView
        label="Solo · L18 · 0"
        placements={placements}
        startLevel={18}
        engine={engine}
        isPro
        onClose={() => {}}
      />,
    );

    // The retired button never renders: the report generates on its own.
    expect(screen.queryByRole('button', { name: 'Coaching report' })).not.toBeInTheDocument();

    expect(await screen.findByTestId('coach-panel-readiness')).toHaveTextContent(
      coachingCopy.readinessGapNo19Play,
    );
    expect(screen.queryByTestId('coach-panel-verdict')).not.toBeInTheDocument();
    expect(screen.queryByTestId('coach-panel-leak')).not.toBeInTheDocument();

    // Collapsed by default: no full-report section renders yet.
    expect(screen.queryByText(coachingCopy.workOnThisTitle)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: coachingCopy.expandReportButton }));
    expect(screen.getByText(coachingCopy.workOnThisTitle)).toBeInTheDocument();
    expect(screen.getByTestId('coach-habit-avoidable hole')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: coachingCopy.collapseReportButton }));
    expect(screen.queryByText(coachingCopy.workOnThisTitle)).not.toBeInTheDocument();
  });

  it('walls the full report for a free viewer: readiness stays, the expand seam is the Pro gate', async () => {
    const user = userEvent.setup();
    const { placements, engine } = avoidableHoleGame();
    const onSeePro = vi.fn();
    render(
      <AnalysisView
        label="Solo · L18 · 0"
        placements={placements}
        startLevel={18}
        engine={engine}
        onSeePro={onSeePro}
        onClose={() => {}}
      />,
    );

    // The free lead still lands: the readiness line is not gated.
    expect(await screen.findByTestId('coach-panel-readiness')).toHaveTextContent(
      coachingCopy.readinessGapNo19Play,
    );
    expect(
      screen.queryByRole('button', { name: coachingCopy.expandReportButton }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(coachingCopy.workOnThisTitle)).not.toBeInTheDocument();
    expect(screen.getByTestId('pro-gate')).toHaveTextContent(proCopy.coachGateHeading);

    await user.click(screen.getByRole('button', { name: proCopy.seeProButton }));
    expect(onSeePro).toHaveBeenCalled();
  });

  it('renders no coaching panel while the engine has not loaded (no crash, no button)', () => {
    render(
      <AnalysisView
        label="Solo · L18 · 5,180"
        placements={avoidableHoleGame().placements}
        startLevel={18}
        onClose={() => {}}
      />,
    );
    expect(screen.queryByTestId('coach-panel')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Coaching report' })).not.toBeInTheDocument();
  });
});

describe('the single top recommendation', () => {
  it('stays clean when nothing graded as a mistake', () => {
    const rec = topRecommendation(makeReport());
    expect(rec).toEqual({ kind: 'clean' });
    expect(topRecommendationLine(rec)).toBe(coachingCopy.cleanGameMessage);
  });

  it('reads all-scramble when every graded miss was past saving', () => {
    const miss = makeMiss();
    const rec = topRecommendation(makeReport({ graded: [miss], judged: [] }));
    expect(rec).toEqual({ kind: 'all-scramble' });
    expect(topRecommendationLine(rec)).toBe(coachingCopy.allScrambleMessage);
  });

  it('leads with the habit when it repeats (two or more instances)', () => {
    const misses = [makeMiss(), makeMiss(), makeMiss()];
    const rec = topRecommendation(
      makeReport({
        graded: misses,
        judged: misses,
        topCategories: [{ category: 'covered the well', count: 3 }],
        biggestMiss: misses[0],
      }),
    );
    expect(rec).toEqual({ kind: 'habit', category: 'covered the well', count: 3 });
    expect(topRecommendationLine(rec)).toBe('Covered the well 3 times.');
  });

  it('shows a habit made on a low stack, not a last-ditch piece or another kind of miss', () => {
    const at = (
      index: number,
      loss: number,
      categories: GradedPlacement['categories'],
      stackTop = 19,
    ) => {
      const miss = makeMiss();
      const boardBefore = fillRows(emptyBoard(), stackTop, 19, [0]);
      return { ...miss, loss, categories, boardBefore, placement: { ...miss.placement, index } };
    };
    const judged = [
      at(5, 120, ['avoidable hole']),
      at(9, 300, ['avoidable hole']),
      at(20, 350, ['better shape']),
      at(40, 900, ['avoidable hole'], 4),
    ];
    const report = makeReport({
      graded: judged,
      judged,
      topCategories: [{ category: 'avoidable hole', count: 3 }],
      biggestMiss: judged[3],
    });
    expect(recommendationExample(report, topRecommendation(report))).toBe(9);
    expect(recommendationExample(report, { kind: 'clean' })).toBeNull();
    // A habit that only ever fired on a high stack still gets an example.
    const highOnly = { ...report, judged: [judged[3]] };
    expect(recommendationExample(highOnly, topRecommendation(report))).toBe(40);
  });

  it('falls to the single biggest miss when the top habit fired only once', () => {
    const miss = makeMiss();
    const rec = topRecommendation(
      makeReport({
        graded: [miss],
        judged: [miss],
        topCategories: [{ category: 'avoidable hole', count: 1 }],
        biggestMiss: miss,
      }),
    );
    // A once-only category is not yet a habit: the concrete placement leads.
    expect(rec).toEqual({
      kind: 'biggest-miss',
      pieceIndex: 12,
      tier: 'notable',
      category: 'avoidable hole',
    });
    expect(topRecommendationLine(rec)).toBe(
      'Your biggest mistake was piece 12: an avoidable hole.',
    );
  });

  it('leads with the biggest miss when no named habit cleared the bar', () => {
    const miss = makeMiss();
    // Every judged miss was shape-only, so no habit sits in topCategories.
    const rec = topRecommendation(
      makeReport({ graded: [miss], judged: [miss], topCategories: [], biggestMiss: miss }),
    );
    expect(rec.kind).toBe('biggest-miss');
  });

  it('promotes the headline to the top banner, above the scrub, with a Train this link', async () => {
    const user = userEvent.setup();
    const { placements, engine } = avoidableHoleGame();
    const onFocusTags = vi.fn();
    render(
      <AnalysisView
        label="Solo · L18 · 0"
        placements={placements}
        startLevel={18}
        engine={engine}
        onFocusTags={onFocusTags}
        onClose={() => {}}
      />,
    );

    // One miss, so the lead is the concrete biggest miss (piece 1), not a habit.
    const line = await screen.findByTestId('analysis-lead-line');
    expect(line).toHaveTextContent('Your biggest mistake was piece 1: an avoidable hole.');
    expect(screen.getByText(coachingCopy.topRecEyebrow)).toBeInTheDocument();
    expect(line).not.toHaveTextContent(/finger|choice|tap/i);

    expect(screen.getByTestId('analysis-lead-example')).toHaveTextContent(
      coachingCopy.showMissButton,
    );

    // The banner's Train this opens Drill on the category's mapped tag family.
    await user.click(screen.getByTestId('analysis-lead-train'));
    expect(onFocusTags).toHaveBeenCalledWith(DRILL_ROUTE['avoidable hole']);
  });
});
