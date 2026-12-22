/**
 * Checks the compact game-type string stored on a solo_games row: round-trips every implemented
 * type through encode/decode, and rejects malformed input.
 */

import { describe, expect, it } from 'vitest';

import { decodeGameType, encodeGameType, type GymGameType } from './gym-game-type.js';

describe('encodeGameType / decodeGameType', () => {
  it('round-trips every implemented game type', () => {
    const cases: GymGameType[] = [
      { kind: 'floor', height: 0 },
      { kind: 'floor', height: 4 },
      { kind: 'floor', height: 12 },
      { kind: 'drought', modifier: 0 },
      { kind: 'drought', modifier: 18 },
      { kind: 'tspins' },
      { kind: 'garbage', style: 0 },
      { kind: 'garbage', style: 3 },
      { kind: 'transition', modifier: 0 },
      { kind: 'transition', modifier: 5 },
      { kind: 'transition', modifier: 16 },
      { kind: 'lowstack', modifier: 0 },
      { kind: 'lowstack', modifier: 18 },
      { kind: 'crunch', modifier: 0 },
      { kind: 'crunch', modifier: 15 },
      { kind: 'btype', height: 0 },
      { kind: 'btype', height: 8 },
      { kind: 'qtap', modifier: 0 },
      { kind: 'qtap', modifier: 16 },
      { kind: 'qtap', modifier: 17 },
      { kind: 'qtap', modifier: 32 },
      { kind: 'tapqty', modifier: 0 },
      { kind: 'tapqty', modifier: 15 },
      { kind: 'tapqty', modifier: 16 },
      { kind: 'tapqty', modifier: 31 },
      { kind: 'setups', preset: 0 },
      { kind: 'setups', preset: 7 },
      { kind: 'pace', modifier: 0 },
      { kind: 'pace', modifier: 15 },
    ];
    for (const gameType of cases) {
      expect(decodeGameType(encodeGameType(gameType))).toEqual(gameType);
    }
  });

  it('reads back null for malformed or out-of-range strings', () => {
    for (const bad of [
      '',
      'floor',
      'floor:',
      'floor:13',
      'floor:-1',
      'drought:19',
      'garbage:4',
      'garbage:9',
      'nonsense:1',
      'tspins:1',
      'transition:17',
      'lowstack:19',
      'crunch:16',
      'btype:9',
      'qtap:33',
      'qtap:-1',
      'tapqty:32',
      'setups:8',
      'setups:-1',
      'pace:16',
      'pace:-1',
    ]) {
      expect(decodeGameType(bad)).toBeNull();
    }
  });
});
