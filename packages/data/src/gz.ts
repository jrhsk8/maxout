/** Zips saved games. */

import { decodeBase64, encodeBase64, pipeBytes } from '@trainer/core';

export async function gzipText(text: string): Promise<string> {
  return encodeBase64(
    await pipeBytes(new TextEncoder().encode(text), new CompressionStream('gzip')),
  );
}

export async function gunzipText(b64gz: string): Promise<string> {
  return new TextDecoder().decode(
    await pipeBytes(decodeBase64(b64gz), new DecompressionStream('gzip')),
  );
}
