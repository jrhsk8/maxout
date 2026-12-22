/** Saves a run to disk as it goes. */

import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import type {
  GenerationArtifact,
  GenerationArtifactStore,
  GenerationEvent,
  GenerationPreview,
  GenerationRecord,
} from './model.js';
import { isGenerationArtifact } from './model.js';
import { median, percentile } from './statistics.js';

const CHECKPOINT_PATTERN = /^checkpoint-(\d{6})\.json$/;
const DELTA_PATTERN = /^delta-(\d{6})\.json$/;
const MANIFEST_NAME = 'manifest.json';
const SNAPSHOT_DIRECTORY = 'bank-snapshots';

interface GenerationRunManifest {
  storageSchemaVersion: 2;
  bankSnapshotIdentity: string;
  bankSnapshotDigest: string;
  artifact: Record<string, unknown>;
}

interface GenerationRunDelta<Evidence> {
  storageSchemaVersion: 2;
  sequence: number;
  recordStart: number;
  records: GenerationRecord<Evidence>[];
  eventStart: number;
  events: GenerationEvent[];
  status: GenerationArtifact['status'];
  nextCandidateIndex: number;
  preview: GenerationPreview;
}

interface RunCursor {
  sequence: number;
  recordCount: number;
  eventCount: number;
  immutableIdentity: string;
}

interface MutablePersistenceMetrics {
  snapshotBytesWritten: number;
  checkpointBytesWritten: number;
  previewBytesWritten: number;
  createMs: number;
  loadMs: number;
  saveMs: number[];
  previewMs: number;
}

export interface GenerationPersistenceMetrics {
  schemaVersion: 1;
  snapshotBytesWritten: number;
  checkpointBytesWritten: number;
  previewBytesWritten: number;
  totalBytesWritten: number;
  createMs: number;
  loadMs: number;
  saveCount: number;
  saveDurationsMs: number[];
  totalSaveMs: number;
  medianSaveMs: number;
  p95SaveMs: number;
  previewMs: number;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasErrorCode(error: unknown, code: string): boolean {
  return isObject(error) && error.code === code;
}

function assertSafePathPart(value: string, label: string): void {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error(`Invalid ${label}: ${value}`);
}

function checkpointName(version: number): string {
  return `checkpoint-${String(version).padStart(6, '0')}.json`;
}

function deltaName(sequence: number): string {
  return `delta-${String(sequence).padStart(6, '0')}.json`;
}

async function numberedFiles(directory: string, pattern: RegExp): Promise<number[]> {
  const names = await readdir(directory);
  return names
    .flatMap((name) => {
      const match = pattern.exec(name);
      return match ? [Number(match[1])] : [];
    })
    .sort((left, right) => left - right);
}

function json(value: unknown, pretty = false): string {
  return `${JSON.stringify(value, null, pretty ? 2 : undefined)}\n`;
}

function byteLength(contents: string): number {
  return Buffer.byteLength(contents, 'utf8');
}

function contentDigest(contents: string): string {
  return createHash('sha256').update(contents).digest('hex');
}

function immutableIdentity(artifact: GenerationArtifact<unknown>): string {
  return JSON.stringify({
    schemaVersion: artifact.schemaVersion,
    runId: artifact.runId,
    request: artifact.request,
    compatibility: artifact.compatibility,
    bankSnapshot: artifact.bankSnapshot.identity,
  });
}

async function publishExclusive(path: string, contents: string): Promise<boolean> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = join(dirname(path), `.${basename(path)}.${randomUUID()}.pending`);
  await writeFile(temporary, contents, { encoding: 'utf8', flag: 'wx' });
  try {
    await link(temporary, path);
    return true;
  } catch (error) {
    if (hasErrorCode(error, 'EEXIST')) return false;
    throw error;
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}

async function publishIdentical(path: string, contents: string): Promise<boolean> {
  if (await publishExclusive(path, contents)) return true;
  const existing = await readFile(path, 'utf8').catch(() => null);
  if (existing !== contents) throw new Error(`Immutable generation artifact collision: ${path}`);
  return false;
}

function isManifest(value: unknown): value is GenerationRunManifest {
  return (
    isObject(value) &&
    value.storageSchemaVersion === 2 &&
    typeof value.bankSnapshotIdentity === 'string' &&
    typeof value.bankSnapshotDigest === 'string' &&
    isObject(value.artifact)
  );
}

function isDelta(value: unknown): value is GenerationRunDelta<unknown> {
  return (
    isObject(value) &&
    value.storageSchemaVersion === 2 &&
    Number.isSafeInteger(value.sequence) &&
    Number.isSafeInteger(value.recordStart) &&
    Array.isArray(value.records) &&
    Number.isSafeInteger(value.eventStart) &&
    Array.isArray(value.events) &&
    ['running', 'interrupted', 'preview-ready'].includes(String(value.status)) &&
    Number.isSafeInteger(value.nextCandidateIndex) &&
    isObject(value.preview)
  );
}

export class FileGenerationArtifactStore<Evidence> implements GenerationArtifactStore<Evidence> {
  private readonly cursors = new Map<string, RunCursor>();
  private readonly measurements: MutablePersistenceMetrics = {
    snapshotBytesWritten: 0,
    checkpointBytesWritten: 0,
    previewBytesWritten: 0,
    createMs: 0,
    loadMs: 0,
    saveMs: [],
    previewMs: 0,
  };

  constructor(
    private readonly root: string,
    private readonly isEvidence: (value: unknown) => value is Evidence,
    private readonly now: () => number = () => performance.now(),
  ) {}

  private runDirectory(runId: string): string {
    assertSafePathPart(runId, 'generation run id');
    return join(this.root, runId);
  }

  private snapshotPath(identity: string): string {
    assertSafePathPart(identity, 'generation bank snapshot identity');
    return join(this.root, SNAPSHOT_DIRECTORY, `${identity}.json`);
  }

  private cursor(artifact: GenerationArtifact<Evidence>, sequence: number): RunCursor {
    return {
      sequence,
      recordCount: artifact.records.length,
      eventCount: artifact.events.length,
      immutableIdentity: immutableIdentity(artifact),
    };
  }

  private async assertRunDoesNotExist(runId: string): Promise<void> {
    const names = await readdir(this.runDirectory(runId)).catch((error) => {
      if (hasErrorCode(error, 'ENOENT')) return [];
      throw error;
    });
    if (names.some((name) => !/^\..+\.pending$/.test(name))) {
      throw new Error(`Generation run already exists: ${runId}`);
    }
  }

  private async writeSnapshot(artifact: GenerationArtifact<Evidence>): Promise<void> {
    const contents = json(artifact.bankSnapshot);
    if (await publishIdentical(this.snapshotPath(artifact.bankSnapshot.identity), contents)) {
      this.measurements.snapshotBytesWritten += byteLength(contents);
    }
  }

  private async writeManifest(artifact: GenerationArtifact<Evidence>): Promise<void> {
    const { bankSnapshot, ...storedArtifact } = artifact;
    const manifest = {
      storageSchemaVersion: 2,
      bankSnapshotIdentity: bankSnapshot.identity,
      bankSnapshotDigest: contentDigest(json(bankSnapshot)),
      artifact: structuredClone(storedArtifact),
    };
    const contents = json(manifest);
    const path = join(this.runDirectory(artifact.runId), MANIFEST_NAME);
    if (!(await publishExclusive(path, contents))) {
      throw new Error(`Generation run already exists: ${artifact.runId}`);
    }
    this.measurements.checkpointBytesWritten += byteLength(contents);
    this.cursors.set(artifact.runId, this.cursor(artifact, 0));
  }

  private async loadManifest(runId: string): Promise<GenerationArtifact<Evidence> | null> {
    const directory = this.runDirectory(runId);
    const rawManifest = await readFile(join(directory, MANIFEST_NAME), 'utf8').catch((error) => {
      if (hasErrorCode(error, 'ENOENT')) return null;
      throw error;
    });
    if (rawManifest === null) return null;
    let manifestValue: unknown;
    try {
      manifestValue = JSON.parse(rawManifest);
    } catch (error) {
      throw new Error(`Invalid generation run manifest: ${runId}`, { cause: error });
    }
    if (!isManifest(manifestValue)) throw new Error(`Invalid generation run manifest: ${runId}`);
    const manifest = manifestValue;
    let bankSnapshot: unknown;
    let rawBankSnapshot: string;
    try {
      rawBankSnapshot = await readFile(this.snapshotPath(manifest.bankSnapshotIdentity), 'utf8');
      bankSnapshot = JSON.parse(rawBankSnapshot);
    } catch (error) {
      throw new Error(
        `Missing or corrupt generation bank snapshot: ${manifest.bankSnapshotIdentity}`,
        {
          cause: error,
        },
      );
    }
    if (
      !isObject(bankSnapshot) ||
      bankSnapshot.identity !== manifest.bankSnapshotIdentity ||
      contentDigest(rawBankSnapshot) !== manifest.bankSnapshotDigest ||
      !('payload' in bankSnapshot)
    ) {
      throw new Error(
        `Missing or corrupt generation bank snapshot: ${manifest.bankSnapshotIdentity}`,
      );
    }
    const initialArtifact: unknown = {
      ...structuredClone(manifest.artifact),
      bankSnapshot: {
        identity: manifest.bankSnapshotIdentity,
        payload: structuredClone(bankSnapshot.payload),
      },
    };
    if (
      !isGenerationArtifact(initialArtifact, this.isEvidence) ||
      initialArtifact.runId !== runId
    ) {
      throw new Error(`Invalid generation artifact reconstructed for run: ${runId}`);
    }
    let artifact = initialArtifact;
    const sequences = await numberedFiles(directory, DELTA_PATTERN);
    let expectedSequence = 1;
    for (const sequence of sequences) {
      if (sequence !== expectedSequence) {
        throw new Error(`Generation delta sequence gap in ${runId}: expected ${expectedSequence}`);
      }
      let value: unknown;
      const path = join(directory, deltaName(sequence));
      try {
        value = JSON.parse(await readFile(path, 'utf8'));
      } catch (error) {
        if (sequence === sequences.at(-1)) {
          await rename(path, `${path}.${randomUUID()}.incomplete`);
          break;
        }
        throw new Error(`Corrupt generation delta ${sequence} in ${runId}`, { cause: error });
      }
      if (!isDelta(value)) {
        throw new Error(`Corrupt generation delta ${sequence} in ${runId}`);
      }
      const delta = value;
      if (
        delta.sequence !== sequence ||
        delta.recordStart !== artifact.records.length ||
        delta.eventStart !== artifact.events.length
      ) {
        throw new Error(`Generation delta ${sequence} does not extend ${runId}`);
      }
      const extendedArtifact: unknown = {
        ...artifact,
        records: [...artifact.records, ...structuredClone(delta.records)],
        events: [...artifact.events, ...structuredClone(delta.events)],
        status: delta.status,
        nextCandidateIndex: delta.nextCandidateIndex,
        preview: structuredClone(delta.preview),
      };
      if (!isGenerationArtifact(extendedArtifact, this.isEvidence)) {
        throw new Error(`Corrupt generation delta ${sequence} in ${runId}`);
      }
      artifact = extendedArtifact;
      expectedSequence++;
    }
    this.cursors.set(runId, this.cursor(artifact, expectedSequence - 1));
    return artifact;
  }

  private async loadLegacy(runId: string): Promise<GenerationArtifact<Evidence>> {
    const directory = this.runDirectory(runId);
    const versions = (await numberedFiles(directory, CHECKPOINT_PATTERN)).reverse();
    for (const version of versions) {
      let artifact: unknown;
      try {
        artifact = JSON.parse(await readFile(join(directory, checkpointName(version)), 'utf8'));
      } catch {
        // The old version could leave half a file if it was stopped.
        continue;
      }
      if (isGenerationArtifact(artifact, this.isEvidence) && artifact.runId === runId) {
        await this.writeSnapshot(artifact);
        await this.writeManifest(artifact);
        return artifact;
      }
    }
    throw new Error(`No valid checkpoint for generation run: ${runId}`);
  }

  async create(artifact: GenerationArtifact<Evidence>): Promise<void> {
    const startedAt = this.now();
    const runId = artifact.runId;
    try {
      if (!isGenerationArtifact(artifact, this.isEvidence)) {
        throw new Error(`Invalid generation artifact for run: ${runId}`);
      }
      await this.assertRunDoesNotExist(runId);
      await mkdir(this.runDirectory(artifact.runId), { recursive: true });
      await this.writeSnapshot(artifact);
      await this.writeManifest(artifact);
    } finally {
      this.measurements.createMs += this.now() - startedAt;
    }
  }

  async load(runId: string): Promise<GenerationArtifact<Evidence>> {
    const startedAt = this.now();
    try {
      return (await this.loadManifest(runId)) ?? (await this.loadLegacy(runId));
    } finally {
      this.measurements.loadMs += this.now() - startedAt;
    }
  }

  async save(artifact: GenerationArtifact<Evidence>): Promise<void> {
    const startedAt = this.now();
    try {
      let cursor = this.cursors.get(artifact.runId);
      if (!cursor) {
        await this.load(artifact.runId);
        cursor = this.cursors.get(artifact.runId);
      }
      while (true) {
        if (!cursor || cursor.immutableIdentity !== immutableIdentity(artifact)) {
          throw new Error(`Generation run identity changed before save: ${artifact.runId}`);
        }
        if (
          artifact.records.length < cursor.recordCount ||
          artifact.events.length < cursor.eventCount
        ) {
          throw new Error(`Generation run history shrank before save: ${artifact.runId}`);
        }
        const sequence = cursor.sequence + 1;
        const delta: GenerationRunDelta<Evidence> = {
          storageSchemaVersion: 2,
          sequence,
          recordStart: cursor.recordCount,
          records: structuredClone(artifact.records.slice(cursor.recordCount)),
          eventStart: cursor.eventCount,
          events: structuredClone(artifact.events.slice(cursor.eventCount)),
          status: artifact.status,
          nextCandidateIndex: artifact.nextCandidateIndex,
          preview: structuredClone(artifact.preview),
        };
        const contents = json(delta);
        const path = join(this.runDirectory(artifact.runId), deltaName(sequence));
        if (!(await publishExclusive(path, contents))) {
          throw new Error(`Generation delta already exists: ${path}`);
        }
        this.measurements.checkpointBytesWritten += byteLength(contents);
        cursor = {
          sequence,
          recordCount: delta.recordStart + delta.records.length,
          eventCount: delta.eventStart + delta.events.length,
          immutableIdentity: cursor.immutableIdentity,
        };
        this.cursors.set(artifact.runId, cursor);
        if (
          artifact.records.length === cursor.recordCount &&
          artifact.events.length === cursor.eventCount
        ) {
          break;
        }
      }
    } finally {
      this.measurements.saveMs.push(this.now() - startedAt);
    }
  }

  async writePreview(runId: string, preview: GenerationPreview): Promise<string> {
    const startedAt = this.now();
    try {
      const path = join(this.runDirectory(runId), `${runId}-${preview.identity}.preview.json`);
      const contents = json(preview.puzzles, true);
      if (await publishIdentical(path, contents)) {
        this.measurements.previewBytesWritten += byteLength(contents);
      }
      return path;
    } finally {
      this.measurements.previewMs += this.now() - startedAt;
    }
  }

  metrics(): GenerationPersistenceMetrics {
    const saveMs = [...this.measurements.saveMs];
    const totalSaveMs = saveMs.reduce((sum, value) => sum + value, 0);
    const totalBytesWritten =
      this.measurements.snapshotBytesWritten +
      this.measurements.checkpointBytesWritten +
      this.measurements.previewBytesWritten;
    return {
      schemaVersion: 1,
      snapshotBytesWritten: this.measurements.snapshotBytesWritten,
      checkpointBytesWritten: this.measurements.checkpointBytesWritten,
      previewBytesWritten: this.measurements.previewBytesWritten,
      totalBytesWritten,
      createMs: this.measurements.createMs,
      loadMs: this.measurements.loadMs,
      saveCount: saveMs.length,
      saveDurationsMs: saveMs,
      totalSaveMs,
      medianSaveMs: median(saveMs),
      p95SaveMs: percentile(saveMs, 0.95),
      previewMs: this.measurements.previewMs,
    };
  }
}
