// @vitest-environment jsdom
/** Checks the list of games to watch: real ones by rating, and bots when nobody is playing. */

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { BotGameMeta, BotGameRecord, BotPersonaRecord } from '@trainer/data';
import { gzipInputs } from '@trainer/game';

import type { DuelRealtime } from './duel-realtime.js';
import type { PhantomBankDb } from './phantom-session.js';
import { SpectateList, type WatchTarget } from './SpectateView.js';

afterEach(cleanup);

type Payload = {
  userId: string;
  matchId: string;
  startLevel: number;
  rated: boolean;
  sides: unknown;
};

function fakeRealtime(entries: Payload[]): DuelRealtime {
  const channel = {
    track: async () => {},
    onSync: (cb: (p: unknown[]) => void) => cb(entries),
    send: async () => {},
    onMessage: () => {},
    leave: async () => {},
  };
  return fromPartial<DuelRealtime>({
    joinLive: () => channel,
    joinQueue: () => channel,
    joinMatch: () => channel,
    joinChallenge: () => channel,
  });
}

function liveEntry(matchId: string, a: [string, number], b: [string, number]): Payload {
  return {
    userId: `u-${a[0]}`,
    matchId,
    startLevel: 18,
    rated: true,
    sides: [
      { userId: `u-${a[0]}`, handle: a[0], rating: a[1] },
      { userId: `u-${b[0]}`, handle: b[0], rating: b[1] },
    ],
  };
}

function botEntry(matchId: string, a: [string, number], b: [string, number]): Payload {
  const entry = liveEntry(matchId, a, b);
  entry.sides = [
    { ...(entry.sides as { userId: string }[])[0], isBot: false },
    { ...(entry.sides as { userId: string }[])[1], isBot: true },
  ];
  return entry;
}

const PERSONAS: BotPersonaRecord[] = [
  {
    key: 'a',
    name: 'Ada',
    rating: 2100,
    deviation: 60,
    volatility: 0.06,
    homeLevels: [18],
    modelVersion: 7,
    country: null,
    avatarPiece: null,
    avatarRotation: null,
    avatarLevel: null,
    anchorRating: null,
  },
  {
    key: 'b',
    name: 'Bo',
    rating: 2000,
    deviation: 60,
    volatility: 0.06,
    homeLevels: [18],
    modelVersion: 7,
    country: null,
    avatarPiece: null,
    avatarRotation: null,
    avatarLevel: null,
    anchorRating: null,
  },
];

function bankWithCohort(): PhantomBankDb {
  const metasByKey: Record<
    string,
    Pick<BotGameMeta, 'personaKey' | 'seed' | 'id' | 'startLevel'>[]
  > = {
    a: [{ personaKey: 'a', seed: '1A2B3C', id: 'a1', startLevel: 18 }],
    b: [{ personaKey: 'b', seed: '1A2B3C', id: 'b1', startLevel: 18 }],
  };
  return {
    listBotPersonas: async () => PERSONAS,
    listBotGameMeta: async (k) => (metasByKey[k] ?? []) as BotGameMeta[],
    getBotGame: async (id): Promise<BotGameRecord> => ({
      id,
      personaKey: id[0],
      seed: '1A2B3C',
      startLevel: 18,
      inputsGz: await gzipInputs(Uint8Array.from([0, 0, 0, 0])),
      score: 1000,
      lines: 4,
      level: 18,
      endReason: 'topout',
      modelVersion: 7,
      createdAt: '2026-07-09T00:00:00Z',
    }),
  };
}

describe('SpectateList', () => {
  it('ranks real matches by combined rating and headlines the top as the feature match', () => {
    const realtime = fakeRealtime([
      liveEntry('m-weak', ['low1', 1000], ['low2', 1100]), // combined 2100
      liveEntry('m-strong', ['ace1', 1900], ['ace2', 1950]), // combined 3850
    ]);
    render(<SpectateList realtime={realtime} bankDb={bankWithCohort()} onWatch={() => {}} />);
    const rows = screen.getAllByRole('row').slice(1);
    expect(within(rows[0]).getByText('ace1')).toBeTruthy();
    expect(within(rows[0]).getByText('Feature match')).toBeTruthy();
    expect(within(rows[1]).getByText('low1')).toBeTruthy();
  });

  it('lists bot matches below every human match, bot side tagged, headline staying human', () => {
    const realtime = fakeRealtime([
      botEntry('m-bot', ['grinder', 2100], ['Onyx', 2200]),
      liveEntry('m-weak', ['low1', 1000], ['low2', 1100]),
      liveEntry('m-strong', ['ace1', 1900], ['ace2', 1950]),
    ]);
    render(<SpectateList realtime={realtime} bankDb={bankWithCohort()} onWatch={() => {}} />);
    const rows = screen.getAllByRole('row').slice(1);
    expect(within(rows[0]).getByText('ace1')).toBeTruthy();
    expect(within(rows[0]).getByText('Feature match')).toBeTruthy();
    expect(within(rows[1]).getByText('low1')).toBeTruthy();
    expect(within(rows[2]).getByText('grinder')).toBeTruthy();
    expect(within(rows[2]).getAllByLabelText('bot player').length).toBe(1);
    expect(within(rows[0]).queryByLabelText('bot player')).toBeNull();
  });

  it('follows the clicked human player, not the whole match', () => {
    const onWatch = vi.fn<(t: WatchTarget) => void>();
    const realtime = fakeRealtime([liveEntry('m1', ['alice', 1500], ['bob', 1400])]);
    render(<SpectateList realtime={realtime} bankDb={bankWithCohort()} onWatch={onWatch} />);
    fireEvent.click(screen.getByText('bob'));
    expect(onWatch).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'player', userId: 'u-bob', matchId: 'm1' }),
    );
  });

  it('fills an empty list with a bot-marked phantom pairing you can follow', async () => {
    const onWatch = vi.fn<(t: WatchTarget) => void>();
    render(
      <SpectateList realtime={fakeRealtime([])} bankDb={bankWithCohort()} onWatch={onWatch} />,
    );
    const phantom = await screen.findByTestId('spectate-phantom');
    expect(within(phantom).getAllByLabelText('bot player').length).toBe(2);
    await waitFor(() => expect(within(phantom).getByText('Ada')).toBeTruthy());
    fireEvent.click(within(phantom).getByText('Ada'));
    expect(onWatch).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'phantom', followKey: 'a' }),
    );
  });

  it('adds the always-on TytrisBot channel when his cohort is banked', async () => {
    const onWatch = vi.fn<(t: WatchTarget) => void>();
    const personas: BotPersonaRecord[] = [
      ...PERSONAS,
      {
        key: 'tytris',
        name: 'TytrisBot',
        rating: 1641,
        deviation: 60,
        volatility: 0.06,
        homeLevels: [18, 19],
        modelVersion: 9,
        country: null,
        avatarPiece: null,
        avatarRotation: null,
        avatarLevel: null,
        anchorRating: null,
      },
      {
        key: 'tapwell',
        name: 'Tapwell',
        rating: 1641,
        deviation: 60,
        volatility: 0.06,
        homeLevels: [18],
        modelVersion: 9,
        country: null,
        avatarPiece: null,
        avatarRotation: null,
        avatarLevel: null,
        anchorRating: null,
      },
    ];
    const metasByKey: Record<
      string,
      Pick<BotGameMeta, 'personaKey' | 'seed' | 'id' | 'startLevel'>[]
    > = {
      a: [{ personaKey: 'a', seed: '1A2B3C', id: 'a1', startLevel: 18 }],
      b: [{ personaKey: 'b', seed: '1A2B3C', id: 'b1', startLevel: 18 }],
      tytris: [{ personaKey: 'tytris', seed: '9F9F9F', id: 't1', startLevel: 18 }],
      tapwell: [{ personaKey: 'tapwell', seed: '9F9F9F', id: 'w1', startLevel: 18 }],
    };
    const base = bankWithCohort();
    const bank: PhantomBankDb = {
      listBotPersonas: async () => personas,
      listBotGameMeta: async (k) => (metasByKey[k] ?? []) as BotGameMeta[],
      getBotGame: base.getBotGame,
    };
    render(<SpectateList realtime={fakeRealtime([])} bankDb={bank} onWatch={onWatch} />);
    const row = await screen.findByTestId('spectate-phantom-tytris');
    const buttons = within(row).getAllByRole('button');
    expect(buttons[0].textContent).toContain('TytrisBot');
    expect(buttons[1].textContent).toContain('Tapwell');
    fireEvent.click(within(row).getByText('TytrisBot'));
    expect(onWatch).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'phantom', followKey: 'tytris' }),
    );
  });

  it('omits the TytrisBot channel gracefully when his cohort is missing', async () => {
    render(
      <SpectateList realtime={fakeRealtime([])} bankDb={bankWithCohort()} onWatch={() => {}} />,
    );
    await screen.findByTestId('spectate-phantom');
    expect(screen.queryByTestId('spectate-phantom-tytris')).toBeNull();
  });
});
