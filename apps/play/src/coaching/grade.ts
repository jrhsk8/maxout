/**
 * Grades every move in a game, and plays the engine out from bad spots to see if it could have
 * survived.
 */

import type { Grid, Piece } from '@trainer/core';
import { holes, wellColumns } from '@trainer/core';

import {
  type CoachPlacement,
  ESCAPE_CAP,
  type EscapeIncident,
  type GradedPlacement,
  type Lens,
  LOSS_CAP,
} from './model.js';
import { fitLanding, tetrisReady } from './taxonomy.js';

export interface CoachQuery {
  board: Grid;
  piece: Piece;
  nextPiece: Piece | null;
  level: number;
  lines: number;
  timeline: string;
}

/** Lets tests use a fake engine. */
export interface CoachEngineOps {
  /** The engine's best resulting board, or null when no legal move exists. */
  bestBoard(q: CoachQuery): Promise<Grid | null>;
  /** Throws for most tucks, because the engine can't match them. */
  rateMove(q: CoachQuery, boardAfter: Grid): Promise<{ playerValue: number; bestValue: number }>;
  /** A board is worth whatever its best next move is worth. */
  valueBoard(
    board: Grid,
    piece: Piece,
    level: number,
    lines: number,
    timeline: string,
  ): Promise<number | null>;
}

export function srLevel(level: number): number {
  return level >= 29 ? 29 : level >= 19 ? 19 : 18;
}

/** Note attached to a placement rated without its real next piece. */
export const NO_LOOKAHEAD_NOTE =
  'the engine has issues with tucks, so this one is graded without lookahead';

/** For tucks the engine can't rate. */
export const MANEUVER_VALUED_NOTE =
  'the engine has issues with tucks, so this grade compares the resulting boards';

async function maneuverLoss(
  ops: CoachEngineOps,
  boardAfterBest: Grid,
  boardAfterPlayer: Grid,
  nextPiece: Piece,
  level: number,
  lines: number,
  timeline: string,
): Promise<number | null> {
  const bestValue = await ops.valueBoard(boardAfterBest, nextPiece, level, lines, timeline);
  const playerValue = await ops.valueBoard(boardAfterPlayer, nextPiece, level, lines, timeline);
  return bestValue !== null && playerValue !== null ? bestValue - playerValue : null;
}

export async function gradeGame(
  ops: CoachEngineOps,
  placements: CoachPlacement[],
  lens: Lens,
): Promise<GradedPlacement[]> {
  const graded: GradedPlacement[] = [];
  for (const p of placements) {
    const before = p.boardBefore;
    const afterPlayer = p.boardAfter;
    const fitted = fitLanding(before, p.piece, afterPlayer);
    const g: GradedPlacement = {
      placement: p,
      boardBefore: before,
      boardAfterPlayer: afterPlayer,
      playerLanding: fitted?.landing ?? null,
      playerCleared: fitted?.cleared ?? 0,
      bestLanding: null,
      boardAfterBest: null,
      bestCleared: 0,
      loss: null,
      lossCapped: false,
      gradeNote: null,
      tier: null,
      categories: [],
      wellKill: null,
      attribution: null,
      attributionWhy: null,
      scrambled: false,
    };
    const query: CoachQuery = {
      board: before,
      piece: p.piece,
      nextPiece: p.nextPiece,
      level: p.level,
      lines: p.lines,
      timeline: lens.timeline,
    };

    try {
      const bestBoard = await ops.bestBoard(query);
      if (bestBoard) {
        const bestFit = fitLanding(before, p.piece, bestBoard);
        g.bestLanding = bestFit?.landing ?? null;
        g.bestCleared = bestFit?.cleared ?? 0;
        g.boardAfterBest = bestBoard;
      }
    } catch {
      // We don't know the best move, but it still cost points.
    }

    try {
      const rated = await ops.rateMove(query, afterPlayer);
      g.loss = rated.bestValue - rated.playerValue;
      if (g.loss > LOSS_CAP) {
        g.loss = LOSS_CAP;
        g.lossCapped = true;
      }
    } catch (err) {
      try {
        const rated = await ops.rateMove({ ...query, nextPiece: null }, afterPlayer);
        g.loss = rated.bestValue - rated.playerValue;
        if (g.loss > LOSS_CAP) {
          g.loss = LOSS_CAP;
          g.lossCapped = true;
        }
        g.gradeNote = NO_LOOKAHEAD_NOTE;
      } catch {
        const valued =
          p.nextPiece && g.boardAfterBest
            ? await maneuverLoss(
                ops,
                g.boardAfterBest,
                afterPlayer,
                p.nextPiece,
                p.level,
                p.lines,
                lens.timeline,
              )
            : null;
        if (valued !== null) {
          g.loss = valued;
          if (g.loss > LOSS_CAP) {
            g.loss = LOSS_CAP;
            g.lossCapped = true;
          }
          g.gradeNote = MANEUVER_VALUED_NOTE;
        } else {
          g.gradeNote = `ungraded: ${err instanceof Error ? err.message : String(err)}`;
        }
      }
    }
    graded.push(g);
  }
  return graded;
}

/** How long you took to get out of trouble, and how long the engine took with the same pieces. */
export async function escapeBenchmark(
  ops: CoachEngineOps,
  graded: GradedPlacement[],
  lens: Lens,
): Promise<EscapeIncident[]> {
  const incidents: EscapeIncident[] = [];
  let inIncident = false;
  for (let i = 0; i < graded.length; i++) {
    const g = graded[i];
    const before = g.boardBefore;
    const troubled =
      !tetrisReady(before) && (holes(before) > 0 || wellColumns(before).length === 0);
    const burned = g.playerCleared >= 1 && g.playerCleared <= 3;
    if (inIncident) {
      if (tetrisReady(before) && wellColumns(before).length > 0) inIncident = false;
      continue;
    }
    if (!(burned || (troubled && holes(before) > 0))) continue;
    inIncident = true;

    let playerPieces: number | null = null;
    for (let k = i + 1; k < graded.length; k++) {
      const b = graded[k].boardBefore;
      if (tetrisReady(b) && wellColumns(b).length > 0) {
        playerPieces = k - i;
        break;
      }
    }

    // The engine plays the same pieces from here.
    let enginePieces: number | null = null;
    let engineToppedOut = false;
    let board = before;
    for (let k = i; k < Math.min(i + ESCAPE_CAP, graded.length); k++) {
      const query: CoachQuery = {
        board,
        piece: graded[k].placement.piece,
        nextPiece: graded[k].placement.nextPiece,
        level: graded[k].placement.level,
        lines: graded[k].placement.lines,
        timeline: lens.timeline,
      };
      let nextBoard: Grid | null;
      try {
        nextBoard = await ops.bestBoard(query);
      } catch {
        break;
      }
      if (!nextBoard) {
        engineToppedOut = true;
        break;
      }
      board = nextBoard;
      if (tetrisReady(board) && wellColumns(board).length > 0) {
        enginePieces = k - i + 1;
        break;
      }
    }
    incidents.push({
      pieceIndex: g.placement.index,
      kind: burned ? `burned ${g.playerCleared}` : 'covered holes',
      playerPieces,
      enginePieces,
      engineToppedOut,
    });
  }
  return incidents;
}
