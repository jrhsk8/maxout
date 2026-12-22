/** Wire-codec tests: base64 round-trips and the compressed bot-bank format. */

import { describe, expect, it } from 'vitest';

import { decodeInputs, encodeInputs, gunzipInputs, gzipInputs } from './input-log.js';

function sampleLog(frames: number): Uint8Array {
  const out = new Uint8Array(frames);
  for (let i = 0; i < frames; i++) {
    out[i] = i % 97 === 0 ? 0x81 : i % 13 === 0 ? 0x02 : 0x00;
  }
  return out;
}

describe('input-log codec', () => {
  it('base64 round-trips byte-exactly, including long logs', () => {
    const log = sampleLog(200_000);
    expect(decodeInputs(encodeInputs(log))).toEqual(log);
  });

  it('gzip round-trips byte-exactly and actually compresses a game-shaped log', async () => {
    const log = sampleLog(100_000);
    const packed = await gzipInputs(log);
    expect(await gunzipInputs(packed)).toEqual(log);
    // The whole point of the format: a banked game must be far smaller than its plain-base64 form.
    expect(packed.length).toBeLessThan(encodeInputs(log).length / 5);
  });

  it('gzip handles the empty log (a zero-frame recording is still valid data)', async () => {
    expect(await gunzipInputs(await gzipInputs(new Uint8Array(0)))).toEqual(new Uint8Array(0));
  });
});
