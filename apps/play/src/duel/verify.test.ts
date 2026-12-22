/** Checks replay verification: the input log is the proof of a duel result. */

import { describe, expect, it } from 'vitest';

import { BUTTON, createNesGame } from '@trainer/game';

import { decodeInputs, encodeInputs, verifyDuelLog } from './verify.js';

function recordGame(seed: string, startLevel: number) {
  const game = createNesGame({ seed, startLevel, capLevel: 49 });
  const inputs: number[] = [];
  // Alternate DOWN with a release frame so soft-drop always re-engages, and rotate occasionally for
  // placement variety.
  for (let frame = 0; frame < 200_000 && !game.state().gameOver; frame++) {
    const buttons = frame % 7 === 0 ? 0 : frame % 31 === 0 ? BUTTON.A : BUTTON.DOWN;
    game.advanceFrame(buttons);
    inputs.push(buttons);
  }
  const final = game.state();
  expect(final.gameOver).toBe(true);
  return { inputs: Uint8Array.from(inputs), final };
}

describe('encodeInputs / decodeInputs', () => {
  it('round-trips a log byte-for-byte', () => {
    const log = Uint8Array.from({ length: 1000 }, (_, i) => i % 256);
    expect(decodeInputs(encodeInputs(log))).toEqual(log);
  });
});

describe('verifyDuelLog', () => {
  const seed = 'CAFE01';
  const startLevel = 19;
  const options = { seed, startLevel, capLevel: 49 };
  const { inputs, final } = recordGame(seed, startLevel);
  const genuine = {
    score: final.score,
    lines: final.lines,
    level: final.level,
    // This game sets no game type, so it can only end topout or capped.
    endReason: final.endReason as 'topout' | 'capped',
  };
  const log = encodeInputs(inputs);

  it('accepts a genuine log with its true final stats', () => {
    expect(verifyDuelLog(options, log, genuine)).toBe(true);
  });

  it('rejects an inflated score claim on the same log', () => {
    expect(verifyDuelLog(options, log, { ...genuine, score: genuine.score + 100_000 })).toBe(false);
  });

  it('rejects a truncated log (game not actually over)', () => {
    const truncated = encodeInputs(inputs.subarray(0, Math.floor(inputs.length / 2)));
    expect(verifyDuelLog(options, truncated, genuine)).toBe(false);
  });

  it('rejects a log replayed on the wrong seed', () => {
    expect(verifyDuelLog({ ...options, seed: 'BEEF02' }, log, genuine)).toBe(false);
  });

  it('rejects garbage that is not base64', () => {
    expect(verifyDuelLog(options, '!!!not-base64!!!', genuine)).toBe(false);
  });
});
