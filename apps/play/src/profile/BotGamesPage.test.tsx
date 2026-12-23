/** Checks the page with all of a bot's games. */

// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { botDb, botMatch } from '../test/bot-fakes.js';
import { BotGamesPage } from './BotGamesPage.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

function renderPage(db: ReturnType<typeof botDb>, key = 'mekk') {
  const calls = { onOpenGame: vi.fn(), onOpenPlayer: vi.fn(), onBack: vi.fn() };
  render(<BotGamesPage db={db} botKey={key} onHome={() => {}} {...calls} />);
  return calls;
}

describe('BotGamesPage', () => {
  it('opens the replay, the player and the bot', async () => {
    const calls = renderPage(
      botDb({
        matches: [
          botMatch({ id: 'm1', createdAt: '2026-01-01T00:00:00Z' }),
          botMatch({ id: 'm2', createdAt: '2026-01-02T00:00:00Z', botScore: 460000, rated: false }),
        ],
      }),
    );
    const rows = await screen.findAllByTestId('bot-games-row');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByTestId('bot-games-result')).toHaveTextContent('Win');
    expect(rows[0]).toHaveTextContent('Unrated');
    expect(within(rows[1]).getByTestId('bot-games-result')).toHaveTextContent('Loss');
    expect(rows[1]).not.toHaveTextContent('Unrated');

    await userEvent.click(within(rows[0]).getByRole('button', { name: 'Replay' }));
    expect(calls.onOpenGame).toHaveBeenCalledWith('m2');
    await userEvent.click(within(rows[0]).getByRole('link', { name: 'stackmaster' }));
    expect(calls.onOpenPlayer).toHaveBeenCalledWith('stackmaster');
    await userEvent.click(screen.getByTestId('bot-games-back'));
    expect(calls.onBack).toHaveBeenCalled();
  });

  it('says when nobody has played it, and when there is no such bot', async () => {
    renderPage(botDb({}));
    expect(await screen.findByTestId('bot-games-empty')).toBeInTheDocument();
    cleanup();
    renderPage(botDb({}), 'nobody');
    expect(await screen.findByTestId('view-bot-not-found')).toBeInTheDocument();
  });
});
