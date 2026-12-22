/** Records how long each step takes and what it rejects. */

import type { StackRabbitOperation } from '../engine/index.js';

export const GENERATION_STAGE_NAMES = [
  'sourceConstruction',
  'preScreen',
  'sweep',
  'resolver',
  'dedup',
  'consensus',
  'recipe',
] as const;

export type GenerationStageName = (typeof GENERATION_STAGE_NAMES)[number];

export interface GenerationStageTelemetry {
  entered: number;
  passed: number;
  rejected: number;
  elapsedMs: number;
}

/** One run's machine-readable lifecycle and engine measurements. */
export interface GenerationTelemetrySnapshot {
  schemaVersion: 1;
  startupMs: number;
  steadyStateMs: number;
  engineStarts: number;
  engineRestarts: number;
  engineErrors: number;
  /** Candidate-level retries after a typed transient engine failure. */
  engineRetries?: number;
  /** Candidates rejected after recovery was unavailable or attempts were exhausted. */
  engineExhaustions?: number;
  engineFailureOperations?: Partial<Record<StackRabbitOperation, number>>;
  stages: Record<GenerationStageName, GenerationStageTelemetry>;
}

function emptyStages(): Record<GenerationStageName, GenerationStageTelemetry> {
  const stage = (): GenerationStageTelemetry => ({
    entered: 0,
    passed: 0,
    rejected: 0,
    elapsedMs: 0,
  });
  return {
    sourceConstruction: stage(),
    preScreen: stage(),
    sweep: stage(),
    resolver: stage(),
    dedup: stage(),
    consensus: stage(),
    recipe: stage(),
  };
}

export class GenerationTelemetryRecorder {
  private startupMs = 0;
  private steadyStateMs = 0;
  private steadyStateStartedAt: number | null = null;
  private engineStarts = 0;
  private engineRestarts = 0;
  private engineErrors = 0;
  private engineRetries = 0;
  private engineExhaustions = 0;
  private readonly engineFailureOperations: Partial<Record<StackRabbitOperation, number>> = {};
  private readonly stages = emptyStages();

  constructor(private readonly now: () => number = () => performance.now()) {}

  /** Measures startup work before the first candidate wave begins. */
  async measureStartup<T>(operation: () => Promise<T>): Promise<T> {
    const startedAt = this.now();
    try {
      return await operation();
    } finally {
      this.startupMs += this.now() - startedAt;
    }
  }

  /** Calling the function it returns twice is fine. */
  beginSteadyState(): () => void {
    if (this.steadyStateStartedAt !== null) throw new Error('Steady-state timing already active');
    this.steadyStateStartedAt = this.now();
    let stopped = false;
    return () => {
      if (stopped || this.steadyStateStartedAt === null) return;
      this.steadyStateMs += this.now() - this.steadyStateStartedAt;
      this.steadyStateStartedAt = null;
      stopped = true;
    };
  }

  async measure<T>(stage: GenerationStageName, operation: () => T | Promise<T>): Promise<T> {
    const startedAt = this.now();
    try {
      return await operation();
    } finally {
      this.stages[stage].elapsedMs += this.now() - startedAt;
    }
  }

  recordStage(stage: GenerationStageName, passed: number, rejected: number): void {
    const measurement = this.stages[stage];
    measurement.entered += passed + rejected;
    measurement.passed += passed;
    measurement.rejected += rejected;
  }

  recordEngineRecoveryError(operation: StackRabbitOperation, count = 1): void {
    this.engineErrors += count;
    this.engineFailureOperations[operation] =
      (this.engineFailureOperations[operation] ?? 0) + count;
  }

  /** Adds candidate operations replayed after a typed engine failure. */
  recordEngineRetry(count = 1): void {
    this.engineRetries += count;
  }

  recordEngineExhaustion(count = 1): void {
    this.engineExhaustions += count;
  }

  recordEngineLifecycle(starts: number, restarts: number): void {
    this.engineStarts += starts;
    this.engineRestarts += restarts;
  }

  snapshot(): GenerationTelemetrySnapshot {
    const activeSteadyStateMs =
      this.steadyStateStartedAt === null ? 0 : this.now() - this.steadyStateStartedAt;
    return {
      schemaVersion: 1,
      startupMs: this.startupMs,
      steadyStateMs: this.steadyStateMs + activeSteadyStateMs,
      engineStarts: this.engineStarts,
      engineRestarts: this.engineRestarts,
      engineErrors: this.engineErrors,
      engineRetries: this.engineRetries,
      engineExhaustions: this.engineExhaustions,
      engineFailureOperations: { ...this.engineFailureOperations },
      stages: structuredClone(this.stages),
    };
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isStageTelemetry(value: unknown): value is GenerationStageTelemetry {
  return (
    value !== null &&
    typeof value === 'object' &&
    'entered' in value &&
    typeof value.entered === 'number' &&
    'passed' in value &&
    typeof value.passed === 'number' &&
    'rejected' in value &&
    typeof value.rejected === 'number' &&
    'elapsedMs' in value &&
    typeof value.elapsedMs === 'number'
  );
}

export function isGenerationTelemetrySnapshot(
  value: unknown,
): value is GenerationTelemetrySnapshot {
  if (
    !isObject(value) ||
    value.schemaVersion !== 1 ||
    typeof value.startupMs !== 'number' ||
    typeof value.steadyStateMs !== 'number' ||
    typeof value.engineStarts !== 'number' ||
    typeof value.engineRestarts !== 'number' ||
    typeof value.engineErrors !== 'number' ||
    (value.engineRetries !== undefined && typeof value.engineRetries !== 'number') ||
    (value.engineExhaustions !== undefined && typeof value.engineExhaustions !== 'number') ||
    (value.engineFailureOperations !== undefined &&
      (!isObject(value.engineFailureOperations) ||
        Object.values(value.engineFailureOperations).some((count) => typeof count !== 'number'))) ||
    !isObject(value.stages)
  ) {
    return false;
  }
  const stages = value.stages;
  return GENERATION_STAGE_NAMES.every((stage) => isStageTelemetry(stages[stage]));
}
