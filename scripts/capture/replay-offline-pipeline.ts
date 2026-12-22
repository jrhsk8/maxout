/** Runs a console recording through everything that happens after reading the screen. */

import { readFileSync } from 'node:fs';

import { decodeRecording, replayRecording } from '../../apps/play/src/capture/capture-record.js';
import { extractPlacementsOffline } from '../../apps/play/src/capture/offline-extract.js';
import { checkReconstruction } from '../../apps/play/src/capture/reconstruction-check.js';
import { createReplayRecorder } from '../../apps/play/src/capture/replay-recorder.js';
import { deriveTrueCounters } from '../../apps/play/src/capture/true-counters.js';

async function main(): Promise<void> {
  const path = process.argv[2];
  if (!path) {
    console.error(
      'usage: npx tsx scripts/capture/replay-offline-pipeline.ts <recording.json> [startLevel]',
    );
    process.exit(1);
  }
  const rec = decodeRecording(readFileSync(path, 'utf8'));
  if (!rec) {
    console.error('decodeRecording returned null (not a capture recording?)');
    process.exit(1);
  }
  const replays = replayRecording(rec);
  const startLevel = process.argv[3] ? Number(process.argv[3]) : 18;

  const recorder = createReplayRecorder({ startLevel });
  replays.forEach((r) => {
    recorder.observe(
      r.reading.board
        ? {
            readable: true,
            board: r.reading.board,
            next: r.reading.next,
            score: r.reading.digits?.score ?? null,
            lines: r.reading.digits?.lines ?? null,
            level: r.reading.digits?.level ?? null,
          }
        : { readable: false, board: null, next: null, score: null, lines: null, level: null },
      r.t,
    );
  });
  const stream = recorder.stream();
  console.log(`stream frames=${stream.frames.length} (startLevel=${startLevel})`);

  const counters = deriveTrueCounters(stream.frames, startLevel);
  console.log(
    `derived score range: ${counters.score[0]} -> ${counters.score[counters.score.length - 1]}`,
  );
  let dec = 0;
  for (let i = 1; i < counters.score.length; i++)
    if (counters.score[i] < counters.score[i - 1]) dec++;
  console.log(`derived score decreases: ${dec}`);

  const placements = extractPlacementsOffline(stream);
  console.log(`placements=${placements.length}`);
  const past = placements.filter((p) => p.score > 999_999);
  if (past.length > 0) {
    console.log(
      `placements past 1M: ${past.length} (first at #${placements.indexOf(past[0]) + 1}, score ${past[0].score})`,
    );
  }
  const lastP = placements[placements.length - 1];
  console.log(`last placement score=${lastP?.score} scoreAfter=${lastP?.scoreAfter}`);

  const check = checkReconstruction(placements);
  console.log(
    `reconstruction: consistency=${check.consistency}% issues=${check.issues.length} estimatedLost=${check.estimatedLost}`,
  );
  for (const issue of check.issues.slice(0, 6))
    console.log(`  #${issue.index} ${issue.kind}: ${issue.detail}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
