// WebRTC signaling: how the phone and the Mac find each other without Tailscale.
//
// Both sides connect to a tiny relay (a Cloudflare Worker, see /signal) in a "room" whose id is
// derived from the pairing token, and swap SDP offers/answers and ICE candidates through it.
// Every payload is encrypted and authenticated with AES-GCM under a key that is also derived from
// the token, so the relay learns nothing and cannot forge or alter a message: it can't swap in its
// own DTLS fingerprint to sit in the middle of the connection. Once the data channels are open, the
// relay is out of the picture and all input flows directly between the phone and the Mac.
//
// Uses Web Crypto only, so the same code runs in browsers (secure contexts) and Node 20+.

/** Messages sealed inside the relay envelope. `sid` identifies one connection attempt. */
export type SignalMsg =
  | { k: "offer"; sid: string; sdp: string; ts: number }
  | { k: "answer"; sid: string; sdp: string }
  | { k: "cand"; sid: string; c: string; mid: string }
  | { k: "bye"; sid: string };

/**
 * Relay envelopes (plaintext JSON on the relay's WebSocket).
 * client → relay: `{ to?: string, d: sealed }`  (the Mac must say `to`; a phone's message goes to the Mac)
 * relay → client: `{ from: string, d: sealed }` or `{ sys: "offline" | "online" }`.
 */
export interface RelayIn { from: string; d: string }
export interface RelaySys { sys: "offline" | "online" }
export const SIGNAL_MAX_MESSAGE = 16 * 1024;
/** Offers older than this are refused (replay protection). */
export const OFFER_MAX_AGE_MS = 2 * 60_000;

// Type names that exist both in DOM lib and in Node's globals.
type Subtle = typeof globalThis.crypto.subtle;
export type SignalKey = Awaited<ReturnType<Subtle["importKey"]>>;

export interface SignalKeys {
  /** Opaque room name on the relay: 32 hex chars, derived from the token. */
  room: string;
  key: SignalKey;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function subtle(): Subtle {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error("Web Crypto is unavailable (the page must be served over HTTPS)");
  return s;
}

export function hasWebCrypto(): boolean {
  return !!globalThis.crypto?.subtle;
}

function toHex(b: ArrayBuffer): string {
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** Derive the relay room id and the message key from the pairing token (HKDF-SHA256). */
export async function deriveSignalKeys(token: string): Promise<SignalKeys> {
  const s = subtle();
  const base = await s.importKey("raw", enc.encode(token), "HKDF", false, ["deriveBits", "deriveKey"]);
  const salt = enc.encode("mac-remote/signal/v1");
  const roomBits = await s.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: enc.encode("room") }, base, 128);
  const key = await s.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: enc.encode("aes-gcm") },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
  );
  return { room: toHex(roomBits), key };
}

/** Encrypt a signaling message: base64url(iv[12] ‖ ciphertext+tag). */
export async function seal(key: SignalKey, msg: SignalMsg): Promise<string> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(msg)));
  const out = new Uint8Array(12 + ct.byteLength);
  out.set(iv, 0);
  out.set(new Uint8Array(ct), 12);
  return b64url(out);
}

/** Decrypt and validate. Returns null for anything forged, corrupted or malformed. */
export async function open(key: SignalKey, sealed: string): Promise<SignalMsg | null> {
  if (typeof sealed !== "string" || sealed.length > SIGNAL_MAX_MESSAGE * 2) return null;
  const bytes = fromB64url(sealed);
  if (!bytes || bytes.length < 12 + 16) return null;
  let plain: ArrayBuffer;
  try {
    plain = await subtle().decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, key, bytes.slice(12));
  } catch {
    return null;
  }
  let m: unknown;
  try { m = JSON.parse(dec.decode(plain)); } catch { return null; }
  return validSignal(m) ? m : null;
}

const SID = /^[A-Za-z0-9_-]{8,64}$/;
const isStr = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;

function validSignal(m: unknown): m is SignalMsg {
  if (!m || typeof m !== "object") return false;
  const o = m as Record<string, unknown>;
  if (!isStr(o.sid, 64) || !SID.test(o.sid)) return false;
  switch (o.k) {
    case "offer": return isStr(o.sdp, SIGNAL_MAX_MESSAGE) && typeof o.ts === "number" && Number.isFinite(o.ts);
    case "answer": return isStr(o.sdp, SIGNAL_MAX_MESSAGE);
    case "cand": return isStr(o.c, 1024) && isStr(o.mid, 64);
    case "bye": return true;
    default: return false;
  }
}

export function newSid(): string {
  return b64url(globalThis.crypto.getRandomValues(new Uint8Array(12)));
}

/** Public STUN servers used to discover each side's address (free, no account). */
export const STUN_SERVERS = ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"];

/** Data channel labels. `ctl` is reliable and ordered (JSON); `ptr` is unordered with no retransmits (pointer frames). */
export const DC_CONTROL = "ctl";
export const DC_POINTER = "ptr";

/** Relay WebSocket URL for a room. `base` is the web app / relay origin, e.g. https://mac-remote.example.workers.dev */
export function relayUrl(base: string, room: string, role: "mac" | "phone"): string {
  const u = new URL(base);
  u.protocol = u.protocol === "http:" ? "ws:" : "wss:";
  u.pathname = `/signal/${room}`;
  u.search = `role=${role}`;
  u.hash = "";
  return u.toString();
}
