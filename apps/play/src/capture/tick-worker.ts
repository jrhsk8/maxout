/** A timer in a worker, where the browser doesn't slow it down in the background. */

let timer: ReturnType<typeof setInterval> | null = null;

self.onmessage = (e: MessageEvent<number | 'stop'>) => {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
  if (typeof e.data === 'number') {
    timer = setInterval(() => self.postMessage(0), e.data);
  }
};
