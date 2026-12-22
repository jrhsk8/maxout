/** Asks the engine about the piece on screen and holds its answers for AnalysisView. */

import { useEffect, useMemo, useState } from 'react';

import { type DropKeyframe, dropPath } from './drop-path.js';
import {
  type AnalysisEngine,
  type MoveRating,
  type RateRefusal,
  RateRefusedError,
  type SpeedLens,
  type TopMove,
} from './engine.js';
import type { ExtractedPlacement } from './extract.js';
import { maneuverRating } from './maneuver-rating.js';
import { DEEP_PLAYOUTS, ratePlayedMove } from './played-rating.js';
import { dedupeFirstPlacements, type PlacementCell } from './top-moves.js';

export interface TopMoveRating {
  verdict: MoveRating | null;
  /** The engine's ranked placements for the piece, best-first, at most 5. */
  topMoves: TopMove[];
  unrated: RateRefusal | null;
  /** The engine couldn't rate the move itself, so we compared the boards instead. */
  maneuverValued: boolean;
}

export function useTopMoveRating(
  engine: AnalysisEngine | null,
  placement: ExtractedPlacement | undefined,
  lens: SpeedLens,
): TopMoveRating {
  const [verdict, setVerdict] = useState<MoveRating | null>(null);
  const [topMoves, setTopMoves] = useState<TopMove[]>([]);
  const [unrated, setUnrated] = useState<RateRefusal | null>(null);
  const [maneuverValued, setManeuverValued] = useState(false);

  useEffect(() => {
    setVerdict(null);
    setTopMoves([]);
    setUnrated(null);
    setManeuverValued(false);
    if (!engine || !placement) return;
    const query = {
      board: placement.boardBefore,
      currentPiece: placement.piece,
      nextPiece: placement.nextPiece,
      level: placement.level,
      lines: placement.lines,
      timeline: lens.timeline,
      playoutCount: DEEP_PLAYOUTS,
    };
    let ranked: TopMove[] = [];
    try {
      ranked = dedupeFirstPlacements(engine.topMoves(query));
    } catch {
      // An old copy of the engine can refuse something the new one wouldn't.
      ranked = [];
    }
    setTopMoves(ranked);
    try {
      setVerdict(ratePlayedMove(engine, query, ranked, placement.boardAfter));
    } catch (e) {
      const refusal = e instanceof RateRefusedError ? e.refusal : 'engine-error';
      if (refusal === 'played-move-unreachable') {
        const valued = maneuverRating(engine, query, ranked, placement.boardAfter);
        if (valued) {
          setVerdict(valued);
          setManeuverValued(true);
          return;
        }
      }
      setVerdict(null);
      setUnrated(refusal);
    }
  }, [engine, placement, lens]);

  return { verdict, topMoves, unrated, maneuverValued };
}

/** A quick grade for every piece, a few at a time so the page doesn't freeze. */
export function useLossStrip(
  engine: AnalysisEngine | null,
  placements: ExtractedPlacement[],
  lens: SpeedLens,
): (number | null)[] {
  const [lossStrip, setLossStrip] = useState<(number | null)[]>([]);

  useEffect(() => {
    if (!engine) return;
    let cancelled = false;
    const out: (number | null)[] = new Array(placements.length).fill(null);
    let i = 0;
    const step = () => {
      if (cancelled) return;
      const until = Math.min(placements.length, i + 25);
      for (; i < until; i++) {
        const p = placements[i];
        try {
          const r = engine.rateMove(
            {
              board: p.boardBefore,
              currentPiece: p.piece,
              nextPiece: p.nextPiece,
              level: p.level,
              lines: p.lines,
              timeline: lens.timeline,
              playoutCount: 0,
            },
            p.boardAfter,
          );
          out[i] = r.bestValue - r.playerValue;
        } catch {
          // Unrateable (e.g. the topout piece): leave it null.
        }
      }
      setLossStrip(out.slice());
      if (i < placements.length) setTimeout(step, 0);
    };
    step();
    return () => {
      cancelled = true;
    };
  }, [engine, placements, lens]);

  return lossStrip;
}

/** What `useDropAnimation` reports for the selected placement's route. */
export interface DropAnimationState {
  /** Null when there's no way in without going through something. */
  animPath: DropKeyframe[] | null;
  /** Index into `animPath` the sprite currently holds at; null once settled. */
  animStep: number | null;
}

export function useDropAnimation(
  animCells: PlacementCell[] | null,
  placement: ExtractedPlacement | undefined,
  reduceMotion: boolean | null,
): DropAnimationState {
  const animPath = useMemo(() => {
    if (!animCells || !placement) return null;
    return dropPath(placement.boardBefore, placement.piece, animCells, placement.level);
  }, [animCells, placement]);
  const [animStep, setAnimStep] = useState<number | null>(null);
  useEffect(() => {
    if (!animPath || reduceMotion) {
      setAnimStep(null);
      return;
    }
    setAnimStep(0);
    let i = 0;
    let id = 0;
    const advance = () => {
      i++;
      if (i >= animPath.length) {
        setAnimStep(null);
        return;
      }
      setAnimStep(i);
      id = window.setTimeout(advance, animPath[i].ms);
    };
    id = window.setTimeout(advance, animPath[0].ms);
    return () => window.clearTimeout(id);
  }, [animPath, reduceMotion]);

  return { animPath, animStep };
}
