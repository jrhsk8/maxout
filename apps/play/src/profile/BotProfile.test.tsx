/**
 * Checks the bot profile page: banked corpus games render as bot-vs-bot matches, interleaved
 * newest-first with real ranked matches; the rank line reads bots-only; and an unknown key renders
 * the shared not-found guard instead of a crash.
 */

// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import type { BotGameMeta, BotPersonaRecord, DuelMatchRecord } from '@trainer/data';

import {
  buildBotPairingRows,
  opponentOrder,
  pairBankedGame,
  pairBankedGames,
} from './bot-pairing.js';
import { BotProfile, type BotProfileDb, botRank } from './BotProfile.js';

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
  /** Other bots' banks the pairing walk reads, keyed by persona key. */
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

describe('bot pairing', () => {
  it('pairs against the closest-rated bot that banked the same start level, deterministically', () => {
    const self = persona({ key: 'mekk', rating: 1800 });
    const roster = [
      self,
      persona({ key: 'nearest', rating: 1790 }),
      persona({ key: 'farther', rating: 1600 }),
    ];
    expect(opponentOrder(self, roster).map((p) => p.key)).toEqual(['nearest', 'farther']);

    const oppGames = [
      corpusGame({ id: 'o1', personaKey: 'nearest', score: 400000 }),
      corpusGame({ id: 'o2', personaKey: 'nearest', score: 600000 }),
    ];
    const game = corpusGame({ id: 'g1', score: 500000 });
    const levelOpponents = new Map([[18, { persona: roster[1], games: oppGames }]]);

    const first = pairBankedGame(game, levelOpponents.get(18));
    const again = pairBankedGame(game, levelOpponents.get(18));
    // Deterministic from the game id: the same visit never re-rolls.
    expect(first).toEqual(again);
    expect(first!.outcome).toBe(first!.opponentGame.score < 500000 ? 'win' : 'loss');

    expect(pairBankedGames([corpusGame({ id: 'g2', startLevel: 29 })], levelOpponents).size).toBe(
      0,
    );
  });
});

describe('buildBotPairingRows', () => {
  it('merges paired banked games and matches into one newest-first feed', () => {
    const games = [corpusGame({ id: 'g1', createdAt: '2026-01-01T00:00:00Z' })];
    const matches = [botMatch({ id: 'm1', createdAt: '2026-01-02T00:00:00Z' })];
    const pairing = pairBankedGame(games[0], {
      persona: persona({ key: 'rival', rating: 1780 }),
      games: [corpusGame({ id: 'o1', personaKey: 'rival', score: 100000 })],
    })!;
    const feed = buildBotPairingRows(
      games,
      matches,
      new Map([['human-1', 'stackmaster']]),
      new Map([['g1', pairing]]),
    );
    expect(feed.map((r) => r.kind)).toEqual(['match', 'banked']);
    expect(buildBotPairingRows(games, matches, new Map(), new Map()).map((r) => r.kind)).toEqual([
      'match',
    ]);
  });
});

describe('botRank', () => {
  it('ranks bots only, dense, never touching a human number', () => {
    const roster = [
      persona({ key: 'a', rating: 2000 }),
      persona({ key: 'b', rating: 1800 }),
      persona({ key: 'c', rating: 1800 }),
      persona({ key: 'd', rating: 1500 }),
    ];
    expect(botRank(roster, 'a')).toEqual({ rank: 1, total: 4 });
    expect(botRank(roster, 'b')).toEqual({ rank: 2, total: 4 });
    expect(botRank(roster, 'c')).toEqual({ rank: 2, total: 4 });
    expect(botRank(roster, 'd')).toEqual({ rank: 4, total: 4 });
    expect(botRank(roster, 'nobody')).toBeNull();
  });
});

describe('BotProfile', () => {
  it('renders the name, the bots-only rank, and banked games as unmarked bot-vs-bot matches', async () => {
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

    const opened: string[] = [];
    render(
      <BotProfile db={db} botKey="mekk" onOpenBot={(key) => opened.push(key)} onHome={() => {}} />,
    );

    await waitFor(() => expect(screen.getByTestId('bot-profile-name')).toHaveTextContent('Mekk'));
    expect(screen.getByTestId('bot-profile-rank')).toHaveTextContent('#1 of 2 bots');
    expect(screen.queryByText(/top \d+% by puzzles rating/i)).not.toBeInTheDocument();

    await waitFor(() => expect(screen.getAllByTestId(/bot-feed-row-/)).toHaveLength(2));
    const rows = screen.getAllByTestId(/bot-feed-row-/);
    // Newest first: the real match (Jan 2) renders before the banked game (Jan 1).
    expect(rows[0]).toHaveAttribute('data-testid', 'bot-feed-row-match');
    expect(rows[1]).toHaveAttribute('data-testid', 'bot-feed-row-banked');

    expect(within(rows[1]).getByText('Won')).toBeInTheDocument();
    expect(within(rows[1]).getByText('500,000')).toBeInTheDocument();
    expect(screen.queryByText('Banked')).not.toBeInTheDocument();
    expect(screen.queryByText('Banked game')).not.toBeInTheDocument();
    await userEvent.setup().click(within(rows[1]).getByRole('link', { name: 'Rival' }));
    expect(opened).toEqual(['rival']);

    expect(screen.getByTestId('bot-profile-best')).toHaveTextContent('500,000');
  });

  it('caps the feed at the first fold; Show more is the door to /bot/KEY/ranked, never an in-place expand', async () => {
    const games = Array.from({ length: 30 }, (_, i) =>
      corpusGame({
        id: `g${i}`,
        createdAt: `2026-01-${String(30 - i).padStart(2, '0')}T00:00:00Z`,
      }),
    );
    const db = makeDb({
      personas: [persona({ key: 'mekk' }), persona({ key: 'rival', rating: 1700 })],
      games,
      opponentGames: new Map([
        ['rival', [corpusGame({ id: 'o1', personaKey: 'rival', score: 200000 })]],
      ]),
    });
    let opened = 0;
    render(<BotProfile db={db} botKey="mekk" onShowMore={() => (opened += 1)} onHome={() => {}} />);
    await waitFor(() => expect(screen.getAllByTestId(/bot-feed-row-/).length).toBeGreaterThan(0));
    expect(screen.getAllByTestId(/bot-feed-row-/)).toHaveLength(8);
    await userEvent.setup().click(screen.getByTestId('bot-feed-show-more'));
    expect(opened).toBe(1);
    expect(screen.getAllByTestId(/bot-feed-row-/)).toHaveLength(8);
  });

  it('renders the not-found guard for a key naming no bot', async () => {
    const db = makeDb({ personas: [] });
    render(<BotProfile db={db} botKey="nobody" onHome={() => {}} />);
    await waitFor(() => expect(screen.getByTestId('view-bot-not-found')).toBeInTheDocument());
  });
});
