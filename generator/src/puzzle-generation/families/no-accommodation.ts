/** Puzzles where an S or Z has no good spot. */

import {
  boardMetrics,
  type Grid,
  hasNoAccommodation,
  isBuildableStartBoard,
  type Piece,
  PIECES,
} from '@trainer/core';
import type { NewPuzzle } from '@trainer/data';

import { boardHamming } from '../../pipeline/dedup.js';
import { DEFAULT_GENERATION_CONFIG, type GenerationConfig } from '../../pipeline/generate.js';
import { variedBoard } from '../../varied-board.js';
import type { GenerationFamily } from '../production-runtime.js';
import { choose, familyPolicyIdentity, isGrid, isObject } from './shared.js';

const BATCH_MIN_HAMMING = 10;
const BANK_LOOKALIKE_HAMMING = 4;
const WASTE_PIECES: readonly Piece[] = ['S', 'Z'];

export interface NoAccommodationFamilyEvidence {
  board: Grid;
}

export const NO_ACCOMMODATION_GENERATION_CONFIG: GenerationConfig = {
  ...DEFAULT_GENERATION_CONFIG,
  maxHoles: 2,
  maxBumpiness: 20,
  varietyLane: { maxHoles: 2, maxBumpiness: 20, fraction: 1 },
};

export const NO_ACCOMMODATION_FAMILY_POLICY_ID = familyPolicyIdentity(
  'noaccom',
  NO_ACCOMMODATION_GENERATION_CONFIG,
  {
    wastePieces: WASTE_PIECES,
    batchMinHamming: BATCH_MIN_HAMMING,
    bankLookalikeHamming: BANK_LOOKALIKE_HAMMING,
  },
);

export function createNoAccommodationFamily(): GenerationFamily<NoAccommodationFamilyEvidence> {
  let bankBoards: Grid[] = [];
  let claimedBoards: Grid[] = [];
  return {
    name: 'noaccom',
    identity: NO_ACCOMMODATION_FAMILY_POLICY_ID,
    config: NO_ACCOMMODATION_GENERATION_CONFIG,
    consensus: { kind: 'strict' },
    isEvidence(value): value is NoAccommodationFamilyEvidence {
      return isObject(value) && isGrid(value.board);
    },
    construct({ random }) {
      const board = variedBoard(random);
      if (!isBuildableStartBoard(board) || boardMetrics(board).holes > 2) {
        return { kind: 'rejected', reason: 'construction-invalid' };
      }
      const piece1 = choose(WASTE_PIECES, random);
      if (!hasNoAccommodation(board, piece1)) {
        return { kind: 'rejected', reason: 'has-accommodation' };
      }
      return {
        board,
        piece1,
        piece2: choose(PIECES, random),
        familyEvidence: { board },
      };
    },
    precheck(evidence) {
      if (claimedBoards.some((board) => boardHamming(board, evidence.board) <= BATCH_MIN_HAMMING)) {
        return 'batch-near-duplicate';
      }
      return bankBoards.some(
        (board) => boardHamming(board, evidence.board) <= BANK_LOOKALIKE_HAMMING,
      )
        ? 'bank-lookalike'
        : null;
    },
    acceptsStoredWinner(puzzle: NewPuzzle) {
      return (puzzle.tags ?? []).includes('no-accommodation') ? null : 'not-tagged';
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
