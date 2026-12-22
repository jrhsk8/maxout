/** Keeps reading the video when the tab is hidden. Browsers stop normal frames then. */

export interface TickSource {
  /** Fires once per elapsed interval while started; assigned by startHiddenTicks. */
  onTick: (() => void) | null;
  start(intervalMs: number): void;
  stop(): void;
  dispose(): void;
}

/** About half the console's frames. */
const HIDDEN_TICK_MS = 33;

function workerTicker(): TickSource {
  let worker: Worker | null = null;
  const source: TickSource = {
    onTick: null,
    start(intervalMs) {
      // Without a worker it stops reading while the tab is hidden.
      if (typeof Worker === 'undefined') return;
      if (!worker) {
        worker = new Worker(new URL('./tick-worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = () => source.onTick?.();
      }
      worker.postMessage(intervalMs);
    },
    stop() {
      worker?.postMessage('stop');
    },
    dispose() {
      worker?.terminate();
      worker = null;
    },
  };
  return source;
}

/** Browsers stop drawing hidden tabs, so a worker keeps the time. */
export function startHiddenTicks(
  onTick: () => void,
  intervalMs = HIDDEN_TICK_MS,
  makeTicker: () => TickSource = workerTicker,
): () => void {
  const ticker = makeTicker();
  ticker.onTick = () => {
    if (document.hidden) onTick();
  };
  const onVisibility = () => {
    if (document.hidden) ticker.start(intervalMs);
    else ticker.stop();
  };
  document.addEventListener('visibilitychange', onVisibility);
  if (document.hidden) ticker.start(intervalMs);
  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    ticker.dispose();
  };
}
