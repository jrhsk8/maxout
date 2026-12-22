/**
 * Gets video from a capture card or a shared window. It reconnects to the same card after a
 * reload.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { startHiddenTicks } from './hidden-ticks.js';
import type { FrameLike } from './ocr.js';

export interface VideoSource {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** Use this when the preview comes and goes. It hooks the video up again each time. */
  previewRef(el: HTMLVideoElement | null): void;
  devices: MediaDeviceInfo[];
  active: boolean;
  error: string | null;
  start(deviceId?: string): Promise<void>;
  startScreen(): Promise<void>;
  stop(): void;
  /** Does nothing if it's already connected. */
  autoConnect(): Promise<void>;
  /** The current frame at intrinsic resolution, or null before ready. */
  readFrame(): FrameLike | null;
  onFrame(cb: (frame: FrameLike, tMs: number) => void): () => void;
}

interface FrameCallbackMetadata {
  mediaTime: number;
  presentationTime?: number;
}
type FrameCallbackVideo = HTMLVideoElement & {
  requestVideoFrameCallback(cb: (now: number, metadata: FrameCallbackMetadata) => void): number;
  cancelVideoFrameCallback(handle: number): void;
};

const DEVICE_KEY = 'capture-video-device';

// --- The shared connection (module state, one per app) ---

let sharedStream: MediaStream | null = null;
let sharedReader: HTMLVideoElement | null = null;
let sharedError: string | null = null;
let readCanvas: HTMLCanvasElement | null = null;
const subscribers = new Set<() => void>();

function notify(): void {
  subscribers.forEach((cb) => cb());
}

/** Notices when the capture card is unplugged. */
function watchEnd(stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    track.addEventListener('ended', () => {
      if (sharedStream === stream) releaseShared();
      notify();
    });
  }
}

function releaseShared(): void {
  sharedStream?.getTracks().forEach((t) => t.stop());
  sharedStream = null;
  if (sharedReader) sharedReader.srcObject = null;
  sharedReader = null;
}

async function adoptShared(stream: MediaStream): Promise<void> {
  releaseShared();
  sharedStream = stream;
  watchEnd(stream);
  // Read from a video that isn't on the page, so hiding the preview doesn't stop it.
  const reader = document.createElement('video');
  reader.muted = true;
  reader.playsInline = true;
  reader.srcObject = stream;
  await reader.play();
  sharedReader = reader;
  sharedError = null;
}

async function connectCamera(deviceId?: string): Promise<void> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: deviceId ? { deviceId: { exact: deviceId } } : true,
      audio: false,
    });
    await adoptShared(stream);
    try {
      const settingsId = stream.getVideoTracks()[0]?.getSettings().deviceId;
      localStorage.setItem(DEVICE_KEY, settingsId ?? deviceId ?? '');
    } catch {
      // They'll have to connect it again next time.
    }
  } catch (e) {
    sharedError = e instanceof Error ? e.message : String(e);
  }
  notify();
}

/**
 * The capture card stays connected when you change pages. Only stopping it or unplugging it ends
 * it.
 */
export function useVideoSource(): VideoSource {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion((n) => n + 1);
    subscribers.add(bump);
    return () => {
      subscribers.delete(bump);
    };
  }, []);

  const refreshDevices = useCallback(async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      setDevices(all.filter((d) => d.kind === 'videoinput'));
    } catch {
      // Enumeration unavailable: the screen-share path still works.
    }
  }, []);

  useEffect(() => {
    void refreshDevices();
  }, [refreshDevices]);

  useEffect(() => {
    const video = videoRef.current;
    if (video && sharedStream && video.srcObject !== sharedStream) {
      video.srcObject = sharedStream;
      // If the browser blocks autoplay, the picture is just paused.
      void video.play().catch(() => {});
    }
  });

  const previewRef = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    if (el && sharedStream && el.srcObject !== sharedStream) {
      el.srcObject = sharedStream;
      void el.play().catch(() => {});
    }
  }, []);

  const start = useCallback(
    async (deviceId?: string) => {
      await connectCamera(deviceId);
      // The browser hides the names until they allow the camera.
      void refreshDevices();
    },
    [refreshDevices],
  );

  const startScreen = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      await adoptShared(stream);
    } catch (e) {
      sharedError = e instanceof Error ? e.message : String(e);
    }
    notify();
  }, []);

  const stop = useCallback(() => {
    releaseShared();
    if (videoRef.current) videoRef.current.srcObject = null;
    notify();
  }, []);

  const autoConnect = useCallback(async () => {
    if (sharedStream) return;
    let remembered: string | null = null;
    try {
      remembered = localStorage.getItem(DEVICE_KEY);
    } catch {
      return;
    }
    if (!remembered) return;
    await connectCamera(remembered);
  }, []);

  const readFrame = useCallback((): FrameLike | null => {
    const video = sharedReader ?? videoRef.current;
    if (!video || video.videoWidth === 0) return null;
    if (!readCanvas) readCanvas = document.createElement('canvas');
    const canvas = readCanvas;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  }, []);

  const onFrame = useCallback(
    (cb: (frame: FrameLike, tMs: number) => void): (() => void) => {
      const video = sharedReader ?? videoRef.current;
      if (!video) return () => {};
      let stopped = false;
      let startClock: number | null = null;
      const emit = (clock: number) => {
        if (stopped) return;
        const frame = readFrame();
        if (!frame) return;
        if (startClock === null) startClock = clock;
        cb(frame, clock - startClock);
      };
      // A window hidden behind an emulator counts as hidden, and the browser stops drawing it. A
      // worker keeps the reads going.
      const stopHidden = startHiddenTicks(() => emit(performance.now()));

      if ('requestVideoFrameCallback' in video) {
        const v = video as FrameCallbackVideo;
        let handle = 0;
        const tick = (now: number, metadata: FrameCallbackMetadata) => {
          if (stopped) return;
          // The HD60 Pro always says the time is 0.
          emit(
            Number.isFinite(metadata.presentationTime)
              ? (metadata.presentationTime as number)
              : now,
          );
          handle = v.requestVideoFrameCallback(tick);
        };
        handle = v.requestVideoFrameCallback(tick);
        return () => {
          stopped = true;
          v.cancelVideoFrameCallback(handle);
          stopHidden();
        };
      }

      let raf = 0;
      const loop = (now: number) => {
        if (stopped) return;
        emit(now);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      return () => {
        stopped = true;
        cancelAnimationFrame(raf);
        stopHidden();
      };
    },
    [readFrame],
  );

  return {
    videoRef,
    previewRef,
    devices,
    active: sharedStream !== null,
    error: sharedError,
    start,
    startScreen,
    stop,
    autoConnect,
    readFrame,
    onFrame,
  };
}
