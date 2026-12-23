/** Checks the Bot tab: who the slider lands on, and what the match starts with. */

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fromPartial } from '@total-typescript/shoehorn';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { BotGameMeta, BotPersonaRecord } from '@trainer/data';

import { fakeDuelViewDb, inertDuelRealtime } from '../test/duel-fakes.js';
import { pickedBot, typicalScore } from './bot-pick.js';
import { DuelView, type DuelViewDb } from './DuelView.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

const bot = (name: string, rating: number, homeLevels: number[]): BotPersonaRecord => ({
  key: name.toLowerCase(),
  name,
  rating,
  deviation: 75,
  volatility: 0.06,
  homeLevels,
  modelVersion: 5,
  country: null,
  avatarPiece: null,
  avatarRotation: null,
  avatarLevel: null,
  anchorRating: null,
});

const BOTS = [
  bot('Strong', 2800, [18, 19]),
  bot('Weak', 300, [0, 18]),
  bot('Middle', 1100, [15, 18]),
];

function renderTab(
  overrides: Partial<DuelViewDb> = {},
  props: Partial<ComponentProps<typeof DuelView>> = {},
) {
  render(
    <DuelView
      db={fakeDuelViewDb({ listBotPersonas: async () => BOTS, ...overrides })}
      realtime={inertDuelRealtime()}
      user={{ id: 'guest-uuid-1234', email: null, isAnonymous: true }}
      onSignUp={vi.fn()}
      onSignIn={vi.fn()}
      {...props}
    />,
  );
}

const slider = () => screen.findByRole('slider');

describe('the Bot tab', () => {
  it('starts near the player and moves from weakest to strongest', async () => {
    renderTab();
    expect(await screen.findByText('Middle')).toBeInTheDocument();
    fireEvent.change(await slider(), { target: { value: '0' } });
    expect(screen.getByText('Weak')).toBeInTheDocument();
    fireEvent.change(await slider(), { target: { value: '2' } });
    expect(screen.getByText('Strong')).toBeInTheDocument();
  });

  it('only offers bots that start on the picked level, and comes back to the one they had', async () => {
    renderTab();
    await screen.findByText('Middle');
    fireEvent.change(await slider(), { target: { value: '2' } });
    await userEvent.click(screen.getByRole('radio', { name: '0' }));
    expect(screen.getByText('Weak')).toBeInTheDocument();
    expect(await slider()).toBeDisabled();
    await userEvent.click(screen.getByRole('radio', { name: '18' }));
    expect(screen.getByText('Strong')).toBeInTheDocument();
  });

  it('asks for a game by the bot on screen', async () => {
    const listBotGameMeta = vi.fn(async () => []);
    renderTab({ listBotGameMeta });
    await screen.findByText('Middle');
    fireEvent.change(await slider(), { target: { value: '2' } });
    await userEvent.click(screen.getByRole('button', { name: 'Start match' }));
    expect(await screen.findByText(/doesn't have a game at that level/)).toBeInTheDocument();
    expect(listBotGameMeta).toHaveBeenLastCalledWith('strong', 18);
  });

  it("opens the bot's page, and comes back to the same setup", async () => {
    const onOpenBot = vi.fn();
    renderTab({}, { onOpenBot });
    await screen.findByText('Middle');
    fireEvent.change(await slider(), { target: { value: '2' } });
    await userEvent.click(screen.getByRole('radio', { name: '19' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Best of 5' }));
    const link = screen.getByRole('link', { name: /Strong/ });
    expect(link).toHaveAttribute('href', '/bot/strong');
    await userEvent.click(link);
    const [key, setup] = onOpenBot.mock.calls[0];
    expect(key).toBe('strong');

    cleanup();
    const onBotSetupUsed = vi.fn();
    renderTab({}, { botSetup: setup, onBotSetupUsed });
    expect(await screen.findByText('Strong')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '19' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Best of 5' })).toBeChecked();
    expect(onBotSetupUsed).toHaveBeenCalledTimes(1);
  });

  it('says how the bot plays', async () => {
    renderTab({
      listBotPersonas: async () => [
        {
          ...BOTS[2],
          params: {
            speed: { das: false, tapFrames: 3, reactionFrames: [4, 12] },
            quirks: { hesitator: true },
            baseErrorRate: 0.03,
          },
        },
      ],
      listBotGameMeta: async () => [fromPartial<BotGameMeta>({ score: 552_840 })],
    });
    const picker = await screen.findByTestId('duel-bot-picker');
    await waitFor(() => expect(picker).toHaveTextContent('Usual score550,000'));
    for (const fact of ['StyleRoll, 20Hz', 'Reaction130ms', 'MisdropsOften']) {
      expect(picker).toHaveTextContent(fact);
    }
    expect(screen.getByTestId('duel-bot-habits')).toHaveTextContent('Freezes on close calls');
  });

  it("can't start until the bots have loaded", async () => {
    renderTab({ listBotPersonas: async () => [] });
    expect(await screen.findByRole('button', { name: 'Start match' })).toBeDisabled();
  });
});

describe('picking', () => {
  it('finds the closest rating when that bot is not there', () => {
    expect(pickedBot(BOTS, { key: 'gone', rating: 900 })?.name).toBe('Middle');
    expect(pickedBot([], { key: null, rating: 900 })).toBeNull();
  });

  it('uses the middle score', () => {
    expect(typicalScore([{ score: 900 }, { score: 1 }, { score: 20 }])).toBe(20);
    expect(typicalScore([])).toBeNull();
  });
});
