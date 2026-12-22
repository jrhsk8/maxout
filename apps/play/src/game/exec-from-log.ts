/** Works out tap speeds for a browser game from its saved button presses. */

import { createNesGame, GYM_HZ, type NesGameOptions } from '@trainer/game';

import { appendExecSample, type ExecSample } from '../capture/index.js';
import { createHzTracker } from './hz-model.js';

// Use Gym's frame rate and not the console's, so the times match the hz numbers.
const FRAME_MS = 1000 / GYM_HZ;

/** Rounds an hz reading to 2 decimals, matching the display's NN.NN precision. */
function roundHz(hz: number | null): number | null {
  return hz === null ? null : Math.round(hz * 100) / 100;
}

export function execTrackFromLog(options: NesGameOptions, inputs: Uint8Array): ExecSample[] {
  const game = createNesGame(options);
  const tracker = createHzTracker();
  const track: ExecSample[] = [];

  for (let frame = 0; frame < inputs.length; frame++) {
    const buttons = inputs[frame];
    game.advanceFrame(buttons);
    const state = game.state();
    const readout = tracker.frame(buttons, state.piece !== null, state.spawnCount);
    appendExecSample(track, {
      t: frame * FRAME_MS,
      left: readout.held.left,
      right: readout.held.right,
      down: readout.held.down,
      a: readout.held.a,
      b: readout.held.b,
      hz: roundHz(readout.hz),
      tap: readout.tap,
      dly: readout.dly,
    });
    if (state.gameOver) break;
  }

  return track;
}
