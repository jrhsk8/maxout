/** Checks the bot ranked-history page. */

// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import type { BotGameMeta, BotPersonaRecord, DuelMatchRecord } from '@trainer/data';

import type { BotProfileDb } from './BotProfile.js';
import { BotRankedHistory } from './BotRankedHistory.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

function persona(over: Partial<BotPersonaRecord> & { key: string }): BotPersonaRecord {
  return {
    name: over.key,
    rating: 1800,
    deviation: 60,
    volatility: 0.06,
    homeLevels: [18],
    modelVersion: 7,
    country: null,
    avatarPiece: null,
    avatarRotation: null,
    avatarLevel: null,
    anchorRating: 1800,
    ...over,
  };
}

function corpusGame(over: Partial<BotGameMeta> & { id: string }): BotGameMeta {
  return {
    personaKey: 'mekk',
    seed: 'ABCDEF',
    startLevel: 18,
    score: 500000,
    lines: 150,
    level: 25,
    endReason: 'topout',
    modelVersion: 7,
    createdAt: '2026-01-01T00:00:00Z',
    ...over,
  };
}

function botMatch(
  over: Partial<DuelMatchRecord['match']> & { id: string; createdAt: string },
): DuelMatchRecord {
  return {
    match: {
      seed: 'CAFE01',
      startLevel: 18,
      capLevel: 49,
      source: 'clone',
      playerA: 'human-1',
      playerB: 'bot-synth-mekk',
      ratings: {
        a: { rating: 1600, deviation: 100, volatility: 0.06 },
        b: { rating: 1800, deviation: 60, volatility: 0.06 },
      },
      rated: true,
      region: 'ntsc',
      botKey: 'mekk',
      botGameId: 'g1',
      botScore: 400000,
      setId: null,
      gameNumber: 1,
      ...over,
    },
    results: [
      {
        matchId: over.id,
        userId: 'human-1',
        inputs: '',
        score: 450000,
        lines: 140,
        level: 24,
        endReason: 'topout',
        source: 'clone',
        verifiedOpponent: true,
        ratingAfter: 1620,
        relay: null,
        createdAt: over.createdAt,
      },
    ],
  };
}

function makeDb(over: {
  personas?: BotPersonaRecord[];
  games?: BotGameMeta[];
  opponentGames?: Map<string, BotGameMeta[]>;
  matches?: DuelMatchRecord[];
  usernames?: Map<string, string>;
}): BotProfileDb {
  const personas = over.personas ?? [persona({ key: 'mekk' })];
  return {
    async getBotPersona(key: string) {
      return personas.find((p) => p.key === key) ?? null;
    },
    async listBotPersonas() {
      return personas;
    },
    async listBotGamesForPersona() {
      return over.games ?? [];
    },
    async listBotGameMeta(personaKey: string, startLevel: number) {
      return (over.opponentGames?.get(personaKey) ?? []).filter((g) => g.startLevel === startLevel);
    },
    async getBotDuelMatches() {
      return over.matches ?? [];
    },
    async getUsernames() {
      return over.usernames ?? new Map();
    },
  };
}

describe('BotRankedHistory', () => {
  it('renders the full history on the record table: real matches and unmarked constructed matches, newest first', async () => {
    const db = makeDb({
      personas: [
        persona({ key: 'mekk', name: 'Mekk', rating: 1800 }),
        persona({ key: 'rival', name: 'Rival', rating: 1750 }),
      ],
      games: [corpusGame({ id: 'g1', createdAt: '2026-01-01T00:00:00Z', score: 500000 })],
      opponentGames: new Map([
        ['rival', [corpusGame({ id: 'o1', personaKey: 'rival', score: 300000 })]],
      ]),
      matches: [botMatch({ id: 'm1', createdAt: '2026-01-02T00:00:00Z' })],
      usernames: new Map([['human-1', 'stackmaster']]),
    });

    const openedBots: string[] = [];
    const openedPlayers: string[] = [];
    render(
      <BotRankedHistory
        db={db}
        botKey="mekk"
        onOpenBot={(key) => openedBots.push(key)}
        onOpenPlayer={(username) => openedPlayers.push(username)}
        onBack={() => {}}
        onHome={() => {}}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('bot-ranked-table')).toBeInTheDocument());
    expect(screen.getByTestId('bot-ranked-title')).toHaveTextContent('Mekk');

    const rows = screen.getAllByTestId('bot-ranked-row');
    expect(rows).toHaveLength(2);

    // Newest first: the real match before the constructed one.
    expect(within(rows[0]).getByTestId('bot-ranked-result')).toHaveTextContent('Loss');
    expect(within(rows[0]).getByText('stackmaster')).toBeInTheDocument();
    expect(within(rows[1]).getByTestId('bot-ranked-result')).toHaveTextContent('Win');
    expect(within(rows[1]).getByText('500,000')).toBeInTheDocument();
    expect(screen.queryByText(/banked/i)).not.toBeInTheDocument();

    await userEvent.setup().click(within(rows[1]).getByRole('link', { name: 'Rival' }));
    expect(openedBots).toEqual(['rival']);
    await userEvent.setup().click(within(rows[0]).getByRole('link', { name: 'stackmaster' }));
    expect(openedPlayers).toEqual(['stackmaster']);
  });

  it('back returns to the profile, and an unknown key renders the not-found guard', async () => {
    let back = 0;
    render(
      <BotRankedHistory
        db={makeDb({})}
        botKey="mekk"
        onBack={() => (back += 1)}
        onHome={() => {}}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('bot-ranked-back')).toBeInTheDocument());
    await userEvent.setup().click(screen.getByTestId('bot-ranked-back'));
    expect(back).toBe(1);

    cleanup();
    render(
      <BotRankedHistory
        db={makeDb({ personas: [] })}
        botKey="nobody"
        onBack={() => {}}
        onHome={() => {}}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('view-bot-not-found')).toBeInTheDocument());
  });
});
