/** Checks the profile identity hub as the user sees it. */
// @vitest-environment jsdom

import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AttemptHistoryEntry,
  DuelMatchRecord,
  PlayerProfileStats,
  PuzzleRankPercentile,
  SoloGameRecord,
} from '@trainer/data';

import { DEFAULT_BINDINGS } from '../board/index.js';
import { PrefsProvider } from '../prefs/index.js';
import type { AdminTagDb } from '../tags/AdminTagControls.js';
import { Profile } from './Profile.js';
import type { ProfileDataDb, ProfileDuelDataDb } from './useProfileData.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

function attempt(over: Partial<AttemptHistoryEntry> & { id: string }): AttemptHistoryEntry {
  return {
    userId: 'u1',
    puzzleId: 'p1',
    userLine: [],
    solved: true,
    score: 100,
    ratingAfter: 1500,
    rated: true,
    number: 1,
    difficulty: 1500,
    tags: [],
    createdAt: '2026-03-01T00:00:00Z',
    ...over,
  };
}

function solo(over: Partial<SoloGameRecord> & { id: string }): SoloGameRecord {
  return {
    userId: 'u1',
    startLevel: 19,
    score: 500000,
    lines: 200,
    level: 25,
    seed: 'ABCDEF',
    source: 'clone',
    backfilled: false,
    testGame: false,
    gameType: null,
    recording: 'replay',
    playedAt: '2026-03-10T00:00:00Z',
    ...over,
  };
}

function makeDb(
  over: {
    attempts?: AttemptHistoryEntry[];
    solo?: SoloGameRecord[];
    rank?: PuzzleRankPercentile | null;
  } = {},
): ProfileDataDb {
  return {
    async getUserAttemptHistory() {
      return over.attempts ?? [];
    },
    async getUserSoloGames() {
      return over.solo ?? [];
    },
    async getPuzzleRankPercentile() {
      return over.rank ?? null;
    },
    async getPlayerRecentAttempts() {
      return [];
    },
    async getPlayerRecentSoloGames() {
      return [];
    },
  };
}

const noDuels: ProfileDuelDataDb = {
  async getUserDuelMatches(): Promise<DuelMatchRecord[]> {
    return [];
  },
};

describe('Profile identity hub', () => {
  const richDb = () =>
    makeDb({
      attempts: [
        attempt({
          id: 'a1',
          tags: ['t-spin'],
          solved: false,
          ratingAfter: 1500,
          createdAt: '2026-03-01T00:00:00Z',
        }),
        attempt({
          id: 'a2',
          tags: ['t-spin'],
          solved: true,
          ratingAfter: 1520,
          createdAt: '2026-03-02T00:00:00Z',
        }),
        attempt({
          id: 'a3',
          tags: ['burn'],
          solved: true,
          ratingAfter: 1540.375,
          createdAt: '2026-03-03T00:00:00Z',
        }),
      ],
      solo: [solo({ id: 's1', score: 500000 })],
      rank: { rank: 8, total: 100 },
    });

  it('shows the username, rank badge, headline numbers, and member-since line', async () => {
    render(
      <Profile
        db={richDb()}
        duelDb={noDuels}
        userId="u1"
        username="stackmaster"
        tags={[]}
        puzzleRating={1540}
        duelRating={null}
        personalBest={500000}
        joinedAt="2026-03-15T00:00:00Z"
      />,
    );

    await waitFor(() =>
      expect(screen.getByTestId('profile-username')).toHaveTextContent('stackmaster'),
    );

    const rank = screen.getByTestId('profile-rank');
    // The header rank names its pool: it is the puzzles-rating percentile, never a bare "Rank".
    expect(rank).toHaveTextContent('Puzzles rank');
    expect(rank).toHaveTextContent('#8');
    expect(rank).toHaveTextContent('Top 8% by puzzles rating');

    expect(screen.getByTestId('profile-card-puzzle')).toHaveTextContent('1,540');
    expect(screen.getByTestId('profile-card-puzzle')).toHaveTextContent('▲ 40.38');
    expect(screen.getByTestId('profile-card-pb')).toHaveTextContent('500,000');

    // Rating cards use the mode names Puzzles / Ranked, never "Puzzle"/"Duel".
    expect(screen.getByTestId('profile-card-puzzle')).toHaveTextContent('Puzzles rating');
    expect(screen.getByTestId('profile-card-duel')).toHaveTextContent('Ranked rating');
    expect(screen.getByTestId('view-profile')).not.toHaveTextContent('Duel rating');
    expect(screen.getByTestId('view-profile')).not.toHaveTextContent('Puzzle rating');

    const section = screen.getByTestId('view-profile');
    expect(section).toHaveTextContent('Level 19 starter');
    expect(section).toHaveTextContent('Joined Mar 2026');
  });

  it('lists recent activity, flagging the personal-best game', async () => {
    render(
      <Profile
        db={richDb()}
        duelDb={noDuels}
        userId="u1"
        username="stackmaster"
        tags={[]}
        puzzleRating={1540}
        duelRating={null}
        personalBest={500000}
      />,
    );

    const feed = await screen.findByTestId('profile-activity');
    expect(feed).toHaveTextContent('Solved a puzzle');
    expect(feed).toHaveTextContent('+20.38');
    expect(feed).toHaveTextContent('New personal best');
  });

  it('drills the weakest types on "Drill these" and opens History on "See all"', async () => {
    const user = userEvent.setup();
    const onFocusTags = vi.fn();
    const onSeeAllActivity = vi.fn();
    render(
      <Profile
        db={richDb()}
        duelDb={noDuels}
        userId="u1"
        username="stackmaster"
        tags={[]}
        puzzleRating={1540}
        duelRating={null}
        personalBest={500000}
        onFocusTags={onFocusTags}
        onSeeAllActivity={onSeeAllActivity}
      />,
    );

    await user.click(await screen.findByRole('button', { name: 'Drill these' }));
    // T-spin (1/2 solved) is weaker than burn (1/1), so it leads the focus set.
    expect(onFocusTags).toHaveBeenCalledWith(['t-spin', 'burn']);

    await user.click(screen.getByRole('button', { name: 'See all' }));
    expect(onSeeAllActivity).toHaveBeenCalledOnce();
  });

  it('shows the best single PAL game as PAL best lines, never a lifetime sum (owner ruling 2026-07-24)', async () => {
    // The stat is a best now, so these two games show 2.
    render(
      <Profile
        db={makeDb({
          solo: [
            solo({ id: 'p1', gameType: 'pal', startLevel: 18, level: 18, lines: 2, score: 61200 }),
            solo({ id: 'p2', gameType: 'pal', startLevel: 12, level: 12, lines: 1, score: 24400 }),
          ],
        })}
        duelDb={noDuels}
        userId="u1"
        username="stackmaster"
        tags={[]}
        puzzleRating={1540}
        duelRating={null}
        personalBest={null}
      />,
    );

    const pal = await screen.findByTestId('profile-pal');
    expect(pal).toHaveTextContent('PAL best lines');
    expect(pal).not.toHaveTextContent('PAL lines cleared');
    expect(pal).toHaveTextContent('2');
    expect(pal).not.toHaveTextContent('3');
  });

  it('degrades gracefully for a fresh anonymous player: no rank, empty activity', async () => {
    render(
      <Profile
        db={makeDb()}
        userId="u1"
        username={null}
        tags={[]}
        puzzleRating={1500}
        duelRating={null}
        personalBest={null}
      />,
    );

    await waitFor(() =>
      expect(screen.getByTestId('profile-username')).toHaveTextContent('Anonymous'),
    );
    expect(screen.queryByTestId('profile-rank')).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId('view-profile')).getByTestId('profile-activity-empty'),
    ).toBeInTheDocument();
  });

  it('hides the avatar and calling-card editors for a guest, showing a nudge instead', async () => {
    render(
      <Profile
        db={makeDb()}
        duelDb={noDuels}
        userId="u1"
        username={null}
        tags={[]}
        puzzleRating={1500}
        duelRating={null}
        personalBest={null}
        isAnonymous
      />,
    );

    await screen.findByTestId('view-profile');
    expect(screen.queryByRole('button', { name: 'Customize your avatar' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Customize your calling card' }),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('profile-identity-signup-nudge')).toHaveTextContent(/sign up/i);
  });

  it('shows the avatar and calling-card editors for a signed-in player, no nudge', async () => {
    render(
      <Profile
        db={makeDb()}
        duelDb={noDuels}
        userId="u1"
        username="stackmaster"
        tags={[]}
        puzzleRating={1500}
        duelRating={null}
        personalBest={null}
        onSaveIdentity={vi.fn(async () => {})}
      />,
    );

    await screen.findByTestId('view-profile');
    expect(screen.getByRole('button', { name: 'Customize your avatar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Customize your calling card' })).toBeInTheDocument();
    expect(screen.queryByTestId('profile-identity-signup-nudge')).not.toBeInTheDocument();
  });

  it('shows rollovers once a 1.6M game exists', async () => {
    const db = makeDb({
      solo: [
        solo({ id: 's1', score: 1_753_360 }),
        solo({ id: 's2', score: 1_000_000 }),
        solo({ id: 's3', score: 500_000 }),
      ],
    });
    render(
      <Profile
        db={db}
        duelDb={noDuels}
        userId="u1"
        username="stackmaster"
        tags={[]}
        puzzleRating={1540}
        duelRating={null}
        personalBest={1753360}
      />,
    );

    const badge = await screen.findByTestId('calling-card-second-stat');
    expect(badge).toHaveTextContent('1');
    expect(badge).toHaveTextContent('rollovers');
    expect(screen.getByTestId('view-profile')).not.toHaveTextContent('maxouts');
  });

  it('keeps showing maxouts while no rollover exists', async () => {
    const db = makeDb({ solo: [solo({ id: 's1', score: 1_000_000 })] });
    render(
      <Profile
        db={db}
        duelDb={noDuels}
        userId="u1"
        username="stackmaster"
        tags={[]}
        puzzleRating={1540}
        duelRating={null}
        personalBest={1000000}
      />,
    );

    const badge = await screen.findByTestId('calling-card-second-stat');
    expect(badge).toHaveTextContent('1');
    expect(badge).toHaveTextContent('maxouts');
    expect(screen.getByTestId('view-profile')).not.toHaveTextContent('rollovers');
  });

  it("renders ANOTHER player's stats from public aggregates, never the viewer's", async () => {
    const foreign: PlayerProfileStats = {
      // The target's real standing; must show instead of the viewer's props.
      puzzleRating: 1720,
      rank: { rank: 3, total: 200 },
      ratedCount: 42,
      solved: 30,
      accuracy: [
        { tag: 't-spin', attempts: 10, solved: 3 },
        { tag: 'burn', attempts: 5, solved: 5 },
      ],
      puzzleTrend: [
        { ratingAfter: 1700, createdAt: '2026-03-01T00:00:00Z' },
        { ratingAfter: 1720, createdAt: '2026-03-02T00:00:00Z' },
      ],
      solo: {
        best: 812345,
        reachedLevel: 29,
        maxouts: 1,
        rollovers: 0,
        startLevel: 19,
        games: 12,
        lines: 2760,
      },
      pbTrend: [500000, 812345],
      pal: { best: null, bestLines: 0, games: 0 },
    };
    render(
      <Profile
        foreign={foreign}
        duelDb={noDuels}
        userId="rival-id"
        username="rival"
        tags={[]}
        // The VIEWER's own numbers: they must NOT leak onto the target's page.
        puzzleRating={1500}
        duelRating={1600}
        personalBest={812345}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('profile-username')).toHaveTextContent('rival'));

    // This used to show your own rank on someone else's page.
    const rank = screen.getByTestId('profile-rank');
    expect(rank).toHaveTextContent('#3');
    expect(rank).toHaveTextContent('Top 2% by puzzles rating');

    // Accuracy comes from the aggregate, weakest type first (t-spin 30%).
    const acc = screen.getByTestId('profile-accuracy');
    expect(acc).toHaveTextContent('30%');
    expect(screen.getByTestId('view-profile')).toHaveTextContent('42 rated puzzles');

    // Self-only actions are absent on a foreign profile.
    expect(screen.queryByRole('button', { name: 'Drill these' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'See all' })).not.toBeInTheDocument();
  });

  it("shows ANOTHER player's recent puzzle and solo events via the public reads, never the own-row reads", async () => {
    const foreign: PlayerProfileStats = {
      puzzleRating: 1620,
      rank: { rank: 5, total: 200 },
      ratedCount: 4,
      solved: 3,
      accuracy: [],
      puzzleTrend: [],
      solo: {
        games: 2,
        best: 450000,
        startLevel: 18,
        reachedLevel: 24,
        maxouts: 0,
        rollovers: 0,
        lines: 120,
      },
      pbTrend: [450000],
      pal: { best: null, bestLines: 0, games: 0 },
    };
    // The own-row reads must never fire for a foreign profile.
    const ownAttempts = vi.fn(async () => []);
    const ownSolo = vi.fn(async () => []);
    const db: ProfileDataDb = {
      getUserAttemptHistory: ownAttempts,
      getUserSoloGames: ownSolo,
      async getPuzzleRankPercentile() {
        return null;
      },
      async getPlayerRecentAttempts() {
        return [
          {
            id: 'ra1',
            solved: true,
            ratingAfter: 1610,
            createdAt: '2026-07-22T10:00:00Z',
            tags: ['t-spin' as const],
          },
          {
            id: 'ra2',
            solved: false,
            ratingAfter: 1602,
            createdAt: '2026-07-22T11:00:00Z',
            tags: [],
          },
        ];
      },
      async getPlayerRecentSoloGames() {
        return [
          {
            id: 'rs1',
            score: 300000,
            startLevel: 18,
            playedAt: '2026-07-22T09:00:00Z',
            gameType: null,
          },
          {
            id: 'rs2',
            score: 21000,
            startLevel: 29,
            playedAt: '2026-07-22T08:00:00Z',
            gameType: 'crunch:15',
          },
        ];
      },
    };
    render(
      <Profile
        foreign={foreign}
        db={db}
        duelDb={noDuels}
        userId="rival-id"
        username="burnrows"
        tags={[]}
        puzzleRating={1500}
        duelRating={null}
        personalBest={null}
      />,
    );

    const feed = await screen.findByTestId('profile-activity');
    expect(feed).toHaveTextContent('Solved a puzzle');
    expect(feed).toHaveTextContent('Missed a puzzle');
    expect(feed).toHaveTextContent('Solo game');
    expect(feed).toHaveTextContent('300,000 · L18 start');
    expect(feed).toHaveTextContent('Solo game (Crunch 15)');
    expect(ownAttempts).not.toHaveBeenCalled();
    expect(ownSolo).not.toHaveBeenCalled();
  });
});

describe('Profile playstyle selector', () => {
  it('reads the saved lens as a playstyle and writes the mapped lens on change', async () => {
    const user = userEvent.setup();
    const changeAnalysisLens = vi.fn();
    render(
      <PrefsProvider
        bindings={DEFAULT_BINDINGS}
        muted={false}
        analysisLens="X....."
        changeAnalysisLens={changeAnalysisLens}
      >
        <Profile
          db={makeDb()}
          duelDb={noDuels}
          userId="u1"
          username="stackmaster"
          tags={[]}
          puzzleRating={1500}
          duelRating={null}
          personalBest={null}
        />
      </PrefsProvider>,
    );

    const select = (await screen.findByRole('combobox', {
      name: 'Playstyle',
    })) as HTMLSelectElement;
    // The saved DAS lens reads as the DAS playstyle, not a raw timeline.
    expect(select).toHaveValue('das');
    // The Hz numbers never appear on the profile.
    expect(screen.getByTestId('profile-grading-speed')).not.toHaveTextContent('Hz');

    // Roll maps to 20Hz, so picking Roll writes the 20Hz lens.
    await user.selectOptions(select, 'roll');
    expect(changeAnalysisLens).toHaveBeenCalledWith('X..');
  });

  it('shows a Custom state when the saved lens is one the playstyle trio does not cover', async () => {
    render(
      <PrefsProvider
        bindings={DEFAULT_BINDINGS}
        muted={false}
        analysisLens="X."
        changeAnalysisLens={vi.fn()}
      >
        <Profile
          db={makeDb()}
          duelDb={noDuels}
          userId="u1"
          username="stackmaster"
          tags={[]}
          puzzleRating={1500}
          duelRating={null}
          personalBest={null}
        />
      </PrefsProvider>,
    );
    const select = (await screen.findByRole('combobox', {
      name: 'Playstyle',
    })) as HTMLSelectElement;
    expect(select).toHaveValue('custom');
    expect(screen.getByRole('option', { name: 'Custom (set in Analysis)' })).toBeInTheDocument();
  });

  it('hides the grading-speed control on a foreign profile', () => {
    const foreign: PlayerProfileStats = {
      puzzleRating: 1720,
      rank: { rank: 3, total: 200 },
      ratedCount: 42,
      solved: 30,
      accuracy: [],
      puzzleTrend: [],
      solo: {
        best: 0,
        reachedLevel: 0,
        maxouts: 0,
        rollovers: 0,
        startLevel: 19,
        games: 0,
        lines: 0,
      },
      pbTrend: [],
      pal: { best: null, bestLines: 0, games: 0 },
    };
    render(
      <PrefsProvider bindings={DEFAULT_BINDINGS} muted={false}>
        <Profile
          foreign={foreign}
          duelDb={noDuels}
          userId="rival-id"
          username="rival"
          tags={[]}
          puzzleRating={1500}
          duelRating={null}
          personalBest={null}
        />
      </PrefsProvider>,
    );
    expect(
      screen.queryByRole('combobox', { name: 'Default grading speed' }),
    ).not.toBeInTheDocument();
  });
});

describe('Profile admin view toggle', () => {
  function makeAdminDb(admin: boolean): AdminTagDb {
    return {
      async isAdmin() {
        return admin;
      },
      async getPlayerTags() {
        return new Map();
      },
      async grantTag() {},
      async revokeTag() {},
      async getPlayerGrants() {
        return { isPro: false, admin: false, adminEligible: true, ownerAdmin: false };
      },
      async setComp() {},
      async setAdmin() {},
    };
  }

  it('gates the badge-grant controls behind an admin-only toggle that starts off', async () => {
    const user = userEvent.setup();
    render(
      <Profile
        db={makeDb()}
        duelDb={noDuels}
        userId="u1"
        username="stackmaster"
        tags={[]}
        adminDb={makeAdminDb(true)}
        puzzleRating={1500}
        duelRating={null}
        personalBest={null}
      />,
    );

    // An admin sees the toggle, off by default, with the grant controls hidden.
    const toggle = await screen.findByRole('checkbox', { name: 'Admin view' });
    expect(toggle).not.toBeChecked();
    expect(screen.queryByTestId('admin-tag-controls')).not.toBeInTheDocument();

    await user.click(toggle);
    expect(await screen.findByTestId('admin-tag-controls')).toBeInTheDocument();

    await user.click(toggle);
    expect(screen.queryByTestId('admin-tag-controls')).not.toBeInTheDocument();
  });

  it('holds the whole profile behind a skeleton until data and admin status resolve, so nothing pops in late', async () => {
    // The jank: content that mounts after the first paint shoves the page down as each piece
    // arrives.
    let resolveAdmin: (v: boolean) => void = () => {};
    const adminDb: AdminTagDb = {
      isAdmin: () => new Promise<boolean>((res) => (resolveAdmin = res)),
      async getPlayerTags() {
        return new Map();
      },
      async grantTag() {},
      async revokeTag() {},
      async getPlayerGrants() {
        return { isPro: false, admin: false, adminEligible: true, ownerAdmin: false };
      },
      async setComp() {},
      async setAdmin() {},
    };
    render(
      <Profile
        db={makeDb({ attempts: [attempt({ id: 'a1', tags: ['t-spin'] })] })}
        duelDb={noDuels}
        userId="u1"
        username="stackmaster"
        tags={[]}
        adminDb={adminDb}
        puzzleRating={1540}
        duelRating={null}
        personalBest={500000}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('profile-skeleton')).toBeInTheDocument());
    expect(screen.queryByTestId('profile-username')).not.toBeInTheDocument();

    resolveAdmin(true);

    await waitFor(() => expect(screen.getByTestId('profile-username')).toBeInTheDocument());
    expect(screen.queryByTestId('profile-skeleton')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Admin view' })).toBeInTheDocument();
  });

  it('shows a non-admin viewer neither the toggle nor the controls', async () => {
    render(
      <Profile
        db={makeDb()}
        duelDb={noDuels}
        userId="u1"
        username="stackmaster"
        tags={[]}
        adminDb={makeAdminDb(false)}
        puzzleRating={1500}
        duelRating={null}
        personalBest={null}
      />,
    );

    await waitFor(() =>
      expect(screen.getByTestId('profile-username')).toHaveTextContent('stackmaster'),
    );
    expect(screen.queryByRole('checkbox', { name: 'Admin view' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-tag-controls')).not.toBeInTheDocument();
  });
});
