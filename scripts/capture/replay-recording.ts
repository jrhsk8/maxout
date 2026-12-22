/** Reads a console recording again and compares it to what was read at the time. */

import { readFileSync } from 'node:fs';

import { decodeRecording, replayRecording } from '../../apps/play/src/capture/capture-record.js';

async function main(): Promise<void> {
  const path = process.argv[2];
  if (!path) {
    console.error('usage: npx tsx scripts/capture/replay-recording.ts <recording.json>');
    process.exit(1);
  }
  const rec = decodeRecording(readFileSync(path, 'utf8'));
  if (!rec) {
    console.error('decodeRecording returned null (not a capture recording?)');
    process.exit(1);
  }
  const replays = replayRecording(rec);

  let baseNull = 0;
  let nowNull = 0;
  let last: number | null = null;
  let nonMonotonic = 0;
  let firstLetter = -1;
  let maxScore = -1;
  const changes: string[] = [];
  replays.forEach((r, i) => {
    const b = r.baseline.digits?.score ?? null;
    const s = r.reading.digits?.score ?? null;
    if (b === null) baseNull++;
    if (s === null) nowNull++;
    if (s !== null) {
      if (s >= 1_000_000 && firstLetter < 0) firstLetter = i;
      if (last !== null && s < last) {
        nonMonotonic++;
        changes.push(`f${i}: ${last} -> ${s} DECREASE`);
      }
      last = s;
      if (s > maxScore) maxScore = s;
    }
  });
  console.log(`frames=${replays.length}`);
  console.log(`score null: baseline=${baseNull} now=${nowNull}`);
  console.log(`first 1M+ read at f${firstLetter}, max score read=${maxScore}`);
  console.log(`non-monotonic reads: ${nonMonotonic}`);
  for (const c of changes.slice(0, 10)) console.log('  ' + c);

  let linesDiff = 0;
  let levelDiff = 0;
  replays.forEach((r) => {
    if ((r.baseline.digits?.lines ?? null) !== (r.reading.digits?.lines ?? null)) linesDiff++;
    if ((r.baseline.digits?.level ?? null) !== (r.reading.digits?.level ?? null)) levelDiff++;
  });
  console.log(`lines reads differing from baseline: ${linesDiff}; level: ${levelDiff}`);

  let scoreRegressions = 0;
  replays.forEach((r, i) => {
    const b = r.baseline.digits?.score ?? null;
    const s = r.reading.digits?.score ?? null;
    if (b !== null && s !== b) {
      scoreRegressions++;
      if (scoreRegressions <= 5) console.log(`  score regression f${i}: baseline ${b} now ${s}`);
    }
  });
  console.log(`score reads that changed where baseline was numeric: ${scoreRegressions}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
