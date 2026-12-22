/**
 * The db is faked at the SharedGameDb seam; the Analysis surface itself is the real lazy-loaded
 * component.
 */

// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { SoloGameRecord } from '@trainer/data';
import { createNesGame, gzipInputs } from '@trainer/game';

import { DEFAULT_BINDINGS } from '../board/index.js';
import { analysisCopy } from '../copy/analysis.js';
import { PrefsProvider } from '../prefs/index.js';
import { type SharedGameDb, SharedGameView } from './SharedGameView.js';

import '@testing-library/jest-dom/vitest';

function cloneGame(): { record: SoloGameRecord; log: Promise<string> } {
  const record: SoloGameRecord = {
    id: 'g-shared-1',
    userId: 'u-owner',
    startLevel: 18,
    score: 123_456,
    lines: 12,
    level: 18,
    seed: 'CAFE01',
    source: 'clone',
    backfilled: false,
    testGame: false,
    gameType: null,
    recording: 'replay',
    playedAt: '2026-07-23T00:00:00.000Z',
  };
  const game = createNesGame({ seed: 'CAFE01', startLevel: 18 });
  const inputs: number[] = [];
  while (!game.state().gameOver && inputs.length < 200_000) {
    game.advanceFrame(0);
    inputs.push(0);
  }
  return { record, log: gzipInputs(Uint8Array.from(inputs)) };
}

function db(over: Partial<SharedGameDb> = {}): SharedGameDb {
  return {
    async getSoloGame() {
      return null;
    },
    async getSoloGameLog() {
      return null;
    },
    async getUsernames() {
      return new Map();
    },
    ...over,
  };
}

function renderShared(sharedDb: SharedGameDb, gameId = 'g-shared-1', piece?: number) {
  return render(
    <PrefsProvider bindings={DEFAULT_BINDINGS} muted>
      <SharedGameView
        db={sharedDb}
        gameId={gameId}
        piece={piece}
        viewerId="u-viewer"
        onHome={() => {}}
      />
    </PrefsProvider>,
  );
}

afterEach(cleanup);

describe('SharedGameView', () => {
  it('opens a shared clone game as the Analysis replay, labelled with the username', async () => {
    const { record, log } = cloneGame();
    renderShared(
      db({
        getSoloGame: async () => record,
        getSoloGameLog: async () => log,
        getUsernames: async () => new Map([['u-owner', 'burnrows']]),
      }),
    );

    expect(await screen.findByTestId('analysis-view')).toBeInTheDocument();
    expect(screen.getByText('burnrows · Solo · L18 · 123,456')).toBeInTheDocument();
    expect(screen.getByTestId('next-piece')).toBeInTheDocument();
  });

  it('opens on the piece the address names, and on the first for one the game never reached', async () => {
    const { record, log } = cloneGame();
    const shared = db({ getSoloGame: async () => record, getSoloGameLog: async () => log });
    renderShared(shared, 'g-shared-1', 4);
    await screen.findByTestId('analysis-view');
    expect(document.querySelector('.analysis-position b')).toHaveTextContent('4');
    cleanup();
    renderShared(shared, 'g-shared-1', 9999);
    await screen.findByTestId('analysis-view');
    expect(document.querySelector('.analysis-position b')).toHaveTextContent('1');
  });

  it('shows the bare game line when the owner never claimed a username', async () => {
    const { record, log } = cloneGame();
    renderShared(
      db({
        getSoloGame: async () => record,
        getSoloGameLog: async () => log,
      }),
    );
    expect(await screen.findByText('Solo · L18 · 123,456')).toBeInTheDocument();
  });

  it('renders the not-found guard at a dead id, never a bounce', async () => {
    renderShared(db());
    expect(await screen.findByTestId('view-game-not-found')).toBeInTheDocument();
  });

  it('renders the honest no-recording note for a game with no stored log', async () => {
    const { record } = cloneGame();
    renderShared(db({ getSoloGame: async () => record }));
    const note = await screen.findByTestId('view-game-note');
    expect(note).toHaveTextContent(analysisCopy.noRecordingNote);
  });
});
