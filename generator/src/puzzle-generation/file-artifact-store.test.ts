/** Checks the production artifact store's crash behavior. */
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { decodeBoard } from '@trainer/core';
import type { NewPuzzle } from '@trainer/data';

import { generationEvidenceGuard } from './families/registry.js';
import { FileGenerationArtifactStore } from './file-artifact-store.js';
import { runPuzzleGeneration } from './lifecycle.js';
import { createMemoryGenerationRuntime } from './memory-runtime.js';
import type {
  GenerationArtifact,
  GenerationCandidate,
  GenerationCommand,
  GenerationRuntime,
} from './model.js';
import type { ProductionEvidence } from './production-runtime.js';

const tempRoots: string[] = [];

function artifact<Evidence = unknown>(): GenerationArtifact<Evidence> {
  return {
    schemaVersion: 1,
    runId: 'run-test',
    request: { family: 'tspin', seed: 'disk', candidateBudget: 2 },
    compatibility: {
      familyPolicy: 'tspin-v1',
      engine: 'stackrabbit-test',
      ranking: 'betatetris-test',
      geometry: 'core-test',
    },
    bankSnapshot: { identity: 'bank-test', payload: {} },
    status: 'running',
    nextCandidateIndex: 0,
    records: [],
    events: [],
    preview: { identity: '', puzzles: [] },
  };
}

function progress(processed: number): GenerationArtifact['events'][number] {
  return {
    kind: 'progress',
    processed,
    rejected: processed,
    wouldInsert: 0,
    inserted: 0,
  };
}

function puzzle(index: number): NewPuzzle {
  return {
    board: `${'0'.repeat(199)}${index % 2}`,
    piece1: 'T',
    piece2: 'I',
    optimalLine: [
      { rotation: 0, col: 0 },
      { rotation: 0, col: 0 },
    ],
    optimalMetrics: {
      columnHeights: Array<number>(10).fill(0),
      aggregateHeight: 0,
      maxHeight: 0,
      bumpiness: 0,
      holes: 0,
    },
    combos: { entries: [], total: 0 },
  };
}

function memoryRuntime(abort?: AbortController): GenerationRuntime {
  return createMemoryGenerationRuntime({
    workerCount: 1,
    compatibility: {
      familyPolicy: 'tspin-v1',
      engine: 'stackrabbit-test',
      ranking: 'betatetris-test',
      geometry: 'core-test',
    },
    bankSnapshot: { identity: 'bank-test', payload: { keys: [], recipes: [] } },
    async work(index): Promise<GenerationCandidate> {
      if (index === 0) abort?.abort();
      return { kind: 'candidate', puzzle: puzzle(index) };
    },
    admit(candidate) {
      return { kind: 'accepted', puzzle: candidate.puzzle };
    },
  });
}

function fileRuntime(root: string, abort?: AbortController): GenerationRuntime {
  const generation = memoryRuntime(abort);
  generation.store = new FileGenerationArtifactStore(root, (_value): _value is unknown => true);
  return generation;
}

function withoutPreviewPath<T>(value: GenerationArtifact<T>): GenerationArtifact<T> {
  const copy = structuredClone(value);
  delete copy.preview.path;
  return copy;
}

afterEach(async () => {
  await Promise.all(tempRoots.splice(0).map((root) => rm(root, { recursive: true })));
});

describe('FileGenerationArtifactStore', () => {
  it("stores one bank snapshot and appends only each wave's new state", async () => {
    const root = await mkdtemp(join(tmpdir(), 'puzzle-generation-'));
    tempRoots.push(root);
    const state = artifact();
    state.request.candidateBudget = 20;
    state.bankSnapshot.payload = { rows: 'x'.repeat(100_000) };
    const legacyBytes: number[] = [Buffer.byteLength(`${JSON.stringify(state, null, 2)}\n`)];
    const store = new FileGenerationArtifactStore(root, (_value): _value is unknown => true);

    await store.create(state);
    for (let index = 0; index < 20; index++) {
      state.records.push({ index, disposition: 'rejected', reason: 'fixture-rejection' });
      state.events.push(progress(index + 1));
      state.nextCandidateIndex = index + 1;
      await store.save(state);
      legacyBytes.push(Buffer.byteLength(`${JSON.stringify(state, null, 2)}\n`));
    }

    const reloaded = await new FileGenerationArtifactStore(
      root,
      (_value): _value is unknown => true,
    ).load(state.runId);
    expect(reloaded).toEqual(state);
    expect(store.metrics().saveDurationsMs).toHaveLength(20);
    expect(store.metrics().totalBytesWritten).toBeLessThanOrEqual(
      legacyBytes.reduce((sum, bytes) => sum + bytes, 0) * 0.1,
    );

    const secondRun = artifact();
    secondRun.runId = 'run-same-bank';
    secondRun.bankSnapshot = structuredClone(state.bankSnapshot);
    const secondStore = new FileGenerationArtifactStore(root, (_value): _value is unknown => true);
    await secondStore.create(secondRun);
    expect(secondStore.metrics().snapshotBytesWritten).toBe(0);
  });

  it('rejects a bank snapshot whose content changed behind its identity', async () => {
    const root = await mkdtemp(join(tmpdir(), 'puzzle-generation-'));
    tempRoots.push(root);
    const state = artifact();
    state.bankSnapshot.payload = { rows: ['original'] };
    const store = new FileGenerationArtifactStore(root, (_value): _value is unknown => true);
    await store.create(state);
    await writeFile(
      join(root, 'bank-snapshots', 'bank-test.json'),
      JSON.stringify({ identity: 'bank-test', payload: { rows: ['tampered'] } }),
    );

    await expect(
      new FileGenerationArtifactStore(root, (_value): _value is unknown => true).load(state.runId),
    ).rejects.toThrow('Missing or corrupt generation bank snapshot');
  });

  it('rejects a run whose referenced bank snapshot is missing', async () => {
    const root = await mkdtemp(join(tmpdir(), 'puzzle-generation-'));
    tempRoots.push(root);
    const state = artifact();
    const store = new FileGenerationArtifactStore(root, (_value): _value is unknown => true);
    await store.create(state);
    await rm(join(root, 'bank-snapshots', 'bank-test.json'));

    await expect(
      new FileGenerationArtifactStore(root, (_value): _value is unknown => true).load(state.runId),
    ).rejects.toThrow('Missing or corrupt generation bank snapshot');
  });

  it('preserves and replaces only an incomplete tail before resume continues', async () => {
    const root = await mkdtemp(join(tmpdir(), 'puzzle-generation-'));
    tempRoots.push(root);
    const state = artifact();
    const store = new FileGenerationArtifactStore(root, (_value): _value is unknown => true);
    await store.create(state);
    state.records.push({ index: 0, disposition: 'rejected', reason: 'first' });
    state.events.push(progress(1));
    state.nextCandidateIndex = 1;
    await store.save(state);
    await writeFile(join(root, state.runId, 'delta-000002.json'), '{incomplete');

    const resumedStore = new FileGenerationArtifactStore(root, (_value): _value is unknown => true);
    await expect(resumedStore.load(state.runId)).resolves.toEqual(state);
    state.records.push({ index: 1, disposition: 'rejected', reason: 'second' });
    state.events.push(progress(2));
    state.nextCandidateIndex = 2;
    await resumedStore.save(state);
    await expect(
      new FileGenerationArtifactStore(root, (_value): _value is unknown => true).load(state.runId),
    ).resolves.toEqual(state);
    expect(await readdir(join(root, state.runId))).toContainEqual(
      expect.stringMatching(/^delta-000002\.json\..+\.incomplete$/),
    );
  });

  it('drains a heartbeat appended while the terminal delta write is in flight', async () => {
    const root = await mkdtemp(join(tmpdir(), 'puzzle-generation-'));
    tempRoots.push(root);
    const state = artifact();
    const store = new FileGenerationArtifactStore(root, (_value): _value is unknown => true);
    await store.create(state);
    state.events.push(progress(1));
    const firstSave = store.save(state);
    state.events.push(progress(2));
    await firstSave;

    await expect(
      new FileGenerationArtifactStore(root, (_value): _value is unknown => true).load(state.runId),
    ).resolves.toEqual(state);
  });

  it('migrates the newest valid legacy checkpoint before appending new deltas', async () => {
    const root = await mkdtemp(join(tmpdir(), 'puzzle-generation-'));
    tempRoots.push(root);
    const state = artifact<ProductionEvidence<{ slotCol: number; recipe: string }>>();
    const directory = join(root, state.runId);
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, 'checkpoint-000000.json'), JSON.stringify(state));
    state.records.push({
      index: 0,
      disposition: 'rejected',
      reason: 'legacy',
      evidence: {
        family: {
          schemaVersion: 1,
          name: 'tspin',
          policy: 'legacy-tspin-policy',
          payload: { slotCol: 1, recipe: 'hard-drop+spin|fixture' },
        },
        board: decodeBoard('0'.repeat(200)),
        piece1: 'O',
        piece2: 'T',
      },
    });
    state.events.push(progress(1));
    state.nextCandidateIndex = 1;
    await writeFile(join(directory, 'checkpoint-000001.json'), JSON.stringify(state));
    await writeFile(join(directory, 'checkpoint-000002.json'), '{incomplete');

    const store = new FileGenerationArtifactStore(root, generationEvidenceGuard);
    await expect(store.load(state.runId)).resolves.toEqual(state);
    state.records.push({ index: 1, disposition: 'rejected', reason: 'delta' });
    state.events.push(progress(2));
    state.nextCandidateIndex = 2;
    await store.save(state);
    await expect(
      new FileGenerationArtifactStore(root, generationEvidenceGuard).load(state.runId),
    ).resolves.toEqual(state);
    expect(await readdir(directory)).toEqual(
      expect.arrayContaining(['manifest.json', 'delta-000001.json']),
    );
  });

  it('refuses to restart over an existing legacy run', async () => {
    const root = await mkdtemp(join(tmpdir(), 'puzzle-generation-'));
    tempRoots.push(root);
    const state = artifact();
    const directory = join(root, state.runId);
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, 'checkpoint-000000.json'), JSON.stringify(state));

    await expect(
      new FileGenerationArtifactStore(root, (_value): _value is unknown => true).create(state),
    ).rejects.toThrow(`Generation run already exists: ${state.runId}`);
  });

  it('matches memory decisions and makes resumed file execution exactly equivalent', async () => {
    const uninterruptedRoot = await mkdtemp(join(tmpdir(), 'puzzle-generation-'));
    const resumedRoot = await mkdtemp(join(tmpdir(), 'puzzle-generation-'));
    tempRoots.push(uninterruptedRoot, resumedRoot);
    const command: GenerationCommand = {
      kind: 'start',
      request: { family: 'tspin', seed: 'disk-equivalence', candidateBudget: 4, target: 2 },
    };
    const memory = await runPuzzleGeneration(command, memoryRuntime());
    const uninterrupted = await runPuzzleGeneration(command, fileRuntime(uninterruptedRoot));
    const abort = new AbortController();
    const interrupted = await runPuzzleGeneration(command, fileRuntime(resumedRoot, abort), {
      signal: abort.signal,
    });
    expect(interrupted.status).toBe('interrupted');

    const resumed = await runPuzzleGeneration(
      { kind: 'resume', runId: interrupted.runId },
      fileRuntime(resumedRoot),
    );
    expect(withoutPreviewPath(uninterrupted)).toEqual(withoutPreviewPath(memory));
    expect(withoutPreviewPath(resumed)).toEqual(withoutPreviewPath(uninterrupted));
  });

  it('reloads the current state and writes an identity-named raw preview', async () => {
    const root = await mkdtemp(join(tmpdir(), 'puzzle-generation-'));
    tempRoots.push(root);
    const store = new FileGenerationArtifactStore(root, (_value): _value is unknown => true);
    const state = artifact();
    await store.create(state);
    state.nextCandidateIndex = 1;
    await store.save(state);
    await writeFile(
      join(root, state.runId, 'checkpoint-000002.json'),
      JSON.stringify({ ...state, request: { ...state.request, candidateBudget: -1 } }),
    );
    await writeFile(
      join(root, state.runId, 'checkpoint-000003.json'),
      JSON.stringify({
        ...state,
        preview: { identity: 'bad', puzzles: [{ board: 'not-a-board' }] },
      }),
    );
    await writeFile(join(root, state.runId, 'checkpoint-000004.json'), '{incomplete');

    await expect(store.load(state.runId)).resolves.toMatchObject({ nextCandidateIndex: 1 });

    const preview = { identity: 'content-id', puzzles: [] };
    const path = await store.writePreview(state.runId, preview);
    expect(path).toBe(join(root, state.runId, 'run-test-content-id.preview.json'));
    await expect(readFile(path, 'utf8')).resolves.toBe('[]\n');
    await expect(store.writePreview(state.runId, preview)).resolves.toBe(path);
    await writeFile(path, '[{"different":true}]\n');
    await expect(store.writePreview(state.runId, preview)).rejects.toThrow(
      'Immutable generation artifact collision',
    );
  });
});
