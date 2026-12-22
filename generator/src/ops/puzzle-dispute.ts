/** Looks into a puzzle when a player says its answer is wrong. It never changes the puzzle. */

import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import type { Line, Placement } from '@trainer/core';

import {
  createManagedStackRabbit,
  createOpsDataAccess,
  loadRepoEnv,
  parseGeneratorArgs,
  runGeneratorMain,
} from '../gen-harness.js';
import {
  buildPuzzleDisputeEvidence,
  createRecoveringDisputeEngine,
  type PuzzleDisputeSource,
} from '../puzzle-dispute/index.js';

function placement(value: unknown, label: string): Placement {
  if (typeof value !== 'object' || value === null) throw new Error(`${label} must be an object`);
  const candidate = value as Record<string, unknown>;
  if (!Number.isInteger(candidate.rotation) || !Number.isInteger(candidate.col)) {
    throw new Error(`${label} needs integer rotation and col values`);
  }
  if (candidate.row !== undefined && !Number.isInteger(candidate.row)) {
    throw new Error(`${label}.row must be an integer when provided`);
  }
  return {
    rotation: candidate.rotation as number,
    col: candidate.col as number,
    ...(candidate.row === undefined ? {} : { row: candidate.row as number }),
  };
}

function parseLine(raw: string | undefined): Line | undefined {
  if (raw === undefined) return undefined;
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value) || value.length !== 2) {
    throw new Error('--line must be a JSON array with exactly two placements');
  }
  return [placement(value[0], 'line[0]'), placement(value[1], 'line[1]')];
}

async function main(): Promise<void> {
  loadRepoEnv();
  const cli = parseGeneratorArgs(process.argv.slice(2), {
    number: { type: 'number' },
    line: { type: 'string' },
    json: { type: 'string' },
    markdown: { type: 'string' },
  });
  if (!Number.isInteger(cli.number) || (cli.number ?? 0) <= 0) {
    throw new Error('--number must be a positive puzzle number');
  }
  const number = cli.number!;
  const { db } = createOpsDataAccess('service');
  const source: PuzzleDisputeSource = {
    loadReview: (requestedNumber) => db.getPuzzleReview(requestedNumber),
  };
  const managed = createManagedStackRabbit();
  try {
    if (!(await managed.ensureEngine())) {
      throw new Error(
        `StackRabbit engine not reachable: ${managed.diagnostic() ?? 'no diagnostic'}`,
      );
    }
    const result = await buildPuzzleDisputeEvidence(
      { number, disputedLine: parseLine(cli.line) },
      source,
      createRecoveringDisputeEngine(managed.engine, managed),
    );
    const jsonPath = resolve(cli.json ?? `puzzle-${number}-dispute.local.json`);
    await writeFile(jsonPath, `${JSON.stringify(result.packet, null, 2)}\n`, 'utf8');
    if (cli.markdown) await writeFile(resolve(cli.markdown), result.markdown, 'utf8');
    console.log(result.markdown);
    console.error(`Structured packet: ${jsonPath}`);
  } finally {
    managed.killEngine();
  }
}

runGeneratorMain(main);
