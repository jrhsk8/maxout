/**
 * Turns a misread score into a test.
 *
 *   npx tsx scripts/capture/extract-strip-fixture.ts <recording.json> <frame> [frame ...]
 */

import { readFileSync } from 'node:fs';

import type { CaptureRecording } from '../../apps/play/src/capture/capture-record.js';
import { decodeRecording } from '../../apps/play/src/capture/capture-record.js';
import { DIGIT_GRID, fromBase64, SCORE_DIGITS, toBase64 } from './strip-util.js';

/** Prints one score so it can be pasted into a test. */
function crop(rec: CaptureRecording, frameIdx: number): void {
  const f = rec.frames[frameIdx];
  if (!f?.score) {
    console.log(`f${frameIdx}: no score strip stored`);
    return;
  }
  const src = fromBase64(f.score);
  const w = SCORE_DIGITS * 16;
  const h = 16;
  const luma = new Uint8Array(w * h);
  for (let d = 0; d < SCORE_DIGITS; d++) {
    for (let gy = 0; gy < DIGIT_GRID; gy++) {
      for (let gx = 0; gx < DIGIT_GRID; gx++) {
        const off = (d * 64 + gy * DIGIT_GRID + gx) * 3;
        const l = Math.round(0.299 * src[off] + 0.587 * src[off + 1] + 0.114 * src[off + 2]);
        const x0 = d * 16 + gx * 2;
        const y0 = gy * 2;
        for (let dy = 0; dy < 2; dy++)
          for (let dx = 0; dx < 2; dx++) luma[(y0 + dy) * w + x0 + dx] = l;
      }
    }
  }
  console.log(`f${frameIdx} baseline=${f.baseline.digits?.score ?? 'null'}:`);
  console.log(toBase64(luma));
}

async function main(): Promise<void> {
  const path = process.argv[2];
  const frames = process.argv
    .slice(3)
    .map(Number)
    .filter((i) => Number.isInteger(i));
  if (!path || frames.length === 0) {
    console.error(
      'usage: npx tsx scripts/capture/extract-strip-fixture.ts <recording.json> <frame> [frame ...]',
    );
    process.exit(1);
  }
  const rec = decodeRecording(readFileSync(path, 'utf8'));
  if (!rec) {
    console.error('decodeRecording returned null (not a capture recording?)');
    process.exit(1);
  }
  console.log(`calibration threshold: ${rec.calibration.threshold}`);

  for (const i of frames) crop(rec, i);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
