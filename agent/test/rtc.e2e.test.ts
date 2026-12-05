// End to end without Tailscale: the real relay (Worker + Durable Object on local workerd), the real
// agent with a mock helper, and the web app's own RtcSocket + Transport, using node-datachannel's
// RTCPeerConnection in place of the browser's. Everything runs on loopback.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { join } from "node:path";
import { unstable_startWorker } from "wrangler";
import { RTCPeerConnection } from "node-datachannel/polyfill";
import { CLOSE, DC_CONTROL, DC_POINTER, FRAME_MOVE, deriveSignalKeys, encodeFrame, newSid, open, relayUrl, seal } from "@macremote/protocol";
import { AgentServer } from "../src/server";
import { MockHelper } from "../src/helper";
import { RtcListener } from "../src/rtc";
import { RtcSocket } from "../../web/src/lib/rtc";
import { RaceSocket } from "../../web/src/lib/race";
import { Transport, type ConnState, type SocketLike } from "../../web/src/lib/transport";

const TOKEN = "r".repeat(43);
let worker: Awaited<ReturnType<typeof unstable_startWorker>>;
let relay = "";

beforeAll(async () => {
  worker = await unstable_startWorker({
    config: join(import.meta.dirname, "..", "..", "signal", "wrangler.test.jsonc"),
    dev: { server: { port: 0 }, inspector: false, logLevel: "error" },
  });
  relay = (await worker.url).origin;
}, 60_000);
afterAll(async () => { await worker?.dispose(); });

const until = async (fn: () => boolean, ms = 8000) => {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error("condition not met in time");
    await new Promise((r) => setTimeout(r, 20));
  }
};

function phone(token = TOKEN, createSocket?: () => SocketLike) {
  const states: ConnState[] = [];
  const t = new Transport({
    url: "",
    token,
    createSocket: createSocket ?? (() => new RtcSocket({ relay, token, iceServers: [], RTCPeerConnection: RTCPeerConnection as never, timeoutMs: 8000 })),
    pingIntervalMs: 300,
  });
  t.subscribe((s) => states.push(s));
  return { t, states };
}

describe("WebRTC via the relay", { timeout: 20_000 }, () => {
  let helper: MockHelper;
  let server: AgentServer;
  let rtc: RtcListener;

  beforeEach(async () => {
    helper = new MockHelper({ quiet: true });
    server = new AgentServer({ port: 0, token: TOKEN, origins: ["http://localhost:3000"], helper, publicHost: "test-mac", runScript: async () => "" });
    await server.listen();
    rtc = new RtcListener({ relay, token: TOKEN, server, iceServers: [] });
    await rtc.start();
    await until(() => rtc.status === "online");
  });
  afterEach(async () => {
    rtc.stop();
    await server.close();
  });

  it("connects, authenticates, measures latency and injects input", async () => {
    const { t } = phone();
    const t0 = Date.now();
    t.start();
    await until(() => t.isOpen);
    console.log(`WebRTC connected in ${Date.now() - t0} ms`);
    expect(t.snapshot.host).toBe("test-mac");
    expect(t.snapshot.via).toBe("Direct (WebRTC)");
    await until(() => t.snapshot.latencyMs !== null);
    expect(t.snapshot.latencyMs!).toBeLessThan(100);

    t.sendJson({ t: "key", ch: "c", mods: ["cmd"] });
    for (let i = 0; i < 5; i++) t.sendFrame(encodeFrame({ type: FRAME_MOVE, seq: i, dx: 3, dy: -2 }));
    await until(() => helper.log.filter((c) => c.c === "move").length === 5);
    expect(helper.log).toContainEqual({ c: "key", ch: "c", mods: ["cmd"] });
    const moves = helper.log.filter((c) => c.c === "move");
    expect(moves.reduce((a, m) => a + (m as unknown as { dx: number }).dx, 0)).toBe(15);
    t.stop();
  });

  it("wires up the pointer channel even when it opens after the session started", async () => {
    // Covers the late-arrival path. (The original bug was a race when both channels arrived almost
    // together: the pointer channel was stored but never hooked up, so clicks worked but the
    // pointer didn't move. It reproduced in real Chrome about 2 runs in 3 and can't be forced here.)
    const keys = await deriveSignalKeys(TOKEN);
    const sid = newSid();
    const sig = new WebSocket(relayUrl(relay, keys.room, "phone"));
    const pc = new RTCPeerConnection({ iceServers: [] });
    const signal = async (m: Parameters<typeof seal>[1]) => sig.send(JSON.stringify({ d: await seal(keys.key, m) }));
    sig.onmessage = async (ev) => {
      const env = JSON.parse(String(ev.data));
      if (env.from !== "mac") return;
      const m = await open(keys.key, env.d);
      if (m?.k === "answer") await pc.setRemoteDescription({ type: "answer", sdp: m.sdp });
      if (m?.k === "cand") await pc.addIceCandidate({ candidate: m.c, sdpMid: m.mid });
    };
    pc.onicecandidate = (e) => { if (e.candidate?.candidate) void signal({ k: "cand", sid, c: e.candidate.candidate, mid: e.candidate.sdpMid ?? "0" }); };
    await new Promise<void>((r) => { sig.onopen = () => r(); });
    const ctl = pc.createDataChannel(DC_CONTROL);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await signal({ k: "offer", sid, sdp: pc.localDescription!.sdp, ts: Date.now() });
    await new Promise<void>((r) => { ctl.onopen = () => r(); });
    const welcome = new Promise<void>((r) => { ctl.onmessage = (ev) => { if (String(ev.data).includes('"welcome"')) r(); }; });
    ctl.send(JSON.stringify({ t: "hello", token: TOKEN, v: 1 }));
    await welcome;
    // Only now open the pointer channel.
    const ptr = pc.createDataChannel(DC_POINTER, { ordered: false, maxRetransmits: 0 });
    await new Promise<void>((r) => { ptr.onopen = () => r(); });
    for (let i = 0; i < 4; i++) ptr.send(encodeFrame({ type: FRAME_MOVE, seq: i, dx: 2, dy: 1 }));
    await until(() => helper.log.filter((c) => c.c === "move").length === 4);
    pc.close();
    sig.close();
  });

  it("carries messages bigger than one data channel message both ways", async () => {
    const big = "clip-".repeat(40_000); // 200 KB
    const realRequest = helper.request.bind(helper);
    helper.request = (async (c: string, p?: Record<string, unknown>) => {
      if (c === "clipboardGet") return { text: big };
      return realRequest(c, p);
    }) as typeof helper.request;
    const { t } = phone();
    t.start();
    await until(() => t.isOpen);
    const got = (await t.request("clipboardGet")) as { text: string };
    expect(got.text).toBe(big);
    await t.request("clipboardSet", { text: big });
    expect(helper.log.find((c) => c.c === "clipboardSet")).toMatchObject({ text: big });
    t.stop();
  });

  it("releases held input when the phone goes away", async () => {
    const { t } = phone();
    t.start();
    await until(() => t.isOpen);
    t.sendJson({ t: "btn", b: "left", a: "down" });
    await until(() => helper.log.some((c) => c.c === "button"));
    t.stop();
    await until(() => helper.log.some((c) => c.c === "releaseAll"));
  });

  it("a second phone replaces the first, which is told why", async () => {
    const a = phone();
    a.t.start();
    await until(() => a.t.isOpen);
    const b = phone();
    b.t.start();
    await until(() => b.t.isOpen);
    await until(() => a.states.some((s) => s.lastError === "Another device took over"));
    a.t.stop();
    b.t.stop();
  });

  it("a wrong token never reaches the Mac", async () => {
    const { t, states } = phone("w".repeat(43));
    t.start();
    // A different token means a different room: the relay reports nobody there.
    await until(() => states.some((s) => s.status === "waiting"));
    expect(states.find((s) => s.status === "waiting")?.lastError).toMatch(/Mac is offline/);
    t.stop();
  });

  it("reports the Mac offline when the agent isn't connected to the relay", async () => {
    rtc.stop();
    const { t, states } = phone();
    t.start();
    await until(() => states.some((s) => s.status === "waiting"));
    expect(states.find((s) => s.status === "waiting")?.lastError).toMatch(/Mac is offline/);
    t.stop();
  });

  it("falls back to the next path when WebRTC fails", async () => {
    rtc.stop();
    const ws = await import("ws");
    const fallback = { create: () => {
      const s = new ws.WebSocket(`ws://127.0.0.1:${server.port}/ws`, { origin: "http://localhost:3000" }) as unknown as SocketLike;
      Object.defineProperty(s, "via", { value: "Tailscale" });
      return s;
    }, delayMs: 1500 };
    const started = Date.now();
    const { t } = phone(TOKEN, () => new RaceSocket([
      { create: () => new RtcSocket({ relay, token: TOKEN, iceServers: [], RTCPeerConnection: RTCPeerConnection as never }), delayMs: 0 },
      fallback,
    ]));
    t.start();
    await until(() => t.isOpen);
    expect(t.snapshot.via).toBe("Tailscale");
    // WebRTC failed fast (Mac offline), so the fallback didn't wait out its head start.
    expect(Date.now() - started).toBeLessThan(1500);
    t.stop();
  });
});

describe("relay listener", () => {
  it("reconnects after losing the relay", async () => {
    const helper = new MockHelper({ quiet: true });
    const server = new AgentServer({ port: 0, token: TOKEN, origins: [], helper, publicHost: "x", runScript: async () => "" });
    await server.listen();
    const rtc = new RtcListener({ relay, token: TOKEN, server, iceServers: [] });
    await rtc.start();
    await until(() => rtc.status === "online");
    // Another agent with the same token takes the room: this one is pushed out and retries.
    const other = new RtcListener({ relay, token: TOKEN, server, iceServers: [] });
    await other.start();
    await until(() => rtc.status === "offline" || rtc.status === "connecting", 40_000);
    other.stop();
    await until(() => rtc.status === "online", 15_000);
    rtc.stop();
    await server.close();
  }, 60_000);
});
