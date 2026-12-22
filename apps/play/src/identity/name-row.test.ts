/** Checks that everywhere a player's name shows up, their flag does too. */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));

const PLACES = [
  'leaderboard/Leaderboard.tsx',
  'duel/GamePanel.tsx',
  'game/BroadcastGameScreen.tsx',
  'duel/DuelPlay.tsx',
  'profile/Profile.tsx',
];

const SHOWS_A_FLAG = /NameRow|CountryFlag|\bflag\b|[cC]ountry/;

describe('player names come with a flag', () => {
  for (const rel of PLACES) {
    it(`${rel} shows the flag`, () => {
      const text = readFileSync(SRC + rel, 'utf8');
      expect(SHOWS_A_FLAG.test(text), `${rel} renders a username but not the flag`).toBe(true);
    });
  }
});
