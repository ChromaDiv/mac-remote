// WebRTC listener: lets the phone connect without Tailscale.
//
// The agent keeps one WebSocket open to the relay (a Cloudflare Worker) in a room derived from the
// pairing token. When a phone sends an encrypted offer, the agent answers it, swaps ICE candidates,
// and once the data channels open, hands the connection to the normal session code. From then on
// input flows directly between the phone and the Mac (same Wi-Fi, or across the internet when the
// networks allow a direct path), never through the relay.
import { PeerConnection, type DataChannel } from "node-datachannel";
import WebSocket from "ws";
import {
  DC_CONTROL, DC_POINTER, OFFER_MAX_AGE_MS, Reassembler, STUN_SERVERS, chunkText,
  deriveSignalKeys, open, relayUrl, seal, type SignalKeys, type SignalMsg,
} from "@macremote/protocol";
import type { AgentServer, Conn } from "./server";
import { log } from "./log";

export interface RtcOptions {
  /** Relay origin, e.g. https://mac-remote.<you>.workers.dev */
  relay: string;
  token: string;
  server: AgentServer;
  /** ICE servers; defaults to public STUN. Tests pass [] to stay on loopback. */
  iceServers?: string[];
}

/** Connection attempts still negotiating at once; more are refused. */
const MAX_PENDING = 4;
/** A negotiation that hasn't opened its data channels by then is abandoned. */
const SETUP_TIMEOUT_MS = 20_000;
const KEEPALIVE_MS = 25_000;
/** How long a momentarily interrupted connection may take to recover before it's dropped. */
const DISCONNECT_GRACE_MS = 10_000;

export type RelayStatus = "off" | "connecting" | "online" | "offline";

interface Pending {
  sid: string;
  from: string;
  pc: PeerConnection;
  ctl?: DataChannel;
  ptr?: DataChannel;
  timer: NodeJS.Timeout;
  attached: boolean;
  /** Set once the session starts; pointer frames go to it. */
  conn?: RtcConn;
}

export class RtcListener {
  private keys: SignalKeys | null = null;
  private ws: WebSocket | null = null;
  private stopped = true;
  private retry = 0;
  private retryTimer: NodeJS.Timeout | null = null;
  private keepalive: NodeJS.Timeout | null = null;
  private pending = new Map<string, Pending>();
  /** Offer ids already used, with their timestamps: a replayed offer is ignored. */
  private seen = new Map<string, number>();
  /** Incoming relay messages are decrypted asynchronously; this keeps them in order. */
  private chain: Promise<void> = Promise.resolve();
  private _status: RelayStatus = "off";
  private statusListeners = new Set<(s: RelayStatus) => void>();

  constructor(private readonly o: RtcOptions) {}

  get status(): RelayStatus { return this._status; }

  onStatus(fn: (s: RelayStatus) => void): () => void {
    this.statusListeners.add(fn);
    return () => this.statusListeners.delete(fn);
  }

  private setStatus(s: RelayStatus): void {
    if (s === this._status) return;
    this._status = s;
    for (const fn of this.statusListeners) fn(s);
  }

  async start(): Promise<void> {
    this.keys = await deriveSignalKeys(this.o.token);
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.keepalive) clearInterval(this.keepalive);
    this.ws?.close(1000, "Agent stopping");
    this.ws = null;
    for (const p of this.pending.values()) this.drop(p);
    this.setStatus("off");
  }

  private connect(): void {
    if (this.stopped || !this.keys) return;
    this.setStatus("connecting");
    const ws = new WebSocket(relayUrl(this.o.relay, this.keys.room, "mac"), { handshakeTimeout: 10_000 });
    this.ws = ws;
    ws.on("open", () => {
      if (this.ws !== ws) return;
      this.retry = 0;
      this.setStatus("online");
      log.ok(`Online for direct connections via ${new URL(this.o.relay).host}`);
      if (this.keepalive) clearInterval(this.keepalive);
      this.keepalive = setInterval(() => { if (ws.readyState === ws.OPEN) ws.send("ping"); }, KEEPALIVE_MS);
    });
    ws.on("message", (data) => {
      const text = data.toString();
      if (text === "pong") return;
      this.chain = this.chain.then(() => this.onRelay(text)).catch((e) => log.warn(`Signaling error: ${(e as Error).message}`));
    });
    const lost = (why: string) => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.keepalive) clearInterval(this.keepalive);
      if (this.stopped) return;
      this.setStatus("offline");
      // 1 s, 2 s, 4 s … capped at 30 s, with jitter so many Macs don't reconnect in lockstep.
      const delay = Math.min(30_000, 1000 * 2 ** this.retry++) * (0.75 + Math.random() * 0.5);
      if (this.retry === 1) log.warn(`Relay connection lost (${why}); retrying…`);
      this.retryTimer = setTimeout(() => this.connect(), delay);
    };
    ws.on("close", (code) => lost(`closed ${code}`));
    ws.on("error", (e) => { lost(e.message); try { ws.terminate(); } catch { /* ignore */ } });
  }

  private relaySend(to: string, msg: SignalMsg): void {
    const ws = this.ws;
    const keys = this.keys;
    if (!ws || !keys) return;
    void seal(keys.key, msg).then((d) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ to, d })); });
  }

  private async onRelay(text: string): Promise<void> {
    let env: { from?: unknown; d?: unknown; sys?: unknown };
    try { env = JSON.parse(text); } catch { return; }
    if (typeof env.from !== "string" || typeof env.d !== "string" || !this.keys) return;
    const msg = await open(this.keys.key, env.d);
    if (!msg) return; // not from someone holding the token
    const from = env.from;
    switch (msg.k) {
      case "offer": return this.onOffer(from, msg);
      case "cand": {
        const p = this.pending.get(msg.sid);
        if (p && p.from === from) { try { p.pc.addRemoteCandidate(msg.c, msg.mid); } catch { /* bad candidate */ } }
        return;
      }
      case "bye": {
        const p = this.pending.get(msg.sid);
        if (p && p.from === from && !p.attached) this.drop(p);
        return;
      }
      case "answer": return; // the Mac never sends offers
    }
  }

  private onOffer(from: string, msg: Extract<SignalMsg, { k: "offer" }>): void {
    const now = Date.now();
    for (const [sid, at] of this.seen) if (now - at > OFFER_MAX_AGE_MS * 2) this.seen.delete(sid);
    if (Math.abs(now - msg.ts) > OFFER_MAX_AGE_MS || this.seen.has(msg.sid)) return;
    this.seen.set(msg.sid, now);
    const negotiating = [...this.pending.values()].filter((p) => !p.attached);
    if (negotiating.length >= MAX_PENDING) this.drop(negotiating[0]);

    const pc = new PeerConnection(`mac-${msg.sid}`, {
      iceServers: this.o.iceServers ?? STUN_SERVERS,
      // Accept big messages from the phone; outgoing ones are chunked to fit whatever it accepts.
      maxMessageSize: 256 * 1024,
    });
    const p: Pending = {
      sid: msg.sid, from, pc, attached: false,
      timer: setTimeout(() => { if (!p.attached) { log.warn("Direct connection attempt timed out"); this.drop(p); } }, SETUP_TIMEOUT_MS),
    };
    this.pending.set(msg.sid, p);

    pc.onLocalDescription((sdp, type) => {
      if (type === "answer") this.relaySend(from, { k: "answer", sid: msg.sid, sdp });
    });
    pc.onLocalCandidate((c, mid) => this.relaySend(from, { k: "cand", sid: msg.sid, c, mid }));
    pc.onStateChange((state) => {
      if (state === "failed" || state === "closed") this.drop(p);
    });
    // The only data channel handler for this connection's whole life. The two channels can arrive
    // in either order, before or after the session starts, so the pointer channel is wired up the
    // moment it arrives and its frames go to whichever session exists by then.
    pc.onDataChannel((dc) => {
      const label = dc.getLabel();
      if (label === DC_CONTROL && !p.ctl) {
        p.ctl = dc;
        if (!p.attached) this.attach(p);
      } else if (label === DC_POINTER && !p.ptr) {
        p.ptr = dc;
        dc.onMessage((m) => { if (typeof m !== "string") p.conn?.pointerFrame(Buffer.isBuffer(m) ? m : Buffer.from(m)); });
      } else {
        dc.close();
      }
    });
    try {
      pc.setRemoteDescription(msg.sdp, "offer");
    } catch (e) {
      log.warn(`Rejected a malformed offer: ${(e as Error).message}`);
      this.drop(p);
    }
  }

  /** The control channel is open: from here on it's a normal session (hello, auth, input). */
  private attach(p: Pending): void {
    p.attached = true;
    clearTimeout(p.timer);
    const conn = new RtcConn(p, () => this.drop(p));
    p.conn = conn;
    this.o.server.attach(conn);
  }

  private drop(p: Pending): void {
    if (this.pending.get(p.sid) !== p) return;
    this.pending.delete(p.sid);
    clearTimeout(p.timer);
    try { p.pc.close(); } catch { /* already closed */ }
  }
}

/** A session's view of one WebRTC connection: JSON on `ctl`, pointer frames on `ptr`. */
class RtcConn implements Conn {
  readonly unorderedFrames = true;
  private graceTimer: NodeJS.Timeout | null = null;
  readonly who: string;
  private closed = false;
  private closeFns: ((why: string) => void)[] = [];
  private msgFn: ((data: Buffer | string, isBinary: boolean) => void) | null = null;
  private nextChunkId = 1;
  private reassembler = new Reassembler();

  constructor(private readonly p: Pending, private readonly release: () => void) {
    this.who = describePath(p.pc);
    const ctl = p.ctl!;
    ctl.onMessage((m) => {
      if (typeof m === "string") {
        const whole = this.reassembler.push(m);
        if (whole !== null) this.msgFn?.(whole, false);
      } else {
        this.msgFn?.(Buffer.isBuffer(m) ? m : Buffer.from(m), true);
      }
    });
    ctl.onClosed(() => this.ended("closed by the phone"));
    ctl.onError((e) => this.ended(`channel error: ${e}`));
    // "disconnected" is usually a momentary loss (the iPhone's Wi-Fi napping to save power, a
    // roaming blip) that ICE recovers from on its own, so give it time instead of dropping the
    // session. A real loss ends up "failed", or the session's heartbeat times out first.
    p.pc.onStateChange((state) => {
      if (state === "connected") {
        if (this.graceTimer) { clearTimeout(this.graceTimer); this.graceTimer = null; log.info(`${this.who}: connection recovered`); }
      } else if (state === "disconnected") {
        if (!this.graceTimer) {
          log.info(`${this.who}: connection interrupted, waiting for it to recover`);
          this.graceTimer = setTimeout(() => this.ended("network lost"), DISCONNECT_GRACE_MS);
          this.graceTimer.unref();
        }
      } else if (state === "failed" || state === "closed") {
        this.ended(state === "failed" ? "network lost" : "closed by the phone");
      }
    });
  }

  /** A pointer frame from the unordered channel (wired up by the listener when it arrives). */
  pointerFrame(buf: Buffer): void {
    if (!this.closed) this.msgFn?.(buf, true);
  }

  isOpen(): boolean {
    return !this.closed && !!this.p.ctl?.isOpen();
  }

  send(text: string): void {
    const ctl = this.p.ctl;
    if (!ctl || !this.isOpen()) return;
    for (const part of chunkText(text, this.nextChunkId++)) ctl.sendMessage(part);
  }

  close(code: number, reason: string): void {
    if (this.closed) return;
    // No close codes on data channels: tell the client why, then close.
    try { this.p.ctl?.sendMessage(JSON.stringify({ t: "close", code, reason })); } catch { /* closing */ }
    setTimeout(() => this.ended(reason), 150).unref();
  }

  terminate(): void {
    this.ended("terminated");
  }

  onMessage(fn: (data: Buffer | string, isBinary: boolean) => void): void {
    this.msgFn = fn;
  }

  onClose(fn: (why: string) => void): void {
    this.closeFns.push(fn);
  }

  private ended(why: string): void {
    if (this.closed) return;
    this.closed = true;
    if (this.graceTimer) clearTimeout(this.graceTimer);
    this.release();
    for (const fn of this.closeFns) fn(why);
  }
}

/** "webrtc 192.168.1.20 (direct)", for the log. */
function describePath(pc: PeerConnection): string {
  try {
    const pair = (pc as unknown as { getSelectedCandidatePair(): { remote: { address: string; type: string } } | null }).getSelectedCandidatePair();
    if (pair) return `webrtc ${pair.remote.address} (${pair.remote.type === "relay" ? "relayed" : "direct"})`;
  } catch { /* not available */ }
  return "webrtc";
}
