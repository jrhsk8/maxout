/**
 * Gives each puzzle try its own random numbers, so results don't depend on what order they run in.
 */

import { createHash } from 'node:crypto';

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function generationIdentity(value: unknown): string {
  return createHash('sha256').update(canonical(value)).digest('hex');
}

export function randomForCandidate(seed: string, family: string, index: number): () => number {
  let state = Number.parseInt(generationIdentity({ family, index, seed }).slice(0, 8), 16) || 1;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}
