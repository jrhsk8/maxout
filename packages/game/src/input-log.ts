/** Saves a game as one byte of buttons per frame. */

import { decodeBase64, encodeBase64, pipeBytes } from '@trainer/core';

/** One byte per frame. */
export function encodeInputs(inputs: Uint8Array): string {
  return encodeBase64(inputs);
}

/** Decode a base64 input log back to controller bytes. */
export function decodeInputs(b64: string): Uint8Array {
  return decodeBase64(b64);
}

export async function gzipInputs(inputs: Uint8Array): Promise<string> {
  return encodeInputs(await pipeBytes(inputs, new CompressionStream('gzip')));
}

export async function gunzipInputs(b64gz: string): Promise<Uint8Array> {
  return pipeBytes(decodeInputs(b64gz), new DecompressionStream('gzip'));
}
