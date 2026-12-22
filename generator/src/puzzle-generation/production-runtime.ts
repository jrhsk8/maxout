/** What every family shares: the engine, the checks and the limits. */

import { decodeBoard, type Grid, isNaturalBoard, type Piece } from '@trainer/core';
import type { NewPuzzle } from '@trainer/data';

import { isStackRabbitTransientError } from '../engine/index.js';
import { asPiece, type ManagedEngine } from '../gen-harness.js';
import {
  answerSeat,
  type ConsensusJudge,
  type ConsensusPolicy,
  filterByConsensus,
} from '../pipeline/consensus.js';
import { type BankKey, createDedupIndex, seatDupKey } from '../pipeline/dedup.js';
import { assemblePuzzle, type GenerationConfig } from '../pipeline/generate.js';
import { recipeForEntry } from '../pipeline/recipe.js';
import { filterByRecipeCap } from '../pipeline/recipe-cap.js';
import { syntheticCandidate } from '../pipeline/synthetic-candidate.js';
import {
  type GenerationBankSnapshotPayload,
  isGenerationBankSnapshotPayload,
} from './bank-snapshot.js';
import type { GenerationStageName, GenerationTelemetryRecorder } from './generation-telemetry.js';
import { randomForCandidate } from './identity.js';
import type {
  GenerationAccepted,
  GenerationAdmission,
  GenerationArtifact,
  GenerationArtifactStore,
  GenerationBankSnapshot,
  GenerationCandidate,
  GenerationCompatibility,
  GenerationEvent,
  GenerationRequest,
  GenerationRuntime,
  GenerationWorkResult,
} from './model.js';

interface FamilyConstructionRejection {
  kind: 'rejected';
  reason: string;
}

export interface PreparedFamilyCandidate<FamilyEvidence> {
  board: Grid;
  piece1: Piece;
  piece2: Piece;
  familyEvidence: FamilyEvidence;
  preScreen?(): Promise<string | null>;
}

export interface GenerationFamilyContext {
  index: number;
  random: () => number;
  engine: ManagedEngine['engine'];
  request: GenerationRequest;
}

export interface GenerationFamily<FamilyEvidence> {
  name: string;
  identity: string;
  config: GenerationConfig;
  consensus: ConsensusPolicy;
  naturalBoardMaxFloating?: number;
  construct(
    context: GenerationFamilyContext,
  ):
    | PreparedFamilyCandidate<FamilyEvidence>
    | FamilyConstructionRejection
    | Promise<PreparedFamilyCandidate<FamilyEvidence> | FamilyConstructionRejection>;
  isEvidence(value: unknown): value is FamilyEvidence;
  precheck(evidence: FamilyEvidence): string | null;
  toStoredPuzzle?(puzzle: NewPuzzle, evidence: FamilyEvidence): NewPuzzle;
  acceptsStoredWinner(puzzle: NewPuzzle, evidence: FamilyEvidence): string | null;
  claim(evidence: FamilyEvidence): void;
  reset(bank: GenerationBankSnapshotPayload, claimed: readonly FamilyEvidence[]): void;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isGrid(value: unknown): value is Grid {
  return (
    Array.isArray(value) &&
    value.length === 20 &&
    value.every(
      (row) =>
        Array.isArray(row) && row.length === 10 && row.every((cell) => cell === 0 || cell === 1),
    )
  );
}

function isPiece(value: unknown): value is Piece {
  return typeof value === 'string' && ['I', 'J', 'L', 'O', 'S', 'T', 'Z'].includes(value);
}

function isBankKey(value: unknown): value is BankKey {
  return (
    isObject(value) &&
    isGrid(value.board) &&
    isPiece(value.piece1) &&
    isPiece(value.piece2) &&
    (value.seatPiece === undefined || isPiece(value.seatPiece)) &&
    (value.seat === undefined ||
      (Array.isArray(value.seat) &&
        value.seat.every(
          (cell) =>
            Array.isArray(cell) &&
            cell.length === 2 &&
            cell.every((coordinate) => typeof coordinate === 'number'),
        )))
  );
}

export function productionEvidenceGuard<FamilyEvidence>(
  family: GenerationFamily<FamilyEvidence>,
  options: { requireCurrentPolicy?: boolean } = {},
): (value: unknown) => value is ProductionEvidence<FamilyEvidence> {
  return (value: unknown): value is ProductionEvidence<FamilyEvidence> =>
    isObject(value) &&
    isObject(value.family) &&
    value.family.schemaVersion === 1 &&
    value.family.name === family.name &&
    typeof value.family.policy === 'string' &&
    (options.requireCurrentPolicy === false || value.family.policy === family.identity) &&
    family.isEvidence(value.family.payload) &&
    isGrid(value.board) &&
    isPiece(value.piece1) &&
    isPiece(value.piece2) &&
    (value.claimed === undefined || typeof value.claimed === 'boolean') &&
    (value.dupKey === undefined || isBankKey(value.dupKey)) &&
    (value.certifiedRecipe === undefined || typeof value.certifiedRecipe === 'string');
}

export interface FamilyEvidenceEnvelope<FamilyEvidence> {
  schemaVersion: 1;
  name: string;
  policy: string;
  payload: FamilyEvidence;
}

export interface ProductionEvidence<FamilyEvidence> {
  family: FamilyEvidenceEnvelope<FamilyEvidence>;
  board: Grid;
  piece1: Piece;
  piece2: Piece;
  claimed?: boolean;
  dupKey?: BankKey;
  certifiedRecipe?: string;
}

interface ProductionPool {
  engines: ManagedEngine[];
  killAll(): void;
}

export interface ProductionRuntimeOptions<FamilyEvidence> {
  family: GenerationFamily<FamilyEvidence>;
  bankSnapshot: GenerationBankSnapshot;
  compatibility: GenerationCompatibility;
  store: GenerationArtifactStore<ProductionEvidence<FamilyEvidence>>;
  judge: ConsensusJudge;
  pool: ProductionPool;
  emit?(event: GenerationEvent): void;
  assemble?: typeof assemblePuzzle;
  telemetry?: GenerationTelemetryRecorder;
  poolLifetime?: 'runtime' | 'caller';
}

function snapshotPayload(snapshot: GenerationBankSnapshot): GenerationBankSnapshotPayload {
  if (!isGenerationBankSnapshotPayload(snapshot.payload)) {
    throw new Error(`Invalid generation bank snapshot: ${snapshot.identity}`);
  }
  return structuredClone(snapshot.payload);
}

function puzzleKey(puzzle: NewPuzzle): BankKey {
  const board = decodeBoard(puzzle.board);
  const piece1 = asPiece(puzzle.piece1);
  const piece2 = asPiece(puzzle.piece2);
  return seatDupKey(board, piece1, piece2, answerSeat(puzzle));
}

export function createProductionGenerationRuntime<FamilyEvidence>(
  options: ProductionRuntimeOptions<FamilyEvidence>,
): GenerationRuntime<ProductionEvidence<FamilyEvidence>> {
  if (options.pool.engines.length === 0) throw new Error('Generation requires at least one engine');
  const assemble = options.assemble ?? assemblePuzzle;
  const telemetry = options.telemetry;
  const seed = snapshotPayload(options.bankSnapshot);
  let preAdmissionKeys = createDedupIndex(seed.keys);
  let certifiedKeys = [...seed.keys];
  let capRecipes = [...seed.recipes];
  let preflightComplete = false;
  let closed = false;
  const engineLifecycle = options.pool.engines.map((worker) => worker.stats());
  options.family.reset(seed, []);

  const measure = async <T>(
    stage: GenerationStageName,
    operation: () => T | Promise<T>,
  ): Promise<T> => (telemetry ? telemetry.measure(stage, operation) : operation());
  const record = (stage: GenerationStageName, passed: number, rejected: number): void =>
    telemetry?.recordStage(stage, passed, rejected);
  const syncEngineLifecycle = (): void => {
    for (const [index, worker] of options.pool.engines.entries()) {
      const previous = engineLifecycle[index]!;
      const current = worker.stats();
      telemetry?.recordEngineLifecycle(
        Math.max(0, current.starts - previous.starts),
        Math.max(0, current.restarts - previous.restarts),
      );
      engineLifecycle[index] = current;
    }
  };

  const runEngineOperation = async <T>(
    worker: ManagedEngine,
    operation: () => T | Promise<T>,
  ): Promise<{ ok: true; value: T } | { ok: false }> => {
    const maxAttempts = 2;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        return { ok: true, value: await operation() };
      } catch (error) {
        if (!isStackRabbitTransientError(error)) throw error;
        telemetry?.recordEngineRecoveryError(error.operation);
        if (attempt + 1 >= maxAttempts) {
          telemetry?.recordEngineExhaustion();
          return { ok: false };
        }
        telemetry?.recordEngineRetry();
        const ready = await worker.recoverEngine();
        syncEngineLifecycle();
        if (!ready) {
          telemetry?.recordEngineExhaustion();
          return { ok: false };
        }
      }
    }
    return { ok: false };
  };

  const recordAssemblyResult = (result: Awaited<ReturnType<typeof assemblePuzzle>>): void => {
    if (result.ok) {
      record('preScreen', 1, 0);
      record('sweep', 1, 0);
      record('resolver', 1, 0);
      return;
    }
    const failedStage = result.stage;
    record('preScreen', failedStage === 'preScreen' ? 0 : 1, failedStage === 'preScreen' ? 1 : 0);
    if (failedStage !== 'preScreen') {
      record('sweep', failedStage === 'sweep' ? 0 : 1, failedStage === 'sweep' ? 1 : 0);
    }
    if (failedStage === 'resolver') record('resolver', 0, 1);
  };

  const restore = (artifact: GenerationArtifact<ProductionEvidence<FamilyEvidence>>): void => {
    if (artifact.bankSnapshot.identity !== options.bankSnapshot.identity) {
      throw new Error(`Cannot resume ${artifact.runId}: bank snapshot identity changed`);
    }
    preAdmissionKeys = createDedupIndex(seed.keys);
    certifiedKeys = [...seed.keys];
    capRecipes = [...seed.recipes];
    const claimed = artifact.records.flatMap((record) =>
      record.evidence?.claimed ? [record.evidence.family.payload] : [],
    );
    options.family.reset(seed, claimed);
    for (const record of artifact.records) {
      const evidence = record.evidence;
      if (evidence?.claimed && evidence.dupKey) preAdmissionKeys.add(evidence.dupKey);
      if (record.disposition === 'accepted' && evidence?.dupKey) {
        certifiedKeys.push(evidence.dupKey);
        capRecipes.push(evidence.certifiedRecipe ?? 'uncategorized');
      }
    }
  };

  const ensurePreflight = async (): Promise<void> => {
    if (preflightComplete) return;
    const ready = await Promise.all(options.pool.engines.map((worker) => worker.ensureEngine()));
    syncEngineLifecycle();
    const failed = ready.findIndex((value) => !value);
    if (failed >= 0) {
      const detail = options.pool.engines[failed]?.diagnostic();
      throw new Error(`StackRabbit worker ${failed} not reachable${detail ? `: ${detail}` : ''}`);
    }
    preflightComplete = true;
  };

  const work = async (
    index: number,
    random: () => number,
    workerIndex: number,
    request: GenerationRequest,
  ): Promise<GenerationWorkResult<ProductionEvidence<FamilyEvidence>>> => {
    const worker = options.pool.engines[workerIndex % options.pool.engines.length]!;
    let constructionAttempt = 0;
    const construction = await runEngineOperation(worker, () =>
      measure('sourceConstruction', () => {
        const candidateRandom =
          constructionAttempt++ === 0
            ? random
            : randomForCandidate(request.seed, request.family, index);
        return options.family.construct({
          index,
          random: candidateRandom,
          engine: worker.engine,
          request,
        });
      }),
    );
    if (!construction.ok) {
      record('sourceConstruction', 0, 1);
      return { kind: 'rejected', reason: 'engine-error' };
    }
    const built = construction.value;
    if ('kind' in built) {
      record('sourceConstruction', 0, 1);
      return built;
    }
    record('sourceConstruction', 1, 0);
    const preScreen = await runEngineOperation(worker, () =>
      measure('preScreen', async () => {
        if (!isNaturalBoard(built.board, options.family.naturalBoardMaxFloating)) {
          return 'unnatural-board';
        }
        const familyReason = options.family.precheck(built.familyEvidence);
        if (familyReason) return familyReason;
        return built.preScreen ? built.preScreen() : null;
      }),
    );
    if (!preScreen.ok) {
      record('preScreen', 0, 1);
      return { kind: 'rejected', reason: 'engine-error' };
    }
    const early = preScreen.value;
    if (early) {
      record('preScreen', 0, 1);
      return { kind: 'rejected', reason: early };
    }
    const candidate = syntheticCandidate(built.board, built.piece1, built.piece2);
    const assembly = await runEngineOperation(worker, () =>
      assemble(worker.engine, candidate, options.family.config, telemetry),
    );
    if (!assembly.ok) return { kind: 'rejected', reason: 'engine-error' };
    const result = assembly.value;
    recordAssemblyResult(result);
    if (!result.ok) return { kind: 'rejected', reason: result.reason };
    const puzzle = options.family.toStoredPuzzle
      ? options.family.toStoredPuzzle(result.puzzle, built.familyEvidence)
      : result.puzzle;
    return {
      kind: 'candidate',
      puzzle,
      evidence: {
        family: {
          schemaVersion: 1,
          name: options.family.name,
          policy: options.family.identity,
          payload: built.familyEvidence,
        },
        board: built.board,
        piece1: built.piece1,
        piece2: built.piece2,
      },
    };
  };

  const admit = async (
    candidate: GenerationCandidate<ProductionEvidence<FamilyEvidence>>,
  ): Promise<GenerationAdmission<ProductionEvidence<FamilyEvidence>>> => {
    const decision = await measure(
      'dedup',
      async (): Promise<GenerationAdmission<ProductionEvidence<FamilyEvidence>>> => {
        const evidence = candidate.evidence;
        if (!evidence) throw new Error('Production candidate is missing family evidence');
        const early = options.family.precheck(evidence.family.payload);
        if (early) return { kind: 'rejected', reason: early, evidence };
        const badWinner = options.family.acceptsStoredWinner(
          candidate.puzzle,
          evidence.family.payload,
        );
        if (badWinner) return { kind: 'rejected', reason: badWinner, evidence };
        const dupKey = seatDupKey(
          evidence.board,
          evidence.piece1,
          evidence.piece2,
          answerSeat(candidate.puzzle),
        );
        if (preAdmissionKeys.isNearDuplicate(dupKey, options.family.config.dedupMaxHamming)) {
          return { kind: 'rejected', reason: 'duplicate', evidence };
        }
        preAdmissionKeys.add(dupKey);
        options.family.claim(evidence.family.payload);
        return {
          kind: 'accepted',
          puzzle: candidate.puzzle,
          evidence: { ...evidence, claimed: true, dupKey },
        };
      },
    );
    record('dedup', decision.kind === 'accepted' ? 1 : 0, decision.kind === 'rejected' ? 1 : 0);
    return decision;
  };

  const certify = async (
    candidates: readonly GenerationAccepted<ProductionEvidence<FamilyEvidence>>[],
  ): Promise<GenerationAdmission<ProductionEvidence<FamilyEvidence>>[]> => {
    const puzzles = candidates.map((candidate) => candidate.puzzle);
    const consensus = await measure('consensus', () =>
      filterByConsensus(
        puzzles,
        options.judge,
        {
          existing: certifiedKeys,
          maxHamming: options.family.config.dedupMaxHamming,
        },
        options.family.consensus,
      ),
    );
    record('consensus', consensus.kept.length, consensus.dropped.length);
    const consensusReason = new Map<NewPuzzle, string>();
    for (const { puzzle, reason } of consensus.dropped) consensusReason.set(puzzle, reason);
    const capped = await measure('recipe', () => filterByRecipeCap(consensus.kept, capRecipes));
    record('recipe', capped.length, consensus.kept.length - capped.length);
    const cappedSet = new Set(capped);
    return candidates.map((candidate) => {
      const reason = consensusReason.get(candidate.puzzle);
      if (reason) {
        return {
          kind: 'rejected',
          reason: `consensus-${reason}`,
          evidence: candidate.evidence,
        };
      }
      if (!cappedSet.has(candidate.puzzle)) {
        return { kind: 'rejected', reason: 'recipe-cap', evidence: candidate.evidence };
      }
      const evidence = candidate.evidence;
      if (!evidence) throw new Error('Certified candidate is missing family evidence');
      const key = puzzleKey(candidate.puzzle);
      certifiedKeys.push(key);
      const rank1 = candidate.puzzle.combos?.entries[0];
      const certifiedRecipe = rank1
        ? (recipeForEntry(
            key.board,
            asPiece(candidate.puzzle.piece1),
            asPiece(candidate.puzzle.piece2),
            rank1,
          ) ?? 'uncategorized')
        : 'uncategorized';
      return { ...candidate, evidence: { ...evidence, certifiedRecipe } };
    });
  };

  return {
    workerCount: options.pool.engines.length,
    store: options.store,
    async compatibility() {
      await ensurePreflight();
      return options.compatibility;
    },
    async loadBankSnapshot() {
      return options.bankSnapshot;
    },
    work,
    admit,
    certify,
    restore,
    emit: options.emit,
    async close() {
      if (closed) return;
      closed = true;
      syncEngineLifecycle();
      if (options.poolLifetime !== 'caller') options.pool.killAll();
    },
  };
}
