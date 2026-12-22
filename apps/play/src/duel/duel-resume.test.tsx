/** Checks the capture-side resume banner, the leg's abandon test left uncovered. */

// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BotGameRecord, NewDuelResult } from '@trainer/data';
import { gzipInputs } from '@trainer/game';

import type { AuthUser } from '../auth/index.js';
import { fakeDuelViewDb, inertDuelRealtime } from '../test/duel-fakes.js';
import { BOT_MATCH_KEY } from './duel-recovery.js';
import type { SavedBotMatch } from './duel-session.js';
import { DuelView, type DuelViewDb } from './DuelView.js';

import '@testing-library/jest-dom/vitest';

const user: AuthUser = { id: 'user-1', email: 'a@b.c', isAnonymous: false };

const saved: SavedBotMatch = {
  matchId: 'bot-match-1',
  seed: 'CAFE01',
  startLevel: 18,
  personaKey: 'onyx',
  personaName: 'Onyx',
  personaGlicko: { rating: 1600, deviation: 75, volatility: 0.06 },
  myGlicko: { rating: 1500, deviation: 350, volatility: 0.06 },
  botGameId: 'bot-game-1',
  botScore: 12_340,
  rated: true,
};

function fakeDb(overrides: Partial<DuelViewDb> = {}): DuelViewDb {
  return fakeDuelViewDb({
    async getUsername() {
      return { userId: user.id, username: 'ace', createdAt: '2026-07-05T00:00:00Z' };
    },
    ...overrides,
  });
}

const fakeRealtime = inertDuelRealtime;

function fakeVideoTrack() {
  return {
    kind: 'video',
    stop() {},
    addEventListener() {},
    getSettings: () => ({ deviceId: 'cam-1' }),
  };
}

describe('the capture-side resume banner', () => {
  beforeEach(() => {
    localStorage.clear();
    // The test browser can't scroll.
    Element.prototype.scrollIntoView = function (this: Element) {};
    localStorage.setItem(
      'capture-calibration',
      JSON.stringify({
        board: { x: 0, y: 0, w: 10, h: 10 },
        next: { x: 0, y: 0, w: 10, h: 10 },
        score: { x: 0, y: 0, w: 10, h: 10 },
        lines: { x: 0, y: 0, w: 10, h: 10 },
      }),
    );
    localStorage.setItem('capture-video-device', 'cam-1');
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => ({
          getTracks: () => [fakeVideoTrack()],
          getVideoTracks: () => [fakeVideoTrack()],
        }),
        enumerateDevices: async () => [],
      },
    });
  });
  afterEach(() => {
    cleanup();
    // The test browser doesn't have cameras. Take it away again after.
    delete (navigator as { mediaDevices?: unknown }).mediaDevices;
  });

  async function bankedGame(): Promise<BotGameRecord> {
    return {
      id: saved.botGameId,
      personaKey: saved.personaKey,
      seed: saved.seed,
      startLevel: saved.startLevel,
      inputsGz: await gzipInputs(Uint8Array.from([0, 0, 0, 0, 0])),
      score: saved.botScore,
      lines: 20,
      level: 19,
      endReason: 'topout',
      modelVersion: 5,
      createdAt: '2026-07-05T00:00:00Z',
    };
  }

  it('renders the banner with the persona and start level, and Resume replays the match', async () => {
    localStorage.setItem(BOT_MATCH_KEY, JSON.stringify(saved));
    const banked = await bankedGame();
    const gotBotGame: string[] = [];
    const db = fakeDb({
      async getBotGame(id) {
        gotBotGame.push(id);
        return id === banked.id ? banked : null;
      },
    });
    render(
      <DuelView
        db={db}
        realtime={fakeRealtime()}
        user={user}
        onSignUp={vi.fn()}
        onSignIn={vi.fn()}
      />,
    );

    const banner = await screen.findByTestId('duel-resume-banner');
    expect(banner).toHaveTextContent(/Onyx/);
    expect(banner).toHaveTextContent(/18/);

    const resumeButton = await screen.findByRole('button', { name: 'Resume match' });
    await waitFor(() => expect(resumeButton).toBeEnabled());
    await userEvent.click(resumeButton);

    await waitFor(() => expect(gotBotGame).toContain(banked.id));
    const match = await screen.findByTestId('duel-match');
    expect(match).toHaveTextContent('Onyx');
    expect(match).toHaveTextContent(saved.seed);
    expect(screen.queryByTestId('duel-resume-banner')).not.toBeInTheDocument();
  });

  it('Abandon writes the trace result with the saved matches stats', async () => {
    localStorage.setItem(BOT_MATCH_KEY, JSON.stringify(saved));
    const inserted: NewDuelResult[] = [];
    const db = fakeDb({
      async insertDuelResult(result) {
        inserted.push(result);
      },
    });
    render(
      <DuelView
        db={db}
        realtime={fakeRealtime()}
        user={user}
        onSignUp={vi.fn()}
        onSignIn={vi.fn()}
      />,
    );

    const abandonButton = await screen.findByRole('button', { name: 'Abandon it' });
    await userEvent.click(abandonButton);

    await waitFor(() => expect(inserted).toHaveLength(1));
    expect(inserted[0]).toMatchObject({
      matchId: saved.matchId,
      userId: user.id,
      endReason: 'abandoned',
      source: 'capture',
      level: saved.startLevel,
      score: 0,
      lines: 0,
    });
    await waitFor(() => expect(localStorage.getItem(BOT_MATCH_KEY)).toBeNull());
  });
});
