/** Tucks from self-play. */

import { classifyComboLine, decodeBoard, isNaturalBoard, PIECES } from '@trainer/core';
import type { NewPuzzle } from '@trainer/data';

import { ROLL_SPEED_TIMELINE } from '../../pipeline/combo.js';
import { DEFAULT_GENERATION_CONFIG, type GenerationConfig } from '../../pipeline/generate.js';
import { buildTuckAwareBoard } from '../../selfplay/tuck-aware-board.js';
import { randomForCandidate } from '../identity.js';
import type { GenerationFamily } from '../production-runtime.js';
import { familyPolicyIdentity, isObject } from './shared.js';

const PIECE_PAIR_COUNT = PIECES.length * PIECES.length;

export interface TuckFamilyEvidence {
  boardGroup: number;
}

export const TUCK_GENERATION_CONFIG: GenerationConfig = {
  ...DEFAULT_GENERATION_CONFIG,
  valuationTimeline: ROLL_SPEED_TIMELINE,
  maxHoles: 2,
  varietyLane: { maxHoles: 3, maxBumpiness: 20, fraction: 0.5 },
};

export const TUCK_FAMILY_POLICY_ID = familyPolicyIdentity('tuck', TUCK_GENERATION_CONFIG, {
  piecePairsPerBoard: PIECE_PAIR_COUNT,
  consensus: 'strict',
});

function winnerIsReachableManeuver(puzzle: NewPuzzle): boolean {
  const entry = puzzle.combos?.entries[0];
  if (!entry) return false;
  const line = classifyComboLine(decodeBoard(puzzle.board), puzzle.piece1, puzzle.piece2, entry);
  if (!line) return false;
  const plies = [line.p1, line.p2];
  const hasManeuver = plies.some((ply) => ply.kind === 'tuck' || ply.kind === 'spin');
  return hasManeuver && plies.every((ply) => ply.kind === 'hard-drop' || Boolean(ply.reachable));
}

export function createTuckFamily(): GenerationFamily<TuckFamilyEvidence> {
  let boards = new Map<number, Promise<ReturnType<typeof decodeBoard>>>();
  return {
    name: 'tuck',
    identity: TUCK_FAMILY_POLICY_ID,
    config: TUCK_GENERATION_CONFIG,
    consensus: { kind: 'strict' },
    isEvidence(value): value is TuckFamilyEvidence {
      return isObject(value) && Number.isSafeInteger(value.boardGroup);
    },
    async construct({ index, engine, request }) {
      const boardGroup = Math.floor(index / PIECE_PAIR_COUNT);
      let pending = boards.get(boardGroup);
      if (!pending) {
        pending = buildTuckAwareBoard(
          engine,
          randomForCandidate(request.seed, `${request.family}:board`, boardGroup),
        );
        boards.set(boardGroup, pending);
        void pending.catch(() => boards.delete(boardGroup));
      }
      const board = await pending;
      if (!isNaturalBoard(board)) return { kind: 'rejected', reason: 'unnatural-board' };
      const pairIndex = index % PIECE_PAIR_COUNT;
      return {
        board,
        piece1: PIECES[Math.floor(pairIndex / PIECES.length)]!,
        piece2: PIECES[pairIndex % PIECES.length]!,
        familyEvidence: { boardGroup },
      };
    },
    precheck: () => null,
    acceptsStoredWinner: (puzzle) =>
      winnerIsReachableManeuver(puzzle) ? null : 'optimal-not-reachable-maneuver',
    claim: () => {},
    reset() {
      boards = new Map();
    },
  };
}
