/** Decides whether a console game was fully recorded or only its score was caught. */

import { extractPlacementsOffline, type ReplayStream } from '../capture/index.js';

/** 'stub' has boards but no pieces we could read. */
export function classifyConsoleRecording(replay: ReplayStream): {
  recording: 'replay' | 'stub' | undefined;
} {
  if (extractPlacementsOffline(replay).length > 0) return { recording: 'replay' };
  if (replay.frames.length > 0) return { recording: 'stub' };
  return { recording: undefined };
}
