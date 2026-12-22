/** Runs before every test file, so keep it fast. */

// supabase-js needs WebSocket, and Node before 22 doesn't have it. It only loads if a test asks.
import { createRequire } from 'node:module';

if (globalThis.WebSocket === undefined) {
  const require = createRequire(import.meta.url);
  Object.defineProperty(globalThis, 'WebSocket', {
    configurable: true,
    get() {
      const ws = require('ws');
      Object.defineProperty(globalThis, 'WebSocket', {
        configurable: true,
        writable: true,
        value: ws,
      });
      return ws;
    },
  });
}

// Skip animations, so tests see the finished page.
if (typeof document !== 'undefined') {
  const { MotionGlobalConfig } = await import('framer-motion');
  MotionGlobalConfig.skipAnimations = true;
}

// Tests share one address bar. Put it back after each one.
if (typeof document !== 'undefined') {
  const { afterEach } = await import('vitest');
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });
}

// The test browser can't draw on a canvas and complains on every frame. This keeps it quiet.
if (typeof document !== 'undefined' && typeof HTMLCanvasElement !== 'undefined') {
  const fakeContext2d = {
    imageSmoothingEnabled: false,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    fillRect() {},
    drawImage() {},
    save() {},
    restore() {},
    setLineDash() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
  };
  HTMLCanvasElement.prototype.getContext = () => fakeContext2d;
}
