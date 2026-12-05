"use client";
// App-wide singletons: the connection, the pointer sender, modifier state, and helpers that
// every panel uses to talk to the Mac.
import type { Action, MediaKey, Mod, MouseButton, NamedKey, RequestMethod, RequestParams, RequestResults } from "@macremote/protocol";
import { hasWebCrypto } from "@macremote/protocol";
import { Transport, socketUrl, type ConnState, type SocketLike } from "./transport";
import { RtcSocket } from "./rtc";
import { RaceSocket, type RaceCandidate } from "./race";
import { InputSender } from "./input-sender";
import { MockSocket } from "./mock";
import { createStore } from "./store";
import { settingsStore } from "./settings";
import { isLocalMode, type Pairing } from "./pairing";
import { feedback } from "./feedback";
import { computerName, osStore } from "./os";

export const connStore = createStore<ConnState>({
  status: "idle", latencyMs: null, attempt: 0, nextRetryAt: null, lastError: null, host: null, via: null,
});

let transport: Transport | null = null;
let unsub: (() => void) | null = null;
let currentKey = "";

export function getTransport(): Transport | null {
  return transport;
}

export const isMockHost = (host: string) => host === "mock";

/** Give WebRTC this long before also trying Tailscale. */
const TAILSCALE_HEAD_START_MS = 1500;

/** A labelled WebSocket, so the UI can show which path is in use. */
function labeledWebSocket(url: string, via: string): SocketLike {
  const ws = new WebSocket(url) as unknown as SocketLike & { via?: string };
  Object.defineProperty(ws, "via", { value: via });
  return ws;
}

/**
 * How to reach the Mac, best first:
 * 1. In local mode (this page is served by the Mac itself), its WebSocket on the same origin.
 * 2. WebRTC through the relay: direct, encrypted, no Tailscale needed.
 * 3. Tailscale, if the pairing has a MagicDNS name, started shortly after WebRTC.
 */
export function socketFactory(p: Pairing): () => SocketLike {
  if (isLocalMode(p)) {
    return () => labeledWebSocket(`ws://${location.host}/ws`, "Local network");
  }
  const candidates: RaceCandidate[] = [];
  if (p.relay && hasWebCrypto()) {
    candidates.push({ create: () => new RtcSocket({ relay: p.relay!, token: p.token }), delayMs: 0 });
  }
  if (p.host) {
    const url = socketUrl(p.host);
    candidates.push({ create: () => labeledWebSocket(url, url.includes(".ts.net") ? "Tailscale" : "WebSocket"), delayMs: TAILSCALE_HEAD_START_MS });
  }
  if (candidates.length === 0) {
    return () => { throw new Error(p.lan ? `Open local mode to reach this ${computerName()}` : `No way to reach this ${computerName()} in the pairing`); };
  }
  if (candidates.length === 1) return candidates[0].create;
  return () => new RaceSocket(candidates);
}

export function connect(p: Pairing | null): void {
  const key = p ? `${p.host}|${p.token}|${p.relay ?? ""}|${p.lan ?? ""}` : "";
  if (key === currentKey && transport) return;
  currentKey = key;
  unsub?.();
  transport?.stop();
  transport = null;
  if (!p) {
    connStore.set({ status: "idle", latencyMs: null, host: null, lastError: null });
    return;
  }
  const t = new Transport({
    url: "",
    token: p.token,
    createSocket: isMockHost(p.host) ? () => new MockSocket() : socketFactory(p),
    clientName: typeof navigator !== "undefined" ? navigator.userAgent.match(/iPhone|iPad|Android|Mac|Windows/)?.[0] ?? "web" : "web",
  });
  let wasOpen = false;
  unsub = t.subscribe((s) => {
    connStore.set(s);
    if (s.os && s.os !== osStore.get().os) osStore.set({ os: s.os });
    if (s.status === "open" && !wasOpen) {
      sender.resetSeq();
      // The agent released everything when the previous connection dropped.
      modStore.set({ armed: [], locked: [] });
    }
    wasOpen = s.status === "open";
  });
  transport = t;
  t.start();
}

export const sender = new InputSender(
  () => transport,
  () => settingsStore.get(),
);

// ------------------------------------------------------------ modifiers
// Tap = armed for the next key/click (one-shot). Tap again = locked (held down on the Mac, so
// it also applies to trackpad clicks and drags). Tap a locked one to release it.

export const modStore = createStore<{ armed: Mod[]; locked: Mod[] }>({ armed: [], locked: [] });

export function toggleMod(m: Mod): void {
  const { armed, locked } = modStore.get();
  if (locked.includes(m)) {
    transport?.sendJson({ t: "mod", m, down: false });
    modStore.set({ locked: locked.filter((x) => x !== m) });
  } else if (armed.includes(m)) {
    transport?.sendJson({ t: "mod", m, down: true });
    modStore.set({ armed: armed.filter((x) => x !== m), locked: [...locked, m] });
  } else {
    modStore.set({ armed: [...armed, m] });
  }
  feedback("tick");
}

/** Press and release a modifier on its own (e.g. a lone Shift or Cmd). */
export function tapModAlone(m: Mod): void {
  transport?.sendJson({ t: "mod", m, down: true });
  transport?.sendJson({ t: "mod", m, down: false });
  feedback("tick");
}

export function clearMods(sendRelease: boolean): void {
  const { locked } = modStore.get();
  if (sendRelease) for (const m of locked) transport?.sendJson({ t: "mod", m, down: false });
  modStore.set({ armed: [], locked: [] });
}

function takeArmed(extra: Mod[] = []): Mod[] {
  const { armed } = modStore.get();
  if (armed.length) modStore.set({ armed: [] });
  return [...new Set([...extra, ...armed])];
}

// ------------------------------------------------------------ actions

export function sendKey(key: { k?: NamedKey; ch?: string }, mods: Mod[] = []): void {
  const all = takeArmed(mods);
  transport?.sendJson({ t: "key", ...(key.k ? { k: key.k } : { ch: key.ch! }), ...(all.length ? { mods: all } : {}) });
}

export function sendText(s: string): void {
  if (!s) return;
  const armed = modStore.get().armed;
  // With an armed modifier, a typed character is a shortcut (e.g. Cmd + c), not text.
  if (armed.length && [...s].length === 1) {
    sendKey({ ch: s });
    return;
  }
  transport?.sendJson({ t: "text", s });
}

export function click(button: MouseButton): void {
  const mods = takeArmed();
  for (const m of mods) transport?.sendJson({ t: "mod", m, down: true });
  transport?.sendJson({ t: "btn", b: button, a: "click" });
  for (const m of mods.reverse()) transport?.sendJson({ t: "mod", m, down: false });
}

export function buttonDown(button: MouseButton, drag = false): void {
  transport?.sendJson({ t: "btn", b: button, a: drag ? "drag" : "down" });
}

export function buttonUp(button: MouseButton): void {
  transport?.sendJson({ t: "btn", b: button, a: "up" });
}

export function media(k: MediaKey): void {
  transport?.sendJson({ t: "media", k });
  feedback("tick");
}

export function releaseAll(): void {
  transport?.sendJson({ t: "release" });
}

export async function request<M extends RequestMethod>(m: M, p?: RequestParams[M], timeoutMs?: number): Promise<RequestResults[M]> {
  if (!transport) throw new Error("Not paired");
  return transport.request(m, p, timeoutMs);
}

export function runAction(a: Action): void {
  feedback("tick");
  if (a.type === "key") sendKey({ k: a.k, ch: a.ch }, a.mods ?? []);
  else if (a.type === "media") media(a.k);
  else void request("appScript", { app: a.app, op: a.op, ...(a.arg !== undefined ? { arg: a.arg } : {}) }).catch(() => feedback("error"));
}
