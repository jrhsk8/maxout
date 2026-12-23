/** Checks a bot's profile: its rank, and that its games are real matches you can open. */

// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { botDb, botMatch, persona, recordedGame } from '../test/bot-fakes.js';
import { BotProfile, botRank } from './BotProfile.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

function renderBot(db: ReturnType<typeof botDb>, key = 'mekk') {
  const onOpenGame = vi.fn();
  const onSeeAll = vi.fn();
  render(
    <BotProfile
      db={db}
      botKey={key}
      onOpenGame={onOpenGame}
      onSeeAll={onSeeAll}
      onHome={() => {}}
    />,
  );
  return { onOpenGame, onSeeAll };
}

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
  it('lists real matches from the bot’s side, newest first, and each one opens its replay', async () => {
    const { onOpenGame } = renderBot(
      botDb({
        matches: [
          botMatch({ id: 'lost', createdAt: '2026-01-01T00:00:00Z', botScore: 400000 }),
          botMatch({ id: 'won', createdAt: '2026-01-02T00:00:00Z', botScore: 500000 }),
        ],
      }),
    );
    const rows = await screen.findAllByTestId('bot-feed-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Beat stackmaster');
    expect(rows[0]).toHaveTextContent('500,000 to 450,000, level 18');
    expect(rows[1]).toHaveTextContent('Lost to stackmaster');
    expect(screen.getByTestId('bot-profile-games')).toHaveTextContent('1 won, 1 lost');

    const link = screen.getAllByRole('link', { name: /stackmaster/ })[0];
    expect(link).toHaveAttribute('href', '/match/won');
    await userEvent.click(link);
    expect(onOpenGame).toHaveBeenCalledWith('won');
  });

  it('never shows games it recorded alone, or matches someone quit', async () => {
    renderBot(
      botDb({
        recorded: [recordedGame({ id: 'g1', score: 700000 })],
        matches: [
          botMatch({ id: 'quit', createdAt: '2026-01-01T00:00:00Z' }, { endReason: 'abandoned' }),
          botMatch({ id: 'never', createdAt: '2026-01-01T00:00:00Z' }, null),
        ],
      }),
    );
    expect(await screen.findByTestId('bot-feed-empty')).toBeInTheDocument();
    // Its best score still counts them.
    expect(screen.getByTestId('bot-profile-best')).toHaveTextContent('700,000');
  });

  it('shows the last 8 and links to the rest', async () => {
    const { onSeeAll } = renderBot(
      botDb({
        matches: Array.from({ length: 9 }, (_, i) =>
          botMatch({ id: `m${i}`, createdAt: `2026-01-0${i + 1}T00:00:00Z` }),
        ),
      }),
    );
    expect(await screen.findAllByTestId('bot-feed-row')).toHaveLength(8);
    await userEvent.click(screen.getByTestId('bot-feed-see-all'));
    expect(onSeeAll).toHaveBeenCalled();
  });

  it('shows not found for a bot that does not exist', async () => {
    renderBot(botDb({}), 'nobody');
    expect(await screen.findByTestId('view-bot-not-found')).toBeInTheDocument();
  });
});
