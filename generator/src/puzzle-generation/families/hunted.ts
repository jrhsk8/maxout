/** Puzzles from self-play where the obvious answer is a trap. */

import type { NewPuzzle } from '@trainer/data';

import { DEFAULT_GENERATION_CONFIG, type GenerationConfig } from '../../pipeline/generate.js';
import { SelfPlayBoardSource } from '../../selfplay/self-play.js';
import type { GenerationFamily } from '../production-runtime.js';
import { familyPolicyIdentity, isObject } from './shared.js';

export interface HuntedFamilyEvidence {
  source: 'selfplay';
}

export const HUNTED_GENERATION_CONFIG: GenerationConfig = {
  ...DEFAULT_GENERATION_CONFIG,
  keepLookaheadQuirks: true,
};

export const HUNTED_FAMILY_POLICY_ID = familyPolicyIdentity('hunted', HUNTED_GENERATION_CONFIG, {
  requireMarkers: true,
});

export function createHuntedFamily(): GenerationFamily<HuntedFamilyEvidence> {
  return {
    name: 'hunted',
    identity: HUNTED_FAMILY_POLICY_ID,
    config: HUNTED_GENERATION_CONFIG,
    consensus: { kind: 'strict' },
    isEvidence(value): value is HuntedFamilyEvidence {
      return isObject(value) && value.source === 'selfplay';
    },
    async construct({ random, engine }) {
      const candidate = await new SelfPlayBoardSource(engine, random).next();
      return {
        board: candidate.board,
        piece1: candidate.currentPiece,
        piece2: candidate.nextPiece,
        familyEvidence: { source: 'selfplay' },
      };
    },
    precheck: () => null,
    acceptsStoredWinner(puzzle: NewPuzzle) {
      return (puzzle.markers ?? []).length > 0 ? null : 'hunted-marker-required';
    },
    claim: () => {},
    reset: () => {},
  };
}
