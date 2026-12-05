// Compact binary frames for the pointer hot path.
//
// Layout (little endian), 7 bytes:
//   u8  type   (1 = move, 2 = scroll)
//   u16 seq    (wraps at 65536, per connection)
//   i16 dx     (pixels; move = cursor points, scroll = scroll pixels)
//   i16 dy

export const FRAME_MOVE = 1;
export const FRAME_SCROLL = 2;
export type FrameType = typeof FRAME_MOVE | typeof FRAME_SCROLL;

export const FRAME_SIZE = 7;
const I16_MAX = 32767;
const I16_MIN = -32768;

export interface PointerFrame {
  type: FrameType;
  seq: number;
  dx: number;
  dy: number;
}

export function clampI16(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const r = Math.round(n);
  return r > I16_MAX ? I16_MAX : r < I16_MIN ? I16_MIN : r;
}

export function encodeFrame(f: PointerFrame): ArrayBuffer {
  const buf = new ArrayBuffer(FRAME_SIZE);
  const v = new DataView(buf);
  v.setUint8(0, f.type);
  v.setUint16(1, f.seq & 0xffff, true);
  v.setInt16(3, clampI16(f.dx), true);
  v.setInt16(5, clampI16(f.dy), true);
  return buf;
}

/** Decode a frame; returns null for anything malformed. Accepts ArrayBuffer or any byte view (e.g. Node Buffer). */
export function decodeFrame(data: ArrayBuffer | ArrayBufferView): PointerFrame | null {
  const v =
    data instanceof ArrayBuffer
      ? new DataView(data)
      : new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (v.byteLength !== FRAME_SIZE) return null;
  const type = v.getUint8(0);
  if (type !== FRAME_MOVE && type !== FRAME_SCROLL) return null;
  return { type, seq: v.getUint16(1, true), dx: v.getInt16(3, true), dy: v.getInt16(5, true) };
}

/** True if `seq` is newer than `last` using 16-bit serial-number arithmetic (RFC 1982). */
export function seqNewer(seq: number, last: number): boolean {
  const diff = (seq - last) & 0xffff;
  return diff !== 0 && diff < 0x8000;
}
