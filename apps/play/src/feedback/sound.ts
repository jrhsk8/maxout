/** NES-style result chiptune. */

/** The `AudioContext` constructor, or `null` when Web Audio is unavailable. */
function audioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  // Older Safari has another name for this.
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function tone(
  ctx: AudioContext,
  freq: number,
  start: number,
  duration: number,
  peak: number,
  type: OscillatorType,
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

const WIN_ARPEGGIO = [523.25, 659.25, 783.99, 1046.5];
const BELOW_BLIP = [392.0];

export function playResultSound(win: boolean): void {
  const Ctor = audioContextCtor();
  if (!Ctor) return;
  let ctx: AudioContext;
  try {
    ctx = new Ctor();
  } catch {
    return;
  }
  const now = ctx.currentTime;
  const notes = win ? WIN_ARPEGGIO : BELOW_BLIP;
  const step = win ? 0.09 : 0.18;
  const peak = win ? 0.2 : 0.12;
  const type: OscillatorType = win ? 'square' : 'triangle';
  notes.forEach((freq, i) => tone(ctx, freq, now + i * step, step, peak, type));

  // Free the context once the jingle has finished playing.
  const lifetimeMs = (notes.length * step + 0.2) * 1000;
  setTimeout(() => void ctx.close().catch(() => {}), lifetimeMs);
}
