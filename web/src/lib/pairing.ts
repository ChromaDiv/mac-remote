"use client";
import { createStore, safeRead, safeWrite } from "./store";

export interface Pairing {
  /** Tailscale MagicDNS name (my-mac.tailXXXX.ts.net), a ws(s):// URL, "mock", or "" when not used. */
  host: string;
  token: string;
  /** WebRTC relay origin (https://…). When set, the app connects directly over WebRTC first. */
  relay?: string;
  /** The Mac on the local network ("Johns-MacBook.local:4950"), for local mode. */
  lan?: string;
}

const KEY = "macremote.pairing.v1";

function load(): Pairing | null {
  const raw = safeRead(KEY);
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    if (typeof p?.host !== "string" || typeof p?.token !== "string") return null;
    return {
      host: p.host, token: p.token,
      ...(typeof p.relay === "string" ? { relay: p.relay } : {}),
      ...(typeof p.lan === "string" ? { lan: p.lan } : {}),
    };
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
 * Parse a pairing link or fragment: https://app/#pair&t=<token>&s=<relay>&h=<tailscale host>&l=<lan host>
 * Only the token is required, plus at least one way to reach the Mac (s, h or l).
 * Also accepts a bare "#pair&…" or "t=…&…".
 */
export function parsePairing(input: string): Pairing | null {
  const s = input.trim();
  if (!s) return null;
  let frag = s;
  const hash = s.indexOf("#");
  if (hash >= 0) frag = s.slice(hash + 1);
  frag = frag.replace(/^pair&?/, "");
  const params = new URLSearchParams(frag);
  const host = params.get("h")?.trim() ?? "";
  const token = params.get("t")?.trim();
  const relay = params.get("s")?.trim();
  const lan = params.get("l")?.trim();
  if (!token || token.length < 20) return null;
  if (host && !/^[a-zA-Z0-9.\-:/_]+$/.test(host)) return null;
  const p: Pairing = { host, token };
  if (relay) {
    try {
      const u = new URL(relay);
      // http only for local development of the relay.
      if (u.protocol !== "https:" && !(u.protocol === "http:" && /^(localhost|127\.0\.0\.1)$/.test(u.hostname))) return null;
      p.relay = u.origin;
    } catch { return null; }
  }
  if (lan) {
    if (!/^[a-zA-Z0-9.\-]+(:\d{1,5})?$/.test(lan)) return null;
    p.lan = lan;
  }
  if (!p.host && !p.relay && !p.lan) return null;
  return p;
}

/** The pairing as a link fragment, e.g. to hand it to the app served from the Mac in local mode. */
export function pairingFragment(p: Pairing): string {
  const params = new URLSearchParams({ t: p.token });
  if (p.host) params.set("h", p.host);
  if (p.relay) params.set("s", p.relay);
  if (p.lan) params.set("l", p.lan);
  return `#pair&${params.toString()}`;
}

/** True when this page is the copy of the app served by the Mac on the local network. */
export function isLocalMode(p: Pairing | null): boolean {
  return typeof location !== "undefined" && !!p?.lan && location.host === p.lan;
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
      const next = parsePairing(pairingFragment({ host: p.host, token: p.token, relay: p.relay, lan: p.lan }));
      if (!next) return false;
      if (cur && pairingFragment(cur) === pairingFragment(next)) return false;
      savePairing(next);
      return true;
    } catch {
      return false;
    } finally {
      autoPairInFlight = null;
    }
  })();
  return autoPairInFlight;
}
