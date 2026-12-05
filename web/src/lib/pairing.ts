"use client";
import { createStore, safeRead, safeWrite } from "./store";

export interface Pairing {
  host: string;  // MagicDNS name (my-mac.tailXXXX.ts.net), ws(s):// URL, or "mock"
  token: string;
}

const KEY = "macremote.pairing.v1";

function load(): Pairing | null {
  const raw = safeRead(KEY);
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    return typeof p?.host === "string" && typeof p?.token === "string" ? p : null;
  } catch {
    return null;
  }
}

export const pairingStore = createStore<{ pairing: Pairing | null; loaded: boolean }>({ pairing: null, loaded: false });

export function initPairing(): void {
  if (pairingStore.get().loaded) return;
  pairingStore.set({ pairing: load(), loaded: true });
}

export function savePairing(p: Pairing | null): void {
  safeWrite(KEY, p ? JSON.stringify(p) : null);
  pairingStore.set({ pairing: p });
}

/**
 * Parse a pairing link or fragment: https://app/#pair&h=<host>&t=<token>
 * Also accepts a bare "#pair&h=…&t=…" or "h=…&t=…".
 */
export function parsePairing(input: string): Pairing | null {
  const s = input.trim();
  if (!s) return null;
  let frag = s;
  const hash = s.indexOf("#");
  if (hash >= 0) frag = s.slice(hash + 1);
  frag = frag.replace(/^pair&?/, "");
  const params = new URLSearchParams(frag);
  const host = params.get("h")?.trim();
  const token = params.get("t")?.trim();
  if (!host || !token || token.length < 20) return null;
  if (!/^[a-zA-Z0-9.\-:/_]+$/.test(host)) return null;
  return { host, token };
}

/**
 * Zero-touch pairing: when the app is served by the Mac itself (over `tailscale serve`), ask it for
 * the pairing. The Mac only answers devices signed in to its owner's Tailscale account.
 * Returns true if a new pairing was saved.
 */
let autoPairInFlight: Promise<boolean> | null = null;
export function autoPair(): Promise<boolean> {
  if (autoPairInFlight) return autoPairInFlight;
  autoPairInFlight = (async () => {
    try {
      const res = await fetch("/api/pair", { cache: "no-store", signal: AbortSignal.timeout(6000) });
      if (!res.ok) return false;
      const p = await res.json();
      if (typeof p?.host !== "string" || typeof p?.token !== "string" || p.token.length < 20) return false;
      const cur = pairingStore.get().pairing;
      if (cur && cur.host === p.host && cur.token === p.token) return false;
      savePairing({ host: p.host, token: p.token });
      return true;
    } catch {
      return false;
    } finally {
      autoPairInFlight = null;
    }
  })();
  return autoPairInFlight;
}
