/** Works out if a run can be resumed, or if something it depends on has changed. */

import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';

import { VERSION as CORE_VERSION } from '@trainer/core';

import { REPO_ROOT } from '../gen-harness.js';
import { generationIdentity } from './identity.js';
import type { GenerationCompatibility } from './model.js';
import type { GenerationFamily } from './production-runtime.js';

async function filesUnder(path: string): Promise<string[]> {
  const info = await stat(path);
  if (info.isFile()) return [path];
  const entries = await readdir(path, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => filesUnder(join(path, entry.name))));
  return nested.flat().sort();
}

async function hashPaths(paths: readonly string[]): Promise<string> {
  const hash = createHash('sha256');
  for (const root of paths) {
    const files = (await filesUnder(root)).filter((file) => !file.endsWith('.test.ts'));
    for (const file of files) {
      hash.update(relative(REPO_ROOT, file).replaceAll('\\', '/'));
      for await (const chunk of createReadStream(file)) {
        if (typeof chunk !== 'string' && !(chunk instanceof Uint8Array)) {
          throw new Error(`Unexpected source chunk while hashing ${file}`);
        }
        hash.update(chunk);
      }
    }
  }
  return hash.digest('hex');
}

export async function productionGenerationCompatibility(
  family: Pick<GenerationFamily<unknown>, 'identity' | 'name'>,
): Promise<GenerationCompatibility> {
  const [familySource, engine, ranking] = await Promise.all([
    hashPaths([
      join(REPO_ROOT, 'generator', 'src', 'banks', 'rand.ts'),
      join(REPO_ROOT, 'generator', 'src', 'banks', 'spin-seed-gen.ts'),
      join(REPO_ROOT, 'generator', 'src', 'banks', 'stack-shape.ts'),
      join(REPO_ROOT, 'generator', 'src', 'buried-pocket.ts'),
      join(REPO_ROOT, 'generator', 'src', 'forced-spin.ts'),
      join(REPO_ROOT, 'generator', 'src', 'spintuck-board.ts'),
      join(REPO_ROOT, 'generator', 'src', 'sz-dig-board.ts'),
      join(REPO_ROOT, 'generator', 'src', 'varied-board.ts'),
      join(REPO_ROOT, 'generator', 'src', 'vits-board.ts'),
      join(REPO_ROOT, 'generator', 'src', 'selfplay', 'self-play.ts'),
      join(REPO_ROOT, 'generator', 'src', 'selfplay', 'tuck-aware-board.ts'),
      join(REPO_ROOT, 'generator', 'src', 'engine', 'client.ts'),
      join(REPO_ROOT, 'generator', 'src', 'pipeline'),
      join(REPO_ROOT, 'generator', 'src', 'puzzle-generation', 'bank-snapshot.ts'),
      join(REPO_ROOT, 'generator', 'src', 'puzzle-generation', 'identity.ts'),
      join(REPO_ROOT, 'generator', 'src', 'puzzle-generation', 'lifecycle.ts'),
      join(REPO_ROOT, 'generator', 'src', 'puzzle-generation', 'production-runtime.ts'),
      join(REPO_ROOT, 'generator', 'src', 'puzzle-generation', 'families'),
    ]),
    hashPaths([
      join(REPO_ROOT, 'engines', 'stackrabbit', 'built', 'src'),
      join(REPO_ROOT, 'engines', 'stackrabbit', 'build', 'Release', 'cRabbit.node'),
    ]),
    hashPaths([
      join(REPO_ROOT, 'engines', 'betatetris', 'consensus.py'),
      join(REPO_ROOT, 'engines', 'betatetris', 'models', 'model-v1.0.0-normal.pth'),
    ]),
  ]);
  return {
    familyPolicy: generationIdentity({
      family: family.name,
      declared: family.identity,
      source: familySource,
    }),
    engine,
    ranking,
    geometry: generationIdentity({
      declared: CORE_VERSION,
      source: await hashPaths([join(REPO_ROOT, 'packages', 'core', 'src')]),
    }),
  };
}
