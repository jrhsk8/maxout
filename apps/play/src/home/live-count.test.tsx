// @vitest-environment jsdom

import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { createDuelTestHub } from '../test/duel-hub.js';
import { HomeHub } from './HomeHub.js';
import { LIVE_COUNT_FLOOR, useLiveCount } from './live-count.js';

import '@testing-library/jest-dom/vitest';

afterEach(cleanup);

const NO_GAMES = { getPlayerRecentSoloGames: async () => [] };

function Client({
  realtime,
  userId,
  admin,
}: {
  realtime: ReturnType<typeof createDuelTestHub>['realtime'];
  userId: string;
  admin: boolean;
}) {
  const liveCount = useLiveCount(realtime, userId);
  return (
    <HomeHub
      db={NO_GAMES}
      userId={userId}
      guest
      showDuels
      duelRating={null}
      personalBest={null}
      solvedCount={0}
      liveCount={liveCount}
      admin={admin}
      onOpen={() => {}}
      onOpenGame={() => {}}
      onFocusTags={() => {}}
    />
  );
}

/** Flushes the hub's microtask-scheduled presence syncs into React. */
const flush = () => act(async () => {});

describe('the live-visitor count', () => {
  it('counts distinct people over the site presence channel, tabs deduped', async () => {
    const { realtime, realtimeFor } = createDuelTestHub();
    render(<Client realtime={realtime} userId="admin-1" admin />);
    await flush();
    expect(screen.getByTestId('home-live')).toHaveTextContent('1 player online now');

    const other = realtimeFor().joinSite();
    await other.track({ userId: 'guest-2', onSite: true });
    await flush();
    expect(screen.getByTestId('home-live')).toHaveTextContent('2 players online now');

    const secondTab = realtimeFor().joinSite();
    await secondTab.track({ userId: 'guest-2', onSite: true });
    await flush();
    expect(screen.getByTestId('home-live')).toHaveTextContent('2 players online now');

    // Both of that person's tabs close: back to just the admin.
    await other.leave();
    await secondTab.leave();
    await flush();
    expect(screen.getByTestId('home-live')).toHaveTextContent('1 player online now');
  });

  it('hides below the floor for a player, shows at the floor', async () => {
    const { realtime, realtimeFor } = createDuelTestHub();
    render(<Client realtime={realtime} userId="player-1" admin={false} />);
    for (let i = 2; i < LIVE_COUNT_FLOOR; i++) {
      await realtimeFor()
        .joinSite()
        .track({ userId: `guest-${i}`, onSite: true });
    }
    await flush();
    expect(screen.queryByTestId('home-live')).not.toBeInTheDocument();

    await realtimeFor().joinSite().track({ userId: 'guest-floor', onSite: true });
    await flush();
    expect(screen.getByTestId('home-live')).toHaveTextContent(
      `${LIVE_COUNT_FLOOR} players online now`,
    );
  });

  it('always shows the true count to an admin, even alone', async () => {
    const { realtime } = createDuelTestHub();
    render(<Client realtime={realtime} userId="admin-1" admin />);
    await flush();
    expect(screen.getByTestId('home-live')).toHaveTextContent('1 player online now');
  });
});
