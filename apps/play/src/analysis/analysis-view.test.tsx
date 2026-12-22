/** The rebuilt Analysis view, at the DOM level. */

// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createNesGame, FRAME_MS } from '@trainer/game';

import { DEFAULT_BINDINGS } from '../board/index.js';
import type { ReplayStream } from '../capture/index.js';
import { analysisCopy } from '../copy/analysis.js';
import { PrefsProvider } from '../prefs/index.js';
import { AnalysisView } from './AnalysisView.js';
import { type AnalysisEngine, RateRefusedError, type TopMove } from './engine.js';
import { type ExtractedPlacement, extractPlacements } from './extract.js';

import '@testing-library/jest-dom/vitest';

function board(cells: number[], group = 1): Uint8Array {
  const b = new Uint8Array(200);
  for (const i of cells) b[i] = group;
  return b;
}

/** A two-piece game: piece 1 places, piece 2 is the final placement. */
function twoPlacements(): ExtractedPlacement[] {
  const first: ExtractedPlacement = {
    index: 1,
    boardBefore: board([]),
    piece: 'T',
    nextPiece: 'I',
    level: 18,
    lines: 120,
    score: 5_000,
    boardAfter: board([190, 191, 192, 181]),
    scoreAfter: 5_120,
    frame: 90,
  };
  const second: ExtractedPlacement = {
    index: 2,
    boardBefore: first.boardAfter,
    piece: 'I',
    nextPiece: 'J',
    level: 18,
    lines: 121,
    score: 5_120,
    boardAfter: board([190, 191, 192, 181, 170, 171, 172, 173]),
    scoreAfter: 5_180,
    frame: 300,
    gapBefore: 'feed dropout',
  };
  return [first, second];
}

function renderView(placements = twoPlacements()) {
  return render(
    <AnalysisView
      label="Solo · L18 · 5,180"
      placements={placements}
      startLevel={18}
      onClose={() => {}}
    />,
  );
}

/** A minimal `AnalysisEngine` double: every op is stubbed, overridable per test. */
function fakeEngine(overrides: Partial<AnalysisEngine> = {}): AnalysisEngine {
  return {
    rateMove: () => ({ playerValue: 80, bestValue: 100 }),
    topMoves: () => [],
    bestMove: () => ({ resultingBoard: null }),
    ...overrides,
  };
}

function topMove(overrides: Partial<TopMove> = {}): TopMove {
  return {
    firstPlacement: [0, 0, 0],
    playoutScore: 0,
    breakdown: {},
    ...overrides,
  };
}

function renderWithEngine(engine: AnalysisEngine, placements = twoPlacements()) {
  return render(
    <AnalysisView
      label="Solo · L18 · 5,180"
      placements={placements}
      startLevel={18}
      engine={engine}
      onClose={() => {}}
    />,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('AnalysisView full-chrome board', () => {
  it('renders one NES screen that shows the spawn state until a row is selected', () => {
    renderView();

    // Nothing selected: the board shows the piece as it arrived, not the played placement.
    expect(screen.getByText('LINES-120')).toBeInTheDocument();
    expect(screen.getByTestId('bcast-score')).toHaveTextContent('005000');
    expect(screen.getByTestId('bcast-level')).toHaveTextContent('18');
    expect(screen.getByTestId('next-piece')).toBeInTheDocument();

    // The retired toggle and better-line button never render.
    expect(screen.queryByRole('button', { name: 'Show the better line' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'At spawn' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Your move' })).not.toBeInTheDocument();

    expect(screen.getByTestId('loss-strip')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Find my worst moments' })).not.toBeInTheDocument();
  });

  it('clamps the transport at both ends and jumps with the end buttons', async () => {
    const user = userEvent.setup();
    renderView();

    const first = screen.getByRole('button', { name: 'first piece' });
    const prev = screen.getByRole('button', { name: 'previous piece' });
    const next = screen.getByRole('button', { name: 'next piece' });
    const last = screen.getByRole('button', { name: 'last piece' });

    expect(first).toBeDisabled();
    expect(prev).toBeDisabled();
    expect(screen.getByText('Piece').parentElement!).toHaveTextContent('1/2');

    await user.click(last);
    expect(screen.getByText('Piece').parentElement!).toHaveTextContent('2/2');
    expect(next).toBeDisabled();
    expect(last).toBeDisabled();

    expect(screen.getByText('LINES-121')).toBeInTheDocument();

    expect(screen.getByTestId('analysis-gap')).toHaveTextContent('feed dropout');
    expect(screen.getByTestId('analysis-gap-slot')).toContainElement(
      screen.getByTestId('analysis-gap'),
    );

    await user.click(first);
    expect(screen.getByText('Piece').parentElement!).toHaveTextContent('1/2');
    expect(screen.getByTestId('analysis-gap-slot')).toBeInTheDocument();
    expect(screen.queryByTestId('analysis-gap')).not.toBeInTheDocument();
  });

  it('shows the empty next well for a capture placement with unknown next', () => {
    const placements = twoPlacements();
    placements[1] = { ...placements[1], nextPiece: null };
    renderView(placements);
    const view = screen.getByTestId('analysis-view');
    within(view).getByRole('button', { name: 'last piece' }).click();
    expect(screen.queryByTestId('next-piece')).toBeInTheDocument();
  });
});

describe('AnalysisView frame-level seek past the last reconstructed piece', () => {
  function truncatedConsoleGame() {
    const stack = [190, 191, 192, 181];
    const frames = Array.from({ length: 10 }, (_, k) => ({
      t: k * 100,
      board: board(k < 4 ? stack : [...stack, 150 + k]),
      next: 'I' as ReplayStream['frames'][number]['next'],
      score: k < 4 ? 5_000 : 9_000,
      lines: k < 4 ? 120 : 200,
      level: 18,
    }));
    const stream: ReplayStream = { v: 3, startLevel: 18, frames };
    const placements = twoPlacements().map((p, i) => ({ ...p, frame: i === 0 ? 1 : 3 }));
    return { stream, placements };
  }

  it('scrubs over the whole saved stream and shows the raw board past the pieces', () => {
    const { stream, placements } = truncatedConsoleGame();
    render(
      <AnalysisView
        label="Console · L18"
        placements={placements}
        startLevel={18}
        replay={stream}
        onClose={() => {}}
      />,
    );

    // The scrub covers the full stream, not just the reconstructed pieces.
    const slider = screen.getByRole('slider');
    expect(slider).toHaveAttribute('max', '9');

    fireEvent.change(slider, { target: { value: '9' } });
    expect(screen.getByText('LINES-200')).toBeInTheDocument();
    expect(screen.getByTestId('bcast-score')).toHaveTextContent('009000');
    expect(screen.getByText('Piece').parentElement!).toHaveTextContent('2/2');
    expect(screen.getByTestId('next-piece')).toBeInTheDocument();

    // Seeking back inside the reconstructed stretch returns the per-piece view.
    fireEvent.change(slider, { target: { value: '1' } });
    expect(screen.getByText('LINES-120')).toBeInTheDocument();
    expect(screen.getByText('Piece').parentElement!).toHaveTextContent('1/2');
  });
});

/** A gravity-only browser game: options + full input log, a real frame source. */
function gravityGame(seed: string, startLevel: number) {
  const game = createNesGame({ seed, startLevel });
  const inputs: number[] = [];
  while (!game.state().gameOver && inputs.length < 200_000) {
    game.advanceFrame(0);
    inputs.push(0);
  }
  return { seed, startLevel, inputs: Uint8Array.from(inputs) };
}

describe('AnalysisView real-time playback', () => {
  it('offers Play for a game with a frame source and toggles to Pause', async () => {
    // Stub rAF so clicking Play flips state deterministically without the loop advancing frames
    // mid-assertion.
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const user = userEvent.setup();
    const g = gravityGame('CAFE01', 18);
    render(
      <AnalysisView
        label="Solo · L18"
        options={{ seed: g.seed, startLevel: g.startLevel }}
        inputs={g.inputs}
        onClose={() => {}}
      />,
    );

    expect(screen.getByTestId('frame-value')).toHaveTextContent('0.0');
    expect(screen.getByTestId('frame-value').parentElement).toHaveTextContent(/frame 0\.0 \/ \d+/);

    await user.click(screen.getByRole('button', { name: 'play' }));
    expect(screen.getByRole('button', { name: 'pause' })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('shows no Play control for a placements-only recording', () => {
    renderView();
    expect(screen.queryByRole('button', { name: 'play' })).not.toBeInTheDocument();
  });

  it('pauses onto the current piece shown as placed, not its spawn state', async () => {
    // Pause now selects the played placement so the piece that was falling shows as placed.
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const user = userEvent.setup();
    const g = gravityGame('CAFE01', 18);
    render(
      <AnalysisView
        label="Solo · L18"
        options={{ seed: g.seed, startLevel: g.startLevel }}
        inputs={g.inputs}
        onClose={() => {}}
      />,
    );

    expect(screen.getByTestId('analysis-view')).toHaveAttribute('data-selection', 'spawn');
    await user.click(screen.getByRole('button', { name: 'play' }));
    await user.click(screen.getByRole('button', { name: 'pause' }));
    expect(screen.getByTestId('analysis-view')).toHaveAttribute('data-selection', 'yours');

    await user.click(screen.getByRole('button', { name: 'next piece' }));
    expect(screen.getByTestId('analysis-view')).toHaveAttribute('data-selection', 'spawn');
    vi.unstubAllGlobals();
  });
});

describe('AnalysisView pause lands on the placed moment (owner, 2026-07-23)', () => {
  let now = 0;
  let rafQueue: FrameRequestCallback[] = [];

  function flushRaf() {
    const cbs = rafQueue;
    rafQueue = [];
    for (const cb of cbs) cb(now);
  }

  function readFrame(): number {
    return Number(screen.getByTestId('frame-value').textContent);
  }

  beforeEach(() => {
    now = 0;
    rafQueue = [];
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {
      rafQueue = [];
    });
    vi.spyOn(performance, 'now').mockImplementation(() => now);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('snaps the playhead to the placed state so resume continues forward, never rewinding', () => {
    // The board shows the piece where it was placed, and Play carries on from there.
    const g = gravityGame('CAFE01', 18);
    const placements = extractPlacements({ seed: g.seed, startLevel: g.startLevel }, g.inputs);
    render(
      <AnalysisView
        label="Solo · L18"
        options={{ seed: g.seed, startLevel: g.startLevel }}
        inputs={g.inputs}
        onClose={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'play' }));
    // Advance ~1.5s of playback in frame-sized ticks.
    for (let t = 16; t <= 1500; t += 16) {
      now = t;
      flushRaf();
    }
    const at = Math.floor(readFrame());
    expect(at).toBeGreaterThan(30);

    fireEvent.click(screen.getByRole('button', { name: 'pause' }));

    let falling = 0;
    for (let k = 0; k < placements.length; k++) if (placements[k].frame <= at) falling = k;
    const watchedMs = (at - placements[falling].frame) * FRAME_MS;
    const land = watchedMs < 200 && falling > 0 ? falling - 1 : falling;
    const placedFrame =
      land + 1 < placements.length ? placements[land + 1].frame - 1 : g.inputs.length;

    expect(readFrame()).toBe(placedFrame);
    expect(screen.getByTestId('analysis-view')).toHaveAttribute('data-selection', 'yours');
    expect(screen.getByText('Piece').parentElement!).toHaveTextContent(`${land + 1}/`);

    // Resume continues forward from the placed moment, never backward.
    fireEvent.click(screen.getByRole('button', { name: 'play' }));
    now = 2000;
    flushRaf();
    expect(readFrame()).toBeGreaterThan(placedFrame);
  });
});

describe('AnalysisView background-tab playback', () => {
  let now = 0;
  let rafQueue: FrameRequestCallback[] = [];
  let hidden = false;

  function flushRaf() {
    const cbs = rafQueue;
    rafQueue = [];
    for (const cb of cbs) cb(now);
  }

  function setHidden(value: boolean) {
    hidden = value;
    document.dispatchEvent(new Event('visibilitychange'));
  }

  /** The readout's frame number, e.g. 5 from its dedicated fixed-width node. */
  function readFrame(): number {
    return Number(screen.getByTestId('frame-value').textContent);
  }

  beforeEach(() => {
    now = 0;
    rafQueue = [];
    hidden = false;
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {
      rafQueue = [];
    });
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('freezes the playhead while the tab is hidden, then resumes normal pacing on return', () => {
    const g = gravityGame('CAFE01', 18);
    render(
      <AnalysisView
        label="Solo · L18"
        options={{ seed: g.seed, startLevel: g.startLevel }}
        inputs={g.inputs}
        onClose={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'play' }));

    now = 200;
    flushRaf();
    const beforeHide = readFrame();
    expect(beforeHide).toBeGreaterThan(0);

    // Hidden: background: 'pause' drops every interval tick entirely, no matter how long the tab
    // stays backgrounded.
    setHidden(true);
    now = 60_200;
    vi.advanceTimersByTime(60_000);
    expect(readFrame()).toBe(beforeHide);

    setHidden(false);
    now = 60_250;
    flushRaf();
    const afterReturn = readFrame();
    expect(afterReturn).toBeGreaterThan(beforeHide);
    expect(afterReturn - beforeHide).toBeLessThan(10);
  });
});

describe('AnalysisView practice this seed', () => {
  it('surfaces a clone game seed and launches a solo run on it', async () => {
    const user = userEvent.setup();
    const onPracticeSeed = vi.fn();
    const g = gravityGame('CAFE01', 18);
    render(
      <AnalysisView
        label="Solo · L18"
        options={{ seed: g.seed, startLevel: g.startLevel }}
        inputs={g.inputs}
        onPracticeSeed={onPracticeSeed}
        onClose={() => {}}
      />,
    );

    expect(screen.getByText('Seed CAFE01')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Practice this seed' }));
    expect(onPracticeSeed).toHaveBeenCalledWith('CAFE01', 18);
  });

  it('shows no seed (and no Practice) for a short console capture', () => {
    renderView();
    expect(screen.queryByTestId('analysis-seed')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Practice this seed' })).not.toBeInTheDocument();
  });
});

describe('AnalysisView default grading lens', () => {
  it('opens the lens on the profile default, and a session override never persists', async () => {
    const user = userEvent.setup();
    const changeAnalysisLens = vi.fn();
    render(
      <PrefsProvider
        bindings={DEFAULT_BINDINGS}
        muted={false}
        analysisLens="X."
        changeAnalysisLens={changeAnalysisLens}
      >
        <AnalysisView
          label="Solo · L18 · 5,180"
          placements={twoPlacements()}
          startLevel={18}
          onClose={() => {}}
        />
      </PrefsProvider>,
    );

    // The dropdown opens on the player's saved default (30Hz roll), not DAS.
    const select = screen.getByRole('combobox') as HTMLSelectElement;
    expect(select).toHaveValue('X.');
    expect(select.selectedOptions[0]).toHaveTextContent('30Hz roll');

    await user.selectOptions(select, 'X...');
    expect(select).toHaveValue('X...');
    expect(changeAnalysisLens).not.toHaveBeenCalled();
  });

  it('falls back to DAS when no lens preference is provided', () => {
    render(
      <PrefsProvider bindings={DEFAULT_BINDINGS} muted={false}>
        <AnalysisView
          label="Solo · L18 · 5,180"
          placements={twoPlacements()}
          startLevel={18}
          onClose={() => {}}
        />
      </PrefsProvider>,
    );
    expect(screen.getByRole('combobox')).toHaveValue('X.....');
  });
});

describe('AnalysisView top-5 placement list', () => {
  // twoPlacements[0] is a T piece dropped rot-2 at column 0, boardBefore empty.
  const PLAYED_PLACEMENT: readonly [number, number, number] = [2, -4, 19];
  const ELSEWHERE: readonly [number, number, number] = [0, 0, 0];
  // Distinct non-matching placements: the list collapses repeated first placements now, so each
  // fixture row needs its own.
  const ELSEWHERE_2: readonly [number, number, number] = [0, 1, 0];
  const ELSEWHERE_3: readonly [number, number, number] = [0, 2, 0];

  it('renders the top-5 rows best-first with point deltas', () => {
    const engine = fakeEngine({
      topMoves: () => [
        topMove({ firstPlacement: ELSEWHERE, playoutScore: 100 }),
        topMove({ firstPlacement: ELSEWHERE_2, playoutScore: 90 }),
        topMove({ firstPlacement: ELSEWHERE_3, playoutScore: 70 }),
      ],
    });
    renderWithEngine(engine);

    const rows = screen.getAllByTestId('top-move-row');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent(analysisCopy.stateBestLabel);
    expect(rows[1]).toHaveTextContent(analysisCopy.rowLossPts(10));
    expect(rows[2]).toHaveTextContent(analysisCopy.rowLossPts(30));

    expect(rows[0]).toHaveTextContent(analysisCopy.rowWhere(false, 5, 7));
  });

  it('says where the lost points went, in players words, adding up to the verdict', async () => {
    const engine = fakeEngine({
      rateMove: () => ({
        playerValue: 0,
        bestValue: 100,
        breakdown: { surface: 28, hole: -50, tetrisReady: 6 },
      }),
      topMoves: () => [
        topMove({
          firstPlacement: ELSEWHERE,
          playoutScore: 100,
          breakdown: { surface: 30, tetrisReady: 6, coveredWell: -2 },
        }),
      ],
    });
    renderWithEngine(engine);

    const rows = await screen.findAllByTestId('loss-reason');
    expect(rows.map((r) => r.textContent)).toEqual([
      'Holes−50',
      'Next few pieces−50',
      'Surface shape−2',
      'Won back elsewhere+2',
    ]);
    expect(screen.getByTestId('analysis-headline')).toHaveTextContent('−100 pts');
    // The receipt replaces the two raw totals, so one number leads the slot.
    expect(screen.getByTestId('analysis-headline')).not.toHaveTextContent('Your ');
  });

  it('keeps the raw values when the engine sends no reasons', async () => {
    renderWithEngine(fakeEngine({ topMoves: () => [topMove({ firstPlacement: ELSEWHERE })] }));
    expect(await screen.findByTestId('analysis-headline')).toHaveTextContent('Your 80.0');
    expect(screen.queryByTestId('loss-reason')).not.toBeInTheDocument();
  });

  it('highlights the played move in place when it makes the top 5', () => {
    const engine = fakeEngine({
      topMoves: () => [
        topMove({ firstPlacement: ELSEWHERE, playoutScore: 100 }),
        topMove({ firstPlacement: PLAYED_PLACEMENT, playoutScore: 90 }),
        topMove({ firstPlacement: ELSEWHERE_3, playoutScore: 70 }),
      ],
    });
    renderWithEngine(engine);

    const rows = screen.getAllByTestId('top-move-row');
    expect(rows[1]).toHaveTextContent(analysisCopy.stateAfterLabel);
    expect(rows[1]).toHaveClass('is-player');
    expect(rows[0]).not.toHaveClass('is-player');
    expect(rows[2]).not.toHaveClass('is-player');
    expect(screen.queryByTestId('top-move-yours')).not.toBeInTheDocument();
  });

  it('keeps the top-5 list and says why when the played move is beyond the engine reach', () => {
    // The engine can't rate this tuck but can still list the best moves.
    const engine = fakeEngine({
      rateMove: () => {
        throw new RateRefusedError('played-move-unreachable', 'Error: player move not found');
      },
      topMoves: () => [
        topMove({ firstPlacement: ELSEWHERE, playoutScore: 100 }),
        topMove({ firstPlacement: ELSEWHERE_2, playoutScore: 90 }),
      ],
    });
    renderWithEngine(engine);

    expect(screen.getByText(analysisCopy.unreachableMoveLabel)).toBeInTheDocument();
    expect(screen.getAllByTestId('top-move-row')).toHaveLength(2);
    expect(screen.queryByTestId('severity-chip')).not.toBeInTheDocument();
  });

  it('rates an unreachable maneuver from the resulting boards and says how', () => {
    // It can't rate the tuck directly, but it can rate the boards after it.
    const engine = fakeEngine({
      rateMove: (q) => {
        if (q.nextPiece !== null) {
          throw new RateRefusedError('played-move-unreachable', 'Error: player move not found');
        }
        return { playerValue: q.board[3] ? 90 : 40, bestValue: 0 };
      },
      bestMove: (q) => {
        let s = '';
        for (let i = 0; i < 200; i++) s += q.board[i] ? '1' : '0';
        return { resultingBoard: s };
      },
      topMoves: () => [topMove({ firstPlacement: ELSEWHERE, playoutScore: 100 })],
    });
    renderWithEngine(engine);

    expect(screen.getByTestId('severity-chip')).toBeInTheDocument();
    expect(screen.getByText(analysisCopy.maneuverValuedNote)).toBeInTheDocument();
    expect(screen.queryByText(analysisCopy.unreachableMoveLabel)).not.toBeInTheDocument();
    expect(screen.getByTestId('top-move-yours')).toHaveTextContent(analysisCopy.rowUnrankedPts);
  });

  it('words a doomed placement instead of printing the dead sentinel', () => {
    const engine = fakeEngine({
      rateMove: () => ({ playerValue: -1000000000.0, bestValue: 11.4 }),
      topMoves: () => [topMove({ firstPlacement: ELSEWHERE, playoutScore: 100 })],
    });
    renderWithEngine(engine);

    expect(screen.getByText(analysisCopy.doomedNote)).toBeInTheDocument();
    expect(screen.getByText(analysisCopy.doomedLabel)).toBeInTheDocument();
    expect(screen.getByTestId('top-move-yours')).toHaveTextContent(analysisCopy.rowDoomedPts);
    expect(screen.queryByText(/-1000000000/)).not.toBeInTheDocument();
  });

  it('keeps the game-ends wording for the topout piece with no legal moves', () => {
    const engine = fakeEngine({
      rateMove: () => {
        throw new RateRefusedError('position-over', 'Error: no legal moves found');
      },
      topMoves: () => [],
    });
    renderWithEngine(engine);

    expect(screen.getByText(analysisCopy.unratedLabel)).toBeInTheDocument();
    expect(screen.queryByTestId('top-move-row')).not.toBeInTheDocument();
  });

  it('appends the played move as its own row when it misses the top 5', () => {
    const engine = fakeEngine({
      topMoves: () => [
        topMove({ firstPlacement: ELSEWHERE, playoutScore: 100 }),
        topMove({ firstPlacement: ELSEWHERE_2, playoutScore: 90 }),
      ],
    });
    renderWithEngine(engine);

    const yours = screen.getByTestId('top-move-yours');
    expect(yours).toHaveTextContent(analysisCopy.stateAfterLabel);
    expect(yours).toHaveTextContent(analysisCopy.rowWhere(false, 1, 3));
    for (const row of screen.getAllByTestId('top-move-row')) {
      expect(row).not.toHaveClass('is-player');
    }
  });

  // Two awaited drop animations can brush the 5s default budget on a loaded machine.
  it(
    'selects a row on click, flips aria-pressed, and settles that placement onto the board',
    { timeout: 15_000 },
    async () => {
      const user = userEvent.setup();
      // Row 19 is six cells short of full and the piece in hand is an I.
      const before = board([190, 191, 192, 193, 194, 195]);
      const placements: ExtractedPlacement[] = [
        {
          index: 1,
          boardBefore: before,
          piece: 'I',
          nextPiece: 'I',
          level: 18,
          lines: 120,
          score: 5_000,
          boardAfter: board([190, 191, 192, 193, 194, 195, 170, 171, 172, 173]),
          scoreAfter: 5_120,
          frame: 90,
        },
      ];
      const clearing: readonly [number, number, number] = [0, 3, 19];
      const open: readonly [number, number, number] = [0, -3, 17];
      const engine = fakeEngine({
        topMoves: () => [
          topMove({ firstPlacement: clearing, playoutScore: 100 }),
          topMove({ firstPlacement: open, playoutScore: 90 }),
        ],
      });
      renderWithEngine(engine, placements);

      const rows = screen.getAllByTestId('top-move-row');
      expect(rows[0]).toHaveAttribute('aria-pressed', 'false');

      // Extra time for a busy computer. The drop itself takes about 300ms.
      await user.click(rows[0]);
      expect(rows[0]).toHaveAttribute('aria-pressed', 'true');
      await waitFor(() => expect(screen.getByText('LINES-121')).toBeInTheDocument(), {
        timeout: 5000,
      });

      await user.click(rows[1]);
      expect(rows[0]).toHaveAttribute('aria-pressed', 'false');
      expect(rows[1]).toHaveAttribute('aria-pressed', 'true');
      await waitFor(() => expect(screen.getByText('LINES-120')).toBeInTheDocument(), {
        timeout: 5000,
      });
    },
  );

  it('resets the selection when navigating to another piece', async () => {
    const user = userEvent.setup();
    const engine = fakeEngine({
      topMoves: () => [topMove({ firstPlacement: ELSEWHERE, playoutScore: 100 })],
    });
    renderWithEngine(engine);

    const row = screen.getByTestId('top-move-row');
    await user.click(row);
    expect(row).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'next piece' }));
    for (const r of screen.getAllByTestId('top-move-row')) {
      expect(r).toHaveAttribute('aria-pressed', 'false');
    }
  });

  it('never renders the retired better-line button or the at-spawn/your-move toggle', () => {
    const engine = fakeEngine({ topMoves: () => [topMove({ playoutScore: 100 })] });
    renderWithEngine(engine);
    expect(screen.queryByRole('button', { name: 'Show the better line' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'At spawn' })).not.toBeInTheDocument();
  });

  it('collapses ranked entries that repeat a first placement', () => {
    const engine = fakeEngine({
      topMoves: () => [
        topMove({ firstPlacement: ELSEWHERE, playoutScore: 100 }),
        topMove({ firstPlacement: ELSEWHERE, playoutScore: 95 }),
        topMove({ firstPlacement: PLAYED_PLACEMENT, playoutScore: 90 }),
      ],
    });
    renderWithEngine(engine);

    const rows = screen.getAllByTestId('top-move-row');
    expect(rows).toHaveLength(2);
    // The played move still matches its (now second) row in place.
    expect(rows[1]).toHaveClass('is-player');
  });
});

describe('AnalysisView loss strip colors (owner, 2026-07-14)', () => {
  it('marks good pieces with a green baseline tick and keeps the cursor its own color', async () => {
    // Piece 1 rates clean, piece 2 rates a blunder.
    const engine = fakeEngine({
      rateMove: (q) => ({
        playerValue: q.currentPiece === 'T' ? 100 : 0,
        bestValue: 100 + (q.currentPiece === 'T' ? 0 : 400),
      }),
    });
    const { container } = renderWithEngine(engine);

    await waitFor(() => {
      expect(container.querySelectorAll('.loss-tick-good')).toHaveLength(1);
      expect(container.querySelectorAll('.loss-tick-bad')).toHaveLength(1);
    });
    const cursor = container.querySelector('.loss-strip-cursor');
    expect(cursor).not.toBeNull();
    expect(cursor).not.toHaveClass('loss-tick-bad');
    expect(cursor).not.toHaveClass('loss-tick-good');
  });
});
