/** Checks the words we use for how a bot plays. */

import { describe, expect, it } from 'vitest';

import { botTraits } from './bot-traits.js';

describe('botTraits', () => {
  it('names the style and speed', () => {
    const style = (speed: object, quirks = {}) => botTraits({ speed, quirks }).style;
    expect(style({ das: true })).toBe('DAS');
    expect(style({ das: true }, { quickTap: true })).toBe('DAS, quicktaps');
    expect(style({ das: false, tapFrames: 5 })).toBe('Tap, 12Hz');
    expect(style({ das: false, tapFrames: 4 })).toBe('Tap, 15Hz');
    expect(style({ das: false, tapFrames: 3 })).toBe('Roll, 20Hz');
    expect(style({ das: false, tapFrames: 2 })).toBe('Roll, 30Hz');
  });

  it('gives the reaction time in milliseconds', () => {
    expect(botTraits({ speed: { reactionFrames: [4, 12] } }).reactionMs).toBe(130);
  });

  it('picks the two most unusual habits', () => {
    expect(
      botTraits({ quirks: { pureTetris: true, leftLean: true }, tuckSkill: 1 }).habits,
    ).toEqual(['Misdrops to the left', 'Goes for tetrises']);
  });

  it('says nothing about a bot without settings', () => {
    expect(botTraits()).toEqual({ style: null, reactionMs: null, misdrops: null, habits: [] });
  });
});
