/** Types for a puzzle-making run. */

import { isPiece, isPuzzleTag } from '@trainer/core';
import type { NewPuzzle } from '@trainer/data';

import {
  type GenerationTelemetryRecorder,
  type GenerationTelemetrySnapshot,
  isGenerationTelemetrySnapshot,
} from './generation-telemetry.js';

export interface GenerationRequest {
  family: string;
  seed: string;
  candidateBudget: number;
  target?: number;
}

export interface GenerationCompatibility {
  familyPolicy: string;
  engine: string;
  ranking: string;
  geometry: string;
}

export interface GenerationBankSnapshot {
  identity: string;
  payload: unknown;
}

export interface GenerationCandidate<Evidence = unknown> {
  kind: 'candidate';
  puzzle: NewPuzzle;
  evidence?: Evidence;
}

/** A rejection produced before serial admission. */
export interface GenerationWorkRejection<Evidence = unknown> {
  kind: 'rejected';
  reason: string;
  evidence?: Evidence;
}

export type GenerationWorkResult<Evidence = unknown> =
  | GenerationCandidate<Evidence>
  | GenerationWorkRejection<Evidence>;

export type GenerationAdmission<Evidence = unknown> =
  | { kind: 'accepted'; puzzle: NewPuzzle; evidence?: Evidence }
  | { kind: 'rejected'; reason: string; evidence?: Evidence };

export type GenerationAccepted<Evidence = unknown> = Extract<
  GenerationAdmission<Evidence>,
  { kind: 'accepted' }
>;

export interface GenerationRecord<Evidence = unknown> {
  index: number;
  disposition: 'accepted' | 'rejected';
  puzzle?: NewPuzzle;
  evidence?: Evidence;
  reason?: string;
}

export interface GenerationProgressEvent {
  kind: 'progress';
  processed: number;
  rejected: number;
  wouldInsert: number;
  inserted: 0;
  telemetry?: GenerationTelemetrySnapshot;
}

export interface GenerationWorkingEvent {
  kind: 'working';
  phase: 'preflight';
  telemetry?: GenerationTelemetrySnapshot;
}

export interface GenerationPreviewReadyEvent {
  kind: 'preview-ready';
  identity: string;
  wouldInsert: number;
  inserted: 0;
  telemetry?: GenerationTelemetrySnapshot;
}

export type GenerationEvent =
  | GenerationWorkingEvent
  | GenerationProgressEvent
  | GenerationPreviewReadyEvent;

export interface GenerationPreview {
  identity: string;
  puzzles: NewPuzzle[];
  path?: string;
}

export interface GenerationArtifact<Evidence = unknown> {
  schemaVersion: 1;
  runId: string;
  request: GenerationRequest;
  compatibility: GenerationCompatibility;
  bankSnapshot: GenerationBankSnapshot;
  status: 'running' | 'interrupted' | 'preview-ready';
  nextCandidateIndex: number;
  records: GenerationRecord<Evidence>[];
  events: GenerationEvent[];
  preview: GenerationPreview;
}

/** Start and resume are tagged so callers cannot accidentally mix their inputs. */
export type GenerationCommand =
  | { kind: 'start'; request: GenerationRequest }
  | { kind: 'resume'; runId: string };

export interface GenerationArtifactStore<Evidence = unknown> {
  create(artifact: GenerationArtifact<Evidence>): Promise<void>;
  load(runId: string): Promise<GenerationArtifact<Evidence>>;
  save(artifact: GenerationArtifact<Evidence>): Promise<void>;
  writePreview(runId: string, preview: GenerationPreview): Promise<string>;
}

export interface GenerationRuntime<Evidence = unknown> {
  workerCount: number;
  store: GenerationArtifactStore<Evidence>;
  compatibility(): Promise<GenerationCompatibility>;
  loadBankSnapshot(): Promise<GenerationBankSnapshot>;
  work(
    index: number,
    random: () => number,
    workerIndex: number,
    request: GenerationRequest,
  ): Promise<GenerationWorkResult<Evidence>>;
  admit(
    candidate: GenerationCandidate<Evidence>,
  ): GenerationAdmission<Evidence> | Promise<GenerationAdmission<Evidence>>;
  certify?(
    candidates: readonly GenerationAccepted<Evidence>[],
  ): Promise<GenerationAdmission<Evidence>[]>;
  restore?(artifact: GenerationArtifact<Evidence>): void | Promise<void>;
  emit?(event: GenerationEvent): void;
  close?(): Promise<void>;
}

export interface GenerationRunOptions {
  signal?: AbortSignal;
  progressIntervalMs?: number;
  telemetry?: GenerationTelemetryRecorder;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isPlacement(value: unknown): boolean {
  return (
    isObject(value) &&
    typeof value.rotation === 'number' &&
    typeof value.col === 'number' &&
    (value.row === undefined || typeof value.row === 'number')
  );
}

function isMetrics(value: unknown): boolean {
  return (
    isObject(value) &&
    Array.isArray(value.columnHeights) &&
    value.columnHeights.length === 10 &&
    value.columnHeights.every((height) => typeof height === 'number') &&
    typeof value.aggregateHeight === 'number' &&
    typeof value.maxHeight === 'number' &&
    typeof value.bumpiness === 'number' &&
    typeof value.holes === 'number'
  );
}

function isComboTable(value: unknown): boolean {
  return (
    isObject(value) &&
    typeof value.total === 'number' &&
    Array.isArray(value.entries) &&
    value.entries.every(
      (entry) =>
        isObject(entry) &&
        typeof entry.rot1 === 'number' &&
        typeof entry.col1 === 'number' &&
        typeof entry.rot2 === 'number' &&
        typeof entry.col2 === 'number' &&
        typeof entry.score === 'number' &&
        (entry.boardKey === undefined ||
          (typeof entry.boardKey === 'string' && /^[01]{200}$/.test(entry.boardKey))),
    )
  );
}

function isPartialGlicko(value: unknown): boolean {
  return (
    isObject(value) &&
    ['rating', 'deviation', 'volatility'].every(
      (key) => value[key] === undefined || typeof value[key] === 'number',
    )
  );
}

function isPuzzle(value: unknown): value is NewPuzzle {
  return (
    isObject(value) &&
    typeof value.board === 'string' &&
    /^[01]{200}$/.test(value.board) &&
    isPiece(value.piece1) &&
    isPiece(value.piece2) &&
    Array.isArray(value.optimalLine) &&
    value.optimalLine.length === 2 &&
    value.optimalLine.every(isPlacement) &&
    isMetrics(value.optimalMetrics) &&
    (value.glicko === undefined || isPartialGlicko(value.glicko)) &&
    (value.colors === undefined ||
      (typeof value.colors === 'string' && /^[0-3]{200}$/.test(value.colors))) &&
    (value.combos === undefined || isComboTable(value.combos)) &&
    (value.tags === undefined ||
      (Array.isArray(value.tags) && value.tags.every((tag) => isPuzzleTag(tag)))) &&
    (value.markers === undefined ||
      (Array.isArray(value.markers) &&
        value.markers.every((marker) => typeof marker === 'string'))) &&
    (value.acceptCount === undefined || typeof value.acceptCount === 'number') &&
    (value.margin === undefined || typeof value.margin === 'number')
  );
}

function isEvent(value: unknown): value is GenerationEvent {
  if (!isObject(value) || typeof value.kind !== 'string') return false;
  if (value.telemetry !== undefined && !isGenerationTelemetrySnapshot(value.telemetry)) {
    return false;
  }
  if (value.kind === 'working') return value.phase === 'preflight';
  if (value.kind === 'preview-ready') {
    return (
      typeof value.identity === 'string' &&
      typeof value.wouldInsert === 'number' &&
      value.inserted === 0
    );
  }
  return (
    value.kind === 'progress' &&
    typeof value.processed === 'number' &&
    typeof value.rejected === 'number' &&
    typeof value.wouldInsert === 'number' &&
    value.inserted === 0
  );
}

/** Someone may have edited the file, so check it. */
export function isGenerationArtifact<Evidence>(
  value: unknown,
  isEvidence: (candidate: unknown) => candidate is Evidence,
): value is GenerationArtifact<Evidence> {
  if (!isObject(value) || value.schemaVersion !== 1 || typeof value.runId !== 'string')
    return false;
  if (!isObject(value.request) || typeof value.request.family !== 'string') return false;
  if (
    typeof value.request.seed !== 'string' ||
    typeof value.request.candidateBudget !== 'number' ||
    !Number.isSafeInteger(value.request.candidateBudget) ||
    value.request.candidateBudget <= 0 ||
    (value.request.target !== undefined &&
      (typeof value.request.target !== 'number' ||
        !Number.isSafeInteger(value.request.target) ||
        value.request.target <= 0))
  ) {
    return false;
  }
  if (!isObject(value.compatibility) || !isObject(value.bankSnapshot)) return false;
  if (
    typeof value.compatibility.familyPolicy !== 'string' ||
    typeof value.compatibility.engine !== 'string' ||
    typeof value.compatibility.ranking !== 'string' ||
    typeof value.compatibility.geometry !== 'string' ||
    typeof value.bankSnapshot.identity !== 'string'
  ) {
    return false;
  }
  if (!['running', 'interrupted', 'preview-ready'].includes(String(value.status))) return false;
  if (typeof value.nextCandidateIndex !== 'number') return false;
  if (!Array.isArray(value.records) || !Array.isArray(value.events)) return false;
  if (
    !value.records.every(
      (record) =>
        isObject(record) &&
        typeof record.index === 'number' &&
        ['accepted', 'rejected'].includes(String(record.disposition)) &&
        (record.puzzle === undefined || isPuzzle(record.puzzle)) &&
        (record.reason === undefined || typeof record.reason === 'string') &&
        (record.evidence === undefined || isEvidence(record.evidence)),
    )
  ) {
    return false;
  }
  if (!value.events.every(isEvent)) return false;
  return (
    isObject(value.preview) &&
    typeof value.preview.identity === 'string' &&
    Array.isArray(value.preview.puzzles) &&
    value.preview.puzzles.every(isPuzzle) &&
    (value.preview.path === undefined || typeof value.preview.path === 'string')
  );
}
