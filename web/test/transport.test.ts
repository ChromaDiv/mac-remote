import { beforeEach, describe, expect, it } from "vitest";
import { CLOSE } from "@macremote/protocol";
import { Transport, socketUrl, type SocketLike } from "../src/lib/transport";
import { parsePairing } from "../src/lib/pairing";

// Deterministic fake clock + timers.
class Clock {
  t = 0;
  private timers: { at: number; fn: () => void; id: number }[] = [];
  private nextId = 1;
  now = () => this.t;
  set = (fn: () => void, ms: number) => { const id = this.nextId++; this.timers.push({ at: this.t + ms, fn, id }); return id; };
  clear = (id: unknown) => { this.timers = this.timers.filter((x) => x.id !== id); };
  advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      this.timers.sort((a, b) => a.at - b.at);
      const next = this.timers[0];
      if (!next || next.at > end) break;
      this.timers.shift();
      this.t = next.at;
      next.fn();
    }
    this.t = end;
  }
}

class FakeSocket implements SocketLike {
  binaryType = "";
  readyState = 0;
  bufferedAmount = 0;
  sent: (string | ArrayBuffer)[] = [];
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  onerror: SocketLike["onerror"] = null;
  send(d: string | ArrayBuffer) { this.sent.push(d); }
  close() { this.readyState = 3; }
  // test helpers
  open() { this.readyState = 1; this.onopen?.({}); }
  recv(obj: unknown) { this.onmessage?.({ data: JSON.stringify(obj) }); }
  drop(code = 1006) { this.readyState = 3; this.onclose?.({ code }); }
  json() { return this.sent.filter((s): s is string => typeof s === "string").map((s) => JSON.parse(s)); }
}

describe("Transport", () => {
  let clock: Clock;
  let sockets: FakeSocket[];
  let t: Transport;

  beforeEach(() => {
    clock = new Clock();
    sockets = [];
    t = new Transport({
      url: "wss://mac/ws", token: "tok".repeat(10),
      createSocket: () => { const s = new FakeSocket(); sockets.push(s); return s; },
      now: clock.now, setTimer: clock.set, clearTimer: clock.clear, random: () => 0.5,
    });
  });

  const handshake = (s: FakeSocket) => { s.open(); s.recv({ t: "welcome", v: 1, host: "mac", version: "1" }); };

  it("sends hello first and becomes open on welcome", () => {
    t.start();
    expect(t.snapshot.status).toBe("connecting");
    sockets[0].open();
    expect(sockets[0].json()[0]).toMatchObject({ t: "hello", token: "tok".repeat(10), v: 1 });
    expect(t.snapshot.status).toBe("connecting");
    sockets[0].recv({ t: "welcome", v: 1, host: "mac", version: "1" });
    expect(t.snapshot.status).toBe("open");
  });

  it("does not send input before auth", () => {
    t.start();
    sockets[0].open();
    expect(t.sendJson({ t: "btn", b: "left", a: "click" })).toBe(false);
    expect(t.sendFrame(new ArrayBuffer(7))).toBe(false);
  });

  it("pings every 2s and measures latency", () => {
    t.start();
    handshake(sockets[0]);
    const pings = () => sockets[0].json().filter((m) => m.t === "ping");
    expect(pings()).toHaveLength(1);
    const p = pings()[0];
    clock.advance(30);
    sockets[0].recv({ t: "pong", id: p.id, ts: p.ts });
    expect(t.snapshot.latencyMs).toBe(30);
    clock.advance(2000);
    expect(pings()).toHaveLength(2);
  });

  it("reconnects with growing, capped backoff", () => {
    t.start();
    const delays: number[] = [];
    for (let i = 0; i < 8; i++) {
      const s = sockets[sockets.length - 1];
      s.drop();
      expect(t.snapshot.status).toBe("waiting");
      const before = sockets.length;
      const wait = t.snapshot.nextRetryAt! - clock.t;
      delays.push(wait);
      clock.advance(wait - 1);
      expect(sockets.length).toBe(before);
      clock.advance(1);
      expect(sockets.length).toBe(before + 1);
    }
    for (let i = 1; i < delays.length; i++) expect(delays[i]).toBeGreaterThanOrEqual(delays[i - 1]);
    expect(Math.max(...delays)).toBeLessThanOrEqual(8000);
    expect(delays[0]).toBeLessThan(500);
  });

  it("resets backoff after a successful connection", () => {
    t.start();
    sockets[0].drop();
    clock.advance(10_000);
    sockets[1].drop();
    clock.advance(10_000);
    handshake(sockets[2]);
    expect(t.snapshot.attempt).toBe(0);
    sockets[2].drop();
    expect(t.snapshot.nextRetryAt! - clock.t).toBeLessThan(500);
  });

  it("reconnectNow skips the backoff wait", () => {
    t.start();
    for (let i = 0; i < 5; i++) { sockets[sockets.length - 1].drop(); clock.advance(t.snapshot.nextRetryAt! - clock.t); }
    sockets[sockets.length - 1].drop();
    const n = sockets.length;
    t.reconnectNow();
    expect(sockets.length).toBe(n + 1);
    expect(t.snapshot.status).toBe("connecting");
  });

  it("detects a dead connection via missing pongs and reconnects immediately", () => {
    t.start();
    handshake(sockets[0]);
    clock.advance(6000); // no pongs
    expect(sockets.length).toBe(2);
    expect(t.snapshot.status).toBe("connecting");
  });

  it("on resume, verifies an 'open' socket and replaces it if silent", () => {
    t.start();
    handshake(sockets[0]);
    clock.advance(100);
    t.resume();
    clock.advance(1600);
    expect(sockets.length).toBe(2);
  });

  it("on resume, keeps a healthy socket", () => {
    t.start();
    handshake(sockets[0]);
    t.resume();
    const ping = sockets[0].json().filter((m) => m.t === "ping").at(-1);
    sockets[0].recv({ t: "pong", id: ping.id, ts: ping.ts });
    clock.advance(1600);
    expect(sockets.length).toBe(1);
    expect(t.snapshot.status).toBe("open");
  });

  it("stops retrying when the token is rejected", () => {
    t.start();
    sockets[0].open();
    sockets[0].drop(CLOSE.AUTH_FAILED);
    expect(t.snapshot.status).toBe("unauthorized");
    clock.advance(60_000);
    expect(sockets.length).toBe(1);
  });

  it("resolves, rejects and times out requests", async () => {
    t.start();
    handshake(sockets[0]);
    const p1 = t.request("apps", { icons: false });
    const req = sockets[0].json().find((m) => m.t === "req");
    sockets[0].recv({ t: "res", id: req.id, ok: true, data: [{ name: "Finder" }] });
    await expect(p1).resolves.toEqual([{ name: "Finder" }]);

    const p2 = t.request("status");
    const req2 = sockets[0].json().filter((m) => m.t === "req").at(-1);
    sockets[0].recv({ t: "res", id: req2.id, ok: false, err: "nope" });
    await expect(p2).rejects.toThrow("nope");

    const p3 = t.request("status", undefined, 1000);
    clock.advance(1000);
    await expect(p3).rejects.toThrow(/timed out/);

    const p4 = t.request("status");
    sockets[0].drop();
    await expect(p4).rejects.toThrow(/Disconnected/);
  });

  it("holds pointer frames when the socket buffer is backed up", () => {
    t.start();
    handshake(sockets[0]);
    expect(t.canSendFrame).toBe(true);
    sockets[0].bufferedAmount = 100_000;
    expect(t.canSendFrame).toBe(false);
  });
});

describe("pairing + urls", () => {
  it("parses pairing links and fragments", () => {
    const tok = "A".repeat(43);
    expect(parsePairing(`https://app.vercel.app/#pair&h=mac.tail1.ts.net&t=${tok}`)).toEqual({ host: "mac.tail1.ts.net", token: tok });
    expect(parsePairing(`#pair&h=ws%3A%2F%2Flocalhost%3A4949&t=${tok}`)).toEqual({ host: "ws://localhost:4949", token: tok });
    expect(parsePairing("https://app.vercel.app/")).toBeNull();
    expect(parsePairing(`#pair&h=evil host&t=${tok}`)).toBeNull();
  });
  it("builds socket urls", () => {
    expect(socketUrl("mac.tail1.ts.net")).toBe("wss://mac.tail1.ts.net/ws");
    expect(socketUrl("ws://localhost:4949")).toBe("ws://localhost:4949/ws");
    expect(socketUrl("https://mac.tail1.ts.net/")).toBe("wss://mac.tail1.ts.net/ws");
  });
});
