// WebSocket connection to the Mac agent: auth, heartbeat + latency, auto-reconnect with
// exponential backoff + jitter, instant reconnect on resume, request/response with timeouts.
// Pure TypeScript (no React) so it can be unit-tested with fake sockets and fake timers.
import {
  CLOSE, PROTOCOL_VERSION,
  type AgentMsg, type ClientMsg, type DesktopOs, type RequestMethod, type RequestParams, type RequestResults,
} from "@macremote/protocol";
import { backoffDelay } from "./backoff";

export interface SocketLike {
  binaryType: string;
  readonly readyState: number;
  readonly bufferedAmount: number;
  send(data: string | ArrayBuffer): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code: number; reason?: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  /** How this socket reaches the Mac, for display ("Tailscale", "Direct (WebRTC)", …). */
  readonly via?: string;
}

export type ConnStatus =
  | "idle"          // no credentials / not started
  | "connecting"    // socket opening or waiting for welcome
  | "open"          // authenticated
  | "waiting"       // backing off before the next attempt
  | "unauthorized"; // token rejected — needs re-pairing

export interface ConnState {
  status: ConnStatus;
  latencyMs: number | null;
  attempt: number;
  nextRetryAt: number | null;
  lastError: string | null;
  host: string | null;
  /** The path of the open connection. */
  via?: string | null;
  /** The computer's operating system, from the welcome message (older agents: Mac). */
  os?: DesktopOs;
}

export interface TransportOptions {
  url: string;
  token: string;
  createSocket?: (url: string) => SocketLike;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (h: unknown) => void;
  random?: () => number;
  pingIntervalMs?: number;
  pongTimeoutMs?: number;
  requestTimeoutMs?: number;
  clientName?: string;
}

const OPEN = 1;
/** Above this many queued bytes, pointer frames are held back (merged) instead of sent. */
export const MAX_BUFFERED = 4 * 1024;

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: unknown };

export class Transport {
  private ws: SocketLike | null = null;
  private state: ConnState = { status: "idle", latencyMs: null, attempt: 0, nextRetryAt: null, lastError: null, host: null };
  private listeners = new Set<(s: ConnState) => void>();
  private pending = new Map<number, Pending>();
  private nextReqId = 1;
  private pingId = 0;
  private lastPongAt = 0;
  private pingTimer: unknown = null;
  private retryTimer: unknown = null;
  private stopped = true;
  private readonly o: Required<Omit<TransportOptions, "createSocket">> & { createSocket: (url: string) => SocketLike };

  constructor(opts: TransportOptions) {
    this.o = {
      createSocket: opts.createSocket ?? ((u) => new WebSocket(u) as unknown as SocketLike),
      now: opts.now ?? (() => performance.now()),
      setTimer: opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms)),
      clearTimer: opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>)),
      random: opts.random ?? Math.random,
      pingIntervalMs: opts.pingIntervalMs ?? 2000,
      pongTimeoutMs: opts.pongTimeoutMs ?? 5000,
      requestTimeoutMs: opts.requestTimeoutMs ?? 8000,
      clientName: opts.clientName ?? "pwa",
      url: opts.url,
      token: opts.token,
    };
  }

  // ------------------------------------------------------------ state

  get snapshot(): ConnState { return this.state; }
  get isOpen(): boolean { return this.state.status === "open"; }

  subscribe(fn: (s: ConnState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<ConnState>): void {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l(this.state);
  }

  // ------------------------------------------------------------ lifecycle

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.clearRetry();
    this.teardown("stopped");
    this.set({ status: "idle", latencyMs: null, nextRetryAt: null });
  }

  /** Reconnect immediately, skipping any backoff (reconnect button, app resume, network back). */
  reconnectNow(): void {
    if (this.stopped || this.state.status === "open") return;
    this.forceReconnect("reconnect");
  }

  private forceReconnect(reason: string): void {
    this.clearRetry();
    this.teardown(reason);
    this.set({ attempt: 0, latencyMs: null });
    this.connect();
  }

  /**
   * Called when the app returns to the foreground. iOS may have frozen us with a socket that
   * looks open but is dead, so verify with an immediate ping and reconnect fast if silent.
   */
  resume(): void {
    if (this.stopped) return;
    if (this.state.status !== "open") { this.reconnectNow(); return; }
    const sentAt = this.o.now();
    this.ping();
    this.o.setTimer(() => {
      if (this.state.status === "open" && this.lastPongAt < sentAt) this.forceReconnect("resume check failed");
    }, 1500);
  }

  private connect(): void {
    if (this.stopped) return;
    this.set({ status: "connecting", nextRetryAt: null, lastError: null });
    let ws: SocketLike;
    try {
      ws = this.o.createSocket(this.o.url);
    } catch (e) {
      this.set({ lastError: (e as Error).message });
      this.scheduleRetry();
      return;
    }
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      ws.send(JSON.stringify({ t: "hello", token: this.o.token, v: PROTOCOL_VERSION, client: this.o.clientName } satisfies ClientMsg));
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws || typeof ev.data !== "string") return;
      let msg: AgentMsg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      this.onMessage(msg);
    };
    ws.onerror = () => { /* onclose follows */ };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.stopPing();
      this.failPending("Disconnected");
      if (ev.code === CLOSE.AUTH_FAILED) {
        this.set({ status: "unauthorized", latencyMs: null, lastError: this.state.lastError ?? "Pairing token rejected" });
        return;
      }
      const why =
        ev.code === CLOSE.REPLACED ? "Another device took over" :
        ev.code >= 4100 && ev.reason ? ev.reason :
        `Closed (${ev.code})`;
      this.set({ latencyMs: null, via: null, lastError: this.state.lastError ?? why });
      this.scheduleRetry();
    };
  }

  private onMessage(msg: AgentMsg): void {
    switch (msg.t) {
      case "welcome":
        this.lastPongAt = this.o.now();
        this.set({ status: "open", attempt: 0, lastError: null, host: msg.host, via: this.ws?.via ?? null, os: msg.os ?? "mac" });
        this.startPing();
        return;
      case "pong": {
        const now = this.o.now();
        this.lastPongAt = now;
        const rtt = Math.max(0, now - msg.ts);
        const prev = this.state.latencyMs;
        this.set({ latencyMs: Math.round(prev == null ? rtt : prev * 0.6 + rtt * 0.4) });
        return;
      }
      case "res": {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        this.o.clearTimer(p.timer);
        if (msg.ok) p.resolve(msg.data);
        else p.reject(new Error(msg.err ?? "Request failed"));
        return;
      }
      case "error":
        this.set({ lastError: msg.msg });
        return;
    }
  }

  private scheduleRetry(): void {
    if (this.stopped) return;
    const delay = backoffDelay(this.state.attempt, 300, 8000, this.o.random);
    this.set({ status: "waiting", attempt: this.state.attempt + 1, nextRetryAt: this.o.now() + delay });
    this.clearRetry();
    this.retryTimer = this.o.setTimer(() => { this.retryTimer = null; this.connect(); }, delay);
  }

  private clearRetry(): void {
    if (this.retryTimer != null) this.o.clearTimer(this.retryTimer);
    this.retryTimer = null;
  }

  private teardown(reason: string): void {
    this.stopPing();
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onclose = ws.onmessage = ws.onopen = ws.onerror = null;
      try { ws.close(1000, reason); } catch { /* ignore */ }
    }
    this.failPending("Disconnected");
  }

  private failPending(reason: string): void {
    for (const [, p] of this.pending) { this.o.clearTimer(p.timer); p.reject(new Error(reason)); }
    this.pending.clear();
  }

  // ------------------------------------------------------------ heartbeat

  private startPing(): void {
    this.stopPing();
    const tick = () => {
      if (this.state.status !== "open") return;
      if (this.o.now() - this.lastPongAt > this.o.pongTimeoutMs) {
        // Silent connection: drop it and reconnect right away.
        this.set({ lastError: "Heartbeat lost" });
        this.forceReconnect("heartbeat");
        return;
      }
      this.ping();
      this.pingTimer = this.o.setTimer(tick, this.o.pingIntervalMs);
    };
    this.ping();
    this.pingTimer = this.o.setTimer(tick, this.o.pingIntervalMs);
  }

  private stopPing(): void {
    if (this.pingTimer != null) this.o.clearTimer(this.pingTimer);
    this.pingTimer = null;
  }

  private ping(): void {
    this.sendJson({ t: "ping", id: ++this.pingId, ts: this.o.now() });
  }

  // ------------------------------------------------------------ sending

  /** Bytes queued in the socket; used to avoid building a backlog of pointer frames. */
  get buffered(): number {
    return this.ws?.bufferedAmount ?? 0;
  }

  get canSendFrame(): boolean {
    return this.isOpen && this.buffered <= MAX_BUFFERED;
  }

  sendJson(msg: ClientMsg): boolean {
    const ws = this.ws;
    if (!ws || ws.readyState !== OPEN) return false;
    if (msg.t !== "ping" && msg.t !== "hello" && this.state.status !== "open") return false;
    ws.send(JSON.stringify(msg));
    return true;
  }

  sendFrame(buf: ArrayBuffer): boolean {
    const ws = this.ws;
    if (!ws || ws.readyState !== OPEN || this.state.status !== "open") return false;
    ws.send(buf);
    return true;
  }

  request<M extends RequestMethod>(m: M, p?: RequestParams[M], timeoutMs = this.o.requestTimeoutMs): Promise<RequestResults[M]> {
    if (this.state.status !== "open") return Promise.reject(new Error("Not connected"));
    const id = this.nextReqId++;
    return new Promise((resolve, reject) => {
      const timer = this.o.setTimer(() => {
        this.pending.delete(id);
        reject(new Error("Request timed out"));
      }, timeoutMs);
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
      if (!this.sendJson({ t: "req", id, m, ...(p !== undefined ? { p } : {}) } as ClientMsg)) {
        this.pending.delete(id);
        this.o.clearTimer(timer);
        reject(new Error("Not connected"));
      }
    });
  }
}

/** Build the WebSocket URL from a paired host: bare MagicDNS name → wss://host/ws. */
export function socketUrl(host: string): string {
  const h = host.trim().replace(/\/+$/, "");
  if (/^wss?:\/\//.test(h)) return /\/ws$/.test(h) ? h : `${h}/ws`;
  if (/^https?:\/\//.test(h)) return h.replace(/^http/, "ws") + "/ws";
  return `wss://${h}/ws`;
}
