/**
 * The start of an answer, `most` bytes at the longest, and whether that is all of it.
 * What a server says about its length, or leaves out, is not gone by: the rest is not
 * waited for.
 */
export async function readUpTo(
  response: Response,
  most: number
): Promise<{ bytes: Uint8Array<ArrayBuffer>; isWhole: boolean }> {
  const parts: Uint8Array[] = [];
  let size = 0;
  let isWhole = true;
  if (response.body) {
    for await (const part of response.body) {
      const room = most - size;
      if (part.length > room) {
        parts.push(part.subarray(0, room));
        size += room;
        isWhole = false;
        // Leaving the loop closes the connection.
        break;
      }
      parts.push(part);
      size += part.length;
    }
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return { bytes, isWhole };
}
