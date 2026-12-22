/** Turns button presses into bursts of taps for each piece, counting them the way Gym does. */

import type { ExecSample } from '../capture/index.js';
import {
  type Burst,
  type CoachPlacement,
  NTSC_HZ,
  type PieceExecution,
  TAP_GAP_FRAMES,
  TAP_SEQ_CAP,
} from './model.js';

/** Ignores gaps of up to two frames, because the video can miss one. */
export function pressEdges(
  samples: ExecSample[],
  key: 'left' | 'right' | 'down' | 'a' | 'b',
): number[] {
  const out: number[] = [];
  const on = (j: number) => samples[j]?.[key] === true;
  let held = false;
  for (let i = 0; i < samples.length; i++) {
    const bridged = on(i) || (on(i - 1) && (on(i + 1) || on(i + 2))) || (on(i - 2) && on(i + 1));
    if (bridged && !held) out.push(samples[i].t);
    held = bridged;
  }
  return out;
}

export function pieceExecutions(
  placements: CoachPlacement[],
  samples: ExecSample[],
  lastT: number,
): PieceExecution[] {
  const out: PieceExecution[] = [];
  const frameMs = 1000 / NTSC_HZ;
  for (let i = 0; i < placements.length; i++) {
    const start = placements[i].spawnT;
    const end = placements[i + 1]?.spawnT ?? lastT;
    const windowSamples = samples.filter((s) => s.t >= start && s.t < end);
    const presses = [
      ...pressEdges(windowSamples, 'left').map((t) => ({ t, direction: 'left' as const })),
      ...pressEdges(windowSamples, 'right').map((t) => ({ t, direction: 'right' as const })),
    ].sort((a, b) => a.t - b.t);

    // Gym counts taps this way: the same direction, less than 16 frames apart, up to 16.
    const bursts: Burst[] = [];
    let seq: { t: number; direction: 'left' | 'right' }[] = [];
    const flush = () => {
      if (seq.length >= 2) {
        const frames = (seq[seq.length - 1].t - seq[0].t) / frameMs;
        bursts.push({
          direction: seq[0].direction,
          taps: seq.length,
          hz: (NTSC_HZ * (seq.length - 1)) / frames,
        });
      }
      seq = [];
    };
    for (const press of presses) {
      const prev = seq[seq.length - 1];
      if (
        !prev ||
        press.direction !== prev.direction ||
        (press.t - prev.t) / frameMs >= TAP_GAP_FRAMES ||
        seq.length >= TAP_SEQ_CAP
      ) {
        flush();
      }
      seq.push(press);
    }
    flush();

    const lastInput = presses[presses.length - 1]?.t ?? null;
    const lastDly = [...windowSamples].reverse().find((s) => s.dly !== null)?.dly ?? null;
    // The number stays on screen until the next burst, so only trust it if you tapped more than
    // once on this piece.
    const maxTap = Math.max(0, ...windowSamples.map((s) => s.tap ?? 0));
    const lastHz = [...windowSamples].reverse().find((s) => s.hz !== null)?.hz ?? null;
    out.push({
      index: placements[i].index,
      presses,
      bursts,
      displayHz: maxTap >= 2 ? lastHz : null,
      maxTap,
      dly: lastDly,
      idleTailMs: lastInput === null ? end - start : end - lastInput,
    });
  }
  return out;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}
