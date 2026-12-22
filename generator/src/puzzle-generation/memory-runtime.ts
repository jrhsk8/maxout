/** Runs puzzle making with no engine or files, for tests. */

import type {
  GenerationAccepted,
  GenerationAdmission,
  GenerationArtifact,
  GenerationArtifactStore,
  GenerationBankSnapshot,
  GenerationCandidate,
  GenerationCompatibility,
  GenerationRuntime,
  GenerationWorkResult,
} from './model.js';

export interface MemoryGenerationRuntimeOptions<Evidence = unknown> {
  workerCount: number;
  compatibility: GenerationCompatibility;
  bankSnapshot: GenerationBankSnapshot;
  work(index: number, random: () => number): Promise<GenerationWorkResult<Evidence>>;
  admit(
    candidate: GenerationCandidate<Evidence>,
  ): GenerationAdmission<Evidence> | Promise<GenerationAdmission<Evidence>>;
  certify?(
    candidates: readonly GenerationAccepted<Evidence>[],
  ): Promise<GenerationAdmission<Evidence>[]>;
}

export class MemoryGenerationArtifactStore<
  Evidence = unknown,
> implements GenerationArtifactStore<Evidence> {
  private readonly artifacts = new Map<string, GenerationArtifact<Evidence>>();

  async create(artifact: GenerationArtifact<Evidence>): Promise<void> {
    if (this.artifacts.has(artifact.runId))
      throw new Error(`Run already exists: ${artifact.runId}`);
    this.artifacts.set(artifact.runId, structuredClone(artifact));
  }

  async load(runId: string): Promise<GenerationArtifact<Evidence>> {
    const artifact = this.artifacts.get(runId);
    if (!artifact) throw new Error(`Unknown generation run: ${runId}`);
    return structuredClone(artifact);
  }

  async save(artifact: GenerationArtifact<Evidence>): Promise<void> {
    this.artifacts.set(artifact.runId, structuredClone(artifact));
  }

  async writePreview(runId: string, preview: { identity: string }): Promise<string> {
    return `memory:${runId}/${preview.identity}`;
  }
}

export function createMemoryGenerationRuntime<Evidence = unknown>(
  options: MemoryGenerationRuntimeOptions<Evidence>,
): GenerationRuntime<Evidence> {
  return {
    workerCount: options.workerCount,
    store: new MemoryGenerationArtifactStore<Evidence>(),
    compatibility: async () => options.compatibility,
    loadBankSnapshot: async () => options.bankSnapshot,
    work: options.work,
    admit: options.admit,
    certify: options.certify,
  };
}
