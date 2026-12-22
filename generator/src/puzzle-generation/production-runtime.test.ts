/**
 * Checks the shared production runtime's no-write boundary, start/resume path, engine diagnostics,
 * and cleanup on success, failure, and interruption.
 */
import { fromPartial } from '@total-typescript/shoehorn';
import { describe, expect, it } from 'vitest';

import { boardMetrics, emptyBoard, encodeBoard } from '@trainer/core';
import type { DataAccess, NewPuzzle } from '@trainer/data';

import { StackRabbitTransientError } from '../engine/index.js';
import type { ManagedEngine } from '../gen-harness.js';
import type { ConsensusJudge } from '../pipeline/consensus.js';
import { DEFAULT_GENERATION_CONFIG } from '../pipeline/generate.js';
import { isGenerationBankSnapshotPayload, loadGenerationBankSnapshot } from './bank-snapshot.js';
import { GenerationTelemetryRecorder } from './generation-telemetry.js';
import { runPuzzleGeneration } from './lifecycle.js';
import { MemoryGenerationArtifactStore } from './memory-runtime.js';
import type { GenerationBankSnapshot, GenerationCompatibility } from './model.js';
import {
  createProductionGenerationRuntime,
  type GenerationFamily,
  type ProductionEvidence,
} from './production-runtime.js';

interface FakeEvidence {
  id: number;
}

const compatibility: GenerationCompatibility = {
  familyPolicy: 'fake-v1',
  engine: 'stackrabbit-test',
  ranking: 'betatetris-test',
  geometry: 'core-test',
};

function fakePuzzle(): NewPuzzle {
  return fromPartial<NewPuzzle>({
    board: encodeBoard(emptyBoard()),
    piece1: 'O',
    piece2: 'T',
    optimalLine: [
      { rotation: 0, col: 0 },
      { rotation: 0, col: 3 },
    ],
    optimalMetrics: boardMetrics(emptyBoard()),
  });
}

function fakeFamily(): GenerationFamily<FakeEvidence> {
  return {
    name: 'fake',
    identity: 'fake-v1',
    config: { ...DEFAULT_GENERATION_CONFIG, recipeCap: null },
    consensus: { kind: 'strict' },
    isEvidence(value): value is FakeEvidence {
      return (
        value !== null && typeof value === 'object' && 'id' in value && typeof value.id === 'number'
      );
    },
    construct: () => ({
      board: emptyBoard(),
      piece1: 'O',
      piece2: 'T',
      familyEvidence: { id: 1 },
    }),
    precheck: () => null,
    acceptsStoredWinner: () => null,
    claim: () => {},
    reset: () => {},
  };
}

function worker(
  ensureEngine: () => Promise<boolean>,
  diagnostic = '',
  stats: () => { starts: number; restarts: number } = () => ({ starts: 0, restarts: 0 }),
  recoverEngine: () => Promise<boolean> = ensureEngine,
): ManagedEngine {
  return fromPartial<ManagedEngine>({
    engine: {},
    ensureEngine,
    recoverEngine,
    killEngine: () => {},
    diagnostic: () => diagnostic || null,
    stats,
  });
}

const judge: ConsensusJudge = (rows) => {
  return Promise.resolve(
    rows.map((row) => ({
      id: row.id,
      number: null,
      keep: true,
      reason: null,
      rank: 1,
      p2_agree: 7,
      p2_of: 7,
    })),
  );
};

describe('loadGenerationBankSnapshot', () => {
  it('uses one read and never reaches supplied write traps', async () => {
    let scans = 0;
    let writes = 0;
    const db = fromPartial<DataAccess>({
      scanPuzzles: async () => {
        scans++;
        return [
          fromPartial({
            board: encodeBoard(emptyBoard()),
            piece1: 'O',
            piece2: 'T',
            optimal_line: fakePuzzle().optimalLine,
            combos: null,
            markers: ['buried'],
          }),
        ];
      },
      insertPuzzles: async () => {
        writes++;
        throw new Error('insert attempted');
      },
      deleteAllPuzzles: async () => {
        writes++;
        throw new Error('delete attempted');
      },
    });

    const snapshot = await loadGenerationBankSnapshot(db);

    expect(scans).toBe(1);
    expect(writes).toBe(0);
    expect(snapshot.payload).toMatchObject({
      schemaVersion: 1,
      familyState: { buried: { oFirst: 1 } },
    });
    expect(isGenerationBankSnapshotPayload(snapshot.payload)).toBe(true);
  });

  it('rejects malformed nested keys at the persisted snapshot boundary', () => {
    expect(
      isGenerationBankSnapshotPayload({
        keys: [
          { board: Array.from({ length: 20 }, () => Array(10).fill(2)), piece1: 'T', piece2: 'I' },
        ],
        recipes: [],
      }),
    ).toBe(false);
    expect(
      isGenerationBankSnapshotPayload({
        keys: [
          {
            board: emptyBoard(),
            piece1: 'T',
            piece2: 'I',
            seat: [[20, 0]],
          },
        ],
        recipes: [],
      }),
    ).toBe(false);
  });
});

describe('createProductionGenerationRuntime', () => {
  it('reports every shared stage through structured lifecycle telemetry', async () => {
    let tick = 0;
    const telemetry = new GenerationTelemetryRecorder(() => ++tick);
    const events: Array<{ kind: string; telemetry?: unknown }> = [];
    const engineStats = { starts: 0, restarts: 0 };
    const runtime = createProductionGenerationRuntime({
      family: fakeFamily(),
      bankSnapshot: {
        identity: 'bank-test',
        payload: {
          schemaVersion: 1,
          keys: [],
          recipes: [],
          familyState: { buried: { oFirst: 0 } },
        },
      },
      compatibility,
      store: new MemoryGenerationArtifactStore<ProductionEvidence<FakeEvidence>>(),
      judge,
      pool: {
        engines: [
          worker(
            async () => {
              engineStats.starts++;
              return true;
            },
            '',
            () => ({ ...engineStats }),
          ),
        ],
        killAll: () => {},
      },
      telemetry,
      emit: (event) => events.push(event),
      assemble: async (_engine, _candidate, _config, observer) => {
        await observer?.measure('preScreen', async () => {});
        await observer?.measure('sweep', async () => {});
        await observer?.measure('resolver', async () => {});
        return {
          ok: true,
          puzzle: fakePuzzle(),
          lane: 'strict',
          tetris: false,
          recipe: 'fake',
          markers: [],
        };
      },
    });

    await runPuzzleGeneration(
      {
        kind: 'start',
        request: { family: 'fake', seed: 'telemetry', candidateBudget: 1 },
      },
      runtime,
      { telemetry },
    );

    expect(telemetry.snapshot()).toMatchObject({
      startupMs: 1,
      steadyStateMs: expect.any(Number),
      engineStarts: 1,
      engineRestarts: 0,
      stages: Object.fromEntries(
        [
          'sourceConstruction',
          'preScreen',
          'sweep',
          'resolver',
          'dedup',
          'consensus',
          'recipe',
        ].map((stage) => [stage, { entered: 1, passed: 1, rejected: 0 }]),
      ),
    });
    expect(events.some((event) => event.kind === 'progress' && event.telemetry)).toBe(true);
  });

  it('runs start and resume without writes and cleans the pool after both successes', async () => {
    let writes = 0;
    const db = fromPartial<DataAccess>({
      scanPuzzles: async () => [],
      insertPuzzles: async () => {
        writes++;
        throw new Error('insert attempted');
      },
      deleteAllPuzzles: async () => {
        writes++;
        throw new Error('delete attempted');
      },
    });
    const bankSnapshot = await loadGenerationBankSnapshot(db);
    const store = new MemoryGenerationArtifactStore<ProductionEvidence<FakeEvidence>>();
    let cleanups = 0;
    const runtime = () =>
      createProductionGenerationRuntime({
        family: fakeFamily(),
        bankSnapshot,
        compatibility,
        store,
        judge,
        pool: { engines: [worker(async () => true)], killAll: () => cleanups++ },
        assemble: async () => ({
          ok: true,
          puzzle: fakePuzzle(),
          lane: 'strict',
          tetris: false,
          recipe: 'fake',
          markers: [],
        }),
      });

    const started = await runPuzzleGeneration(
      {
        kind: 'start',
        request: { family: 'fake', seed: 'no-write', candidateBudget: 1, target: 1 },
      },
      runtime(),
    );
    const resumed = await runPuzzleGeneration({ kind: 'resume', runId: started.runId }, runtime());

    expect(started.status).toBe('preview-ready');
    expect(started.records[0]?.evidence?.family).toEqual({
      schemaVersion: 1,
      name: 'fake',
      policy: 'fake-v1',
      payload: { id: 1 },
    });
    expect(resumed.preview.identity).toBe(started.preview.identity);
    expect(writes).toBe(0);
    expect(cleanups).toBe(2);
  });

  it('surfaces a child diagnostic and cleans the pool after preflight failure', async () => {
    let cleanups = 0;
    const snapshot: GenerationBankSnapshot = {
      identity: 'bank-test',
      payload: {
        schemaVersion: 1,
        keys: [],
        recipes: [],
        familyState: { buried: { oFirst: 0 } },
      },
    };
    const runtime = createProductionGenerationRuntime({
      family: fakeFamily(),
      bankSnapshot: snapshot,
      compatibility,
      store: new MemoryGenerationArtifactStore<ProductionEvidence<FakeEvidence>>(),
      judge,
      pool: {
        engines: [worker(async () => false, 'child exited 1: missing native module')],
        killAll: () => cleanups++,
      },
    });

    await expect(
      runPuzzleGeneration(
        {
          kind: 'start',
          request: { family: 'fake', seed: 'failure', candidateBudget: 1 },
        },
        runtime,
      ),
    ).rejects.toThrow('child exited 1: missing native module');
    expect(cleanups).toBe(1);
  });

  it('records an exhausted connection reset and continues the family report', async () => {
    let assembleCalls = 0;
    const telemetry = new GenerationTelemetryRecorder();
    const runtime = createProductionGenerationRuntime({
      family: fakeFamily(),
      bankSnapshot: {
        identity: 'bank-test',
        payload: {
          schemaVersion: 1,
          keys: [],
          recipes: [],
          familyState: { buried: { oFirst: 0 } },
        },
      },
      compatibility,
      store: new MemoryGenerationArtifactStore<ProductionEvidence<FakeEvidence>>(),
      judge,
      pool: {
        engines: [worker(async () => true)],
        killAll: () => {},
      },
      telemetry,
      assemble: async () => {
        assembleCalls++;
        if (assembleCalls <= 2) {
          throw new StackRabbitTransientError('rate-move-cpp', 'fetch failed', {
            cause: new Error('read ECONNRESET'),
          });
        }
        return {
          ok: true,
          puzzle: fakePuzzle(),
          lane: 'strict',
          tetris: false,
          recipe: 'fake',
          markers: [],
        };
      },
    });

    const artifact = await runPuzzleGeneration(
      {
        kind: 'start',
        request: { family: 'fake', seed: 'connection-reset', candidateBudget: 2 },
      },
      runtime,
      { telemetry },
    );

    expect(artifact.status).toBe('preview-ready');
    expect(artifact.records.map(({ disposition, reason }) => ({ disposition, reason }))).toEqual([
      { disposition: 'rejected', reason: 'engine-error' },
      { disposition: 'accepted', reason: undefined },
    ]);
    expect(telemetry.snapshot()).toMatchObject({
      engineErrors: 2,
      engineRetries: 1,
      engineExhaustions: 1,
      engineFailureOperations: { 'rate-move-cpp': 2 },
    });
  });

  it('checkpoints interruption before work and cleans the pool', async () => {
    let cleanups = 0;
    const abort = new AbortController();
    abort.abort();
    const runtime = createProductionGenerationRuntime({
      family: fakeFamily(),
      bankSnapshot: {
        identity: 'bank-test',
        payload: {
          schemaVersion: 1,
          keys: [],
          recipes: [],
          familyState: { buried: { oFirst: 0 } },
        },
      },
      compatibility,
      store: new MemoryGenerationArtifactStore<ProductionEvidence<FakeEvidence>>(),
      judge,
      pool: { engines: [worker(async () => true)], killAll: () => cleanups++ },
    });

    const artifact = await runPuzzleGeneration(
      {
        kind: 'start',
        request: { family: 'fake', seed: 'interrupt', candidateBudget: 1 },
      },
      runtime,
      { signal: abort.signal },
    );

    expect(artifact.status).toBe('interrupted');
    expect(artifact.nextCandidateIndex).toBe(0);
    expect(cleanups).toBe(1);
  });
});
