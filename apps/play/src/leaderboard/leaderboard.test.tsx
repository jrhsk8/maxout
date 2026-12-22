/**
 * Checks the Leaderboard page: the three boards load their top rows, the viewer's own row
 * highlights in place or pins below a gap when ranked outside the top N, the Ranked Show bots
 * checkbox interleaves unlinked bot rows by rating, the Solo Level 39 Super Killscreen filter
 * reranks, the boards sort by their headers like History's tables, and the empty / unranked states
 * read right.
 */
// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import type {
  BotPersonaRecord,
  DuelLeaderboardEntry,
  PuzzleLeaderboardEntry,
  SoloLeaderboardEntry,
} from '@trainer/data';

import { Leaderboard, type LeaderboardDb, type LeaderboardDuelDb } from './Leaderboard.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

function soloEntry(
  over: Partial<SoloLeaderboardEntry> & { userId: string; rank: number },
): SoloLeaderboardEntry {
  return { best: 500000, maxouts: 0, rollovers: 0, lines: 100, games: 5, ...over };
}

function puzzleEntry(
  over: Partial<PuzzleLeaderboardEntry> & { userId: string; rank: number },
): PuzzleLeaderboardEntry {
  return { rating: 1600, solved: 10, accuracy: 0.8, ...over };
}

function duelEntry(
  over: Partial<DuelLeaderboardEntry> & { userId: string; username: string },
): DuelLeaderboardEntry {
  return { rating: 1600, games: 10, wins: 6, losses: 4, tags: [], country: null, ...over };
}

/** A minimal LeaderboardDb; every read empty/null unless overridden. */
function fakeDb(over: Partial<LeaderboardDb> = {}): LeaderboardDb {
  return {
    async getSoloLeaderboard() {
      return [];
    },
    async getSoloRank() {
      return null;
    },
    async getPuzzleLeaderboard() {
      return [];
    },
    async getPuzzleLeaderboardSelf() {
      return null;
    },
    async getUsernames(ids) {
      return new Map(ids.map((id) => [id, `username-${id}`]));
    },
    async getPlayerTags() {
      return new Map();
    },
    async getPlayerProfiles() {
      return new Map();
    },
    ...over,
  };
}

/** A minimal LeaderboardDuelDb; the Ranked tab stays empty unless overridden. */
function fakeDuelDb(over: Partial<LeaderboardDuelDb> = {}): LeaderboardDuelDb {
  return {
    async getDuelLeaderboard() {
      return [];
    },
    async getDuelSelfRank() {
      return null;
    },
    async getPlayerDuelRecord() {
      return { wins: 0, losses: 0, pending: 0 };
    },
    async listBotPersonas() {
      return [];
    },
    ...over,
  };
}

function bot(over: Partial<BotPersonaRecord> & { key: string; rating: number }): BotPersonaRecord {
  return {
    name: over.key,
    deviation: 75,
    volatility: 0.06,
    homeLevels: [18, 19],
    modelVersion: 7,
    country: null,
    avatarPiece: null,
    avatarRotation: null,
    avatarLevel: null,
    anchorRating: null,
    ...over,
  };
}

describe('Leaderboard', () => {
  it('opens on Solo by default and shows the tab row Solo / Ranked / Puzzles', async () => {
    render(<Leaderboard db={fakeDb()} userId="u1" />);
    const tabs = screen.getByTestId('leaderboard-tab-seg');
    expect(within(tabs).getByRole('tab', { name: /Solo/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(within(tabs).getByRole('tab', { name: 'Ranked' })).toBeInTheDocument();
    expect(within(tabs).getByRole('tab', { name: 'Puzzles' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('leaderboard-empty')).toBeInTheDocument());
  });

  it('lists the Solo top rows and highlights the viewer in place with a You chip', async () => {
    const db = fakeDb({
      async getSoloLeaderboard() {
        return [
          soloEntry({ userId: 'u1', rank: 1, best: 999999 }),
          soloEntry({ userId: 'u2', rank: 2, best: 800000 }),
        ];
      },
      async getSoloRank() {
        return {
          userId: 'u1',
          rank: 1,
          total: 2,
          best: 999999,
          maxouts: 1,
          rollovers: 0,
          lines: 130,
          games: 3,
        };
      },
    });
    render(<Leaderboard db={db} userId="u1" />);
    const table = await screen.findByTestId('leaderboard-table-solo');
    const rows = within(table).getAllByRole('row');
    // Header + two entries, no pinned self-row (u1 is already row 1).
    expect(rows).toHaveLength(3);
    expect(screen.queryByTestId('leaderboard-self-row')).not.toBeInTheDocument();
    expect(within(table).getByText('You')).toBeInTheDocument();
    expect(within(table).getByText('username-u1')).toBeInTheDocument();
    expect(within(table).getByText('999,999')).toBeInTheDocument();
  });

  it('pins the self-row below a gap when the viewer ranks outside the visible top rows', async () => {
    const db = fakeDb({
      async getSoloLeaderboard() {
        return [soloEntry({ userId: 'u2', rank: 1, best: 999999 })];
      },
      async getSoloRank() {
        return {
          userId: 'u1',
          rank: 47,
          total: 200,
          best: 300000,
          maxouts: 0,
          rollovers: 0,
          lines: 60,
          games: 1,
        };
      },
    });
    render(<Leaderboard db={db} userId="u1" />);
    const self = await screen.findByTestId('leaderboard-self-row');
    expect(within(self).getByText('47')).toBeInTheDocument();
    expect(within(self).getByText('You')).toBeInTheDocument();
  });

  it('the Level 39 Super Killscreen filter reranks the Solo board when checked', async () => {
    const user = userEvent.setup();
    let lastCall: [number, boolean] | null = null;
    const db = fakeDb({
      async getSoloLeaderboard(limit, l39Only) {
        lastCall = [limit ?? 50, l39Only ?? false];
        return [soloEntry({ userId: 'u1', rank: 1 })];
      },
    });
    render(<Leaderboard db={db} userId="u1" />);
    await waitFor(() => expect(lastCall).toEqual([50, false]));
    await user.click(screen.getByLabelText(/Level 39 Super Killscreen/));
    await waitFor(() => expect(lastCall).toEqual([50, true]));
  });

  it('a Solo header click sorts the board and Reset sort returns to rank order', async () => {
    const user = userEvent.setup();
    const db = fakeDb({
      async getSoloLeaderboard() {
        return [
          soloEntry({ userId: 'u1', rank: 1, best: 900000, games: 2 }),
          soloEntry({ userId: 'u2', rank: 2, best: 800000, games: 9 }),
        ];
      },
    });
    render(<Leaderboard db={db} userId="u1" />);
    const table = await screen.findByTestId('leaderboard-table-solo');
    const usernames = () =>
      within(table)
        .getAllByRole('row')
        .slice(1)
        .map((row) => within(row).getByText(/username-/).textContent);
    expect(usernames()).toEqual(['username-u1', 'username-u2']);

    await user.click(within(table).getByRole('button', { name: /Games played/ }));
    expect(usernames()).toEqual(['username-u2', 'username-u1']);

    await user.click(screen.getByTestId('history-sort-reset'));
    expect(usernames()).toEqual(['username-u1', 'username-u2']);
  });

  it('Solo empty board shows the empty copy plus the join nudge', async () => {
    render(<Leaderboard db={fakeDb()} userId="u1" />);
    expect(await screen.findByTestId('leaderboard-empty')).toHaveTextContent('No games yet.');
    expect(screen.getByText('Sign up and finish a game to show up here.')).toBeInTheDocument();
  });

  it('the Ranked bots toggle interleaves unlinked bot rows by rating, off by default', async () => {
    const user = userEvent.setup();
    const duelDb = fakeDuelDb({
      async getDuelLeaderboard() {
        return [
          duelEntry({ userId: 'u1', username: 'ace', rating: 1700 }),
          duelEntry({ userId: 'u2', username: 'bee', rating: 1500 }),
        ];
      },
      async listBotPersonas() {
        return [bot({ key: 'ghost', rating: 1600 })];
      },
    });
    render(<Leaderboard db={fakeDb()} userId="u1" duelDb={duelDb} />);
    await userEvent.click(screen.getByRole('tab', { name: 'Ranked' }));
    const table = await screen.findByTestId('leaderboard-table-ranked');
    // Bots off by default: only the two humans, no BOT tag.
    expect(within(table).queryByText('BOT')).not.toBeInTheDocument();
    expect(within(table).getAllByRole('row')).toHaveLength(3); // header + 2

    await user.click(screen.getByTestId('leaderboard-bots-toggle').querySelector('input')!);
    await waitFor(() => expect(within(table).getByText('BOT')).toBeInTheDocument());
    const rows = within(table).getAllByRole('row').slice(1);
    // Ace (1700) > ghost (1600) > bee (1500): the bot slots in the middle.
    expect(within(rows[0]).getByText('ace')).toBeInTheDocument();
    expect(within(rows[1]).getByText('ghost')).toBeInTheDocument();
    expect(within(rows[2]).getByText('bee')).toBeInTheDocument();
    // The bot row is not clickable (no onOpenBot handler wired for it).
    expect(within(rows[1]).queryByRole('link')).not.toBeInTheDocument();
  });

  it('a bot row click opens its /bot/{key} profile when onOpenBot is wired', async () => {
    const user = userEvent.setup();
    const duelDb = fakeDuelDb({
      async getDuelLeaderboard() {
        return [duelEntry({ userId: 'u1', username: 'ace', rating: 1700 })];
      },
      async listBotPersonas() {
        return [bot({ key: 'ghost', name: 'Ghost', rating: 1600 })];
      },
    });
    const opened: string[] = [];
    render(
      <Leaderboard
        db={fakeDb()}
        userId="u1"
        duelDb={duelDb}
        onOpenBot={(key) => opened.push(key)}
      />,
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Ranked' }));
    const table = await screen.findByTestId('leaderboard-table-ranked');
    await user.click(screen.getByTestId('leaderboard-bots-toggle').querySelector('input')!);
    await user.click(within(table).getByRole('link', { name: 'Ghost' }));
    expect(opened).toEqual(['ghost']);
  });

  it('Ranked empty board (no duelDb) shows the empty copy, not a crash', async () => {
    render(<Leaderboard db={fakeDb()} userId="u1" />);
    await userEvent.click(screen.getByRole('tab', { name: 'Ranked' }));
    expect(await screen.findByTestId('leaderboard-empty')).toHaveTextContent(
      'No ranked players yet.',
    );
  });

  it('lists the Puzzles top rows with rating/solved/accuracy and an unranked nudge when the viewer has never rated', async () => {
    const db = fakeDb({
      async getPuzzleLeaderboard() {
        return [puzzleEntry({ userId: 'u2', rank: 1, rating: 1800, solved: 40, accuracy: 0.9 })];
      },
      async getPuzzleLeaderboardSelf() {
        return null;
      },
    });
    render(<Leaderboard db={db} userId="u1" />);
    await userEvent.click(screen.getByRole('tab', { name: 'Puzzles' }));
    const table = await screen.findByTestId('leaderboard-table-puzzle');
    expect(within(table).getByText('1800')).toBeInTheDocument();
    expect(within(table).getByText('90%')).toBeInTheDocument();
    expect(
      screen.getByText('Sign up and play a rated puzzle to show up here.'),
    ).toBeInTheDocument();
  });

  it("a row click opens the clicked player's profile", async () => {
    const user = userEvent.setup();
    const db = fakeDb({
      async getPuzzleLeaderboard() {
        return [puzzleEntry({ userId: 'u2', rank: 1 })];
      },
    });
    const opened: [string, string][] = [];
    render(
      <Leaderboard
        db={db}
        userId="u1"
        initialTab="puzzle"
        onOpenProfile={(id, username) => opened.push([id, username])}
      />,
    );
    const table = await screen.findByTestId('leaderboard-table-puzzle');
    await user.click(within(table).getByRole('link', { name: 'username-u2' }));
    expect(opened).toEqual([['u2', 'username-u2']]);
  });

  it('a player name is a real anchor with its /player address', async () => {
    const db = fakeDb({
      async getPuzzleLeaderboard() {
        return [puzzleEntry({ userId: 'u2', rank: 1 })];
      },
    });
    render(<Leaderboard db={db} userId="u1" initialTab="puzzle" onOpenProfile={() => {}} />);
    const table = await screen.findByTestId('leaderboard-table-puzzle');
    const link = within(table).getByRole('link', { name: 'username-u2' });
    expect(link.tagName).toBe('A');
    expect(link).toHaveAttribute('href', '/player/username-u2');
  });

  it('fires onTabChange when the viewer switches boards', async () => {
    const changes: string[] = [];
    render(<Leaderboard db={fakeDb()} userId="u1" onTabChange={(t) => changes.push(t)} />);
    await userEvent.click(screen.getByRole('tab', { name: 'Puzzles' }));
    expect(changes).toEqual(['puzzle']);
  });

  it('clears a stale error banner once a retry succeeds (the Solo L39 toggle refiring the load)', async () => {
    const user = userEvent.setup();
    let call = 0;
    const db = fakeDb({
      async getSoloLeaderboard() {
        call += 1;
        if (call === 1) throw new Error('network blip');
        return [soloEntry({ userId: 'u1', rank: 1 })];
      },
    });
    render(<Leaderboard db={db} userId="u1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('network blip');
    await user.click(screen.getByLabelText(/Level 39 Super Killscreen/));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(await screen.findByTestId('leaderboard-table-solo')).toBeInTheDocument();
  });

  it('a bot-roster fetch failure sets the error banner instead of a silent unhandled rejection, and a later retry succeeds', async () => {
    const user = userEvent.setup();
    let call = 0;
    const duelDb = fakeDuelDb({
      async getDuelLeaderboard() {
        return [duelEntry({ userId: 'u1', username: 'ace', rating: 1700 })];
      },
      async listBotPersonas() {
        call += 1;
        if (call === 1) throw new Error('bots blip');
        return [bot({ key: 'ghost', rating: 1600 })];
      },
    });
    render(<Leaderboard db={fakeDb()} userId="u1" duelDb={duelDb} />);
    await user.click(screen.getByRole('tab', { name: 'Ranked' }));
    await screen.findByTestId('leaderboard-table-ranked');

    const toggle = () => screen.getByTestId('leaderboard-bots-toggle').querySelector('input')!;
    await user.click(toggle());
    expect(await screen.findByRole('alert')).toHaveTextContent('bots blip');

    await user.click(toggle());
    await user.click(toggle());
    await waitFor(() =>
      expect(
        within(screen.getByTestId('leaderboard-table-ranked')).getByText('BOT'),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
