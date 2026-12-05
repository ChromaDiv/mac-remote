// A WebRTC connection to the Mac that looks like a WebSocket to the Transport.
//
// Setup goes through the relay (see /signal): the phone sends an encrypted offer to the Mac's room,
// the Mac answers, both trickle ICE candidates, and the data channels open directly between them.
// After that the relay socket is closed. JSON travels on a reliable, ordered channel; pointer
// frames on an unordered channel with no retransmits, so a lost packet never delays later motion.
import { computerName } from "./os";
import {
  CLOSE, DC_CONTROL, DC_POINTER, Reassembler, STUN_SERVERS, chunkText,
  deriveSignalKeys, newSid, open, relayUrl, seal, type SignalKeys, type SignalMsg,
} from "@macremote/protocol";
import type { SocketLike } from "./transport";

export interface RtcSocketOptions {
  /** Relay origin, e.g. https://mac-remote.<you>.workers.dev */
  relay: string;
  token: string;
  /** Give up if the channels aren't open by then. */
  timeoutMs?: number;
  iceServers?: string[];
  /** Injected in tests (Node has no RTCPeerConnection). */
  RTCPeerConnection?: typeof RTCPeerConnection;
  WebSocket?: typeof WebSocket;
}

const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 3;

const keyCache = new Map<string, Promise<SignalKeys>>();
function keysFor(token: string): Promise<SignalKeys> {
  let k = keyCache.get(token);
  if (!k) {
    k = deriveSignalKeys(token);
    k.catch(() => keyCache.delete(token));
    keyCache.set(token, k);
  }
  return k;
}

export class RtcSocket implements SocketLike {
  binaryType = "arraybuffer";
  readyState = CONNECTING;
  readonly via = "Direct (WebRTC)";
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code: number; reason?: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;

  private pc: RTCPeerConnection | null = null;
  private ctl: RTCDataChannel | null = null;
  private ptr: RTCDataChannel | null = null;
  private sig: WebSocket | null = null;
  private sigQueue: string[] = [];
  private keys: SignalKeys | null = null;
  private readonly sid = newSid();
  private remoteSet = false;
  private earlyCandidates: RTCIceCandidateInit[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private closeCode: number | null = null;
  private closeReason = "";
  private reassembler = new Reassembler();
  private nextChunkId = 1;
  private inbox: Promise<void> = Promise.resolve();

  constructor(private readonly o: RtcSocketOptions) {
    this.timer = setTimeout(() => this.fail(CLOSE.RTC_FAILED, `Couldn't reach the ${computerName()} directly`), o.timeoutMs ?? 10_000);
    this.start().catch((e) => this.fail(CLOSE.RTC_FAILED, (e as Error).message));
  }

  get bufferedAmount(): number {
    // Only pointer frames are held back on backpressure, so the pointer channel is what counts.
    return this.ptr?.bufferedAmount ?? 0;
  }

  private async start(): Promise<void> {
    this.keys = await keysFor(this.o.token);
    if (this.readyState === CLOSED) return;
    const PC = this.o.RTCPeerConnection ?? globalThis.RTCPeerConnection;
    const WS = this.o.WebSocket ?? globalThis.WebSocket;
    if (!PC) throw new Error("WebRTC is not available in this browser");

    const sig = new WS(relayUrl(this.o.relay, this.keys.room, "phone"));
    this.sig = sig;
    sig.onopen = () => { for (const m of this.sigQueue.splice(0)) sig.send(m); };
    sig.onmessage = (ev) => {
      const text = typeof ev.data === "string" ? ev.data : "";
      this.inbox = this.inbox.then(() => this.onSignal(text)).catch(() => {});
    };
    sig.onclose = () => { if (this.readyState === CONNECTING) this.fail(CLOSE.RTC_FAILED, "Relay connection closed"); };

    const pc = new PC({ iceServers: (this.o.iceServers ?? STUN_SERVERS).map((urls) => ({ urls })) });
    this.pc = pc;
    const ctl = pc.createDataChannel(DC_CONTROL);
    const ptr = pc.createDataChannel(DC_POINTER, { ordered: false, maxRetransmits: 0 });
    ctl.binaryType = ptr.binaryType = "arraybuffer";
    this.ctl = ctl;
    this.ptr = ptr;

    pc.onicecandidate = (ev) => {
      const c = ev.candidate;
      if (c && c.candidate) this.signal({ k: "cand", sid: this.sid, c: c.candidate, mid: c.sdpMid ?? "0" });
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === "connected") this.closeSignaling();
      if (s === "failed" || s === "closed") this.fail(this.closeCode ?? (this.readyState === OPEN ? 1006 : CLOSE.RTC_FAILED), "Direct connection lost");
    };
    // Open only once both channels are: the pointer channel usually lags the control channel by a
    // few ms, and frames sent before it opens would be lost.
    const maybeOpen = () => {
      if (this.readyState !== CONNECTING || ctl.readyState !== "open" || ptr.readyState !== "open") return;
      this.readyState = OPEN;
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      this.onopen?.({});
    };
    ctl.onopen = maybeOpen;
    ptr.onopen = maybeOpen;
    ctl.onmessage = (ev) => {
      if (typeof ev.data !== "string") return;
      const text = this.reassembler.push(ev.data);
      if (text === null) return;
      if (text.startsWith('{"t":"close"')) {
        try {
          const m = JSON.parse(text) as { code?: number; reason?: string };
          if (typeof m.code === "number") { this.closeCode = m.code; this.closeReason = m.reason ?? ""; }
        } catch { /* ignore */ }
        return;
      }
      this.onmessage?.({ data: text });
    };
    ctl.onclose = () => this.fail(this.closeCode ?? 1006, this.closeReason || "Connection closed");

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    if (this.readyState === CLOSED) return;
    this.signal({ k: "offer", sid: this.sid, sdp: pc.localDescription?.sdp ?? offer.sdp ?? "", ts: Date.now() });
  }

  private async onSignal(text: string): Promise<void> {
    if (!text || !this.keys || !this.pc) return;
    let env: { from?: string; d?: string; sys?: string };
    try { env = JSON.parse(text); } catch { return; }
    if (env.sys === "offline") { this.fail(CLOSE.MAC_OFFLINE, `${computerName()} is offline (Desk Remote not running or no internet)`); return; }
    if (env.from !== "mac" || typeof env.d !== "string") return;
    const msg = await open(this.keys.key, env.d);
    if (!msg || msg.sid !== this.sid) return;
    const pc = this.pc;
    if (msg.k === "answer") {
      await pc.setRemoteDescription({ type: "answer", sdp: msg.sdp });
      this.remoteSet = true;
      for (const c of this.earlyCandidates.splice(0)) await pc.addIceCandidate(c).catch(() => {});
    } else if (msg.k === "cand") {
      const c = { candidate: msg.c, sdpMid: msg.mid };
      if (this.remoteSet) await pc.addIceCandidate(c).catch(() => {});
      else this.earlyCandidates.push(c);
    } else if (msg.k === "bye") {
      this.fail(CLOSE.RTC_FAILED, `${computerName()} refused the connection`);
    }
  }

  private signal(msg: SignalMsg): void {
    const keys = this.keys;
    if (!keys) return;
    void seal(keys.key, msg).then((d) => {
      const text = JSON.stringify({ d });
      const sig = this.sig;
      if (!sig || sig.readyState > OPEN) return;
      if (sig.readyState === OPEN) sig.send(text);
      else this.sigQueue.push(text);
    });
  }

  private closeSignaling(): void {
    const sig = this.sig;
    this.sig = null;
    if (sig) {
      sig.onclose = sig.onmessage = sig.onopen = null;
      try { sig.close(1000); } catch { /* ignore */ }
    }
  }

  send(data: string | ArrayBuffer): void {
    if (this.readyState !== OPEN) throw new Error("Not open");
    if (typeof data === "string") {
      for (const part of chunkText(data, this.nextChunkId++)) this.ctl!.send(part);
    } else if (this.ptr?.readyState === "open") {
      this.ptr.send(data);
    }
  }

  close(): void {
    if (this.readyState === CLOSED) return;
    if (this.readyState === CONNECTING) this.signal({ k: "bye", sid: this.sid });
    this.fail(1000, "Closed");
  }

  private fail(code: number, reason: string): void {
    if (this.readyState === CLOSED) return;
    this.readyState = CLOSED;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    // Let a queued "bye" go out before the relay socket closes.
    setTimeout(() => this.closeSignaling(), 50);
    const pc = this.pc;
    this.pc = null;
    if (pc) {
      pc.onconnectionstatechange = pc.onicecandidate = null;
      if (this.ctl) this.ctl.onclose = this.ctl.onmessage = this.ctl.onopen = null;
      if (this.ptr) this.ptr.onopen = null;
      try { pc.close(); } catch { /* ignore */ }
    }
    this.onclose?.({ code, reason });
  }
}
