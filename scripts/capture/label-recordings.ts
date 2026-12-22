/** Renames OBS recordings with the scores in them. */

import { spawn } from 'node:child_process';
import { appendFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import { autoCalibrate } from '../../apps/play/src/capture/autocal.js';
import type { FullCalibration } from '../../apps/play/src/capture/calibration.js';
import { readGameDigits } from '../../apps/play/src/capture/digits.js';
import { type FrameLike, frameQuality } from '../../apps/play/src/capture/ocr.js';

const OCR_WIDTH = 1280;
const OCR_HEIGHT = 720;
/** Target seconds of video per scan segment; segments decode in parallel. */
const SEG_SECONDS = 240;
const STASH_LIMIT = 120;
const POOL = 8;
/** Shorter than this isn't a game. */
const MIN_GAME_SECONDS = 8;
/** Has to be longer than 4.17 seconds, which is how far apart OBS puts its full frames. */
const TAIL_SECONDS = 5.5;
/** Frames per second a refinement bracket decodes; sets final-score precision. */
const TAIL_FPS = 5;
/** Chapter lead-in before a game's first read frame; covers keyframe-interval start slack. */
const CHAPTER_PAD = 4.5;

const OBS_NAME = /^(\d{4})-(\d{2})-(\d{2}) (\d{2})-(\d{2})-(\d{2})\.mkv$/;

interface Reading {
  t: number;
  score: number | null;
  lines: number | null;
}

interface Game {
  start: number;
  end: number;
  finalScore: number;
}

interface Span {
  first: Reading;
  last: Reading;
}

interface FileResult {
  file: string;
  newName: string | null;
  games: Game[];
  seconds: number;
  probes: number;
  note: string;
}

function run(cmd: string, args: string[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args);
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on('data', (d: Buffer) => out.push(d));
    child.stderr.on('data', (d: Buffer) => err.push(d));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(Buffer.concat(out));
      else
        reject(new Error(`${cmd} exited ${code}: ${Buffer.concat(err).toString().slice(0, 400)}`));
    });
  });
}

/** Small promise pool so probe extraction parallelizes without unbounded ffmpeg spawns. */
function createPool(size: number): <T>(job: () => Promise<T>) => Promise<T> {
  let active = 0;
  const queue: (() => void)[] = [];
  return async function pooled<T>(job: () => Promise<T>): Promise<T> {
    if (active >= size) await new Promise<void>((r) => queue.push(r));
    active += 1;
    try {
      return await job();
    } finally {
      active -= 1;
      queue.shift()?.();
    }
  };
}

async function probeDuration(video: string): Promise<number> {
  const out = await run('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'csv=p=0',
    video,
  ]);
  return Number(out.toString().trim());
}

async function extractFrame(video: string, t: number): Promise<FrameLike | null> {
  const bytes = OCR_WIDTH * OCR_HEIGHT * 4;
  const out = await run('ffmpeg', [
    '-v',
    'error',
    '-ss',
    t.toFixed(3),
    '-i',
    video,
    '-frames:v',
    '1',
    '-vf',
    `scale=${OCR_WIDTH}:${OCR_HEIGHT}`,
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgba',
    '-',
  ]).catch(() => Buffer.alloc(0));
  if (out.length < bytes) return null;
  return {
    width: OCR_WIDTH,
    height: OCR_HEIGHT,
    data: new Uint8ClampedArray(out.buffer, out.byteOffset, bytes),
  };
}

function streamFrames(
  args: string[],
  estimate: (index: number) => number,
  cb: (frame: FrameLike, t: number) => void,
): Promise<void> {
  const frameBytes = OCR_WIDTH * OCR_HEIGHT * 4;
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn('ffmpeg', args);
    const pts: number[] = [];
    const waiting: { k: number; frame: FrameLike }[] = [];
    let errText = '';
    let pending: Buffer[] = [];
    let pendingBytes = 0;
    let k = 0;

    const fail = (err: Error): void => {
      // Stop it, or it keeps the file open and we can't rename it.
      ffmpeg.kill();
      reject(err);
    };
    const drain = (final: boolean): void => {
      while (waiting.length > 0) {
        const head = waiting[0];
        const t = pts[head.k];
        if (t === undefined && !final) return;
        waiting.shift();
        cb(head.frame, t ?? estimate(head.k));
      }
    };
    ffmpeg.stderr.on('data', (d: Buffer) => {
      errText += d.toString();
      let nl = errText.indexOf('\n');
      while (nl >= 0) {
        const line = errText.slice(0, nl);
        errText = errText.slice(nl + 1);
        const m = /n:\s*(\d+)\s+pts:\s*\S+\s+pts_time:(-?[\d.]+)/.exec(line);
        if (m) pts[Number(m[1])] = Number(m[2]);
        nl = errText.indexOf('\n');
      }
      drain(false);
    });
    ffmpeg.stdout.on('data', (chunk: Buffer) => {
      // An error in here would crash everything unless it's passed along.
      try {
        pending.push(chunk);
        pendingBytes += chunk.length;
        while (pendingBytes >= frameBytes) {
          const buf = Buffer.concat(pending);
          const raw = buf.subarray(0, frameBytes);
          pending = [buf.subarray(frameBytes)];
          pendingBytes = pending[0].length;
          waiting.push({
            k,
            frame: {
              width: OCR_WIDTH,
              height: OCR_HEIGHT,
              data: new Uint8ClampedArray(raw.buffer, raw.byteOffset, frameBytes),
            },
          });
          k += 1;
        }
        drain(false);
      } catch (err) {
        fail(err instanceof Error ? err : new Error(String(err)));
      }
    });
    ffmpeg.on('error', fail);
    ffmpeg.on('close', (code) => {
      // If it died partway through, the missing part would look like there were no games.
      if (code !== 0) {
        reject(new Error(`ffmpeg exited ${code}: ${errText.slice(-300)}`));
        return;
      }
      try {
        drain(true);
        resolve();
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  });
}

/** Sometimes ffmpeg dies as soon as it starts. Trying again has always worked. */
async function streamWithRetry(
  args: string[],
  estimate: (index: number) => number,
  onStart: () => (frame: FrameLike, t: number) => void,
): Promise<void> {
  try {
    await streamFrames(args, estimate, onStart());
  } catch {
    await streamFrames(args, estimate, onStart());
  }
}

/** The topout curtain hides the board, but the digits can still be read. */
function ocrReading(t: number, frame: FrameLike, cal: FullCalibration): Reading {
  const q = frameQuality(frame, cal);
  if (!q.readable && q.reason !== 'no-contrast') return { t, score: null, lines: null };
  const digits = readGameDigits(frame, cal);
  return { t, score: digits.score, lines: digits.lines };
}

async function scanKeyframes(
  video: string,
  duration: number,
  known: FullCalibration[],
): Promise<{
  readings: Reading[];
  calibration: FullCalibration | null;
  frames: number;
  complete: boolean;
}> {
  const grid: { x: number; y: number }[] = [];
  for (let fx = 0.3; fx <= 0.7; fx += 0.05) {
    for (let fy = 0.25; fy <= 0.85; fy += 0.1) {
      grid.push({ x: Math.round(fx * OCR_WIDTH), y: Math.round(fy * OCR_HEIGHT) });
    }
  }
  let calibration: FullCalibration | null = null;
  const readings: Reading[] = [];
  const stash: { t: number; frame: FrameLike }[] = [];
  let frames = 0;
  let overflowed = false;

  const onFrame = (frame: FrameLike, t: number): void => {
    frames += 1;
    if (!calibration) {
      for (const cal of known) {
        if (readGameDigits(frame, cal).score !== null) {
          calibration = cal;
          break;
        }
      }
    }
    if (!calibration) {
      for (const click of grid) {
        const outcome = autoCalibrate(frame, click);
        if (outcome.ok) {
          calibration = outcome.calibration;
          break;
        }
      }
    }
    if (!calibration) {
      stash.push({ t, frame });
      // These are big. Past this many it's better to read the file again.
      if (stash.length > STASH_LIMIT) {
        stash.shift();
        overflowed = true;
      }
      return;
    }
    while (stash.length > 0) {
      const held = stash.shift();
      if (held) readings.push(ocrReading(held.t, held.frame, calibration));
    }
    readings.push(ocrReading(t, frame, calibration));
  };

  const segCount = Math.max(1, Math.min(POOL, Math.ceil(duration / SEG_SECONDS)));
  const segLen = duration / segCount;
  // Wait for all of them, or the ones still going keep the file open.
  const settled = await Promise.allSettled(
    Array.from({ length: segCount }, (_, i) => {
      const segStart = i * segLen;
      return streamWithRetry(
        [
          '-hide_banner',
          '-nostats',
          '-v',
          'info',
          '-skip_frame',
          'nokey',
          '-ss',
          segStart.toFixed(3),
          '-t',
          segLen.toFixed(3),
          '-i',
          video,
          '-an',
          '-sn',
          '-vf',
          `showinfo,scale=${OCR_WIDTH}:${OCR_HEIGHT}`,
          // Without this it fills the gaps with about 250 copies of every frame.
          '-fps_mode',
          'passthrough',
          '-f',
          'rawvideo',
          '-pix_fmt',
          'rgba',
          '-',
        ],
        (index) => index * 4,
        () => (frame, t) => onFrame(frame, segStart + t),
      );
    }),
  );
  const firstFailure = settled.find((s) => s.status === 'rejected');
  if (firstFailure && firstFailure.status === 'rejected') throw firstFailure.reason;
  const byTime = new Map<number, Reading>();
  for (const r of readings) byTime.set(Math.round(r.t * 10), r);
  const deduped = [...byTime.values()].sort((a, b) => a.t - b.t);
  return { readings: deduped, calibration, frames, complete: !overflowed };
}

/** The numbers only go down when a new game starts. */
function backwards(a: Reading, b: Reading): boolean {
  return (
    (a.score !== null && b.score !== null && b.score < a.score) ||
    (a.lines !== null && b.lines !== null && b.lines < a.lines)
  );
}

function findGames(readings: Reading[]): Span[] {
  const readable = readings.filter((r) => r.score !== null);
  if (readable.length === 0) return [];
  const spans: Span[] = [];
  const close = (first: Reading, last: Reading): void => {
    if (last.t - first.t >= MIN_GAME_SECONDS) spans.push({ first, last });
  };
  let first = readable[0];
  let last = readable[0];
  for (let i = 1; i < readable.length; i++) {
    const r = readable[i];
    if (backwards(last, r)) {
      const next = readable[i + 1];
      if (next && !backwards(last, next)) continue;
      close(first, last);
      first = r;
    }
    last = r;
  }
  close(first, last);
  return spans;
}

async function readTail(
  video: string,
  cal: FullCalibration,
  t0: number,
  t1: number,
  counter: { n: number },
): Promise<Reading[]> {
  if (t1 - t0 < 0.3) return [];
  let readings: Reading[] = [];
  await streamWithRetry(
    [
      '-hide_banner',
      '-nostats',
      '-v',
      'info',
      '-ss',
      t0.toFixed(3),
      '-t',
      (t1 - t0).toFixed(3),
      '-i',
      video,
      '-an',
      '-sn',
      '-vf',
      `fps=${TAIL_FPS},showinfo,scale=${OCR_WIDTH}:${OCR_HEIGHT}`,
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-',
    ],
    (index) => index / TAIL_FPS,
    () => {
      readings = [];
      return (frame, t) => {
        counter.n += 1;
        readings.push(ocrReading(t0 + t, frame, cal));
      };
    },
  );
  return readings;
}

async function refineSpan(
  video: string,
  cal: FullCalibration,
  span: Span,
  duration: number,
  counter: { n: number },
): Promise<Game> {
  const endRs = await readTail(
    video,
    cal,
    span.last.t,
    Math.min(span.last.t + TAIL_SECONDS, duration),
    counter,
  );
  let end = span.last;
  for (const r of endRs) {
    if (r.score === null) continue;
    if (r.t > end.t && backwards(end, r)) break;
    if (r.t > end.t) end = r;
  }
  return { start: span.first.t, end: end.t, finalScore: end.score ?? 0 };
}

/** "745k" under a million, "1.21m" past it, always floored, trailing zeros trimmed. */
export function formatScore(score: number): string {
  if (score >= 1_000_000) return `${Math.floor(score / 10_000) / 100}m`;
  return `${Math.floor(score / 1000)}k`;
}

/** "2026-07-16 22-23-30.mkv" plus its games' scores to "07-16 2223 1.21m 730k.mkv". */
function newNameFor(file: string, games: Game[]): string {
  const m = OBS_NAME.exec(file);
  if (!m) throw new Error(`not an OBS name: ${file}`);
  const scores = games
    .map((g) => g.finalScore)
    .sort((a, b) => b - a)
    .map(formatScore)
    .join(' ');
  return `${m[2]}-${m[3]} ${m[4]}${m[5]} ${scores}.mkv`;
}

/** The ffmetadata chapter block: one chapter per game, titled with its score. */
function chapterMetadata(games: Game[], duration: number): string {
  const lines = [';FFMETADATA1'];
  const startOf = (i: number): number =>
    Math.max(0, games[i].start - CHAPTER_PAD, i > 0 ? games[i - 1].end + 0.3 : 0);
  games.forEach((g, i) => {
    const start = startOf(i);
    const end = i + 1 < games.length ? startOf(i + 1) : duration;
    lines.push(
      '[CHAPTER]',
      'TIMEBASE=1/1000',
      `START=${Math.round(start * 1000)}`,
      `END=${Math.round(end * 1000)}`,
      `title=Game ${i + 1} - ${formatScore(g.finalScore)}`,
    );
  });
  return lines.join('\n') + '\n';
}

async function applyLabel(
  dir: string,
  file: string,
  newName: string,
  games: Game[],
  duration: number,
  scratch: string,
): Promise<void> {
  const src = join(dir, file);
  const best = games.reduce((a, b) => (b.finalScore > a.finalScore ? b : a));
  const cover = join(scratch, 'cover.png');
  const meta = join(scratch, 'chapters.txt');
  const tmp = join(dir, `.label-tmp-${newName}`);
  await run('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-ss',
    Math.max(0, best.end - 0.2).toFixed(3),
    '-i',
    src,
    '-frames:v',
    '1',
    '-vf',
    'scale=1280:-2',
    cover,
  ]);
  writeFileSync(meta, chapterMetadata(games, duration));
  await run('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-i',
    src,
    '-f',
    'ffmetadata',
    '-i',
    meta,
    '-map',
    '0',
    '-map_metadata',
    '0',
    '-map_chapters',
    '1',
    '-c',
    'copy',
    '-attach',
    cover,
    '-metadata:s:t:0',
    'mimetype=image/png',
    '-metadata:s:t:0',
    'filename=cover.png',
    tmp,
  ]);

  const check = await run('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration:stream=codec_type:stream_disposition=attached_pic:chapter=id',
    '-of',
    'json',
    tmp,
  ]);
  const probed = JSON.parse(check.toString()) as {
    format?: { duration?: string };
    streams?: { codec_type?: string; disposition?: { attached_pic?: number } }[];
    chapters?: unknown[];
  };
  const outDur = Number(probed.format?.duration ?? 0);
  const streams = probed.streams ?? [];
  // A cover picture in an MKV looks like another video.
  const hasCover = streams.some(
    (st) => st.codec_type === 'attachment' || st.disposition?.attached_pic === 1,
  );
  const srcSize = statSync(src).size;
  const tmpSize = statSync(tmp).size;
  if (
    Math.abs(outDur - duration) > 1 ||
    (probed.chapters ?? []).length !== games.length ||
    !hasCover ||
    tmpSize < srcSize * 0.98
  ) {
    rmSync(tmp, { force: true });
    throw new Error(
      `remux verify failed: dur ${outDur} vs ${duration}, chapters ${(probed.chapters ?? []).length}/${games.length}, cover ${hasCover}, size ${tmpSize}/${srcSize}`,
    );
  }

  // Rename the new one before deleting the old one, so a crash can't lose both.
  renameSync(tmp, join(dir, newName));
  rmSync(src);
  appendFileSync(
    join(dir, 'rename-log.txt'),
    `${new Date().toISOString()}  ${file}  ->  ${newName}  scores=[${games.map((g) => g.finalScore).join(', ')}]\n`,
  );
}

async function fallbackCalibrate(
  video: string,
  duration: number,
  pool: <T>(job: () => Promise<T>) => Promise<T>,
): Promise<FullCalibration | null> {
  const grid: { x: number; y: number }[] = [];
  for (let fx = 0.3; fx <= 0.7; fx += 0.05) {
    for (let fy = 0.25; fy <= 0.85; fy += 0.1) {
      grid.push({ x: Math.round(fx * OCR_WIDTH), y: Math.round(fy * OCR_HEIGHT) });
    }
  }
  const times: number[] = [];
  for (let t = 2; t < Math.min(duration, 240); t += 6) times.push(t);
  const frames = await Promise.all(times.map((t) => pool(() => extractFrame(video, t))));
  for (const frame of frames) {
    if (!frame) continue;
    for (const click of grid) {
      const outcome = autoCalibrate(frame, click);
      if (outcome.ok) return outcome.calibration;
    }
  }
  return null;
}

async function processFile(
  dir: string,
  file: string,
  known: FullCalibration[],
  apply: boolean,
  scratch: string,
): Promise<FileResult> {
  const t0 = Date.now();
  const video = join(dir, file);
  const pool = createPool(POOL);
  const result = (
    games: Game[],
    newName: string | null,
    probes: number,
    note: string,
  ): FileResult => ({
    file,
    newName,
    games,
    seconds: (Date.now() - t0) / 1000,
    probes,
    note,
  });
  let duration: number;
  try {
    duration = await probeDuration(video);
  } catch {
    return result([], null, 0, 'unreadable container, skipped');
  }
  if (!Number.isFinite(duration) || duration < MIN_GAME_SECONDS) {
    return result([], null, 0, `only ${duration.toFixed(0)}s long, skipped`);
  }
  let scan = await scanKeyframes(video, duration, known);
  if (!scan.calibration) {
    // We never saw a game start, so look for one and read the file again.
    const cal = await fallbackCalibrate(video, duration, pool);
    if (!cal) return result([], null, scan.frames, 'no Tetris layout found, skipped');
    scan = await scanKeyframes(video, duration, [cal]);
  } else if (!scan.complete) {
    scan = await scanKeyframes(video, duration, [scan.calibration]);
  }
  if (!scan.calibration) return result([], null, scan.frames, 'no readable frames, skipped');
  if (!known.includes(scan.calibration)) known.push(scan.calibration);

  if (process.env.LABEL_DUMP) {
    for (const r of scan.readings) {
      console.log(`  t=${r.t.toFixed(1)} score=${r.score ?? '-'} lines=${r.lines ?? '-'}`);
    }
  }
  const scanSeconds = (Date.now() - t0) / 1000;
  const spans = findGames(scan.readings);
  if (spans.length === 0) return result([], null, scan.frames, 'no completed games read, skipped');
  const cal = scan.calibration;
  const counter = { n: 0 };
  const games = await Promise.all(
    spans.map((span) => pool(() => refineSpan(video, cal, span, duration, counter))),
  );
  const refineSeconds = (Date.now() - t0) / 1000 - scanSeconds;

  const newName = newNameFor(file, games);
  if (apply) await applyLabel(dir, file, newName, games, duration, scratch);
  return result(
    games,
    newName,
    scan.frames + counter.n,
    `${apply ? 'renamed' : 'dry-run'} (scan ${scanSeconds.toFixed(1)}s, refine ${refineSeconds.toFixed(1)}s)`,
  );
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const onlyIdx = args.indexOf('--only');
  const only = onlyIdx >= 0 ? args[onlyIdx + 1] : null;
  const positional = args.filter(
    (a, i) => !a.startsWith('--') && (onlyIdx < 0 || i !== onlyIdx + 1),
  );
  const dir = positional[0];
  if (!dir) throw new Error('usage: label-recordings.ts <folder> [--apply] [--only <file>]');
  const scratch = process.env.TEMP ?? dir;

  const files = readdirSync(dir)
    .filter((f) => OBS_NAME.test(f))
    .filter((f) => (only ? f === only : true))
    .sort();
  console.log(
    `${files.length} OBS recording(s) in ${dir}${apply ? '' : ' (dry-run, pass --apply to rename)'}\n`,
  );

  const known: FullCalibration[] = [];
  const results: FileResult[] = [];
  for (const file of files) {
    const failed = (err: unknown): FileResult => ({
      file,
      newName: null,
      games: [],
      seconds: 0,
      probes: 0,
      note: `FAILED: ${err instanceof Error ? err.message : String(err)}`,
    });
    // Sometimes ffmpeg dies as soon as it starts. Trying again has always worked.
    const r = await processFile(dir, file, known, apply, scratch).catch(() =>
      processFile(dir, file, known, apply, scratch).catch(failed),
    );
    results.push(r);
    const scores = r.games
      .map((g) => `${formatScore(g.finalScore)}@${Math.round(g.start)}s`)
      .join(' ');
    console.log(
      `${basename(r.file)}  ->  ${r.newName ?? '(unchanged)'}\n  ${r.note}; ${r.games.length} game(s) ${scores}; ${r.probes} probes in ${r.seconds.toFixed(1)}s`,
    );
  }
  const total = results.reduce((a, r) => a + r.seconds, 0);
  console.log(`\ntotal ${total.toFixed(1)}s across ${results.length} file(s)`);
}

const isMain = process.argv[1] && basename(process.argv[1]).includes('label-recordings');
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
