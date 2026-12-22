/**
 * Minimal ambient types for mp4box 0.5.4, the demuxer the browser-decode
 * spike proved against real OBS recordings. Only the surface the
 * decode worker touches is typed; the library ships no types of its own.
 */

declare module 'mp4box' {
  /** One demuxed video sample (an encoded frame plus its timing). */
  export interface MP4Sample {
    number: number;
    is_sync: boolean;
    cts: number;
    timescale: number;
    data: Uint8Array;
  }

  /** The subset of track info the decoder configuration needs. */
  export interface MP4VideoTrack {
    id: number;
    codec: string;
    nb_samples: number;
    duration: number;
    timescale: number;
    video: { width: number; height: number };
  }

  export interface MP4Info {
    videoTracks: MP4VideoTrack[];
  }

  /** An ArrayBuffer with the demuxer's required read-position bookkeeping. */
  export type MP4ArrayBuffer = ArrayBuffer & { fileStart: number };

  export interface MP4File {
    onReady: ((info: MP4Info) => void) | null;
    onError: ((error: string) => void) | null;
    onSamples: ((id: number, user: unknown, samples: MP4Sample[]) => void) | null;
    appendBuffer(buffer: MP4ArrayBuffer): number;
    setExtractionOptions(id: number, user: unknown, options: { nbSamples: number }): void;
    start(): void;
    flush(): void;
    releaseUsedSamples(id: number, sampleNumber: number): void;
    getTrackById(id: number): {
      mdia: {
        minf: {
          stbl: {
            stsd: {
              entries: Array<Record<string, { write(stream: DataStream): void } | undefined>>;
            };
          };
        };
      };
    };
  }

  /** mp4box's own binary writer, used to serialize the codec-private box. */
  export class DataStream {
    static BIG_ENDIAN: number;
    constructor(buffer: undefined, byteOffset: number, endianness: number);
    buffer: ArrayBuffer;
  }

  export function createFile(): MP4File;
}
