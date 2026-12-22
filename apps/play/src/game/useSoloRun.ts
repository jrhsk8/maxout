/** Runs one solo game and saves it at the end. */

import { type RefObject, useEffect, useState } from 'react';

import {
  createNesGame,
  encodeGameType,
  frameMsForRegion,
  type GymGameType,
  gzipInputs,
  type NesGameSnapshot,
  type NesRegion,
  regionOption,
} from '@trainer/game';

import { drawGame } from './draw.js';
import { startFrameDriver } from './frame-driver.js';
import { createHzTracker, type HzReadout } from './hz-model.js';
import { logSoloGame, type SoloDb } from './solo-log.js';
import { recordGame, type SoloPb } from './solo-pbs.js';
import type { GameInput } from './useGameInput.js';

export interface Run {
  seed: string;
  startLevel: number;
  /** A Gym practice-mode game type; absent for ordinary play. */
  gameType?: GymGameType;
  /** The cartridge region: 'pal' for the PAL game type, absent for NTSC. */
  region?: NesRegion;
}

export interface UseSoloRunParams {
  run: Run | null;
  input: GameInput;
  log?: { db: SoloDb; userId: string };
  /** The tetris-flash pref, read live each frame without restarting the loop. */
  flashRef: RefObject<boolean>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  goAtRef: RefObject<number | null>;
  /** Guards the topout judging/logging block against firing more than once per run. */
  recordedRef: RefObject<boolean>;
  /** The account's overall PB, read to judge the NEW PERSONAL BEST banner. */
  bestRef: RefObject<number | null>;
  /** PAL has its own best. */
  palBestRef: RefObject<number | null>;
  mergeBest: (score: number | null, region?: NesRegion) => void;
  setNewBest: (value: boolean) => void;
  setPb: (pb: SoloPb) => void;
}

export interface UseSoloRunResult {
  snapshot: NesGameSnapshot | null;
  hzReadout: HzReadout | null;
  resetHz: () => void;
}

export function useSoloRun({
  run,
  input,
  log,
  flashRef,
  canvasRef,
  goAtRef,
  recordedRef,
  bestRef,
  palBestRef,
  mergeBest,
  setNewBest,
  setPb,
}: UseSoloRunParams): UseSoloRunResult {
  const [snapshot, setSnapshot] = useState<NesGameSnapshot | null>(null);
  const [hzReadout, setHzReadout] = useState<HzReadout | null>(null);

  useEffect(() => {
    if (!run) return;
    const pal = run.region === 'pal';
    const game = createNesGame({
      seed: run.seed,
      startLevel: run.startLevel,
      ...(run.gameType ? { gameType: run.gameType } : {}),
      ...regionOption(pal),
    });
    setSnapshot(game.state());
    // Saved with the game so it can be analyzed.
    const inputLog: number[] = [];
    const hzTracker = createHzTracker(pal ? 'pal' : 'ntsc');
    let liveHzReadout: HzReadout | null = null;
    const driver = startFrameDriver({
      background: 'pause',
      // A PAL game steps on the PAL console's true 50.007 Hz clock.
      frameMs: frameMsForRegion(run.region),
      step: () => {
        // Don't record inputs until the countdown ends, so they line up with the game.
        if (goAtRef.current === null || performance.now() < goAtRef.current) return;
        const buttons = input.read();
        game.advanceFrame(buttons);
        inputLog.push(buttons & 0xff);
        const s = game.state();
        liveHzReadout = hzTracker.frame(buttons, s.piece !== null, s.spawnCount);
      },
      present: () => {
        const s = game.state();
        drawGame(
          canvasRef.current,
          s,
          flashRef.current,
          // Show the line you can't go over.
          run.gameType?.kind === 'lowstack'
            ? { lowStackModifier: run.gameType.modifier }
            : undefined,
        );
        setSnapshot(s);
        setHzReadout(liveHzReadout);
        if (s.gameOver && !recordedRef.current) {
          recordedRef.current = true;
          // Gym modes never count as a best.
          if (!run.gameType) {
            // Beating this browser's best isn't a new best if the account has a better one.
            const prevBest = pal ? palBestRef.current : bestRef.current;
            setNewBest(prevBest === null || s.score > prevBest);
            mergeBest(s.score, run.region);
            const result = recordGame(
              localStorage,
              run.startLevel,
              { score: s.score, lines: s.lines, seed: run.seed },
              run.region,
            );
            setPb(result.pb);
          }
          if (log) {
            void gzipInputs(Uint8Array.from(inputLog))
              .then((inputsGz) =>
                logSoloGame(log.db, log.userId, {
                  startLevel: run.startLevel,
                  score: s.score,
                  lines: s.lines,
                  level: s.level,
                  seed: run.seed,
                  inputsGz,
                  recording: 'replay',
                  // Stored as a game type so it stays out of every NTSC number.
                  ...(run.gameType
                    ? { gameType: encodeGameType(run.gameType) }
                    : pal
                      ? { gameType: 'pal' }
                      : {}),
                }),
              )
              .catch(() => {
                // Best-effort: an offline game still counts locally.
              });
          }
        }
      },
    });
    return () => driver.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the run effect arms once per run key; the refs are stable and the callbacks are read fresh at fire time on purpose.
  }, [run, input, log]);

  return { snapshot, hzReadout, resetHz: () => setHzReadout(null) };
}
