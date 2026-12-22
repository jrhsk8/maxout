/** Checks zipping and unzipping, including data that got damaged. */

import { expect, it } from 'vitest';

import { pipeBytes } from './bytes.js';

const zip = (bytes: Uint8Array) => pipeBytes(bytes, new CompressionStream('gzip'));
const unzip = (bytes: Uint8Array) => pipeBytes(bytes, new DecompressionStream('gzip'));

it('gives back what went in', async () => {
  const bytes = Uint8Array.from({ length: 300_000 }, (_, i) => (i * 7) % 251);
  expect(await unzip(await zip(bytes))).toEqual(bytes);
});

it('says so when the data is damaged, and leaves nothing uncaught', async () => {
  const zipped = await zip(new Uint8Array(5000).fill(7));
  zipped[zipped.length - 6] ^= 0xff;
  await expect(unzip(zipped)).rejects.toThrow();
});
