/** Checks the public puzzle-generation lifecycle at its in-memory seam. */
import { fromPartial } from '@total-typescript/shoehorn';
import { describe, expect, it } from 'vitest';

import type { NewPuzzle } from '@trainer/data';

import { runPuzzleGeneration } from './lifecycle.js';
import { createMemoryGenerationRuntime } from './memory-runtime.js';
import type { GenerationCandidate, GenerationEvent } from './model.js';

function puzzle(index: number): NewPuzzle {
  return fromPartial<NewPuzzle>({
    board: `board-${index}`,
    piece1: 'T',
    piece2: 'I',
    optimalLine: [],
    optimalMetrics: {},
    combos: { entries: [], total: 0 },
    tags: ['spin'],
  });
}

describe('runPuzzleGeneration', () => {
  it('produces the same preview identity at different worker counts', async () => {
    const run = (workerCount: number) =>
      runPuzzleGeneration(
        {
          kind: 'start',
          request: { family: 'tspin', seed: 'worker-independent', candidateBudget: 4 },
        },
        createMemoryGenerationRuntime({
          workerCount,
          compatibility: {
            familyPolicy: 'tspin-v1',
            engine: 'stackrabbit-test',
            ranking: 'betatetris-test',
            geometry: 'core-test',
          },
          bankSnapshot: { identity: 'bank-test', payload: {} },
          async work(index, random): Promise<GenerationCandidate> {
            return {
              kind: 'candidate',
              puzzle: puzzle(index),
              evidence: { random: random() },
            };
          },
          admit(candidate) {
            return { kind: 'accepted', puzzle: candidate.puzzle, evidence: candidate.evidence };
          },
        }),
      );

    const [serial, parallel] = await Promise.all([run(1), run(4)]);
    expect(parallel.preview).toEqual(serial.preview);
    expect(parallel.records.map((item) => item.evidence)).toEqual(
      serial.records.map((item) => item.evidence),
    );
  });

  it('admits parallel work in candidate-index order and only previews writes', async () => {
    const completions: number[] = [];
    const runtime = createMemoryGenerationRuntime({
      workerCount: 3,
      compatibility: {
        familyPolicy: 'tspin-v1',
        engine: 'stackrabbit-test',
        ranking: 'betatetris-test',
        geometry: 'core-test',
      },
      bankSnapshot: { identity: 'bank-test', payload: { keys: [], recipes: [] } },
      async work(index): Promise<GenerationCandidate> {
        await new Promise((resolve) => setTimeout(resolve, (2 - index) * 5));
        completions.push(index);
        return { kind: 'candidate', puzzle: puzzle(index), evidence: { index } };
      },
      admit(candidate) {
        return { kind: 'accepted', puzzle: candidate.puzzle, evidence: candidate.evidence };
      },
    });

    const result = await runPuzzleGeneration(
      {
        kind: 'start',
        request: { family: 'tspin', seed: 'ordered', candidateBudget: 3, target: 3 },
      },
      runtime,
    );

    expect(completions).toEqual([2, 1, 0]);
    expect(result.status).toBe('preview-ready');
    expect(result.records.map((record) => record.index)).toEqual([0, 1, 2]);
    expect(result.preview.puzzles.map((candidate) => candidate.board)).toEqual([
      'board-0',
      'board-1',
      'board-2',
    ]);
    expect(result.events).toContainEqual(
      expect.objectContaining({ kind: 'progress', wouldInsert: 3, inserted: 0 }),
    );
    expect('insertPuzzles' in runtime).toBe(false);
  });

  it('resumes an interrupted checkpoint to the same exact-target preview', async () => {
    const abort = new AbortController();
    const runtime = createMemoryGenerationRuntime({
      workerCount: 1,
      compatibility: {
        familyPolicy: 'tspin-v1',
        engine: 'stackrabbit-test',
        ranking: 'betatetris-test',
        geometry: 'core-test',
      },
      bankSnapshot: { identity: 'bank-test', payload: { keys: [], recipes: [] } },
      async work(index): Promise<GenerationCandidate> {
        if (index === 0) abort.abort();
        return { kind: 'candidate', puzzle: puzzle(index) };
      },
      admit(candidate) {
        return { kind: 'accepted', puzzle: candidate.puzzle };
      },
    });

    const interrupted = await runPuzzleGeneration(
      {
        kind: 'start',
        request: { family: 'tspin', seed: 'resume', candidateBudget: 4, target: 2 },
      },
      runtime,
      { signal: abort.signal },
    );
    expect(interrupted.status).toBe('interrupted');
    expect(interrupted.nextCandidateIndex).toBe(1);

    const resumed = await runPuzzleGeneration(
      { kind: 'resume', runId: interrupted.runId },
      runtime,
    );
    expect(resumed.status).toBe('preview-ready');
    expect(resumed.preview.puzzles.map((candidate) => candidate.board)).toEqual([
      'board-0',
      'board-1',
    ]);
  });

  it('rejects a resume when any compatibility identity changed', async () => {
    const compatibility = {
      familyPolicy: 'tspin-v1',
      engine: 'stackrabbit-test',
      ranking: 'betatetris-test',
      geometry: 'core-test',
    };
    const abort = new AbortController();
    const runtime = createMemoryGenerationRuntime({
      workerCount: 1,
      compatibility,
      bankSnapshot: { identity: 'bank-test', payload: {} },
      async work(index): Promise<GenerationCandidate> {
        abort.abort();
        return { kind: 'candidate', puzzle: puzzle(index) };
      },
      admit(candidate) {
        return { kind: 'accepted', puzzle: candidate.puzzle };
      },
    });
    const interrupted = await runPuzzleGeneration(
      {
        kind: 'start',
        request: { family: 'tspin', seed: 'compat', candidateBudget: 2 },
      },
      runtime,
      { signal: abort.signal },
    );
    compatibility.engine = 'stackrabbit-changed';

    await expect(
      runPuzzleGeneration({ kind: 'resume', runId: interrupted.runId }, runtime),
    ).rejects.toThrow('generation compatibility changed');
  });

  it('emits heartbeat progress while one engine operation is still running', async () => {
    const events: GenerationEvent[] = [];
    const runtime = createMemoryGenerationRuntime({
      workerCount: 1,
      compatibility: {
        familyPolicy: 'tspin-v1',
        engine: 'stackrabbit-test',
        ranking: 'betatetris-test',
        geometry: 'core-test',
      },
      bankSnapshot: { identity: 'bank-test', payload: {} },
      async work(index): Promise<GenerationCandidate> {
        await new Promise((resolve) => setTimeout(resolve, 25));
        return { kind: 'candidate', puzzle: puzzle(index) };
      },
      admit(candidate) {
        return { kind: 'accepted', puzzle: candidate.puzzle };
      },
    });
    runtime.emit = (event) => events.push(event);

    await runPuzzleGeneration(
      {
        kind: 'start',
        request: { family: 'tspin', seed: 'heartbeat', candidateBudget: 1 },
      },
      runtime,
      { progressIntervalMs: 5 },
    );

    expect(events.filter((event) => event.kind === 'progress').length).toBeGreaterThan(1);
  });

  it('reports preflight activity without inventing durable counts', async () => {
    const events: GenerationEvent[] = [];
    const runtime = createMemoryGenerationRuntime({
      workerCount: 1,
      compatibility: {
        familyPolicy: 'tspin-v1',
        engine: 'stackrabbit-test',
        ranking: 'betatetris-test',
        geometry: 'core-test',
      },
      bankSnapshot: { identity: 'bank-test', payload: {} },
      async work(index): Promise<GenerationCandidate> {
        return { kind: 'candidate', puzzle: puzzle(index) };
      },
      admit(candidate) {
        return { kind: 'accepted', puzzle: candidate.puzzle };
      },
    });
    const compatibility = runtime.compatibility;
    runtime.compatibility = async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return compatibility();
    };
    runtime.emit = (event) => events.push(event);

    await runPuzzleGeneration(
      {
        kind: 'start',
        request: { family: 'tspin', seed: 'preflight-heartbeat', candidateBudget: 1 },
      },
      runtime,
      { progressIntervalMs: 5 },
    );

    expect(events).toContainEqual({ kind: 'working', phase: 'preflight' });
    expect(events.find((event) => event.kind === 'progress')).toMatchObject({
      processed: 0,
      rejected: 0,
      wouldInsert: 0,
    });
  });

  it('tops up after certification rejects an assembled candidate', async () => {
    const runtime = createMemoryGenerationRuntime({
      workerCount: 1,
      compatibility: {
        familyPolicy: 'tspin-v1',
        engine: 'stackrabbit-test',
        ranking: 'betatetris-test',
        geometry: 'core-test',
      },
      bankSnapshot: { identity: 'bank-test', payload: {} },
      async work(index): Promise<GenerationCandidate> {
        return { kind: 'candidate', puzzle: puzzle(index) };
      },
      admit(candidate) {
        return { kind: 'accepted', puzzle: candidate.puzzle };
      },
      async certify(candidates) {
        return candidates.map((candidate) =>
          candidate.puzzle.board === 'board-0'
            ? { kind: 'rejected' as const, reason: 'consensus-disagree' }
            : candidate,
        );
      },
    });

    const result = await runPuzzleGeneration(
      {
        kind: 'start',
        request: { family: 'tspin', seed: 'top-up', candidateBudget: 3, target: 1 },
      },
      runtime,
    );

    expect(result.records.map(({ disposition, reason }) => ({ disposition, reason }))).toEqual([
      { disposition: 'rejected', reason: 'consensus-disagree' },
      { disposition: 'accepted', reason: undefined },
    ]);
    expect(result.preview.puzzles.map((candidate) => candidate.board)).toEqual(['board-1']);
  });
});
