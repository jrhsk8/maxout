/** The list of puzzle families. */

import {
  type GenerationFamily,
  type ProductionEvidence,
  productionEvidenceGuard,
} from '../production-runtime.js';
import { createBuriedFamily } from './buried.js';
import { createForcedSpinFamily } from './forced-spin.js';
import { createHuntedFamily } from './hunted.js';
import { createNoAccommodationFamily } from './no-accommodation.js';
import { isObject } from './shared.js';
import { createSpintuckFamily } from './spintuck.js';
import { createSZDigFamily } from './sz-dig.js';
import { createTSpinFamily } from './tspin.js';
import { createTuckFamily } from './tuck.js';
import { createVariedFamily } from './varied.js';
import { createVitsFamily } from './vits.js';

export const GENERATION_FAMILY_NAMES = [
  'spintuck',
  'vits',
  'tuck',
  'varied',
  'tspin',
  'szdig',
  'forcedspin',
  'noaccom',
  'buried',
  'hunted',
] as const;

export type GenerationFamilyName = (typeof GENERATION_FAMILY_NAMES)[number];

export function isGenerationFamilyName(value: string | undefined): value is GenerationFamilyName {
  return GENERATION_FAMILY_NAMES.some((name) => name === value);
}

function eraseEvidence<FamilyEvidence>(
  family: GenerationFamily<FamilyEvidence>,
): GenerationFamily<unknown> {
  const evidence = (value: unknown): FamilyEvidence => {
    if (!family.isEvidence(value)) throw new Error(`Invalid ${family.name} family evidence`);
    return value;
  };
  return {
    name: family.name,
    identity: family.identity,
    config: family.config,
    consensus: family.consensus,
    naturalBoardMaxFloating: family.naturalBoardMaxFloating,
    construct: family.construct,
    isEvidence(value): value is unknown {
      return family.isEvidence(value);
    },
    precheck: (value) => family.precheck(evidence(value)),
    ...(family.toStoredPuzzle
      ? { toStoredPuzzle: (puzzle, value) => family.toStoredPuzzle!(puzzle, evidence(value)) }
      : {}),
    acceptsStoredWinner: (puzzle, value) => family.acceptsStoredWinner(puzzle, evidence(value)),
    claim: (value) => family.claim(evidence(value)),
    reset(bank, claimed) {
      family.reset(bank, claimed.map(evidence));
    },
  };
}

export function createGenerationFamily(name: GenerationFamilyName): GenerationFamily<unknown> {
  switch (name) {
    case 'spintuck':
      return eraseEvidence(createSpintuckFamily());
    case 'vits':
      return eraseEvidence(createVitsFamily());
    case 'tuck':
      return eraseEvidence(createTuckFamily());
    case 'varied':
      return eraseEvidence(createVariedFamily());
    case 'tspin':
      return eraseEvidence(createTSpinFamily());
    case 'szdig':
      return eraseEvidence(createSZDigFamily());
    case 'forcedspin':
      return eraseEvidence(createForcedSpinFamily());
    case 'noaccom':
      return eraseEvidence(createNoAccommodationFamily());
    case 'buried':
      return eraseEvidence(createBuriedFamily());
    case 'hunted':
      return eraseEvidence(createHuntedFamily());
  }
}

export function generationEvidenceGuard(value: unknown): value is ProductionEvidence<unknown> {
  if (!isObject(value) || !isObject(value.family) || typeof value.family.name !== 'string') {
    return false;
  }
  if (!isGenerationFamilyName(value.family.name)) return false;
  return productionEvidenceGuard(createGenerationFamily(value.family.name), {
    requireCurrentPolicy: false,
  })(value);
}
