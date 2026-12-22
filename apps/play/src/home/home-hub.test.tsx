// @vitest-environment jsdom
/** Checks both Home pages: the one for visitors and the one for players with games. */

import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PlayerRecentSoloGame } from '@trainer/data';

import { coachingCopy, DRILL_ROUTE } from '../copy/coaching.js';
import { homeCopy } from '../copy/home.js';
import { loadCoachNotes, saveCoachNote } from './coach-notes.js';
import { HomeHub, type HomeHubProps } from './HomeHub.js';

import '@testing-library/jest-dom/vitest';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const game = (id: string, score: number): PlayerRecentSoloGame => ({
  id,
  score,
  startLevel: 18,
  gameType: null,
  playedAt: '2026-12-20T12:00:00.000Z',
});

function renderHome(games: PlayerRecentSoloGame[], over: Partial<HomeHubProps> = {}) {
  const props: HomeHubProps = {
    db: { getPlayerRecentSoloGames: vi.fn(async () => games) },
    userId: 'u1',
    guest: false,
    showDuels: true,
    duelRating: 1512,
    personalBest: 320340,
    solvedCount: 303,
    liveCount: 0,
    admin: false,
    onOpen: vi.fn(),
    onOpenGame: vi.fn(),
    onFocusTags: vi.fn(),
    ...over,
  };
  render(<HomeHub {...props} />);
  return props;
}

describe('the visitor page', () => {
  it('pitches the site to a guest beside a live board, without reading any games', async () => {
    const user = userEvent.setup();
    const props = renderHome([game('g1', 100)], { guest: true });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(homeCopy.heroTitle);
    expect(props.db.getPlayerRecentSoloGames).not.toHaveBeenCalled();
    expect(
      await within(screen.getByTestId('home-board')).findByTestId('next-piece'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: homeCopy.playNowButton }));
    expect(props.onOpen).toHaveBeenCalledWith('solo');
  });

  it('greets a signed-in player with no games the same way', async () => {
    renderHome([]);
    expect(await screen.findByTestId('home-visitor')).toBeInTheDocument();
  });

  it('falls back to the pitch when the games cannot be read', async () => {
    renderHome([], {
      db: {
        getPlayerRecentSoloGames: async () => {
          throw new Error('offline');
        },
      },
    });
    expect(await screen.findByTestId('home-visitor')).toBeInTheDocument();
  });
});

describe('the returning player page', () => {
  it("opens with the coach's read of the newest analyzed game, one click from its example", async () => {
    const user = userEvent.setup();
    saveCoachNote(localStorage, 'u1', 'g2', {
      rec: { kind: 'habit', category: 'avoidable hole', count: 11 },
      piece: 37,
    });
    const props = renderHome([game('g1', 61940), game('g2', 139840)]);

    const coach = await screen.findByTestId('home-coach');
    // It says which game it is about, since that is not the newest one here.
    expect(coach).toHaveTextContent(homeCopy.coachEyebrow(139840));
    expect(coach).toHaveTextContent('Created 11 avoidable holes.');
    await user.click(within(coach).getByRole('button', { name: coachingCopy.showExampleButton }));
    expect(props.onOpenGame).toHaveBeenCalledWith('g2', 37);
    await user.click(within(coach).getByRole('button', { name: coachingCopy.trainThisButton }));
    expect(props.onFocusTags).toHaveBeenCalledWith(DRILL_ROUTE['avoidable hole']);
  });

  it('offers the newest game when none of them has been analyzed here', async () => {
    const user = userEvent.setup();
    // Another player's read on the same device never shows.
    saveCoachNote(localStorage, 'someone-else', 'g1', { rec: { kind: 'clean' }, piece: null });
    const props = renderHome([game('g1', 61940), game('g2', 139840)]);
    const coach = await screen.findByTestId('home-coach');
    expect(coach).toHaveTextContent(homeCopy.coachUnread);
    await user.click(within(coach).getByRole('button', { name: homeCopy.analyzeItButton }));
    expect(props.onOpenGame).toHaveBeenCalledWith('g1', undefined);
  });

  it('lists the last few games and opens the one picked', async () => {
    const user = userEvent.setup();
    const props = renderHome([1, 2, 3, 4, 5, 6].map((n) => game(`g${n}`, n * 10000)));
    expect(await screen.findAllByTestId('home-game')).toHaveLength(5);
    await user.click(screen.getByRole('button', { name: homeCopy.analyzeGameAria(20000) }));
    expect(props.onOpenGame).toHaveBeenCalledWith('g2');
  });
});

describe('coach notes', () => {
  it('replaces an older read of the same game and keeps only the latest few', () => {
    for (let n = 0; n < 20; n++) {
      saveCoachNote(localStorage, 'u1', `g${n}`, { rec: { kind: 'clean' }, piece: null });
    }
    saveCoachNote(localStorage, 'u1', 'g19', {
      rec: { kind: 'habit', category: 'missed tetris', count: 2 },
      piece: 5,
    });
    const notes = loadCoachNotes(localStorage, 'u1');
    expect(notes.get('g19')?.piece).toBe(5);
    expect(notes.has('g0')).toBe(false);
    expect(notes.size).toBeLessThanOrEqual(12);
  });

  it('reads corrupt storage as no notes', () => {
    localStorage.setItem('coach-notes:u1', '{"not": "a list"}');
    expect(loadCoachNotes(localStorage, 'u1').size).toBe(0);
    localStorage.setItem('coach-notes:u1', '[["g1", null], 7]');
    expect(loadCoachNotes(localStorage, 'u1').size).toBe(0);
  });
});
