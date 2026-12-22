/**
 * Checks behavioral parity between the two hand-kept rate-move parsers: the offline engine client's
 * RateMoveJson + parseRateMoveJson and the play app's mirror.
 */

import { describe, expect, it } from 'vitest';

import { parseRateMoveJson, selectRating } from '../../../apps/play/src/analysis/engine.js';
import { parseRateResponse } from './client.js';

interface Values {
  playerValue: number;
  bestValue: number;
}

type Outcome = { accepted: true; value: Values } | { accepted: false };

function outcome(run: () => Values): Outcome {
  try {
    return { accepted: true, value: run() };
  } catch {
    return { accepted: false };
  }
}

/** One battery row: a body, and either the agreed values or 'reject' when both must throw. */
interface ParityCase {
  name: string;
  body: string;
  want: Values | 'reject';
}

const BATTERY: ParityCase[] = [
  {
    name: 'no-adjustment pair',
    body: '{"playerMoveNoAdjustment":10,"bestMoveNoAdjustment":20}',
    want: { playerValue: 10, bestValue: 20 },
  },
  {
    name: 'adjusted pair wins when both after-adjustment values are present',
    body: '{"playerMoveNoAdjustment":10,"bestMoveNoAdjustment":20,"playerMoveAfterAdjustment":5,"bestMoveAfterAdjustment":15}',
    want: { playerValue: 5, bestValue: 15 },
  },
  {
    name: 'only the player after-adjustment present falls back to the no-adjustment pair',
    body: '{"playerMoveNoAdjustment":10,"bestMoveNoAdjustment":20,"playerMoveAfterAdjustment":5}',
    want: { playerValue: 10, bestValue: 20 },
  },
  {
    name: 'only the best after-adjustment present falls back to the no-adjustment pair',
    body: '{"playerMoveNoAdjustment":10,"bestMoveNoAdjustment":20,"bestMoveAfterAdjustment":15}',
    want: { playerValue: 10, bestValue: 20 },
  },
  {
    name: 'negative and dead-position sentinel values carry through',
    body: '{"playerMoveNoAdjustment":-999999999,"bestMoveNoAdjustment":-5}',
    want: { playerValue: -999999999, bestValue: -5 },
  },
  {
    name: 'fractional values carry through',
    body: '{"playerMoveNoAdjustment":1.5,"bestMoveNoAdjustment":2.25}',
    want: { playerValue: 1.5, bestValue: 2.25 },
  },
  {
    name: 'zero values are accepted, not treated as missing',
    body: '{"playerMoveNoAdjustment":0,"bestMoveNoAdjustment":0}',
    want: { playerValue: 0, bestValue: 0 },
  },
  {
    name: 'unknown extra fields are ignored',
    body: '{"playerMoveNoAdjustment":10,"bestMoveNoAdjustment":20,"extra":"x"}',
    want: { playerValue: 10, bestValue: 20 },
  },
  {
    name: 'adjusted pair with negative values',
    body: '{"playerMoveNoAdjustment":10,"bestMoveNoAdjustment":20,"playerMoveAfterAdjustment":-1,"bestMoveAfterAdjustment":-2}',
    want: { playerValue: -1, bestValue: -2 },
  },

  {
    name: 'truncated mid-key',
    body: '{"playerMoveNoAdjustment":10,"bestMoveNoAdjus',
    want: 'reject',
  },
  {
    name: 'truncated after the first field',
    body: '{"playerMoveNoAdjustment":10',
    want: 'reject',
  },
  { name: 'empty body', body: '', want: 'reject' },
  { name: 'a lone open brace', body: '{', want: 'reject' },

  { name: 'not JSON at all', body: 'not json at all', want: 'reject' },
  { name: 'JSON null', body: 'null', want: 'reject' },
  { name: 'a bare JSON number', body: '42', want: 'reject' },
  { name: 'a bare JSON string', body: '"a string"', want: 'reject' },
  { name: 'a JSON array, not an object', body: '[1,2,3]', want: 'reject' },
  { name: 'an empty object with no values', body: '{}', want: 'reject' },
  {
    name: 'the player value is a string, not a number',
    body: '{"playerMoveNoAdjustment":"10","bestMoveNoAdjustment":20}',
    want: 'reject',
  },
  {
    name: 'the best value is missing',
    body: '{"playerMoveNoAdjustment":10}',
    want: 'reject',
  },
  {
    name: 'a present after-adjustment value is a string, not a number',
    body: '{"playerMoveNoAdjustment":10,"bestMoveNoAdjustment":20,"playerMoveAfterAdjustment":"x"}',
    want: 'reject',
  },
  {
    name: 'a present after-adjustment value is null, not a number',
    body: '{"playerMoveNoAdjustment":10,"bestMoveNoAdjustment":20,"bestMoveAfterAdjustment":null}',
    want: 'reject',
  },
  {
    name: 'the player value is a boolean, not a number',
    body: '{"playerMoveNoAdjustment":true,"bestMoveNoAdjustment":20}',
    want: 'reject',
  },
  {
    name: 'the player value is null, not a number',
    body: '{"playerMoveNoAdjustment":null,"bestMoveNoAdjustment":20}',
    want: 'reject',
  },
];

describe('rate-move parser parity (client.ts vs apps/play analysis engine)', () => {
  it.each(BATTERY)('$name', ({ body, want }) => {
    const gen = outcome(() => parseRateResponse(body));
    const app = outcome(() => selectRating(parseRateMoveJson(body)));

    // Both readers have to accept and refuse the same things.
    expect(app.accepted).toBe(gen.accepted);

    if (want === 'reject') {
      expect(gen.accepted).toBe(false);
      return;
    }

    expect(gen.accepted).toBe(true);
    if (!gen.accepted || !app.accepted) return;
    // When both accept, the selected player/best values must match each other and the pinned
    // expectation.
    expect(gen.value).toEqual(want);
    expect(app.value).toEqual(want);
  });
});
