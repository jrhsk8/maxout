/** Turns a bot's settings into a few words for players. */

import type { BotParams } from '@trainer/data';

import { botTraitCopy } from '../copy/bot.js';

const FRAMES_PER_SECOND = 60.0988;

/** 15Hz and under is tapping, the same as in the coach. */
const MAX_TAP_HZ = 15;

export interface BotTraits {
  style: string | null;
  reactionMs: number | null;
  misdrops: string | null;
  /** At most two. */
  habits: string[];
}

function styleOf(params: BotParams): string | null {
  const { speed, quirks } = params;
  if (!speed) return null;
  if (speed.das) return quirks?.quickTap ? botTraitCopy.dasQuicktap : botTraitCopy.das;
  if (!speed.tapFrames) return null;
  const hz = Math.round(FRAMES_PER_SECOND / speed.tapFrames);
  return hz > MAX_TAP_HZ ? botTraitCopy.roll(hz) : botTraitCopy.tap(hz);
}

function misdropsOf(rate: number | undefined): string | null {
  if (rate === undefined) return null;
  if (rate <= 0.005) return botTraitCopy.rare;
  return rate <= 0.02 ? botTraitCopy.some : botTraitCopy.often;
}

function habitsOf(params: BotParams): string[] {
  const { quirks = {} } = params;
  // The most unusual ones come first.
  const all: [unknown, string][] = [
    [quirks.centerWell, botTraitCopy.centerWell],
    [quirks.leftLean, botTraitCopy.leftLean],
    [quirks.hesitator, botTraitCopy.hesitator],
    [quirks.burnShy, botTraitCopy.burnShy],
    [quirks.tallStacker, botTraitCopy.tallStacker],
    [(params.perGameVolatility ?? 0) >= 0.35, botTraitCopy.streaky],
    [(params.recoveryFactor ?? 0) >= 1.5, botTraitCopy.holes],
    [quirks.pureTetris, botTraitCopy.pureTetris],
    [(params.tuckSkill ?? 0) >= 0.9, botTraitCopy.tucks],
  ];
  return all
    .filter(([on]) => on)
    .map(([, words]) => words)
    .slice(0, 2);
}

export function botTraits(params: BotParams = {}): BotTraits {
  const reaction = params.speed?.reactionFrames;
  return {
    style: styleOf(params),
    // The middle of its range, to the nearest 10.
    reactionMs: reaction
      ? Math.round(((reaction[0] + reaction[1]) / 2 / FRAMES_PER_SECOND) * 100) * 10
      : null,
    misdrops: misdropsOf(params.baseErrorRate),
    habits: habitsOf(params),
  };
}
