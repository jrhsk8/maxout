/** Turns bytes into text and back, and zips them. */

/** Encode bytes as base64. */
export function encodeBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

/** Decode a base64 string back to bytes. */
export function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Read and write at the same time. Waiting for the write to finish first gets stuck on anything
 * big.
 */
export async function pipeBytes(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  // The stream won't take every kind of buffer, so copy it into a plain one.
  const chunk = new Uint8Array(bytes.length);
  chunk.set(bytes);
  // Broken data makes both of these fail, so wait on them together or one goes uncaught.
  const [out] = await Promise.all([
    new Response(stream.readable).arrayBuffer(),
    writer.write(chunk).then(() => writer.close()),
  ]);
  return new Uint8Array(out);
}
