// Splitting large text messages for WebRTC data channels.
//
// A WebSocket message can be megabytes, but a data channel message is limited by the peer's
// max-message-size (as low as 64 KB on some browsers). Screenshots and clipboard images are bigger,
// so long JSON messages are sent as numbered chunks and reassembled on the other side. A chunk
// starts with \u0001, which a JSON message never does, so ordinary messages pass through as-is.

/** Characters per chunk. UTF-8 is at most 3 bytes per UTF-16 unit here, so a chunk stays under 32 KB. */
export const CHUNK_CHARS = 10_000;
/** Largest reassembled message accepted (matches the WebSocket server's limit). */
export const MAX_REASSEMBLED = 16 * 1024 * 1024;
const MARK = "\u0001";

/** Split `text` into chunks if needed. `id` must differ between concurrent messages. */
export function chunkText(text: string, id: number, size = CHUNK_CHARS): string[] {
  if (text.length <= size) return [text];
  const n = Math.ceil(text.length / size);
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(`${MARK}${id}:${i}:${n}:${text.slice(i * size, (i + 1) * size)}`);
  return out;
}

/** Reassembles chunked messages. `push` returns a complete message, or null while waiting for more. */
export class Reassembler {
  private parts = new Map<number, { got: number; n: number; chunks: string[]; size: number }>();

  constructor(private readonly max = MAX_REASSEMBLED) {}

  push(text: string): string | null {
    if (!text.startsWith(MARK)) return text;
    const m = /^\u0001(\d{1,9}):(\d{1,7}):(\d{1,7}):/.exec(text);
    if (!m) return null;
    const id = Number(m[1]);
    const i = Number(m[2]);
    const n = Number(m[3]);
    if (n < 2 || i >= n || n * CHUNK_CHARS > this.max * 2) return null;
    const body = text.slice(m[0].length);
    let p = this.parts.get(id);
    if (!p) {
      // Bound memory: a peer can only have a few messages in flight.
      if (this.parts.size >= 8) this.parts.delete(this.parts.keys().next().value!);
      p = { got: 0, n, chunks: new Array<string>(n), size: 0 };
      this.parts.set(id, p);
    }
    if (p.n !== n || p.chunks[i] !== undefined) return null;
    p.size += body.length;
    if (p.size > this.max) { this.parts.delete(id); return null; }
    p.chunks[i] = body;
    if (++p.got < n) return null;
    this.parts.delete(id);
    return p.chunks.join("");
  }
}
