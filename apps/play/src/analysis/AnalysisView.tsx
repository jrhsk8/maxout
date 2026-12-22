/**
 * Analysis: go through a finished game piece by piece and see what the engine would have done. It
 * all runs in the player's browser.
 */

import { useEffect, useMemo, useRef, useState } from 'react';

import type { PuzzleTag } from '@trainer/core';
import { type NesGameOptions, type NesRegion, PAL_FRAME_MS } from '@trainer/game';

import type { ColorGroup } from '../board/index.js';
import type { ReplayStream } from '../capture/index.js';
import {
  CoachingPanel,
  type CoachReport,
  type Lens,
  LENSES,
  type Recommendation,
  recommendationExample,
  topRecommendation,
} from '../coaching/index.js';
import { analysisCopy } from '../copy/analysis.js';
import { coachingCopy, DRILL_ROUTE, topRecommendationLine } from '../copy/coaching.js';
import { FavoriteHeart } from '../favorites/index.js';
import { BroadcastGameScreen } from '../game/BroadcastGameScreen.js';
import { drawGame, FRAME_MS } from '../game/draw.js';
import { startFrameDriver } from '../game/frame-driver.js';
import { tileImage } from '../game/tiles.js';
import { useReducedMotion } from '../motion/motion.js';
import { usePrefs } from '../prefs/PrefsContext.js';
import { useDropAnimation, useLossStrip, useTopMoveRating } from './analysis-hooks.js';
import {
  type BoardSelection,
  PlaybackTransportSection,
  TopMovesListSection,
  VerdictHeadlineSection,
} from './AnalysisSections.js';
import { strokeCellOutline } from './board-outline.js';
import {
  type AnalysisEngine,
  isDoomedRating,
  loadAnalysisEngine,
  SPEED_LENSES,
  type SpeedLens,
} from './engine.js';
import { type ExtractedPlacement, extractPlacements } from './extract.js';
import { observedPiecesForSeed } from './practice-seed.js';
import { cloneReplaySource, consoleReplaySource, type ReplaySource } from './replay-source.js';
import type { SeedWorkerRequest, SeedWorkerResponse } from './seed-worker.js';
import { severityFor, severityMeterFill } from './severity.js';
import {
  afterFrame,
  type AnalysisChrome,
  animationSprite,
  bestFrame,
  frameSnapshot,
  replayFrame,
  spawnFrame,
} from './snapshot.js';
import {
  boardCharString,
  matchPlayedMove,
  placementCells,
  playedMoveCells,
  reconstructPlacementBoard,
  spawnCells,
} from './top-moves.js';

/** A piece that only just appeared when you pause isn't the one you're looking at. */
const SPAWN_GLIMPSE_MS = 200;

export interface AnalysisViewProps {
  /** Player-visible description of the game ("Solo · L18 · 743,220"). */
  label: string;
  options?: NesGameOptions;
  inputs?: Uint8Array;
  /**
   * Console games come with their moves already worked out, because there are no inputs to play
   * back.
   */
  placements?: ExtractedPlacement[];
  startLevel?: number;
  /** The boards we read off the console. */
  replay?: ReplayStream;
  /** For PAL games with no `options`. */
  pal?: boolean;
  onPracticeSeed?: (seed: string, startLevel: number, region?: NesRegion) => void;
  /** "Train this" opens Drill with these picked. */
  onFocusTags?: (tags: PuzzleTag[]) => void;
  /** Pro gets the whole coaching report. */
  isPro?: boolean;
  /** Whether they've ever gotten to 29. The report only talks about 29 if so. */
  historyReaches29?: boolean;
  onSeePro?: () => void;
  initialPiece?: number;
  /** Saves the top fix so Home can show it. */
  onCoachRead?: (rec: Recommendation, piece: number | null) => void;
  onClose: () => void;
  engine?: AnalysisEngine;
  favorite?: { favorited: boolean; onToggle: () => void; capNote: string | null };
}

export function AnalysisView({
  label,
  options,
  inputs,
  placements: preExtracted,
  startLevel,
  replay,
  pal = false,
  onPracticeSeed,
  onFocusTags,
  isPro = false,
  historyReaches29 = false,
  onSeePro,
  initialPiece,
  onCoachRead,
  onClose,
  engine: injectedEngine,
  favorite,
}: AnalysisViewProps) {
  const placements = useMemo(
    () => preExtracted ?? (options && inputs ? extractPlacements(options, inputs) : []),
    [preExtracted, options, inputs],
  );
  const chrome = useMemo<AnalysisChrome | null>(() => {
    if (options) return { startLevel: options.startLevel ?? 18, capLevel: options.capLevel };
    return startLevel != null ? { startLevel } : null;
  }, [options, startLevel]);
  // Console games play the saved boards. Games from the site play the inputs again.
  const source = useMemo<ReplaySource | null>(() => {
    if (placements.length === 0) return null;
    if (replay) return consoleReplaySource(replay, placements);
    if (options && inputs) return cloneReplaySource(options, inputs, placements);
    return null;
  }, [replay, options, inputs, placements]);
  const [engine, setEngine] = useState<AnalysisEngine | null>(injectedEngine ?? null);
  const [engineError, setEngineError] = useState<string | null>(null);
  // The engine only knows NTSC.
  const palGame = options?.region === 'pal' || pal;
  const gameFrameMs = palGame ? PAL_FRAME_MS : FRAME_MS;
  // Picking another one here doesn't change their setting.
  const { analysisLens, tetrisFlash } = usePrefs();
  const [lens, setLens] = useState<SpeedLens>(
    () => SPEED_LENSES.find((l) => l.timeline === analysisLens) ?? SPEED_LENSES[0],
  );
  const coachingLens = useMemo(
    () => LENSES.find((l) => l.timeline === lens.timeline) ?? LENSES[0],
    [lens],
  );
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      placements.findIndex((p) => p.index === initialPiece),
    ),
  );
  const [playing, setPlaying] = useState(false);
  const [playFrame, setPlayFrame] = useState(0);
  // Console games don't have a seed, so work it out from the pieces.
  const [inferredSeed, setInferredSeed] = useState<string | null>(null);
  const [selection, setSelection] = useState<BoardSelection>(null);
  const [selectionAnimates, setSelectionAnimates] = useState(true);
  const pick = (sel: BoardSelection) => {
    setSelection(sel);
    setSelectionAnimates(true);
  };
  // Built once the engine loads. Speeds that grade the same way share a report.
  const [coachReport, setCoachReport] = useState<CoachReport | null>(null);
  const [coachReportLensName, setCoachReportLensName] = useState<Lens['name'] | null>(null);
  const boardCanvas = useRef<HTMLCanvasElement | null>(null);
  const frameReadout = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (injectedEngine || palGame) return;
    let cancelled = false;
    loadAnalysisEngine().then(
      (loaded) => {
        if (!cancelled) setEngine(loaded);
      },
      (e) => {
        if (!cancelled) setEngineError(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [injectedEngine, palGame]);

  const placement: ExtractedPlacement | undefined = placements[index];

  // Stepping pauses it and moves to where that piece starts, so Play carries on from there.
  const goToPiece = (i: number) => {
    const clamped = Math.max(0, Math.min(placements.length - 1, i));
    setPlaying(false);
    setIndex(clamped);
    setSelection(null);
    if (source) setPlayFrame(source.frameForPiece(clamped));
  };

  const scrubToFrame = (f: number) => {
    if (!source) return;
    const frame = Math.max(0, Math.min(source.totalFrames, Math.round(f)));
    setPlaying(false);
    setSelection(null);
    setPlayFrame(frame);
    setIndex(source.pieceAtFrame(frame));
  };

  // Past the last piece we could read, all we have is the picture.
  const scrubbedPastPieces =
    source !== null && playFrame > source.frameForPiece(placements.length - 1);

  const togglePlay = () => {
    if (!source) return;
    if (playing) {
      setPlaying(false);
      if (scrubbedPastPieces) return;
      // Stop just before the next piece, so the board, the next box and Play all agree.
      const spawnAt = source.frameForPiece(index);
      const watchedMs = source.timeAtFrame(playFrame) - source.timeAtFrame(spawnAt);
      const land = watchedMs < SPAWN_GLIMPSE_MS && index > 0 ? index - 1 : index;
      const placedFrame =
        land + 1 < placements.length
          ? Math.max(source.frameForPiece(land), source.frameForPiece(land + 1) - 1)
          : source.totalFrames;
      setIndex(land);
      setPlayFrame(placedFrame);
      setSelection('yours');
      setSelectionAnimates(false);
      return;
    }
    if (playFrame >= source.totalFrames) {
      setPlayFrame(0);
      setIndex(0);
    }
    setSelection(null);
    setPlaying(true);
  };

  useEffect(() => {
    if (!playing || !source) return;
    const totalMs = source.timeAtFrame(source.totalFrames);
    let gameMs = source.timeAtFrame(playFrame);
    const driver = startFrameDriver({
      background: 'pause',
      frameMs: gameFrameMs,
      step: () => {
        gameMs = Math.min(totalMs, gameMs + gameFrameMs);
      },
      present: () => {
        const smooth = source.frameAtTime(gameMs);
        // Written straight to the page, or the whole board would redraw every frame.
        if (frameReadout.current) {
          frameReadout.current.textContent = smooth.toFixed(1);
        }
        const frame = Math.floor(smooth);
        setPlayFrame(frame);
        setIndex(source.pieceAtFrame(frame));
        if (gameMs >= totalMs) setPlaying(false);
      },
    });
    return () => driver.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, source]);

  // This tries all 16 million seeds, so it can't run on the page itself.
  useEffect(() => {
    setInferredSeed(null);
    if (options || startLevel == null) return;
    const observed = observedPiecesForSeed(placements);
    if (!observed) return;
    const worker = new Worker(new URL('./seed-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<SeedWorkerResponse>) => {
      setInferredSeed(e.data.seed);
      worker.terminate();
    };
    worker.postMessage({ observed } satisfies SeedWorkerRequest);
    return () => worker.terminate();
  }, [options, startLevel, placements]);

  // Only clear the selection when they go to another piece, not when the engine loads or the speed
  // changes.
  const { verdict, topMoves, unrated, maneuverValued } = useTopMoveRating(engine, placement, lens);

  const matchedIndex = useMemo(() => {
    if (!placement || topMoves.length === 0) return -1;
    return matchPlayedMove(topMoves, placement.boardBefore, placement.boardAfter, placement.piece);
  }, [topMoves, placement]);

  // If that frame is missing, show the board after the move.
  const rawFrame = useMemo(
    () => (placement && replay ? replayFrame(placement, replay) : null),
    [placement, replay],
  );

  const playedCells = useMemo(
    () =>
      placement
        ? playedMoveCells(placement.boardBefore, placement.boardAfter, placement.piece)
        : null,
    [placement],
  );

  const animCells = useMemo(() => {
    if (!placement || !selectionAnimates) return null;
    if (typeof selection === 'number') {
      const entry = topMoves[selection];
      return entry ? placementCells(placement.piece, entry.firstPlacement) : null;
    }
    if (selection === 'yours') return playedCells;
    return null;
  }, [selection, selectionAnimates, topMoves, placement, playedCells]);

  const reduceMotion = useReducedMotion();
  const { animPath, animStep } = useDropAnimation(animCells, placement, reduceMotion);

  const snapshot = useMemo(() => {
    if (!placement) return null;
    const next = placements[index + 1];
    if (animPath && animStep !== null) {
      return frameSnapshot(
        spawnFrame(placement),
        animationSprite(placement.piece, animPath[animStep].cells),
      );
    }
    // The board after this one piece. The next one stays in the next box.
    const rowBoard =
      typeof selection === 'number' && topMoves[selection]
        ? reconstructPlacementBoard(
            placement.boardBefore,
            placement.piece,
            topMoves[selection].firstPlacement,
          )
        : null;
    const frame =
      selection === 'replay'
        ? (rawFrame ?? afterFrame(placement, next, chrome))
        : selection === 'yours'
          ? afterFrame(placement, next, chrome)
          : typeof selection === 'number'
            ? (bestFrame(placement, rowBoard && boardCharString(rowBoard), chrome) ??
              afterFrame(placement, next, chrome))
            : spawnFrame(placement);
    // Show the piece at the top, so it's clear which one this is about.
    const atSpawn = selection === null ? spawnCells(placement.piece) : null;
    return frameSnapshot(frame, atSpawn ? animationSprite(placement.piece, atSpawn) : null);
  }, [placement, placements, index, selection, topMoves, chrome, rawFrame, animPath, animStep]);

  const playSnapshot = useMemo(
    () => (source && (playing || scrubbedPastPieces) ? source.snapshotAtFrame(playFrame) : null),
    [playing, scrubbedPastPieces, source, playFrame],
  );
  const shownSnapshot = playSnapshot ?? snapshot;

  // The graded piece's teal outline, stroked over the drawn board.
  const outlineCells = useMemo(() => {
    if (!placement || playSnapshot) return null;
    if (animPath && animStep !== null) return null;
    if (selection === null) return spawnCells(placement.piece);
    if (selection === 'yours') {
      let before = 0;
      let after = 0;
      for (let i = 0; i < 200; i++) {
        if (placement.boardBefore[i]) before++;
        if (placement.boardAfter[i]) after++;
      }
      return after === before + 4 ? playedCells : null;
    }
    return null;
  }, [placement, playSnapshot, selection, animPath, animStep, playedCells]);

  useEffect(() => {
    const node = frameReadout.current;
    if (!node || !source || playing) return;
    node.textContent = playFrame.toFixed(1);
  }, [playFrame, playing, source]);

  // The tiles load a moment after the page. Draw again then, because a still board won't do it by
  // itself.
  useEffect(() => {
    if (!shownSnapshot) return;
    const canvas = boardCanvas.current;
    drawGame(canvas, shownSnapshot, tetrisFlash);
    if (outlineCells) strokeCellOutline(canvas, outlineCells);
    const pending: HTMLImageElement[] = [];
    const groups = new Set<number>();
    for (const cell of shownSnapshot.displayBoard) if (cell) groups.add(cell);
    for (const group of groups) {
      const img = tileImage(group as ColorGroup, shownSnapshot.level);
      if (!img.complete) pending.push(img);
    }
    if (pending.length === 0) return;
    let cancelled = false;
    // Tests can't load images.
    void Promise.allSettled(pending.map((img) => img.decode?.() ?? Promise.resolve())).then(() => {
      if (cancelled) return;
      drawGame(canvas, shownSnapshot, tetrisFlash);
      if (outlineCells) strokeCellOutline(canvas, outlineCells);
    });
    return () => {
      cancelled = true;
    };
  }, [shownSnapshot, tetrisFlash, outlineCells]);

  // A quick grade for every piece, a few at a time so the page doesn't freeze.
  const quickStrip = useLossStrip(engine, placements, lens);
  // Don't show a report made for another speed.
  const leadReport = coachReportLensName === coachingLens.name ? coachReport : null;
  // Use the report's grades once it's done, so the strip and the panel agree.
  const lossStrip =
    leadReport?.graded.length === placements.length
      ? leadReport.graded.map((g) => g.loss)
      : quickStrip;

  if (placements.length === 0) {
    return (
      <div>
        <p>{analysisCopy.noPlacementsMessage}</p>
        <button type="button" onClick={onClose}>
          {analysisCopy.backPlainButton}
        </button>
      </div>
    );
  }

  // Only games with a gap save space for the note.
  const hasGaps = placements.some((p) => p.gapBefore);

  const loss = verdict ? verdict.bestValue - verdict.playerValue : null;
  // They top out whatever comes next, so say that instead of showing a huge number.
  const doomed = verdict !== null && isDoomedRating(verdict);

  const knownSeed = typeof options?.seed === 'string' ? options.seed : null;
  const practiceSeed = knownSeed ?? inferredSeed;
  const practiceLevel = options?.startLevel ?? startLevel ?? null;

  const recommendation = leadReport ? topRecommendation(leadReport) : null;
  // Only when there's a habit to train.
  const leadNamesHabit =
    recommendation !== null &&
    (recommendation.kind === 'habit' || recommendation.kind === 'biggest-miss');
  const leadTrainTags =
    recommendation !== null &&
    (recommendation.kind === 'habit' || recommendation.kind === 'biggest-miss')
      ? DRILL_ROUTE[recommendation.category]
      : null;
  // The banner's own example of what it names, one click away.
  const leadExample =
    leadReport && recommendation ? recommendationExample(leadReport, recommendation) : null;
  const leadExampleAt =
    leadExample === null ? -1 : placements.findIndex((p) => p.index === leadExample);

  return (
    <div
      data-testid="analysis-view"
      data-selection={selection === null ? 'spawn' : String(selection)}
    >
      <div className="screen-heading">
        <div className="screen-kicker">{analysisCopy.kicker}</div>
        <div className="analysis-titlebar">
          <h2 className="screen-title">{label}</h2>
          {favorite ? (
            <FavoriteHeart favorited={favorite.favorited} onToggle={favorite.onToggle} />
          ) : null}
          <button type="button" className="cta-ghost cta-ghost-sm" onClick={onClose}>
            {analysisCopy.backButton}
          </button>
        </div>
      </div>
      {favorite?.capNote ? <p role="alert">{favorite.capNote}</p> : null}
      {palGame ? (
        <div className="analysis-lead" data-testid="analysis-pal-note">
          <p className="analysis-lead-line muted">{analysisCopy.palNoReportNote}</p>
        </div>
      ) : !engineError ? (
        <div className="analysis-lead" data-testid="analysis-lead">
          {recommendation ? (
            <>
              {leadNamesHabit ? (
                <p className="analysis-lead-eyebrow">{coachingCopy.topRecEyebrow}</p>
              ) : null}
              <p className="analysis-lead-line" data-testid="analysis-lead-line">
                {topRecommendationLine(recommendation)}
              </p>
              <div className="row">
                {leadExampleAt >= 0 ? (
                  <button
                    type="button"
                    className="cta-ghost cta-ghost-sm analysis-lead-train"
                    data-testid="analysis-lead-example"
                    onClick={() => goToPiece(leadExampleAt)}
                  >
                    {recommendation.kind === 'habit'
                      ? coachingCopy.showExampleButton
                      : coachingCopy.showMissButton}
                  </button>
                ) : null}
                {leadTrainTags && onFocusTags ? (
                  <button
                    type="button"
                    className="cta-ghost cta-ghost-sm analysis-lead-train"
                    data-testid="analysis-lead-train"
                    onClick={() => onFocusTags(leadTrainTags)}
                  >
                    {coachingCopy.trainThisButton}
                  </button>
                ) : null}
              </div>
            </>
          ) : (
            <p className="analysis-lead-line muted" data-testid="analysis-lead-building">
              {coachingCopy.topRecBuilding}
            </p>
          )}
        </div>
      ) : null}
      {practiceSeed ? (
        <div className="analysis-seed-row" data-testid="analysis-seed">
          <span className="chip-tag">
            {analysisCopy.seedChipPrefix}
            {practiceSeed}
          </span>
          {onPracticeSeed && practiceLevel != null ? (
            <button
              type="button"
              className="cta-ghost cta-ghost-sm"
              onClick={() =>
                palGame
                  ? onPracticeSeed(practiceSeed, practiceLevel, 'pal')
                  : onPracticeSeed(practiceSeed, practiceLevel)
              }
            >
              {analysisCopy.practiceSeedButton}
            </button>
          ) : null}
        </div>
      ) : null}
      <svg
        className="loss-strip"
        data-testid="loss-strip"
        viewBox={`0 0 ${placements.length} 1`}
        preserveAspectRatio="none"
        role="img"
        aria-label={analysisCopy.lossByPieceAria}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          goToPiece(Math.floor(((e.clientX - r.left) / r.width) * placements.length));
        }}
      >
        {placements.map((_, i) => {
          const l = lossStrip[i];
          if (l == null) return null;
          const sev = severityFor(l);
          // Good pieces get a small green mark, so a clean game looks clean and not empty.
          if (sev.key === 'clean') {
            return (
              <rect key={i} className="loss-tick-good" x={i} y={0.85} width={1} height={0.15} />
            );
          }
          const fill = severityMeterFill(l);
          return (
            <rect
              key={i}
              className="loss-tick-bad"
              x={i}
              y={1 - fill}
              width={1}
              height={fill}
              fill={sev.tone}
            />
          );
        })}
        <rect className="loss-strip-cursor" x={index} y={0} width={1} height={1} />
      </svg>
      <BroadcastGameScreen
        snapshot={shownSnapshot}
        canvasRef={boardCanvas}
        railTop={
          <div className="bcast-stat">
            <div className="bcast-label">{analysisCopy.pieceRailLabel}</div>
            <span className="bcast-value">{`${index + 1}/${placements.length}`}</span>
          </div>
        }
        aside={
          <div className="game-sidenotes analysis-verdict" data-testid="analysis-verdict">
            <div className="verdict-headline-slot" data-testid="analysis-headline">
              <VerdictHeadlineSection
                palGame={palGame}
                engineError={engineError}
                engineLoaded={engine !== null}
                verdict={verdict}
                unrated={unrated}
                bestBreakdown={topMoves[0]?.breakdown}
                loss={loss}
                doomed={doomed}
                maneuverValued={maneuverValued}
              />
            </div>
            {/* The space is always there, so nothing moves when you step onto a gap. */}
            {hasGaps ? (
              <div className="verdict-gap-slot" data-testid="analysis-gap-slot">
                {placement.gapBefore ? (
                  <p className="note-warn verdict-gap-note" data-testid="analysis-gap" role="note">
                    {analysisCopy.gapBeforePrefix}
                    {placement.gapBefore}
                  </p>
                ) : null}
              </div>
            ) : null}
            {engine && !engineError ? (
              <TopMovesListSection
                placement={placement}
                topMoves={topMoves}
                selection={selection}
                matchedIndex={matchedIndex}
                playedCells={playedCells}
                verdict={verdict}
                doomed={doomed}
                maneuverValued={maneuverValued}
                loss={loss}
                onPick={pick}
              />
            ) : null}
            {replay ? (
              <button
                type="button"
                className="cta-ghost cta-ghost-sm verdict-raw-capture"
                aria-pressed={selection === 'replay'}
                disabled={!rawFrame}
                title={rawFrame ? undefined : analysisCopy.rawCaptureNoFrameTitle}
                onClick={() => pick('replay')}
              >
                {analysisCopy.rawCaptureButton}
              </button>
            ) : null}
            {selection === 'replay' ? <p className="muted">{analysisCopy.rawCaptureNote}</p> : null}
            <div className="verdict-grading">
              <label className="row">
                {analysisCopy.gradeAtLabel}{' '}
                <select
                  value={lens.timeline}
                  onChange={(e) =>
                    setLens(
                      SPEED_LENSES.find((l) => l.timeline === e.target.value) ?? SPEED_LENSES[0],
                    )
                  }
                >
                  {SPEED_LENSES.map((l) => (
                    <option key={l.timeline} value={l.timeline}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        }
        railPanel={
          palGame ? undefined : (
            <CoachingPanel
              label={label}
              options={options}
              inputs={inputs}
              placements={preExtracted}
              replay={replay}
              lens={coachingLens}
              engine={engine}
              cachedReport={coachReportLensName === coachingLens.name ? coachReport : null}
              onReportBuilt={(built) => {
                setCoachReport(built);
                setCoachReportLensName(coachingLens.name);
                const rec = topRecommendation(built);
                onCoachRead?.(rec, recommendationExample(built, rec));
              }}
              onFocusTags={onFocusTags}
              isPro={isPro}
              historyReaches29={historyReaches29}
              onSeePro={onSeePro}
            />
          )
        }
      />
      <PlaybackTransportSection
        index={index}
        totalPieces={placements.length}
        placement={placement}
        source={source}
        playing={playing}
        playFrame={playFrame}
        onGoToPiece={goToPiece}
        onScrubToFrame={scrubToFrame}
        onTogglePlay={togglePlay}
        frameReadoutRef={frameReadout}
      />
    </div>
  );
}
