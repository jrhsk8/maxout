/** Checks the pure best-of-N set logic. */
import { describe, expect, it } from 'vitest';

import {
  agreedFormat,
  formatsCompatible,
  multiGameSet,
  parseDuelFormat,
  setDecidedSide,
  setTargetWins,
  setWinsAfterGame,
} from './duel-set.js';

describe('setTargetWins', () => {
  it('Bo1 takes one game win, Bo3/Bo5/Bo7 take 2/3/4', () => {
    expect(setTargetWins('bo1')).toBe(1);
    expect(setTargetWins('bo3')).toBe(2);
    expect(setTargetWins('bo5')).toBe(3);
    expect(setTargetWins('bo7')).toBe(4);
  });
});

describe('multiGameSet', () => {
  it('only Bo1 is a single game', () => {
    expect(multiGameSet('bo1')).toBe(false);
    expect(multiGameSet('bo3')).toBe(true);
    expect(multiGameSet('bo5')).toBe(true);
    expect(multiGameSet('bo7')).toBe(true);
  });
});

describe('parseDuelFormat', () => {
  it('reads a real format and degrades anything else to a single game', () => {
    expect(parseDuelFormat('bo5')).toBe('bo5');
    expect(parseDuelFormat('bo7')).toBe('bo7');
    for (const bad of ['bo9', 'BO3', '', null, undefined, 3]) {
      expect(parseDuelFormat(bad)).toBe('bo1');
    }
  });
});

describe('setWinsAfterGame', () => {
  it('bumps the winning side and leaves a draw untouched', () => {
    expect(setWinsAfterGame({ aWins: 1, bWins: 2 }, 'a')).toEqual({ aWins: 2, bWins: 2 });
    expect(setWinsAfterGame({ aWins: 1, bWins: 2 }, 'b')).toEqual({ aWins: 1, bWins: 3 });
    expect(setWinsAfterGame({ aWins: 1, bWins: 2 }, null)).toEqual({ aWins: 1, bWins: 2 });
  });
});

describe('formatsCompatible', () => {
  it('pairs strict same-format', () => {
    expect(formatsCompatible('bo1', 'bo1')).toBe(true);
    expect(formatsCompatible('bo3', 'bo3')).toBe(true);
  });
  it('never pairs mismatched concrete formats', () => {
    expect(formatsCompatible('bo1', 'bo3')).toBe(false);
    expect(formatsCompatible('bo3', 'bo1')).toBe(false);
  });
  it('pairs Any with either concrete format and with Any', () => {
    expect(formatsCompatible('any', 'bo1')).toBe(true);
    expect(formatsCompatible('any', 'bo3')).toBe(true);
    expect(formatsCompatible('bo1', 'any')).toBe(true);
    expect(formatsCompatible('bo3', 'any')).toBe(true);
    expect(formatsCompatible('any', 'any')).toBe(true);
  });
});

describe('agreedFormat', () => {
  it('takes the concrete side when one is Any', () => {
    expect(agreedFormat('any', 'bo3')).toBe('bo3');
    expect(agreedFormat('bo3', 'any')).toBe('bo3');
    expect(agreedFormat('any', 'bo1')).toBe('bo1');
  });
  it('two Any players default to the shorter Bo1', () => {
    expect(agreedFormat('any', 'any')).toBe('bo1');
  });
  it('two matching concrete choices keep that format', () => {
    expect(agreedFormat('bo3', 'bo3')).toBe('bo3');
    expect(agreedFormat('bo1', 'bo1')).toBe('bo1');
  });
});

describe('setDecidedSide', () => {
  it('Bo1 decides on the first game win', () => {
    expect(setDecidedSide('bo1', 1, 0)).toBe('a');
    expect(setDecidedSide('bo1', 0, 1)).toBe('b');
    expect(setDecidedSide('bo1', 0, 0)).toBeNull();
  });
  it('Bo3 stays live at 1-0 and 1-1, decides at 2', () => {
    expect(setDecidedSide('bo3', 1, 0)).toBeNull();
    expect(setDecidedSide('bo3', 1, 1)).toBeNull();
    expect(setDecidedSide('bo3', 2, 1)).toBe('a');
    expect(setDecidedSide('bo3', 0, 2)).toBe('b');
  });
  it('Bo5 decides at 3 and Bo7 at 4', () => {
    expect(setDecidedSide('bo5', 2, 2)).toBeNull();
    expect(setDecidedSide('bo5', 3, 2)).toBe('a');
    expect(setDecidedSide('bo7', 3, 3)).toBeNull();
    expect(setDecidedSide('bo7', 3, 4)).toBe('b');
  });
});
