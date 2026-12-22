/** Starts and resumes a run, saves progress, and writes the preview. */

import { generationIdentity, randomForCandidate } from './identity.js';
import type {
  GenerationAccepted,
  GenerationAdmission,
  GenerationArtifact,
  GenerationCommand,
  GenerationPreviewReadyEvent,
  GenerationProgressEvent,
  GenerationRecord,
  GenerationRunOptions,
  GenerationRuntime,
  GenerationWorkRejection,
} from './model.js';

function progress<Evidence>(
  artifact: GenerationArtifact<Evidence>,
  acceptedCount = artifact.records.filter((record) => record.disposition === 'accepted').length,
  options: GenerationRunOptions = {},
): GenerationProgressEvent {
  return {
    kind: 'progress',
    processed: artifact.records.length,
    rejected: artifact.records.length - acceptedCount,
    wouldInsert: acceptedCount,
    inserted: 0,
    ...(options.telemetry ? { telemetry: options.telemetry.snapshot() } : {}),
  };
}

async function initialArtifact<Evidence>(
  request: Extract<GenerationCommand, { kind: 'start' }>['request'],
  runtime: GenerationRuntime<Evidence>,
): Promise<GenerationArtifact<Evidence>> {
  const [compatibility, bankSnapshot] = await Promise.all([
    runtime.compatibility(),
    runtime.loadBankSnapshot(),
  ]);
  const runId = generationIdentity({
    request,
    compatibility,
    bankSnapshot: bankSnapshot.identity,
  }).slice(0, 24);
  return {
    schemaVersion: 1,
    runId,
    request,
    compatibility,
    bankSnapshot,
    status: 'running',
    nextCandidateIndex: 0,
    records: [],
    events: [],
    preview: { identity: '', puzzles: [] },
  };
}

async function loadArtifact<Evidence>(
  command: GenerationCommand,
  runtime: GenerationRuntime<Evidence>,
): Promise<GenerationArtifact<Evidence>> {
  if (command.kind === 'start') {
    const artifact = await initialArtifact(command.request, runtime);
    await runtime.store.create(artifact);
    return artifact;
  }

  const artifact = await runtime.store.load(command.runId);
  const compatibility = await runtime.compatibility();
  if (generationIdentity(compatibility) !== generationIdentity(artifact.compatibility)) {
    throw new Error(`Cannot resume ${command.runId}: generation compatibility changed`);
  }
  await runtime.restore?.(artifact);
  artifact.status = 'running';
  return artifact;
}

function record<Evidence>(
  index: number,
  result: GenerationWorkRejection<Evidence> | GenerationAdmission<Evidence>,
): GenerationRecord<Evidence> {
  if (result.kind === 'accepted') {
    return {
      index,
      disposition: 'accepted',
      puzzle: result.puzzle,
      evidence: result.evidence,
    };
  }
  return {
    index,
    disposition: 'rejected',
    reason: result.reason,
    evidence: result.evidence,
  };
}

export async function runPuzzleGeneration<Evidence = unknown>(
  command: GenerationCommand,
  runtime: GenerationRuntime<Evidence>,
  options: GenerationRunOptions = {},
): Promise<GenerationArtifact<Evidence>> {
  let artifact: GenerationArtifact<Evidence> | undefined;
  const heartbeatProgress = (): void => {
    if (!artifact) {
      runtime.emit?.({
        kind: 'working',
        phase: 'preflight',
        ...(options.telemetry ? { telemetry: options.telemetry.snapshot() } : {}),
      });
      return;
    }
    const event = progress(artifact, undefined, options);
    artifact.events.push(event);
    runtime.emit?.(event);
  };
  const heartbeat = setInterval(heartbeatProgress, options.progressIntervalMs ?? 30_000);
  let stopSteadyState: (() => void) | undefined;

  try {
    artifact = options.telemetry
      ? await options.telemetry.measureStartup(() => loadArtifact(command, runtime))
      : await loadArtifact(command, runtime);
    stopSteadyState = options.telemetry?.beginSteadyState();
    let acceptedCount = artifact.records.filter((item) => item.disposition === 'accepted').length;
    runtime.emit?.(progress(artifact, acceptedCount, options));
    const target = artifact.request.target ?? artifact.request.candidateBudget;

    if (options.signal?.aborted) {
      artifact.status = 'interrupted';
      await runtime.store.save(artifact);
      return artifact;
    }

    while (
      artifact.nextCandidateIndex < artifact.request.candidateBudget &&
      acceptedCount < target
    ) {
      const remaining = artifact.request.candidateBudget - artifact.nextCandidateIndex;
      const waveSize = Math.min(Math.max(1, runtime.workerCount), remaining);
      const nextCandidateIndex = artifact.nextCandidateIndex;
      const request = artifact.request;
      const { family, seed } = request;
      const indexes = Array.from({ length: waveSize }, (_, offset) => nextCandidateIndex + offset);
      const results = await Promise.all(
        indexes.map((index, workerIndex) =>
          runtime.work(index, randomForCandidate(seed, family, index), workerIndex, request),
        ),
      );

      const decisions: Array<GenerationWorkRejection<Evidence> | GenerationAdmission<Evidence>> =
        [];
      for (const result of results) {
        decisions.push(result.kind === 'candidate' ? await runtime.admit(result) : result);
      }
      if (runtime.certify) {
        const accepted: GenerationAccepted<Evidence>[] = [];
        const positions: number[] = [];
        decisions.forEach((decision, position) => {
          if (decision.kind === 'accepted') {
            accepted.push(decision);
            positions.push(position);
          }
        });
        const certified = await runtime.certify(accepted);
        if (certified.length !== positions.length) {
          throw new Error('Generation certification returned the wrong number of decisions');
        }
        positions.forEach((position, certifiedIndex) => {
          decisions[position] = certified[certifiedIndex]!;
        });
      }

      for (let offset = 0; offset < indexes.length; offset++) {
        const index = indexes[offset]!;
        let decision = decisions[offset]!;
        if (decision.kind === 'accepted' && acceptedCount >= target) {
          decision = { kind: 'rejected', reason: 'target-surplus', evidence: decision.evidence };
        }
        artifact.records.push(record(index, decision));
        if (decision.kind === 'accepted') acceptedCount++;
        artifact.nextCandidateIndex = index + 1;
      }

      const event = progress(artifact, acceptedCount, options);
      artifact.events.push(event);
      runtime.emit?.(event);
      await runtime.store.save(artifact);

      if (options.signal?.aborted) {
        artifact.status = 'interrupted';
        await runtime.store.save(artifact);
        return artifact;
      }
    }

    const puzzles = artifact.records.flatMap((item) =>
      item.disposition === 'accepted' && item.puzzle ? [item.puzzle] : [],
    );
    artifact.preview = {
      identity: generationIdentity({
        request: artifact.request,
        compatibility: artifact.compatibility,
        bankSnapshot: artifact.bankSnapshot.identity,
        puzzles,
      }),
      puzzles,
    };
    artifact.status = 'preview-ready';
    const event: GenerationPreviewReadyEvent = {
      kind: 'preview-ready',
      identity: artifact.preview.identity,
      wouldInsert: puzzles.length,
      inserted: 0,
      ...(options.telemetry ? { telemetry: options.telemetry.snapshot() } : {}),
    };
    artifact.events.push(event);
    runtime.emit?.(event);
    artifact.preview.path = await runtime.store.writePreview(artifact.runId, artifact.preview);
    await runtime.store.save(artifact);
    return artifact;
  } catch (error) {
    if (artifact) {
      artifact.status = 'interrupted';
      // If this doesn't save, the last one is still there.
      await runtime.store.save(artifact).catch(() => undefined);
    }
    throw error;
  } finally {
    stopSteadyState?.();
    clearInterval(heartbeat);
    await runtime.close?.();
  }
}
