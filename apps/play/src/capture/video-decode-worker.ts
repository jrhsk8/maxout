/** Reads an uploaded video in a worker so the page stays usable. */

import * as MP4Box from 'mp4box';

import { extractPlacementsOffline } from './offline-extract.js';
import { checkReconstruction } from './reconstruction-check.js';
import { encodeReplayStream } from './replay-stream.js';
import { createVideoIngest } from './video-ingest.js';

export interface VideoDecodeRequest {
  file: File;
}

export interface VideoDecodeProgress {
  type: 'progress';
  decodedFrames: number;
  totalFrames: number;
  calibrated: boolean;
  gamesFound: number;
}

export interface DecodedGame {
  encodedStream: string;
  startLevel: number | null;
  firstT: number;
  lastT: number;
  /** Only a handful means it wasn't really a game. */
  frameCount: number;
  hasExec: boolean;
  placements: number;
  /** The reconstruction check's whole-game consistency share (1 is airtight). */
  consistency: number;
  /** The game's final counters, for the saved row (null when never read). */
  finalScore: number | null;
  finalLines: number | null;
  finalLevel: number | null;
}

/** The final answer: every game found, plus the recording's frame rate. */
export interface VideoDecodeDone {
  type: 'done';
  games: DecodedGame[];
  /** Below about 50 a second it starts missing pieces. */
  sourceFps: number;
}

export interface VideoDecodeError {
  type: 'error';
  reason:
    | 'not-mp4'
    | 'mkv-needs-remux'
    | 'no-video-track'
    | 'codec-unsupported'
    | 'decode-failed'
    | 'never-calibrated';
  /** So we can tell them which format their video is in. */
  codec?: string;
}

export type VideoDecodeResponse = VideoDecodeProgress | VideoDecodeDone | VideoDecodeError;

const ANALYZE_W = 1280;
const ANALYZE_H = 720;

/** Frames between progress posts (about twice a second at readback speed). */
const PROGRESS_EVERY = 60;

const post = (message: VideoDecodeResponse) => {
  // TypeScript thinks `self` is the page, not a worker.
  (self as unknown as Worker).postMessage(message);
};

function descriptionFor(mp4: MP4Box.MP4File, trackId: number): Uint8Array | undefined {
  const trak = mp4.getTrackById(trackId);
  for (const entry of trak.mdia.minf.stbl.stsd.entries) {
    const box = entry.avcC ?? entry.hvcC ?? entry.vpcC ?? entry.av1C;
    if (box) {
      const stream = new MP4Box.DataStream(undefined, 0, MP4Box.DataStream.BIG_ENDIAN);
      box.write(stream);
      // The first 8 bytes are the box's own header.
      return new Uint8Array(stream.buffer, 8);
    }
  }
  return undefined;
}

/** MP4 and MKV start differently. OBS makes MKV unless you change it. */
async function sniffContainer(file: File): Promise<'mp4' | 'mkv' | 'other'> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return 'mkv';
  if (head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70) return 'mp4';
  return 'other';
}

async function analyze(file: File): Promise<void> {
  const container = await sniffContainer(file);
  if (container === 'mkv') return post({ type: 'error', reason: 'mkv-needs-remux' });
  if (container === 'other') return post({ type: 'error', reason: 'not-mp4' });

  const mp4 = MP4Box.createFile();
  const ingest = createVideoIngest();

  // OBS puts the index at the end of the file, so it has to read all of it first.
  const ready = new Promise<MP4Box.MP4Info>((resolve, reject) => {
    mp4.onError = (e) => reject(new Error(e));
    mp4.onReady = resolve;
  });
  const reader = file.stream().getReader();
  let offset = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const buffer = value.buffer.slice(
      value.byteOffset,
      value.byteOffset + value.byteLength,
    ) as MP4Box.MP4ArrayBuffer;
    buffer.fileStart = offset;
    offset += buffer.byteLength;
    mp4.appendBuffer(buffer);
  }
  mp4.flush();

  let info: MP4Box.MP4Info;
  try {
    info = await ready;
  } catch {
    return post({ type: 'error', reason: 'not-mp4' });
  }
  const track = info.videoTracks[0];
  if (!track) return post({ type: 'error', reason: 'no-video-track' });

  const config: VideoDecoderConfig = {
    // Some HEVC files are labeled hev1, but the browser only takes hvc1.
    codec: track.codec.startsWith('hev1') ? track.codec.replace('hev1', 'hvc1') : track.codec,
    codedWidth: track.video.width,
    codedHeight: track.video.height,
    description: descriptionFor(mp4, track.id),
    hardwareAcceleration: 'no-preference',
  };
  const support = await VideoDecoder.isConfigSupported(config);
  if (!support.supported)
    return post({ type: 'error', reason: 'codec-unsupported', codec: track.codec });

  const totalFrames = track.nb_samples;
  const sourceFps = track.duration > 0 ? track.nb_samples / (track.duration / track.timescale) : 0;

  const canvas = new OffscreenCanvas(ANALYZE_W, ANALYZE_H);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  let decoded = 0;
  let failed = false;

  const allDecoded = new Promise<void>((resolve) => {
    const decoder = new VideoDecoder({
      output: (frame) => {
        ctx.drawImage(frame, 0, 0, ANALYZE_W, ANALYZE_H);
        const tMs = frame.timestamp / 1000;
        frame.close();
        const rgba = ctx.getImageData(0, 0, ANALYZE_W, ANALYZE_H);
        ingest.frame({ width: ANALYZE_W, height: ANALYZE_H, data: rgba.data }, tMs);
        decoded++;
        if (decoded % PROGRESS_EVERY === 0) {
          const p = ingest.progress();
          post({
            type: 'progress',
            decodedFrames: decoded,
            totalFrames,
            calibrated: p.calibrated,
            gamesFound: p.gamesFound,
          });
        }
      },
      error: () => {
        failed = true;
        resolve();
      },
    });
    decoder.configure(config);
    mp4.onSamples = (id, _user, samples) => {
      for (const s of samples) {
        decoder.decode(
          new EncodedVideoChunk({
            type: s.is_sync ? 'key' : 'delta',
            timestamp: Math.round((s.cts * 1e6) / s.timescale),
            data: s.data,
          }),
        );
      }
      mp4.releaseUsedSamples(id, samples[samples.length - 1].number);
    };
    mp4.setExtractionOptions(track.id, null, { nbSamples: 500 });
    mp4.start();
    mp4.flush();
    decoder.flush().then(resolve, () => {
      failed = true;
      resolve();
    });
  });
  await allDecoded;
  if (failed && decoded === 0) return post({ type: 'error', reason: 'decode-failed' });

  const games = ingest.finish();
  if (!ingest.progress().calibrated) return post({ type: 'error', reason: 'never-calibrated' });
  post({
    type: 'done',
    sourceFps: Math.round(sourceFps * 100) / 100,
    games: games.map((g) => {
      const placements = extractPlacementsOffline(g.stream);
      const check = checkReconstruction(placements);
      const last = placements[placements.length - 1];
      const lastRead = <K extends 'score' | 'lines' | 'level'>(key: K) => {
        for (let i = g.stream.frames.length - 1; i >= 0; i--) {
          const v = g.stream.frames[i][key];
          if (v !== null) return v;
        }
        return null;
      };
      return {
        encodedStream: encodeReplayStream(g.stream),
        startLevel: g.startLevel,
        firstT: g.firstT,
        lastT: g.lastT,
        frameCount: g.stream.frames.length,
        hasExec: g.stream.exec !== undefined,
        placements: placements.length,
        consistency: check.consistency,
        finalScore: last?.scoreAfter ?? lastRead('score'),
        finalLines: lastRead('lines'),
        finalLevel: lastRead('level'),
      };
    }),
  });
}

self.onmessage = (event: MessageEvent<VideoDecodeRequest>) => {
  void analyze(event.data.file).catch(() => post({ type: 'error', reason: 'decode-failed' }));
};
