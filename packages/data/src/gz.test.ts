/** Checks the text gzip codec duel replays store through. */

import { describe, expect, it } from 'vitest';

import { gunzipText, gzipText } from './gz.js';

describe('gz text codec', () => {
  it('round-trips text exactly', async () => {
    const log = 'QUJD'.repeat(5000) + '{"events":[1,2,3]}';
    expect(await gunzipText(await gzipText(log))).toBe(log);
  });

  it('shrinks a repetitive input log well below its plain size', async () => {
    // Base64 input logs repeat heavily (held directions, idle frames).
    const log = 'AAAA'.repeat(10_000);
    const packed = await gzipText(log);
    expect(packed.length).toBeLessThan(log.length / 5);
  });

  it('usernames empty text (an abandoned game with a lost log)', async () => {
    expect(await gunzipText(await gzipText(''))).toBe('');
  });
});
