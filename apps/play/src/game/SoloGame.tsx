/** The Solo page. */

import { lazy, useEffect, useRef, useState } from 'react';

import type { LevelPb } from '@trainer/data';
import {
  type GymGameType,
  gzipInputs,
  type NesRegion,
  randomV4SafeSeed,
  regionOption,
} from '@trainer/game';

import {
  encodeReplayStream,
  useConsoleDefault,
  useVideoSource,
  type VideoSource,
} from '../capture/index.js';
import { useLatestRef } from '../hooks/useLatestRef.js';
import { usePadNavSuspend } from '../nav/PadNav.js';
import { usePrefs } from '../prefs/index.js';
import { classifyConsoleRecording } from './console-recording.js';
import { mergeLocalLevelPbs } from './level-pb-sync.js';
import {
  buildGameType,
  DEFAULT_MODIFIERS,
  type GameTypeKind,
  type ModifierState,
  regionForKind,
  type SetModifierFn,
} from './solo-game-type.js';
import { logSoloGame, migrateLocalPbs, type SoloDb } from './solo-log.js';
import { loadPbs, loadTopScore, type SoloPb } from './solo-pbs.js';
import { SoloPlayingScreen } from './SoloPlayingScreen.js';
import { SoloSetupScreen } from './SoloSetupScreen.js';
import { useGameInput } from './useGameInput.js';
import { useOnscreenControls } from './useOnscreenControls.js';
import { type Run, useSoloRun } from './useSoloRun.js';

// Loaded only when it's needed, because it's big and most people never use a console.
const ConsoleMirror = lazy(() =>
  import('./ConsoleMirror.js').then((m) => ({ default: m.ConsoleMirror })),
);

const START_COUNTDOWN_MS = 3_000;

// Both versions of Gym give the same pieces for these.
const randomSeed = randomV4SafeSeed;

export interface SoloGameProps {
  /** Missing for someone who isn't signed in. */
  log?: { db: SoloDb; userId: string };
  /** Injected capture source (tests); defaults to the shared live one. */
  video?: VideoSource;
  /** For "Practice this seed" in Analysis. */
  initialRun?: { seed: string; startLevel: number; region?: NesRegion };
  /** Fires once the injected `initialRun` has been launched. */
  onRunConsumed?: () => void;
  onOpenConsole?: () => void;
  /** They just set up their console, so start with it picked. */
  consoleHandoff?: boolean;
  /** Fires once a true `consoleHandoff` has pre-selected console mode. */
  onConsoleHandoffConsumed?: () => void;
  isAnonymous?: boolean;
}

export function SoloGame({
  log,
  video: videoOverride,
  initialRun,
  onRunConsumed,
  onOpenConsole,
  consoleHandoff,
  onConsoleHandoffConsumed,
  isAnonymous = false,
}: SoloGameProps = {}) {
  const { gameBindings, tetrisFlash, hzDisplay } = usePrefs();
  const input = useGameInput(gameBindings);
  // In a ref, so changing it doesn't restart the game.
  const flashRef = useLatestRef(tetrisFlash);
  const onscreen = useOnscreenControls();
  const [startLevel, setStartLevel] = useState(18);
  // Also opens for a level that isn't in the row, like from a shared link.
  const [otherLevelOpen, setOtherLevelOpen] = useState(false);
  // Remembers what you picked for each mode when you switch between them.
  const [gameTypeKind, setGameTypeKind] = useState<GameTypeKind>('standard');
  const [modifiers, setModifiers] = useState<ModifierState>(DEFAULT_MODIFIERS);
  const setModifier: SetModifierFn = (kind, patch) => {
    setModifiers((prev) => {
      return { ...prev, [kind]: { ...prev[kind], ...patch } } as ModifierState;
    });
  };
  const [mirrorOpen, setMirrorOpen] = useState(false);
  // Gym's PAL Mode is on, so save it as a PAL game.
  const [consolePal, setConsolePal] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  // Null until they press Ready. The game waits on the first frame until then.
  const [goAt, setGoAt] = useState<number | null>(null);
  const goAtRef = useRef<number | null>(null);
  const [pb, setPb] = useState<SoloPb | null>(null);
  const [newBest, setNewBest] = useState(false);
  // The best score they've ever had, in any kind of game.
  const [best, setBest] = useState<number | null>(null);
  const bestRef = useRef<number | null>(null);
  const [palBest, setPalBest] = useState<number | null>(null);
  const palBestRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const recordedRef = useRef(false);

  const mergeBest = (score: number | null, region: NesRegion = 'ntsc') => {
    if (score === null) return;
    if (region === 'pal') {
      palBestRef.current =
        palBestRef.current === null ? score : Math.max(palBestRef.current, score);
      setPalBest(palBestRef.current);
      return;
    }
    bestRef.current = bestRef.current === null ? score : Math.max(bestRef.current, score);
    setBest(bestRef.current);
  };

  const { snapshot, hzReadout, resetHz } = useSoloRun({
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
  });

  usePadNavSuspend(Boolean(run && snapshot && !snapshot.gameOver && goAt !== null));

  const sharedVideo = useVideoSource();
  const video = videoOverride ?? sharedVideo;
  const { captureCal, captureCalReady, consoleMode, setConsoleMode } = useConsoleDefault(video);
  const consoleReady = captureCalReady && video.active;

  useEffect(() => {
    if (!consoleHandoff) return;
    setConsoleMode(true);
    onConsoleHandoffConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consoleHandoff]);

  // Bests saved in this browser before accounts existed get uploaded once. After that the server
  // has the real ones.
  useEffect(() => {
    if (!log || typeof localStorage === 'undefined') return;
    void migrateLocalPbs(log.db, localStorage, log.userId).catch(() => {
      // It'll try again next time.
    });
  }, [log]);

  // Send the bests saved in this browser to their account, so a new computer has them too.
  useEffect(() => {
    if (!log || isAnonymous || typeof localStorage === 'undefined') return;
    void mergeLocalLevelPbs(log.db, localStorage, log.userId).catch(() => {});
  }, [log, isAnonymous]);

  const [serverLevelPbs, setServerLevelPbs] = useState<Record<number, LevelPb> | null>(null);
  // PAL has its own bests and never mixes with NTSC.
  const [serverPalLevelPbs, setServerPalLevelPbs] = useState<Record<number, LevelPb> | null>(null);
  useEffect(() => {
    if (!log || isAnonymous) return;
    let cancelled = false;
    log.db
      .getPlayerLevelPbs(log.userId)
      .then((pbs) => {
        if (cancelled) return;
        setServerLevelPbs(Object.fromEntries(pbs.map((pb) => [pb.startLevel, pb])));
      })
      .catch(() => {});
    log.db
      .getPalLevelBests(log.userId)
      .then((pbs) => {
        if (cancelled) return;
        setServerPalLevelPbs(Object.fromEntries(pbs.map((pb) => [pb.startLevel, pb])));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [log, isAnonymous]);

  // Show this browser's best right away, then the real one when it loads.
  useEffect(() => {
    if (typeof localStorage !== 'undefined') {
      mergeBest(loadTopScore(localStorage));
      mergeBest(loadTopScore(localStorage, 'pal'), 'pal');
    }
    if (!log) return;
    let cancelled = false;
    log.db
      .getPersonalBest(log.userId)
      .then((serverBest) => {
        if (!cancelled) mergeBest(serverBest);
      })
      .catch(() => {});
    log.db
      .getPalSummary(log.userId)
      .then((pal) => {
        if (!cancelled) mergeBest(pal.best, 'pal');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [log]);

  const launch = (seed: string, level: number, gameType?: GymGameType, region?: NesRegion) => {
    const pal = region === 'pal';
    setStartLevel(level);
    setPb(loadPbs(localStorage, pal ? 'pal' : 'ntsc')[level] ?? null);
    setNewBest(false);
    recordedRef.current = false;
    goAtRef.current = null;
    setGoAt(null);
    resetHz();
    setRun({ seed, startLevel: level, gameType, ...regionOption(pal) });
  };

  const start = (level: number) =>
    launch(
      randomSeed(),
      level,
      buildGameType(gameTypeKind, modifiers),
      regionForKind(gameTypeKind),
    );

  // PAL doesn't have a start above 19.
  const pickGameTypeKind = (kind: GameTypeKind) => {
    setGameTypeKind(kind);
    if (kind === 'pal' && startLevel > 19) setStartLevel(19);
  };

  const arm = () => {
    if (goAtRef.current !== null) return;
    const at = performance.now() + START_COUNTDOWN_MS;
    goAtRef.current = at;
    setGoAt(at);
  };

  // Only once. If they restart after that, they get a new seed.
  useEffect(() => {
    if (!initialRun) return;
    if (initialRun.region === 'pal') setGameTypeKind('pal');
    launch(initialRun.seed, initialRun.startLevel, undefined, initialRun.region);
    onRunConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRun]);

  const runRef = useLatestRef(run);
  const snapshotRef = useLatestRef(snapshot);
  const startRef = useLatestRef(start);
  const armRef = useLatestRef(arm);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const currentRun = runRef.current;
      if (e.code !== 'Enter' || !currentRun) return;
      if (snapshotRef.current?.gameOver) startRef.current(currentRun.startLevel);
      else if (goAtRef.current === null) armRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [armRef, goAtRef, runRef, snapshotRef, startRef]);

  const palPicked = consoleMode && consoleReady ? consolePal : gameTypeKind === 'pal';

  if (mirrorOpen && consoleMode && captureCal && captureCalReady && video.active) {
    return (
      <ConsoleMirror
        video={video}
        calibration={captureCal}
        pal={consolePal}
        onPlayClone={() => {
          setMirrorOpen(false);
          setConsoleMode(false);
        }}
        onGameOver={(finals, mirrorStartLevel, replay) => {
          if (!log) return;
          // We don't know the seed of a console game.
          const classification = classifyConsoleRecording(replay);
          void gzipInputs(new TextEncoder().encode(encodeReplayStream(replay)))
            .then((inputsGz) =>
              logSoloGame(log.db, log.userId, {
                startLevel: mirrorStartLevel,
                score: finals.score,
                lines: finals.lines,
                level: finals.level,
                seed: null,
                source: 'console',
                // A Gym PAL Mode game lands as a PAL game.
                ...(consolePal ? { gameType: 'pal' } : {}),
                ...classification,
                ...(classification.recording === 'replay' ? { inputsGz } : {}),
              }),
            )
            .catch(() => {
              // The game still counted for them, even if it didn't save.
            });
        }}
      />
    );
  }

  if (!run || !snapshot) {
    return (
      <div className="duel-page">
        <div className="panel-hard is-rounded duel-card">
          <div data-testid="solo-setup" className="solo-setup panel-hard is-rounded">
            <SoloSetupScreen
              startLevel={startLevel}
              setStartLevel={setStartLevel}
              otherLevelOpen={otherLevelOpen}
              setOtherLevelOpen={setOtherLevelOpen}
              gameTypeKind={gameTypeKind}
              setGameTypeKind={pickGameTypeKind}
              modifiers={modifiers}
              setModifier={setModifier}
              consoleMode={consoleMode}
              setConsoleMode={setConsoleMode}
              consolePal={consolePal}
              setConsolePal={setConsolePal}
              onOpenConsole={onOpenConsole}
              consoleReady={consoleReady}
              isAnonymous={isAnonymous}
              best={palPicked ? palBest : best}
              serverLevelPbs={palPicked ? serverPalLevelPbs : serverLevelPbs}
              onPlay={() => (consoleMode && consoleReady ? setMirrorOpen(true) : start(startLevel))}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <SoloPlayingScreen
      onscreen={onscreen}
      snapshot={snapshot}
      canvasRef={canvasRef}
      hzDisplay={hzDisplay}
      best={run.region === 'pal' ? palBest : best}
      run={run}
      newBest={newBest}
      onPlayAgain={() => start(run.startLevel)}
      onBackToSetup={() => setRun(null)}
      goAt={goAt}
      onReady={arm}
      hzReadout={hzReadout}
      pb={pb}
      input={input}
      isAnonymous={isAnonymous}
    />
  );
}
