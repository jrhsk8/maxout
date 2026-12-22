/** Gets a saved game ready for Analysis. */

import type { DuelMatchRecord, SoloGameRecord } from '@trainer/data';
import {
  decodeGameType,
  decodeInputs,
  gunzipInputs,
  type NesGameOptions,
  palFlag,
  regionOption,
} from '@trainer/game';

import type { ExtractedPlacement } from '../analysis/index.js';
import {
  decodeCapturePlacements,
  decodeReplayStream,
  extractPlacementsOffline,
  type ReplayStream,
} from '../capture/index.js';
import { analysisCopy } from '../copy/analysis.js';
import { decodeCaptureReplayGz } from '../duel/index.js';

export interface AnalysisTarget {
  label: string;
  options?: NesGameOptions;
  inputs?: Uint8Array;
  placements?: ExtractedPlacement[];
  /** Console games: the start level, so the level palette can derive. */
  startLevel?: number;
  /** The boards we read off the console, so you can see the real picture for any piece. */
  replay?: ReplayStream;
  /** For PAL games with no `options`. */
  pal?: boolean;
}

export type AnalysisTargetResult = { target: AnalysisTarget } | { note: string };

/** Null for games saved in the old format. */
export async function decodeSoloReplayStream(log: string): Promise<ReplayStream | null> {
  return decodeReplayStream(new TextDecoder().decode(await gunzipInputs(log)));
}

export function soloLabel(game: SoloGameRecord): string {
  return analysisCopy.soloGameLabel(game.startLevel, game.score);
}

export async function soloAnalysisTarget(
  getSoloGameLog: (id: string) => Promise<string | null>,
  game: SoloGameRecord,
): Promise<AnalysisTargetResult> {
  const log = await getSoloGameLog(game.id);
  if (!log) {
    return { note: analysisCopy.noRecordingNote };
  }
  const label = soloLabel(game);
  if (game.seed === null) {
    const suffix = game.source === 'video' ? ' · video' : ' · console';
    // Console games don't have `options`, so say it's PAL here.
    const pal = palFlag(game.gameType === 'pal');
    const replay = await decodeSoloReplayStream(log);
    if (replay) {
      const placements = extractPlacementsOffline(replay);
      if (placements.length === 0) {
        return { note: analysisCopy.noPlacementRecordNote };
      }
      return {
        target: {
          label: `${label}${suffix}`,
          placements,
          startLevel: game.startLevel,
          replay,
          ...pal,
        },
      };
    }
    const text = new TextDecoder().decode(await gunzipInputs(log));
    const placements = decodeCapturePlacements(text);
    if (!placements || placements.length === 0) {
      return { note: analysisCopy.noPlacementRecordNote };
    }
    return {
      target: { label: `${label}${suffix}`, placements, startLevel: game.startLevel, ...pal },
    };
  }
  // It has to replay in the same mode. The mode's garbage or floor is part of the board.
  const pal = game.gameType === 'pal';
  const gameType = game.gameType && !pal ? (decodeGameType(game.gameType) ?? undefined) : undefined;
  return {
    target: {
      label,
      // Solo play is uncapped; the log replays exactly as it was played.
      options: {
        seed: game.seed,
        startLevel: game.startLevel,
        ...(gameType ? { gameType } : {}),
        ...regionOption(pal),
      },
      inputs: await gunzipInputs(log),
    },
  };
}

export async function duelAnalysisTarget(
  record: DuelMatchRecord,
  forUser: string,
): Promise<AnalysisTarget | null> {
  const mine = record.results.find((r) => r.userId === forUser);
  if (!mine) return null;
  const pal = record.match.region === 'pal';
  if (mine.source === 'clone') {
    return {
      label: `Ranked · L${record.match.startLevel} · ${mine.score.toLocaleString()}`,
      options: {
        seed: record.match.seed,
        startLevel: record.match.startLevel,
        capLevel: record.match.capLevel,
        ...regionOption(pal),
      },
      inputs: decodeInputs(mine.inputs),
    };
  }
  const replayGz = decodeCaptureReplayGz(mine.inputs);
  if (!replayGz) return null;
  const replay = decodeReplayStream(new TextDecoder().decode(await gunzipInputs(replayGz)));
  if (!replay) return null;
  const placements = extractPlacementsOffline(replay);
  if (placements.length === 0) return null;
  return {
    label: `Ranked · L${record.match.startLevel} · ${mine.score.toLocaleString()} · console`,
    placements,
    startLevel: record.match.startLevel,
    replay,
    ...palFlag(pal),
  };
}
