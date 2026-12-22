/** Checks the pre-game reveal's dismissal. */
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DuelSessionState } from './duel-session.js';
import { DuelStartingScreen } from './play-screens/DuelStartingScreen.js';
import type { CallingCardData } from './useCallingCardData.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

function card(): CallingCardData {
  return {
    country: null,
    tags: [],
    isPro: false,
    stats: {
      solo: {
        reachedLevel: 29,
        maxouts: 0,
        rollovers: 0,
        best: 700_000,
        games: 12,
        lines: 900,
        startLevel: 18,
      },
      ranked: { rating: 1500, wins: 3, losses: 2, games: 5 },
      puzzles: { rating: 1500, solved: 40, rank: null, ratedCount: 40 },
    },
    slots: null,
    accent: null,
  };
}

const ui = fromPartial<DuelSessionState>({
  awaitingReady: true,
  opponent: { username: 'foe', rating: 1500 },
});

function renderStarting(
  over: { myCard?: CallingCardData | null; oppCard?: CallingCardData | null } = {},
) {
  return render(
    <DuelStartingScreen
      ui={ui}
      secondsLeft={null}
      onConfirmReady={() => {}}
      onReset={() => {}}
      feedPanel={null}
      myUsername="me"
      myCard={over.myCard === undefined ? card() : over.myCard}
      oppCard={over.oppCard === undefined ? card() : over.oppCard}
    />,
  );
}

describe('pre-game reveal dismissal', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows the face-off, then clears itself after the hold', () => {
    renderStarting();
    expect(screen.getByTestId('duel-reveal')).toBeInTheDocument();
    expect(screen.getByTestId('duel-ready')).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(4_000));
    expect(screen.queryByTestId('duel-reveal')).not.toBeInTheDocument();
    expect(screen.getByTestId('duel-ready')).toBeInTheDocument();
  });

  it('a click anywhere on the overlay skips it immediately', () => {
    renderStarting();
    fireEvent.click(screen.getByTestId('duel-reveal'));
    expect(screen.queryByTestId('duel-reveal')).not.toBeInTheDocument();
    expect(screen.getByTestId('duel-ready')).toBeInTheDocument();
  });

  it('a missing card (bot opponent) means no overlay at all', () => {
    renderStarting({ oppCard: null });
    expect(screen.queryByTestId('duel-reveal')).not.toBeInTheDocument();
    expect(screen.getByTestId('duel-ready')).toBeInTheDocument();
  });
});
