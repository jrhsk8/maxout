/** Replays an opponent's button presses to check their score is real. */

import { decodeInputs, regionOption, replayNesGame } from '@trainer/game';

export { encodeInputs, decodeInputs } from '@trainer/game';

/** The longest log that will be replayed: about 4.6 hours at 60fps. */
export const MAX_LOG_FRAMES = 1_000_000;

export interface ClaimedResult {
  score: number;
  lines: number;
  level: number;
  endReason: 'topout' | 'capped';
}

/** Plays the inputs back and checks they give the same score. */
export function verifyDuelLog(
  options: { seed: string; startLevel: number; capLevel: number; region?: 'ntsc' | 'pal' },
  inputsB64: string,
  claimed: ClaimedResult,
): boolean {
  let inputs: Uint8Array;
  try {
    inputs = decodeInputs(inputsB64);
  } catch {
    return false;
  }
  if (inputs.length > MAX_LOG_FRAMES) return false;
  const final = replayNesGame(
    {
      seed: options.seed,
      startLevel: options.startLevel,
      capLevel: options.capLevel,
      ...regionOption(options.region === 'pal'),
    },
    inputs,
  );
  return (
    final.gameOver &&
    final.endReason === claimed.endReason &&
    final.score === claimed.score &&
    final.lines === claimed.lines &&
    final.level === claimed.level
  );
}
