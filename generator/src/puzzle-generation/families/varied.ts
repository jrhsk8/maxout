/** A mix of tucks and spins. */

import {
  applyRestingPlacement,
  boardMetrics,
  cellCount,
  type Grid,
  inputReachableRestingPlacements,
  isBuildableStartBoard,
  maneuver,
  type Piece,
  PIECES,
  type RestingPlacement,
} from '@trainer/core';
import type { NewPuzzle } from '@trainer/data';

import { type RandomSource, shuffle } from '../../banks/rand.js';
import { DAS_SPEED_TIMELINE, optimalPlyIsReachableKind } from '../../pipeline/combo.js';
import { boardHamming } from '../../pipeline/dedup.js';
import { DEFAULT_GENERATION_CONFIG, type GenerationConfig } from '../../pipeline/generate.js';
import { maneuverSweepRejection } from '../../pipeline/prescreen.js';
import { variedBoard } from '../../varied-board.js';
import type { GenerationFamily } from '../production-runtime.js';
import { choose, familyPolicyIdentity, isGrid, isObject } from './shared.js';

const BATCH_MIN_HAMMING = 12;
const BANK_LOOKALIKE_HAMMING = 4;

export interface VariedFamilyEvidence {
  board: Grid;
}

export const VARIED_GENERATION_CONFIG: GenerationConfig = {
  ...DEFAULT_GENERATION_CONFIG,
  valuationTimeline: DAS_SPEED_TIMELINE,
  maxHoles: 6,
  maxBumpiness: 44,
  varietyLane: { maxHoles: 6, maxBumpiness: 44, fraction: 1 },
};

export const VARIED_FAMILY_POLICY_ID = familyPolicyIdentity('varied', VARIED_GENERATION_CONFIG, {
  batchMinHamming: BATCH_MIN_HAMMING,
  bankLookalikeHamming: BANK_LOOKALIKE_HAMMING,
});

function findDigManeuver(
  board: Grid,
  random: RandomSource,
): { piece: Piece; placement: RestingPlacement } | null {
  const holes = boardMetrics(board).holes;
  for (const piece of shuffle(PIECES, random)) {
    for (const placement of inputReachableRestingPlacements(board, piece)) {
      const kind = maneuver(board, piece, placement);
      if (kind !== 'tuck' && kind !== 'spin') continue;
      const after = applyRestingPlacement(board, piece, placement);
      if ((cellCount(board) + 4 - cellCount(after)) / 10 < 1) continue;
      if (boardMetrics(after).holes >= holes) continue;
      return { piece, placement };
    }
  }
  return null;
}

export function createVariedFamily(): GenerationFamily<VariedFamilyEvidence> {
  let bankBoards: Grid[] = [];
  let claimedBoards: Grid[] = [];
  return {
    name: 'varied',
    identity: VARIED_FAMILY_POLICY_ID,
    config: VARIED_GENERATION_CONFIG,
    consensus: { kind: 'strict' },
    isEvidence(value): value is VariedFamilyEvidence {
      return isObject(value) && isGrid(value.board);
    },
    construct({ random, engine }) {
      const board = variedBoard(random);
      if (!isBuildableStartBoard(board))
        return { kind: 'rejected', reason: 'construction-invalid' };
      const holes = boardMetrics(board).holes;
      if (holes < 1 || holes > 6) return { kind: 'rejected', reason: 'hole-count' };
      const dig = findDigManeuver(board, random);
      if (!dig) return { kind: 'rejected', reason: 'construction-null' };
      const piece2 = choose(PIECES, random);
      return {
        board,
        piece1: dig.piece,
        piece2,
        preScreen: () =>
          maneuverSweepRejection(
            engine,
            board,
            dig.piece,
            piece2,
            dig.placement,
            VARIED_GENERATION_CONFIG.valuationTimeline,
          ),
        familyEvidence: { board },
      };
    },
    precheck(evidence) {
      if (claimedBoards.some((board) => boardHamming(board, evidence.board) <= BATCH_MIN_HAMMING)) {
        return 'batch-near-duplicate';
      }
      if (
        bankBoards.some((board) => boardHamming(board, evidence.board) <= BANK_LOOKALIKE_HAMMING)
      ) {
        return 'bank-lookalike';
      }
      return null;
    },
    acceptsStoredWinner(puzzle: NewPuzzle) {
      const tags = puzzle.tags ?? [];
      if (!tags.some((tag) => tag === 'tuck' || tag === 'spin')) return 'optimal-not-maneuver';
      return optimalPlyIsReachableKind(puzzle, 'p1', ['tuck', 'spin'])
        ? null
        : 'not-input-reachable';
    },
    claim(evidence) {
      claimedBoards.push(evidence.board);
    },
    reset(bank, claimed) {
      bankBoards = bank.keys.map((key) => key.board);
      claimedBoards = claimed.map((evidence) => evidence.board);
    },
  };
}
