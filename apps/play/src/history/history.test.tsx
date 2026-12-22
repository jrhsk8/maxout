/**
 * Checks the unified History page: one active mode at a time, per-tab columns / filters / lifetime
 * strips, review / analyze in place, and the folded-in ranked history.
 */
// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Line } from '@trainer/core';
import type {
  AttemptHistoryEntry,
  DuelMatchRecord,
  DuelResult,
  DuelSet,
  GameFavorite,
  NewFavorite,
  Puzzle,
  SoloGameRecord,
} from '@trainer/data';
import { FavoritesFullError } from '@trainer/data';
import { gzipInputs } from '@trainer/game';

import { favoritesCopy } from '../copy/favorites.js';
import { historyCopy } from '../copy/history.js';
import { proCopy } from '../copy/pro.js';
import type { FavoritesDb } from '../favorites/index.js';
import { makeTestPuzzle } from '../test/fixtures.js';
import { History, type HistoryDb, type HistoryDuelDb, type HistorySoloDb } from './History.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const line: Line = [
  { rotation: 0, col: 3 },
  { rotation: 0, col: 6 },
];

function attempt(over: Partial<AttemptHistoryEntry> & { id: string }): AttemptHistoryEntry {
  return {
    userId: 'u1',
    puzzleId: `p-${over.id}`,
    userLine: line,
    solved: false,
    score: null,
    ratingAfter: 1500,
    rated: true,
    number: 100,
    difficulty: 1500,
    tags: [],
    createdAt: '2026-06-01T00:00:00.000Z',
    ...over,
  };
}

function solo(over: Partial<SoloGameRecord> & { id: string }): SoloGameRecord {
  return {
    userId: 'u1',
    startLevel: 18,
    score: 100000,
    lines: 120,
    level: 20,
    seed: 'AB12CD',
    source: 'clone',
    backfilled: false,
    testGame: false,
    gameType: null,
    recording: 'replay',
    playedAt: '2026-06-01T00:00:00.000Z',
    ...over,
  };
}

function result(over: Partial<DuelResult> & { userId: string }): DuelResult {
  return {
    matchId: 'm',
    inputs: 'AAAA',
    score: 0,
    lines: 0,
    level: 18,
    endReason: 'topout',
    source: 'clone',
    verifiedOpponent: true,
    ratingAfter: null,
    createdAt: '2026-06-04T00:00:00.000Z',
    ...over,
  };
}

/** A human match from u1's side; results are already verified unless overridden. */
function match(
  id: string,
  over: {
    createdAt?: string;
    rated?: boolean;
    myScore?: number | null;
    oppScore?: number | null;
    myRatingAfter?: number | null;
    opp?: string;
    setId?: string | null;
    gameNumber?: number;
    botKey?: string | null;
    botScore?: number | null;
    myVerified?: boolean;
    oppVerified?: boolean;
    myEndReason?: DuelResult['endReason'];
    oppEndReason?: DuelResult['endReason'];
  } = {},
): DuelMatchRecord {
  const opp = over.opp ?? 'u2';
  const results: DuelResult[] = [];
  if (over.myScore != null) {
    results.push(
      result({
        matchId: id,
        userId: 'u1',
        score: over.myScore,
        ratingAfter: over.myRatingAfter ?? null,
        verifiedOpponent: over.myVerified ?? true,
        endReason: over.myEndReason ?? 'topout',
      }),
    );
  }
  if (over.oppScore != null) {
    results.push(
      result({
        matchId: id,
        userId: opp,
        score: over.oppScore,
        verifiedOpponent: over.oppVerified ?? true,
        endReason: over.oppEndReason ?? 'topout',
      }),
    );
  }
  return {
    match: {
      id,
      seed: '00FF00',
      startLevel: 18,
      capLevel: 49,
      source: 'clone',
      playerA: 'u1',
      playerB: opp,
      ratings: {
        a: { rating: 1500, deviation: 60, volatility: 0.06 },
        b: { rating: 1500, deviation: 60, volatility: 0.06 },
      },
      rated: over.rated ?? true,
      region: 'ntsc',
      botKey: over.botKey ?? null,
      botGameId: null,
      botScore: over.botScore ?? null,
      setId: over.setId ?? null,
      gameNumber: over.gameNumber ?? 1,
      createdAt: over.createdAt ?? '2026-06-04T00:00:00.000Z',
    },
    results,
  };
}

function puzzleDb(entries: AttemptHistoryEntry[], puzzle?: Puzzle | null): HistoryDb {
  return {
    async getUserAttemptHistory() {
      return entries;
    },
    async getPuzzle() {
      return puzzle ?? null;
    },
    async getPlayerProfileStats() {
      return {
        puzzleRating: 1600,
        rank: { rank: 5, total: 100 },
        ratedCount: 10,
        solved: 7,
        accuracy: [],
        puzzleTrend: [],
        solo: {
          best: 791100,
          reachedLevel: 24,
          maxouts: 0,
          rollovers: 0,
          startLevel: 18,
          games: 8,
          lines: 1840,
        },
        pbTrend: [],
        pal: { best: null, bestLines: 0, games: 0 },
      };
    },
    async getSoloLinesBest() {
      return { lines: 268, level: 24 };
    },
  };
}

function soloDb(games: SoloGameRecord[]): HistorySoloDb {
  return {
    async getUserSoloGames() {
      return games;
    },
    async getSoloGameLog() {
      return 'gz';
    },
  };
}

function soloDbDeletable(initial: SoloGameRecord[]) {
  let games = [...initial];
  const deleted: string[][] = [];
  return {
    deleted,
    get games() {
      return games;
    },
    db: {
      async getUserSoloGames() {
        return games;
      },
      async getSoloGameLog() {
        return 'gz';
      },
      async deleteSoloGames(_userId: string, ids: readonly string[]) {
        deleted.push([...ids]);
        games = games.filter((g) => !ids.includes(g.id));
      },
    } satisfies HistorySoloDb,
  };
}

function soloDbAnalyzable(games: SoloGameRecord[]): HistorySoloDb {
  return {
    async getUserSoloGames() {
      return games;
    },
    async getSoloGameLog() {
      return gzipInputs(Uint8Array.from([1, 2, 3]));
    },
  };
}

function favoritesDb(
  rows: GameFavorite[],
  opts: { full?: boolean } = {},
): FavoritesDb & { calls: { op: 'add' | 'remove'; fav: NewFavorite }[] } {
  const calls: { op: 'add' | 'remove'; fav: NewFavorite }[] = [];
  return {
    calls,
    async getUserFavorites() {
      return rows;
    },
    async addFavorite(userId, fav) {
      calls.push({ op: 'add', fav });
      if (opts.full) throw new FavoritesFullError(userId);
      return {
        id: `f-${calls.length}`,
        soloGameId: 'soloGameId' in fav ? fav.soloGameId : null,
        duelMatchId: 'duelMatchId' in fav ? fav.duelMatchId : null,
        createdAt: '2026-07-18T00:00:00.000Z',
      };
    },
    async removeFavorite(_userId, fav) {
      calls.push({ op: 'remove', fav });
    },
  };
}

function duelDb(matches: DuelMatchRecord[]): HistoryDuelDb {
  return {
    async getUserDuelMatches() {
      return matches;
    },
    async getUserDuelSets() {
      return [];
    },
    async getUsernames() {
      return new Map([['u2', 'rival']]);
    },
    async getPlayerTags() {
      return new Map();
    },
    async listBotPersonas() {
      return [];
    },
    async getBotGame() {
      return null;
    },
    async getDuelRating() {
      return { userId: 'u1', rating: 1084, deviation: 80, volatility: 0.06, games: 6 };
    },
    async getPlayerDuelRecord() {
      return { wins: 3, losses: 2, pending: 1 };
    },
  };
}

function duelSet(over: Partial<DuelSet> & { id: string }): DuelSet {
  return {
    format: 'bo3',
    playerA: 'u1',
    playerB: 'u2',
    aWins: 2,
    bWins: 1,
    status: 'complete',
    createdAt: '2026-06-10T00:00:00.000Z',
    updatedAt: '2026-06-10T00:03:00.000Z',
    ...over,
  };
}

function duelDbWithSets(matches: DuelMatchRecord[], sets: DuelSet[]): HistoryDuelDb {
  return {
    ...duelDb(matches),
    async getUserDuelSets() {
      return sets.map((set) => ({ set, games: [] }));
    },
  };
}

const samplePuzzle = (): Puzzle => makeTestPuzzle({ id: 'p-a', number: 100, optimalLine: line });

describe('History page', () => {
  it('opens on the initial mode and switching modes swaps the columns', async () => {
    const user = userEvent.setup();
    const onModeChange = vi.fn();
    render(
      <History
        db={puzzleDb([attempt({ id: 'a', solved: true, score: 97 })])}
        userId="u1"
        soloDb={soloDb([solo({ id: 's1' })])}
        duelDb={duelDb([match('m1', { myScore: 500000, oppScore: 400000 })])}
        initialMode="puzzle"
        onModeChange={onModeChange}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('history-table-puzzle')).toBeInTheDocument());
    expect(screen.getByRole('columnheader', { name: 'Puzzle' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Difficulty' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Solo/ }));
    expect(onModeChange).toHaveBeenCalledWith('solo');
    await waitFor(() => expect(screen.getByTestId('history-table-solo')).toBeInTheDocument());
    expect(screen.getByRole('columnheader', { name: 'Lines' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Ranked/ }));
    expect(onModeChange).toHaveBeenCalledWith('ranked');
    await waitFor(() => expect(screen.getByTestId('history-table-ranked')).toBeInTheDocument());
    expect(screen.getByRole('columnheader', { name: 'Opponent' })).toBeInTheDocument();
  });

  it('orders the mode tabs Solo / Ranked / Puzzles, and names the mode "Puzzles" not "Puzzle"', () => {
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        soloDb={soloDb([])}
        duelDb={duelDb([])}
        initialMode="solo"
      />,
    );
    const names = screen.getAllByRole('tab').map((t) => t.textContent ?? '');
    expect(names).toHaveLength(3);
    expect(names[0]).toContain('Solo');
    expect(names[1]).toContain('Ranked');
    // The plural mode name (never singular "Puzzle" as a mode label).
    expect(names[2]).toContain('Puzzles');
  });

  it('puzzle tab: shows number, difficulty, delta, filters, and reviews in place', async () => {
    const user = userEvent.setup();
    const db = puzzleDb(
      [
        attempt({
          id: 'new',
          puzzleId: 'p-a',
          number: 1424,
          difficulty: 1712,
          solved: true,
          score: 97,
          ratingAfter: 1512.375,
          createdAt: '2026-06-03T00:00:00.000Z',
        }),
        attempt({
          id: 'old',
          solved: false,
          score: null,
          ratingAfter: 1500,
          createdAt: '2026-06-01T00:00:00.000Z',
        }),
      ],
      samplePuzzle(),
    );
    render(<History db={db} userId="u1" initialMode="puzzle" />);

    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(2));
    const rows = screen.getAllByTestId('history-row');
    // Newest first: the solved row leads, with its precise delta.
    expect(within(rows[0]).getByText('#1424')).toBeInTheDocument();
    expect(within(rows[0]).getByText('1712')).toBeInTheDocument();
    expect(within(rows[0]).getByTestId('history-result')).toHaveTextContent('Solved');
    expect(within(rows[0]).getByTestId('history-result')).not.toHaveTextContent('A+');
    expect(within(rows[0]).getByTestId('history-delta')).toHaveTextContent('+12.38');
    // The failed row's delta is the first-point null.
    expect(within(rows[1]).getByTestId('history-result')).toHaveTextContent('Failed');
    expect(within(rows[1]).getByTestId('history-delta')).toHaveTextContent('-');

    const facets = () => within(screen.getByTestId('puzzle-facets'));
    await user.click(facets().getByLabelText('Solved'));
    expect(screen.getAllByTestId('history-row')).toHaveLength(1);
    expect(screen.getByTestId('history-result')).toHaveTextContent('Failed');

    await user.click(facets().getByLabelText('Solved'));
    await user.click(facets().getByLabelText('Failed'));
    await user.click(screen.getByRole('button', { name: 'Review attempt' }));
    await waitFor(() => expect(screen.getByTestId('board-center')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Back to history/ })).toBeInTheDocument();
  });

  it('puzzle tab: renders the shared Puzzle accuracy by type chart', async () => {
    render(
      <History
        db={puzzleDb([
          attempt({ id: 'a', tags: ['tuck'], solved: false }),
          attempt({ id: 'b', tags: ['burn'], solved: true }),
        ])}
        userId="u1"
        initialMode="puzzle"
      />,
    );
    await waitFor(() => expect(screen.getByTestId('per-type-stats')).toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Puzzle accuracy by type' })).toBeInTheDocument();
    // The weakest type (tuck, 0%) renders as an accuracy bar row.
    expect(
      screen.getByTestId('per-type-stats').querySelector('[data-tag="tuck"]'),
    ).toBeInTheDocument();
  });

  it('puzzle tab: an orphaned attempt lists but cannot be reopened', async () => {
    render(
      <History
        db={puzzleDb([attempt({ id: 'gone', difficulty: null })])}
        userId="u1"
        initialMode="puzzle"
      />,
    );
    await waitFor(() => expect(screen.getByTestId('history-row')).toBeInTheDocument());
    const review = screen.getByRole('button', { name: 'Review attempt' });
    expect(review).toBeDisabled();
    expect(review).toHaveAttribute('title');
  });

  it('solo tab: New PB badge, ·test marker, source facets, A-Type chip, and analyze', async () => {
    const user = userEvent.setup();
    const games = [
      // Newest and highest: the console run set a new running personal best.
      solo({
        id: 'g-console',
        source: 'console',
        score: 700000,
        playedAt: '2026-06-05T00:00:00.000Z',
      }),
      solo({
        id: 'g-test',
        source: 'clone',
        testGame: true,
        score: 800,
        playedAt: '2026-06-04T00:00:00.000Z',
      }),
      solo({
        id: 'g-earlier',
        source: 'clone',
        score: 560000,
        gameType: 'floor:5',
        playedAt: '2026-06-03T00:00:00.000Z',
      }),
      // A game reconstructed from a recorded video: seed null like a console game.
      solo({
        id: 'g-video',
        source: 'video',
        seed: null,
        score: 300000,
        playedAt: '2026-06-02T00:00:00.000Z',
      }),
    ];
    render(<History db={puzzleDb([])} userId="u1" soloDb={soloDb(games)} initialMode="solo" />);

    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(4));
    const rows = screen.getAllByTestId('history-row');
    expect(within(rows[0]).getByText('New PB')).toBeInTheDocument();
    expect(within(rows[0]).getByTestId('history-source')).toHaveTextContent('Console');
    // The lab test game keeps its ·test marker (and never counts as a PB).
    expect(within(rows[1]).getByTestId('history-source')).toHaveTextContent('Test');
    expect(within(rows[1]).queryByText('New PB')).not.toBeInTheDocument();
    // The video game shows its own badge, not the in-app default.
    expect(within(rows[3]).getByTestId('history-source')).toHaveTextContent('Video');
    // The game type lives in its own Type column now, not the Source cell.
    expect(within(rows[2]).getByTestId('history-type')).toHaveTextContent('Floor 5');
    expect(within(rows[2]).getByTestId('history-source')).not.toHaveTextContent('Floor 5');
    // Ordinary play (no game type) reads as plain text, not a chip.
    expect(within(rows[0]).getByTestId('history-type')).toHaveTextContent('A-Type');

    await user.click(screen.getByTestId('solo-filters-button'));
    await user.click(screen.getByLabelText('Video'));
    await user.click(screen.getByLabelText('In-app'));
    expect(screen.getAllByTestId('history-row')).toHaveLength(1);
    expect(screen.getByTestId('history-source')).toHaveTextContent('Console');

    await user.click(screen.getByLabelText('Video'));
    await user.click(screen.getByLabelText('Console'));
    expect(screen.getAllByTestId('history-row')).toHaveLength(1);
    expect(screen.getByTestId('history-source')).toHaveTextContent('Video');

    await user.click(screen.getByLabelText('Console'));
    await user.click(screen.getByLabelText('In-app'));
    expect(screen.getAllByTestId('history-row')).toHaveLength(4);
    expect(screen.getAllByRole('button', { name: 'Analyze game' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Watch replay' })).not.toBeInTheDocument();
  });

  it('solo tab: columns sort, clicks stack into a multi-sort, and reset returns to newest first', async () => {
    const user = userEvent.setup();
    // Newest first is not highest score, so the first Score click clearly reorders.
    const games = [
      solo({ id: 'g-high', score: 500000, startLevel: 18, playedAt: '2026-06-01T00:00:00.000Z' }),
      solo({ id: 'g-mid', score: 300000, startLevel: 29, playedAt: '2026-06-03T00:00:00.000Z' }),
      solo({ id: 'g-low', score: 100000, startLevel: 18, playedAt: '2026-06-02T00:00:00.000Z' }),
    ];
    render(<History db={puzzleDb([])} userId="u1" soloDb={soloDb(games)} initialMode="solo" />);
    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(3));

    const scoreOrder = () =>
      screen.getAllByTestId('history-row').map((r) =>
        within(r)
          .getByTestId('history-result')
          .textContent!.replace(/[^0-9]/g, ''),
      );

    // Default: newest first (by played-at), independent of score.
    expect(scoreOrder()).toEqual(['300000', '100000', '500000']);
    expect(screen.getByTestId('history-sort-reset')).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Sort by Score' }));
    expect(scoreOrder()).toEqual(['500000', '300000', '100000']);
    expect(screen.getByTestId('history-sort-reset')).toBeEnabled();

    // Click Score again: the direction flips to lowest first.
    await user.click(screen.getByRole('button', { name: 'Sort by Score' }));
    expect(scoreOrder()).toEqual(['100000', '300000', '500000']);

    await user.click(screen.getByTestId('history-sort-reset'));
    expect(scoreOrder()).toEqual(['300000', '100000', '500000']);
    await user.click(screen.getByRole('button', { name: 'Sort by Score' }));
    await user.click(screen.getByRole('button', { name: 'Sort by Level' }));
    expect(scoreOrder()).toEqual(['300000', '500000', '100000']);

    // Reset returns to newest first and disables itself again.
    await user.click(screen.getByTestId('history-sort-reset'));
    expect(scoreOrder()).toEqual(['300000', '100000', '500000']);
    expect(screen.getByTestId('history-sort-reset')).toBeDisabled();
  });

  it('solo tab: the phone-fit trim keeps When/Score/Lines and drops the rest as narrow-hidden', async () => {
    // This table was 802 pixels wide on a 360 pixel phone.
    const games = [
      solo({
        id: 'g1',
        score: 500000,
        startLevel: 18,
        source: 'console',
        gameType: 'floor:5',
        recording: 'stub',
      }),
    ];
    render(<History db={puzzleDb([])} userId="u1" soloDb={soloDb(games)} initialMode="solo" />);
    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(1));

    const headers = screen.getAllByRole('columnheader');
    const classFor = (label: string) =>
      headers.find((h) => h.textContent?.replace(/[▲▼\s]+$/, '').trim() === label)?.className ?? '';

    for (const keep of [historyCopy.colWhen, historyCopy.colScore, historyCopy.colLines]) {
      expect(classFor(keep), `${keep} stays on a phone`).not.toMatch(/cell-narrow-hidden/);
    }
    for (const drop of [
      historyCopy.colStart,
      historyCopy.colSource,
      historyCopy.colType,
      historyCopy.colRecording,
    ]) {
      expect(classFor(drop), `${drop} drops on a phone`).toMatch(/cell-narrow-hidden/);
    }
  });

  it('puzzle tab: a column sorts and reset returns to newest first', async () => {
    const user = userEvent.setup();
    const attempts = [
      attempt({ id: 'a', number: 10, difficulty: 1200, createdAt: '2026-06-03T00:00:00.000Z' }),
      attempt({ id: 'b', number: 30, difficulty: 1800, createdAt: '2026-06-02T00:00:00.000Z' }),
      attempt({ id: 'c', number: 20, difficulty: 1500, createdAt: '2026-06-01T00:00:00.000Z' }),
    ];
    render(<History db={puzzleDb(attempts)} userId="u1" initialMode="puzzle" />);
    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(3));
    const nums = () =>
      screen.getAllByTestId('history-row').map((r) => within(r).getByText(/^#\d+$/).textContent);

    expect(nums()).toEqual(['#10', '#30', '#20']);
    await user.click(screen.getByRole('button', { name: 'Sort by Difficulty' }));
    expect(nums()).toEqual(['#30', '#20', '#10']);
    await user.click(screen.getByTestId('history-sort-reset'));
    expect(nums()).toEqual(['#10', '#30', '#20']);
  });

  it('ranked tab: a column sorts and reset returns to newest first', async () => {
    const user = userEvent.setup();
    const matches = [
      match('m-hi', { myScore: 500000, oppScore: 50000, createdAt: '2026-06-01T00:00:00.000Z' }),
      match('m-new', { myScore: 300000, oppScore: 50000, createdAt: '2026-06-03T00:00:00.000Z' }),
      match('m-mid', { myScore: 100000, oppScore: 50000, createdAt: '2026-06-02T00:00:00.000Z' }),
    ];
    render(<History db={puzzleDb([])} userId="u1" duelDb={duelDb(matches)} initialMode="ranked" />);
    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(3));
    const scores = () =>
      screen.getAllByTestId('history-row').map((r) => {
        for (const s of ['500,000', '300,000', '100,000']) {
          if (within(r).queryAllByText(s).length) return s;
        }
        return '?';
      });

    expect(scores()).toEqual(['300,000', '100,000', '500,000']);
    await user.click(screen.getByRole('button', { name: 'Sort by Score · you vs opponent' }));
    expect(scores()).toEqual(['500,000', '300,000', '100,000']);
    await user.click(screen.getByTestId('history-sort-reset'));
    expect(scores()).toEqual(['300,000', '100,000', '500,000']);
  });

  it('solo tab: a history of ordinary games shows no Source, Type, or Recording column', async () => {
    const games = [
      solo({ id: 'g-1', recording: 'replay', playedAt: '2026-07-12T00:00:00.000Z' }),
      solo({ id: 'g-2', recording: 'replay', playedAt: '2026-07-11T00:00:00.000Z' }),
    ];
    render(<History db={puzzleDb([])} userId="u1" soloDb={soloDb(games)} initialMode="solo" />);
    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(2));
    for (const name of ['Source', 'Type', 'Recording']) {
      expect(screen.queryByRole('columnheader', { name })).not.toBeInTheDocument();
    }
    expect(screen.getByRole('columnheader', { name: 'Lines' })).toBeInTheDocument();
  });

  it('solo tab: the Recording column shows what got saved and gates Analyze', async () => {
    const games = [
      solo({ id: 'g-replay', recording: 'replay', playedAt: '2026-07-12T00:00:00.000Z' }),
      solo({
        id: 'g-stub',
        recording: 'stub',
        seed: null,
        source: 'console',
        score: 280060,
        playedAt: '2026-07-10T00:00:00.000Z',
      }),
      // No recording stored at all (played before Analysis existed).
      solo({ id: 'g-none', recording: null, score: 50000, playedAt: '2026-07-08T00:00:00.000Z' }),
    ];
    render(<History db={puzzleDb([])} userId="u1" soloDb={soloDb(games)} initialMode="solo" />);
    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(3));

    expect(screen.getByRole('columnheader', { name: 'Recording' })).toBeInTheDocument();
    const rows = screen.getAllByTestId('history-row');

    expect(within(rows[0]).getByTestId('history-recording')).toHaveTextContent('Recorded');
    expect(within(rows[0]).getByRole('button', { name: 'Analyze game' })).toBeInTheDocument();

    // An end-screen stub: Score only, no button, and the chip explains itself.
    const stubChip = within(rows[1]).getByTestId('history-recording');
    expect(stubChip).toHaveTextContent('Score only');
    expect(stubChip).toHaveAttribute('title', expect.stringContaining('only caught the end'));
    expect(within(rows[1]).queryByRole('button', { name: 'Analyze game' })).not.toBeInTheDocument();

    const noneChip = within(rows[2]).getByTestId('history-recording');
    expect(noneChip).toHaveTextContent('None');
    expect(noneChip).toHaveAttribute('title', expect.stringContaining('no recording of this game'));
    expect(within(rows[2]).queryByRole('button', { name: 'Analyze game' })).not.toBeInTheDocument();
  });

  it('solo tab: Select games reveals checkboxes, the dialog names the games, and deleting drops them', async () => {
    const user = userEvent.setup();
    const src = soloDbDeletable([
      solo({ id: 'g1', score: 700000, playedAt: '2026-06-05T00:00:00.000Z' }),
      solo({ id: 'g2', score: 500000, playedAt: '2026-06-04T00:00:00.000Z' }),
      solo({ id: 'g3', score: 300000, playedAt: '2026-06-03T00:00:00.000Z' }),
    ]);
    render(<History db={puzzleDb([])} userId="u1" soloDb={src.db} initialMode="solo" />);
    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(3));

    expect(screen.queryAllByTestId('history-select-checkbox')).toHaveLength(0);
    expect(screen.queryByTestId('history-delete-button')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('history-select-toggle'));
    expect(screen.getAllByTestId('history-select-checkbox')).toHaveLength(3);
    expect(screen.getByTestId('history-delete-button')).toBeDisabled();

    await user.click(screen.getAllByTestId('history-select-checkbox')[0]);
    await user.click(screen.getAllByTestId('history-select-checkbox')[2]);
    expect(screen.getByTestId('history-select-count')).toHaveTextContent('2 games selected');

    await user.click(screen.getByTestId('history-delete-button'));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Delete 2 games?');
    expect(dialog).toHaveTextContent('700,000');
    expect(dialog).toHaveTextContent('300,000');
    expect(dialog).toHaveTextContent('personal best');

    await user.click(screen.getByTestId('delete-confirm'));
    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(1));
    expect(src.deleted).toEqual([['g1', 'g3']]);
    expect(src.games.map((g) => g.id)).toEqual(['g2']);
    // The delete leaves select mode, so the table reads normally again.
    expect(screen.queryAllByTestId('history-select-checkbox')).toHaveLength(0);
  });

  it('solo tab: cancelling the delete dialog removes nothing', async () => {
    const user = userEvent.setup();
    const src = soloDbDeletable([solo({ id: 'g1' }), solo({ id: 'g2' })]);
    render(<History db={puzzleDb([])} userId="u1" soloDb={src.db} initialMode="solo" />);
    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(2));

    await user.click(screen.getByTestId('history-select-toggle'));
    await user.click(screen.getAllByTestId('history-select-checkbox')[0]);
    await user.click(screen.getByTestId('history-delete-button'));
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: historyCopy.deleteCancelButton }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(src.deleted).toEqual([]);
    expect(screen.getAllByTestId('history-row')).toHaveLength(2);
    // Cancelling keeps the pick, so a mis-click does not lose the selection.
    expect(screen.getByTestId('history-select-count')).toHaveTextContent('1 game selected');
  });

  it('solo tab: a filtered-out game can never be deleted with the ones on screen', async () => {
    const user = userEvent.setup();
    const src = soloDbDeletable([
      solo({ id: 'console', source: 'console', playedAt: '2026-06-05T00:00:00.000Z' }),
      solo({ id: 'inapp', source: 'clone', playedAt: '2026-06-04T00:00:00.000Z' }),
    ]);
    render(<History db={puzzleDb([])} userId="u1" soloDb={src.db} initialMode="solo" />);
    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(2));

    await user.click(screen.getByTestId('history-select-toggle'));
    // Tick both, then narrow the filter so one of them leaves the screen.
    await user.click(screen.getAllByTestId('history-select-checkbox')[0]);
    await user.click(screen.getAllByTestId('history-select-checkbox')[1]);
    await user.click(screen.getByTestId('solo-filters-button'));
    await user.click(screen.getByLabelText('In-app'));
    await user.click(screen.getByTestId('solo-filters-button'));
    expect(screen.getAllByTestId('history-row')).toHaveLength(1);
    expect(screen.getByTestId('history-select-count')).toHaveTextContent('1 game selected');

    await user.click(screen.getByTestId('history-delete-button'));
    await user.click(screen.getByTestId('delete-confirm'));
    await waitFor(() => expect(src.deleted).toEqual([['console']]));
    expect(src.games.map((g) => g.id)).toEqual(['inapp']);
  });

  it('solo tab: "Upload gameplay" toggles the video-analyze panel, and hides on other tabs', async () => {
    const user = userEvent.setup();
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        soloDb={soloDb([])}
        duelDb={duelDb([])}
        initialMode="solo"
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Upload gameplay' }));
    expect(screen.getByTestId('video-analyze-panel')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Upload gameplay' }));
    expect(screen.queryByTestId('video-analyze-panel')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Upload gameplay' }));
    expect(screen.getByTestId('video-analyze-panel')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Ranked/ }));
    expect(screen.queryByTestId('video-analyze-panel')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Upload gameplay' })).not.toBeInTheDocument();
  });

  it('solo tab: Compare games picks only analyzable rows and fires the trends run', async () => {
    const user = userEvent.setup();
    const games = [
      solo({ id: 'g-1', score: 100000, playedAt: '2026-06-05T00:00:00.000Z' }),
      solo({ id: 'g-2', score: 200000, playedAt: '2026-06-04T00:00:00.000Z' }),
      // No recording stored before Analysis existed: never analyzable.
      solo({
        id: 'g-backfilled',
        backfilled: true,
        recording: null,
        score: 50000,
        playedAt: '2026-06-03T00:00:00.000Z',
      }),
    ];
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        soloDb={soloDbAnalyzable(games)}
        initialMode="solo"
        isPro
      />,
    );
    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(3));

    // Compare mode is off by default: no checkboxes, the ordinary Analyze buttons show.
    expect(screen.queryByTestId('history-compare-checkbox')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Analyze game' })).toHaveLength(2);

    await user.click(screen.getByTestId('history-compare-toggle'));

    const rows = screen.getAllByTestId('history-row');
    expect(within(rows[0]).getByTestId('history-compare-checkbox')).toBeInTheDocument();
    expect(within(rows[1]).getByTestId('history-compare-checkbox')).toBeInTheDocument();
    expect(within(rows[2]).queryByTestId('history-compare-checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Analyze game' })).not.toBeInTheDocument();

    expect(screen.getByTestId('history-compare-count')).toHaveTextContent('0 selected');
    const runButton = screen.getByRole('button', { name: 'Trends report' });
    expect(runButton).toBeDisabled();

    // Picking one game keeps the run gated at 2+.
    await user.click(within(rows[0]).getByTestId('history-compare-checkbox'));
    expect(screen.getByTestId('history-compare-count')).toHaveTextContent('1 selected');
    expect(runButton).toBeDisabled();

    await user.click(within(rows[1]).getByTestId('history-compare-checkbox'));
    expect(screen.getByTestId('history-compare-count')).toHaveTextContent('2 selected');
    expect(runButton).not.toBeDisabled();

    await user.click(runButton);
    await waitFor(() => expect(screen.getByTestId('trends-lens-picker')).toBeInTheDocument());
  });

  it('solo tab: a free viewer sees the retention note and hits the trends wall, back returns', async () => {
    const user = userEvent.setup();
    const games = [
      solo({ id: 'g-1', score: 100000, playedAt: '2026-06-05T00:00:00.000Z' }),
      solo({ id: 'g-2', score: 200000, playedAt: '2026-06-04T00:00:00.000Z' }),
    ];
    const onSeePro = vi.fn();
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        soloDb={soloDbAnalyzable(games)}
        initialMode="solo"
        onSeePro={onSeePro}
      />,
    );
    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(2));

    expect(screen.getByText(proCopy.retentionNote)).toBeInTheDocument();

    await user.click(screen.getByTestId('history-compare-toggle'));
    const rows = screen.getAllByTestId('history-row');
    await user.click(within(rows[0]).getByTestId('history-compare-checkbox'));
    await user.click(within(rows[1]).getByTestId('history-compare-checkbox'));
    await user.click(screen.getByRole('button', { name: 'Trends report' }));

    const gate = await screen.findByTestId('pro-gate');
    expect(screen.queryByTestId('trends-lens-picker')).not.toBeInTheDocument();
    expect(gate).toHaveTextContent(proCopy.trendsGateHeading);
    await user.click(screen.getByRole('button', { name: proCopy.seeProButton }));
    expect(onSeePro).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Back to history/ }));
    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(2));
  });

  it('ranked tab: Casual chip, rating before to after, and the Result facet', async () => {
    const user = userEvent.setup();
    // Right after the pending match, because old ones stop being pending.
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-06-04T00:30:00.000Z'));
    const matches = [
      match('win', {
        createdAt: '2026-06-06T00:00:00.000Z',
        myScore: 500000,
        oppScore: 400000,
        myRatingAfter: 1512,
      }),
      match('casual', {
        createdAt: '2026-06-05T00:00:00.000Z',
        rated: false,
        myScore: 300000,
        oppScore: 350000,
      }),
      match('pending', { createdAt: '2026-06-04T00:00:00.000Z', myScore: 100000 }),
    ];
    render(<History db={puzzleDb([])} userId="u1" duelDb={duelDb(matches)} initialMode="ranked" />);

    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(3));
    const rows = screen.getAllByTestId('history-row');
    expect(within(rows[0]).getByTestId('history-result')).toHaveTextContent('Win');
    expect(within(rows[0]).getByTestId('history-rating')).toHaveTextContent('1500 → 1512');
    expect(within(rows[1]).getByText('Casual')).toBeInTheDocument();
    expect(within(rows[1]).getByTestId('history-rating')).toHaveTextContent('Unrated');
    // The Ranked tab wears the same faceted filter bar as Solo, not the old single dropdown.
    expect(screen.getByTestId('ranked-facets')).toBeInTheDocument();
    expect(screen.queryByLabelText('Filter')).not.toBeInTheDocument();

    await user.click(screen.getByLabelText('Loss'));
    await user.click(screen.getByLabelText('Draw'));
    await user.click(screen.getByLabelText('Pending'));
    await user.click(screen.getByLabelText('Void'));
    await user.click(screen.getByLabelText('Abandoned'));
    expect(screen.getAllByTestId('history-row')).toHaveLength(1);
    expect(screen.getByTestId('history-result')).toHaveTextContent('Win');

    await user.click(screen.getByLabelText('Pending'));
    await user.click(screen.getByLabelText('Win'));
    expect(screen.getAllByTestId('history-row')).toHaveLength(1);
    expect(screen.getByTestId('history-result')).toHaveTextContent('Pending');
  });

  it('ranked tab: Result covers Draw/Void/Abandoned honestly, Opponent separates bot from human, and a set facets by its own outcome', async () => {
    const user = userEvent.setup();
    // The pending fixture is 30 minutes old at this clock, still inside the 1 hour pending-to-void
    // grace.
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-06-10T00:30:00.000Z'));
    const setId = 'losing-set';
    const matches = [
      match('human-win', {
        createdAt: '2026-06-09T00:00:00.000Z',
        myScore: 500000,
        oppScore: 400000,
      }),
      match('bot-win', {
        createdAt: '2026-06-08T00:00:00.000Z',
        botKey: 'ai-1',
        botScore: 300000,
        myScore: 400000,
      }),
      match('human-loss', {
        createdAt: '2026-06-07T00:00:00.000Z',
        myScore: 200000,
        oppScore: 300000,
      }),
      match('draw', { createdAt: '2026-06-06T00:00:00.000Z', myScore: 350000, oppScore: 350000 }),
      match('pending', { createdAt: '2026-06-10T00:00:00.000Z', myScore: 150000 }),
      // Unverified opponent: the result never stands, so it reads Void.
      match('void', {
        createdAt: '2026-06-05T00:00:00.000Z',
        myScore: 200000,
        oppScore: 180000,
        myVerified: false,
      }),
      // Both sides quit: neither a win nor a loss, so it reads Abandoned.
      match('abandoned', {
        createdAt: '2026-06-04T00:00:00.000Z',
        myScore: 90000,
        oppScore: 60000,
        myEndReason: 'abandoned',
        oppEndReason: 'abandoned',
      }),
      // A losing best-of-3 set: always one human opponent across its games.
      match('g1', {
        setId,
        gameNumber: 1,
        createdAt: '2026-06-10T00:01:00.000Z',
        myScore: 400000,
        oppScore: 500000,
      }),
      match('g2', {
        setId,
        gameNumber: 2,
        createdAt: '2026-06-10T00:02:00.000Z',
        myScore: 300000,
        oppScore: 600000,
      }),
    ];
    const set = duelSet({ id: setId, aWins: 0, bWins: 2, status: 'complete' });
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        duelDb={duelDbWithSets(matches, [set])}
        initialMode="ranked"
      />,
    );

    const entryCount = () =>
      screen.queryAllByTestId('history-row').length +
      screen.queryAllByTestId('history-set-row').length;
    await waitFor(() => expect(entryCount()).toBe(8));

    await user.click(screen.getByLabelText('Human'));
    expect(entryCount()).toBe(1);
    const botRow = screen.getByTestId('history-row');
    expect(within(botRow).getByTestId('history-result')).toHaveTextContent('Win');
    expect(within(botRow).getByText('BOT')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Human'));
    await user.click(screen.getByLabelText('Bot'));
    expect(entryCount()).toBe(7);
    await user.click(screen.getByLabelText('Bot'));

    await user.click(screen.getByLabelText('Win'));
    expect(entryCount()).toBe(6);
    expect(screen.getByTestId('history-set-row')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Loss'));
    expect(entryCount()).toBe(4);
    expect(screen.queryByTestId('history-set-row')).not.toBeInTheDocument();

    await user.click(screen.getByLabelText('Draw'));
    await user.click(screen.getByLabelText('Pending'));
    await user.click(screen.getByLabelText('Void'));
    expect(entryCount()).toBe(1);
    expect(screen.getByTestId('history-result')).toHaveTextContent('Abandoned');

    // Untick the last box: every facet subtracted, so the empty state shows.
    await user.click(screen.getByLabelText('Abandoned'));
    expect(entryCount()).toBe(0);
    expect(screen.getByTestId('history-empty')).toBeInTheDocument();
  });

  it("a bot opponent's name is a link to its /bot/{key} profile, on a flat row and inside a set header", async () => {
    const user = userEvent.setup();
    const openedBots: string[] = [];
    const setId = 'bot-set';
    const matches = [
      match('bot-flat', { botKey: 'ai-1', botScore: 300000, myScore: 400000 }),
      match('g1', {
        setId,
        gameNumber: 1,
        createdAt: '2026-06-10T00:01:00.000Z',
        botKey: 'ai-2',
        botScore: 500000,
        myScore: 400000,
      }),
      match('g2', {
        setId,
        gameNumber: 2,
        createdAt: '2026-06-10T00:02:00.000Z',
        botKey: 'ai-2',
        botScore: 300000,
        myScore: 500000,
      }),
    ];
    const set = duelSet({ id: setId, aWins: 1, bWins: 1, status: 'complete' });
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        duelDb={duelDbWithSets(matches, [set])}
        initialMode="ranked"
        onOpenBot={(key) => openedBots.push(key)}
      />,
    );

    // The flat bot row's name reads as a link (plain selectable text).
    const flatRow = await screen.findByTestId('history-row');
    await user.click(within(flatRow).getByRole('link', { name: 'ai-1' }));
    expect(openedBots).toEqual(['ai-1']);

    const setRow = await screen.findByTestId('history-set-row');
    await user.click(within(setRow).getByRole('link', { name: 'ai-2' }));
    expect(openedBots).toEqual(['ai-1', 'ai-2']);
    expect(screen.queryByTestId('history-set-game')).not.toBeInTheDocument();
  });

  it('a human ranked opponent still links to their player profile, flat and inside a set header', async () => {
    const user = userEvent.setup();
    const opened: [string, string][] = [];
    const setId = 'human-set';
    const matches = [
      match('human-flat', { myScore: 500000, oppScore: 400000 }),
      match('g1', {
        setId,
        gameNumber: 1,
        createdAt: '2026-06-10T00:01:00.000Z',
        myScore: 400000,
        oppScore: 500000,
      }),
    ];
    const set = duelSet({ id: setId, aWins: 0, bWins: 1, status: 'complete' });
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        duelDb={duelDbWithSets(matches, [set])}
        initialMode="ranked"
        onOpenProfile={(id, username) => opened.push([id, username])}
      />,
    );

    const flatRow = await screen.findByTestId('history-row');
    await user.click(within(flatRow).getByRole('link', { name: 'rival' }));
    expect(opened).toEqual([['u2', 'rival']]);

    opened.length = 0;
    const setRow = await screen.findByTestId('history-set-row');
    await user.click(within(setRow).getByRole('link', { name: 'rival' }));
    expect(opened).toEqual([['u2', 'rival']]);
    expect(screen.queryByTestId('history-set-game')).not.toBeInTheDocument();
  });

  it('ranked set row: Format chip, big set score, net rating, no hearts, row-click expand', async () => {
    const user = userEvent.setup();
    const setId = 'set-1';
    const games = [
      match('g1', {
        setId,
        gameNumber: 1,
        createdAt: '2026-06-10T00:01:00.000Z',
        myScore: 891240,
        oppScore: 720100,
        myRatingAfter: 1449,
      }),
      match('g2', {
        setId,
        gameNumber: 2,
        createdAt: '2026-06-10T00:02:00.000Z',
        myScore: 654000,
        oppScore: 998320,
        myRatingAfter: 1444,
      }),
      match('g3', {
        setId,
        gameNumber: 3,
        createdAt: '2026-06-10T00:03:00.000Z',
        myScore: 1102880,
        oppScore: 940110,
        myRatingAfter: 1460,
      }),
    ];
    const set = duelSet({ id: setId, aWins: 2, bWins: 1, status: 'complete' });
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        duelDb={duelDbWithSets(games, [set])}
        initialMode="ranked"
      />,
    );

    const setRow = await screen.findByTestId('history-set-row');
    // The Format column chip reads Set, and the row is not a game row.
    expect(within(setRow).getByText('Set')).toBeInTheDocument();
    expect(within(setRow).getByTestId('history-set-score')).toHaveTextContent('2 - 1');
    expect(within(setRow).getByTestId('history-result')).toHaveTextContent('Win');
    // The set rating cell shows the net move across the set's games.
    const rating = within(setRow).getByTestId('history-set-rating');
    expect(rating).toHaveTextContent('→');
    expect(rating).toHaveTextContent('net');
    expect(screen.queryByText(/[♥♡]/)).toBeNull();
    expect(within(setRow).getByRole('button', { name: 'Replay' })).toBeInTheDocument();

    expect(screen.queryByTestId('history-set-game')).toBeNull();
    await user.click(setRow);
    expect(screen.getAllByTestId('history-set-game')).toHaveLength(3);
  });

  it('Replay set opens the whole-set theater, game 1 first, with the standing carried across', async () => {
    const user = userEvent.setup();
    const setId = 'set-2';
    const games = [
      match('g1', {
        setId,
        gameNumber: 1,
        createdAt: '2026-06-10T00:01:00.000Z',
        myScore: 600000,
        oppScore: 300000,
      }),
      // Game 2's opponent never submitted a log: unreplayable, still counts toward the standing.
      match('g2', {
        setId,
        gameNumber: 2,
        createdAt: '2026-06-10T00:02:00.000Z',
        myScore: 500000,
        oppScore: null,
      }),
      match('g3', {
        setId,
        gameNumber: 3,
        createdAt: '2026-06-10T00:03:00.000Z',
        myScore: 400000,
        oppScore: 900000,
      }),
    ];
    const set = duelSet({ id: setId, aWins: 1, bWins: 1, status: 'complete' });
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        duelDb={duelDbWithSets(games, [set])}
        initialMode="ranked"
      />,
    );

    const setRow = await screen.findByTestId('history-set-row');
    await user.click(within(setRow).getByRole('button', { name: 'Replay' }));

    // Opens the real set theater (not the single-game one), starting on game 1.
    const theater = await screen.findByTestId('duel-set-replay');
    expect(theater).toHaveTextContent('Game 1 of 3');
    expect(within(theater).getByTestId('duel-set-replay-standing')).toHaveTextContent('1 - 0');
    expect(screen.queryByTestId('duel-set-next-game')).not.toBeDisabled();

    await user.click(screen.getByTestId('duel-set-next-game'));
    expect(theater).toHaveTextContent('Game 2 of 3');
    expect(screen.getByText(/no replay for this game/i)).toBeInTheDocument();
    expect(within(theater).getByTestId('duel-set-replay-standing')).toHaveTextContent('1 - 0');

    // Game 3 is a loss: the standing updates, and Next is gone at the last game.
    await user.click(screen.getByTestId('duel-set-next-game'));
    expect(theater).toHaveTextContent('Game 3 of 3');
    expect(within(theater).getByTestId('duel-set-replay-standing')).toHaveTextContent('1 - 1');
    expect(screen.getByTestId('duel-set-next-game')).toBeDisabled();

    await user.click(screen.getByTestId('duel-set-prev-game'));
    expect(theater).toHaveTextContent('Game 2 of 3');
  });

  it('Share on a set row copies the whole-set link, not a single game link', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const setId = 'set-3';
    const games = [
      match('g1', {
        setId,
        gameNumber: 1,
        createdAt: '2026-06-10T00:01:00.000Z',
        myScore: 600000,
        oppScore: 300000,
      }),
    ];
    const set = duelSet({ id: setId, aWins: 1, bWins: 0, status: 'complete' });
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        duelDb={duelDbWithSets(games, [set])}
        initialMode="ranked"
      />,
    );

    const setRow = await screen.findByTestId('history-set-row');
    await user.click(within(setRow).getByLabelText(historyCopy.shareLabel));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/set/${setId}`);
  });

  it('stat strips read true-lifetime numbers from the aggregate RPCs, per mode', async () => {
    const user = userEvent.setup();
    render(
      <History
        db={puzzleDb([attempt({ id: 'a' })])}
        userId="u1"
        soloDb={soloDb([solo({ id: 's1' })])}
        duelDb={duelDb([match('m1', { myScore: 1, oppScore: 2 })])}
        initialMode="puzzle"
      />,
    );

    const strip = await screen.findByTestId('history-strip');
    // Puzzle: Solved 7 / Attempts 10 / Solve rate 70% / Rating 1600 (Top 5%).
    await waitFor(() => expect(strip).toHaveTextContent('Top 5%'));
    expect(strip).toHaveTextContent('Solved');
    expect(strip).toHaveTextContent('7');
    expect(strip).toHaveTextContent('70%');
    expect(strip).toHaveTextContent('1,600');

    await user.click(screen.getByRole('tab', { name: /Solo/ }));
    await waitFor(() => expect(screen.getByTestId('history-strip')).toHaveTextContent('Lines PB'));
    expect(screen.getByTestId('history-strip')).toHaveTextContent('268');
    expect(screen.getByTestId('history-strip')).toHaveTextContent('Reached L24');

    await user.click(screen.getByRole('tab', { name: /Ranked/ }));
    await waitFor(() => expect(screen.getByTestId('history-strip')).toHaveTextContent('Win rate'));
    // Wins 3 / Losses 2 / Win rate 60% / Ranked rating 1084 (6 rated).
    expect(screen.getByTestId('history-strip')).toHaveTextContent('60%');
    expect(screen.getByTestId('history-strip')).toHaveTextContent('1,084');
    // The rating stat is labelled "Ranked", never "Duel".
    expect(screen.getByTestId('history-strip')).toHaveTextContent('Ranked rating');
    expect(screen.getByTestId('history-strip')).not.toHaveTextContent('Duel rating');
    expect(screen.getByTestId('history-strip')).toHaveTextContent('6 rated');
  });

  it('shows a per-tab empty state on every mode', async () => {
    const user = userEvent.setup();
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        soloDb={soloDb([])}
        duelDb={duelDb([])}
        initialMode="solo"
      />,
    );
    await waitFor(() => expect(screen.getByTestId('history-empty')).toBeInTheDocument());
    await user.click(screen.getByRole('tab', { name: /Puzzle/ }));
    await waitFor(() => expect(screen.getByTestId('history-empty')).toBeInTheDocument());
    // Ranked empty (after its shaping pass resolves to no rows).
    await user.click(screen.getByRole('tab', { name: /Ranked/ }));
    await waitFor(() => expect(screen.getByTestId('history-empty')).toBeInTheDocument());
  });

  it('a failed puzzle read surfaces the error but never blanks a tab that loaded', async () => {
    const failing: HistoryDb = {
      async getUserAttemptHistory() {
        throw new Error('rls blip');
      },
      async getPuzzle() {
        return null;
      },
    };
    render(
      <History
        db={failing}
        userId="u1"
        duelDb={duelDb([match('m1', { myScore: 500000, oppScore: 400000, myRatingAfter: 1512 })])}
        initialMode="ranked"
      />,
    );
    await waitFor(() => expect(screen.getByTestId('history-table-ranked')).toBeInTheDocument());
    expect(screen.getAllByTestId('history-row')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent(/history/i);
  });

  it('paginates the loaded rows 20 at a time', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 25 }, (_, i) =>
      attempt({
        id: String(i),
        createdAt: `2026-06-${String((i % 28) + 1).padStart(2, '0')}T00:00:00.000Z`,
      }),
    );
    render(<History db={puzzleDb(many)} userId="u1" initialMode="puzzle" />);
    await waitFor(() =>
      expect(screen.getByTestId('history-page')).toHaveTextContent('Page 1 of 2'),
    );
    expect(screen.getAllByTestId('history-row')).toHaveLength(20);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByTestId('history-page')).toHaveTextContent('Page 2 of 2');
    expect(screen.getAllByTestId('history-row')).toHaveLength(5);
  });
});

describe('Favorites', () => {
  it('shows a heart on every row for a signed-in player, filled only for a favorited game', async () => {
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        soloDb={soloDb([solo({ id: 's1' }), solo({ id: 's2' })])}
        favoritesDb={favoritesDb([
          { id: 'f1', soloGameId: 's1', duelMatchId: null, createdAt: '2026-07-01T00:00:00.000Z' },
        ])}
        initialMode="solo"
      />,
    );
    await waitFor(() => expect(screen.getAllByTestId('favorite-heart')).toHaveLength(2));
    const hearts = screen.getAllByTestId('favorite-heart');
    expect(hearts[0]).toHaveAccessibleName(favoritesCopy.favoriteOnLabel);
    expect(hearts[1]).toHaveAccessibleName(favoritesCopy.favoriteOffLabel);
  });

  it('toggling a heart calls addFavorite/removeFavorite with that game and flips optimistically', async () => {
    const user = userEvent.setup();
    const db = favoritesDb([]);
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        soloDb={soloDb([solo({ id: 's1' })])}
        favoritesDb={db}
        initialMode="solo"
      />,
    );
    await waitFor(() => expect(screen.getByTestId('favorite-heart')).toBeInTheDocument());
    const heart = screen.getByTestId('favorite-heart');
    expect(heart).toHaveAccessibleName(favoritesCopy.favoriteOffLabel);

    await user.click(heart);
    expect(db.calls).toEqual([{ op: 'add', fav: { soloGameId: 's1' } }]);
    await waitFor(() => expect(heart).toHaveAccessibleName(favoritesCopy.favoriteOnLabel));

    await user.click(heart);
    expect(db.calls).toEqual([
      { op: 'add', fav: { soloGameId: 's1' } },
      { op: 'remove', fav: { soloGameId: 's1' } },
    ]);
    await waitFor(() => expect(heart).toHaveAccessibleName(favoritesCopy.favoriteOffLabel));
  });

  it('the Favorites facet isolates favorited rows on both the Solo and Ranked tables', async () => {
    const user = userEvent.setup();
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        soloDb={soloDb([solo({ id: 's1' }), solo({ id: 's2' })])}
        duelDb={duelDb([
          match('m1', { myScore: 500000, oppScore: 400000 }),
          match('m2', { myScore: 300000, oppScore: 600000 }),
        ])}
        favoritesDb={favoritesDb([
          { id: 'f1', soloGameId: 's1', duelMatchId: null, createdAt: '2026-07-01T00:00:00.000Z' },
          { id: 'f2', soloGameId: null, duelMatchId: 'm2', createdAt: '2026-07-02T00:00:00.000Z' },
        ])}
        initialMode="solo"
      />,
    );
    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(2));
    await user.click(screen.getByTestId('solo-filters-button'));
    await user.click(screen.getByRole('checkbox', { name: favoritesCopy.facetLabel }));
    expect(screen.getAllByTestId('history-row')).toHaveLength(1);

    await user.click(screen.getByRole('tab', { name: /Ranked/ }));
    await waitFor(() => expect(screen.getAllByTestId('history-row')).toHaveLength(2));
    await user.click(screen.getByRole('checkbox', { name: favoritesCopy.facetLabel }));
    expect(screen.getAllByTestId('history-row')).toHaveLength(1);
  });

  it('shows the free-tier running count beside the facet, and nowhere else', async () => {
    const user = userEvent.setup();
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        soloDb={soloDb([solo({ id: 's1' })])}
        favoritesDb={favoritesDb([
          { id: 'f1', soloGameId: 's1', duelMatchId: null, createdAt: '2026-07-01T00:00:00.000Z' },
        ])}
        initialMode="solo"
      />,
    );
    await waitFor(() => expect(screen.getByTestId('solo-filters-button')).toBeInTheDocument());
    await user.click(screen.getByTestId('solo-filters-button'));
    await waitFor(() =>
      expect(screen.getByTestId('favorites-count')).toHaveTextContent(favoritesCopy.count(1)),
    );
    expect(screen.getAllByTestId('favorites-count')).toHaveLength(1);
  });

  it('a full cap shows the refusal note and reverts the optimistic heart', async () => {
    const user = userEvent.setup();
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        soloDb={soloDb([solo({ id: 's1' })])}
        favoritesDb={favoritesDb([], { full: true })}
        initialMode="solo"
      />,
    );
    await waitFor(() => expect(screen.getByTestId('favorite-heart')).toBeInTheDocument());
    await user.click(screen.getByTestId('favorite-heart'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/already have/i));
    expect(screen.getByRole('alert')).toHaveTextContent(favoritesCopy.cappedMessage);
    expect(screen.getByTestId('favorite-heart')).toHaveAccessibleName(
      favoritesCopy.favoriteOffLabel,
    );
  });

  it('renders no hearts and no facet when the favorites seam is absent (signed out)', async () => {
    render(
      <History
        db={puzzleDb([])}
        userId="u1"
        soloDb={soloDb([solo({ id: 's1' })])}
        initialMode="solo"
      />,
    );
    await waitFor(() => expect(screen.getByTestId('history-row')).toBeInTheDocument());
    expect(screen.queryByTestId('favorite-heart')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('checkbox', { name: favoritesCopy.facetLabel }),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('favorites-count')).not.toBeInTheDocument();
  });
});
