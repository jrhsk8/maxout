/**
 * Shows what the score reader saw in a recording, and draws the digits.
 *
 *   npx tsx scripts/capture/dump-score-strips.ts <recording.json> [frame ...]
 */

import { readFileSync } from 'node:fs';

import type { CaptureRecording } from '../../apps/play/src/capture/capture-record.js';
import { decodeRecording } from '../../apps/play/src/capture/capture-record.js';
import { DIGIT_GRID, fromBase64, SCORE_DIGITS } from './strip-util.js';

/** Draws the pixels as text, so you can see what the reader saw. */
function dumpStrip(rec: CaptureRecording, t0: number, frameIdx: number): void {
  const f = rec.frames[frameIdx];
  if (!f?.score) {
    console.log(`f${frameIdx}: no score strip stored`);
    return;
  }
  const bytes = fromBase64(f.score);
  console.log(
    `\n=== f${frameIdx} t=${((f.t - t0) / 1000).toFixed(2)}s baseline score=${f.baseline.digits?.score ?? 'null'} ===`,
  );
  for (let gy = 0; gy < DIGIT_GRID; gy++) {
    let row = '';
    for (let d = 0; d < SCORE_DIGITS; d++) {
      for (let gx = 0; gx < DIGIT_GRID; gx++) {
        const off = (d * DIGIT_GRID * DIGIT_GRID + gy * DIGIT_GRID + gx) * 3;
        const lum = (bytes[off] + bytes[off + 1] + bytes[off + 2]) / 3;
        row += lum > 96 ? '#' : lum > 48 ? '+' : '.';
      }
      row += ' ';
    }
    console.log(row);
  }
}

async function main(): Promise<void> {
  const path = process.argv[2];
  if (!path) {
    console.error(
      'usage: npx tsx scripts/capture/dump-score-strips.ts <recording.json> [frame ...]',
    );
    process.exit(1);
  }
  const rec = decodeRecording(readFileSync(path, 'utf8'));
  if (!rec) {
    console.error('decodeRecording returned null (not a capture recording?)');
    process.exit(1);
  }

  const n = rec.frames.length;
  const t0 = rec.frames[0].t;
  const t1 = rec.frames[n - 1].t;
  const dts = rec.frames
    .slice(1)
    .map((f, i) => f.t - rec.frames[i].t)
    .sort((a, b) => a - b);
  console.log(
    `frames=${n} span=${((t1 - t0) / 1000).toFixed(1)}s medianDt=${dts[Math.floor(dts.length / 2)].toFixed(1)}ms level(cal)=${rec.level} size=${rec.frameW}x${rec.frameH}`,
  );

  let last = '';
  let firstNullScore = -1;
  let lastNumericScore: number | null = null;
  let lastNumericScoreFrame = -1;
  for (let i = 0; i < n; i++) {
    const b = rec.frames[i].baseline;
    const s = b.digits?.score ?? null;
    const l = b.digits?.lines ?? null;
    const v = b.digits?.level ?? null;
    const key = `${s}|${l}|${v}|${b.quality.reason}`;
    if (key !== last) {
      console.log(
        `f${i} t=${((rec.frames[i].t - t0) / 1000).toFixed(2)}s score=${s} lines=${l} level=${v} q=${b.quality.reason}`,
      );
      last = key;
    }
    if (s !== null) {
      lastNumericScore = s;
      lastNumericScoreFrame = i;
    } else if (firstNullScore < 0 && lastNumericScore !== null) {
      firstNullScore = i;
    }
  }
  console.log(
    `\nlast numeric score=${lastNumericScore} at f${lastNumericScoreFrame}; first null-after-numeric at f${firstNullScore}`,
  );

  const asked = process.argv
    .slice(3)
    .map(Number)
    .filter((i) => Number.isInteger(i));
  if (asked.length > 0) {
    for (const i of asked) dumpStrip(rec, t0, Math.max(0, Math.min(n - 1, i)));
  } else if (firstNullScore >= 0) {
    dumpStrip(rec, t0, Math.max(0, firstNullScore - 2));
    dumpStrip(rec, t0, firstNullScore);
    dumpStrip(rec, t0, Math.min(n - 1, firstNullScore + 30));
    dumpStrip(rec, t0, n - 1);
  } else {
    console.log('no unreadable-after-numeric point found; dumping first/last frames');
    dumpStrip(rec, t0, 0);
    dumpStrip(rec, t0, n - 1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
