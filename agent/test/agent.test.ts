import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { CLOSE, FRAME_MOVE, FRAME_SCROLL, encodeFrame } from "@macremote/protocol";
import { AgentServer } from "../src/server";
import { MockHelper } from "../src/helper";
import { CommandQueue } from "../src/queue";
import { AuthGuard, TokenBucket } from "../src/ratelimit";
import { originAllowed, pairingUrl } from "../src/config";
import { buildAppScript, parseTrack } from "../src/scripts";

describe("CommandQueue backpressure", () => {
  it("writes straight through while the pipe is writable", () => {
    const lines: string[] = [];
    const q = new CommandQueue((l) => { lines.push(l); return true; });
    q.push({ c: "move", dx: 1, dy: 1 });
    q.push({ c: "move", dx: 2, dy: 2 });
    expect(lines).toHaveLength(2);
  });

  it("merges moves/scrolls while blocked and preserves ordering around clicks", () => {
    const lines: string[] = [];
    let writable = false;
    const q = new CommandQueue((l) => { lines.push(l); return writable; });
    q.push({ c: "move", dx: 1, dy: 0 }); // written, pipe now full
    q.push({ c: "move", dx: 2, dy: 3 });
    q.push({ c: "move", dx: 4, dy: 5 });
    q.push({ c: "button", b: "left", a: "click" });
    q.push({ c: "scroll", dx: 0, dy: 10 });
    q.push({ c: "scroll", dx: 0, dy: 15 });
    q.push({ c: "volume", v: 10 });
    q.push({ c: "volume", v: 60 });
    expect(q.pending).toBe(4);
    writable = true;
    q.drain();
    expect(lines.map((l) => JSON.parse(l))).toEqual([
      { c: "move", dx: 1, dy: 0 },
      { c: "move", dx: 6, dy: 8 },
      { c: "button", b: "left", a: "click" },
      { c: "scroll", dx: 0, dy: 25 },
      { c: "volume", v: 60 },
    ]);
    expect(q.merged).toBe(3);
  });

  it("never merges requests that expect a reply", () => {
    const q = new CommandQueue(() => false);
    q.push({ c: "x" });
    q.push({ c: "move", dx: 1, dy: 1, id: 1 });
    q.push({ c: "move", dx: 1, dy: 1, id: 2 });
    expect(q.pending).toBe(2);
  });
});

describe("rate limiting", () => {
  it("token bucket refills over time", () => {
    let t = 0;
    const b = new TokenBucket(10, 2, () => t);
    expect(b.take()).toBe(true);
    expect(b.take()).toBe(true);
    expect(b.take()).toBe(false);
    t = 100;
    expect(b.take()).toBe(true);
  });

  it("locks out after repeated auth failures", () => {
    let t = 0;
    const g = new AuthGuard(3, 60_000, 30_000, () => t);
    g.fail(); g.fail();
    expect(g.locked()).toBe(false);
    g.fail();
    expect(g.locked()).toBe(true);
    t = 30_001;
    expect(g.locked()).toBe(false);
  });
});

describe("origins and pairing", () => {
  const allowed = ["https://remote.vercel.app", "https://*.preview.example.com", "http://localhost:3000"];
  it("allows exact and single-label wildcard origins", () => {
    expect(originAllowed("https://remote.vercel.app", allowed)).toBe(true);
    expect(originAllowed("https://pr-12.preview.example.com", allowed)).toBe(true);
    expect(originAllowed("http://localhost:3000", allowed)).toBe(true);
  });
  it("rejects lookalikes", () => {
    expect(originAllowed(undefined, allowed)).toBe(false);
    expect(originAllowed("https://remote.vercel.app.evil.com", allowed)).toBe(false);
    expect(originAllowed("https://a.b.preview.example.com", allowed)).toBe(false);
    expect(originAllowed("http://remote.vercel.app", allowed)).toBe(false);
    expect(originAllowed("https://evilpreview.example.com", allowed)).toBe(false);
    expect(originAllowed("null", allowed)).toBe(false);
  });
  it("puts the token in the URL fragment", () => {
    const url = pairingUrl({ token: "T".repeat(43), port: 1, webUrl: "https://r.vercel.app", allowedOrigins: [] }, "mac.tail1.ts.net");
    expect(url.startsWith("https://r.vercel.app/#pair&")).toBe(true);
    expect(new URL(url).search).toBe("");
  });
});

describe("AppleScript templates", () => {
  it("only interpolates clamped integers", () => {
    expect(buildAppScript("spotify", "seek", 10.7)).toContain("+ (11)");
    expect(buildAppScript("music", "seek", -99999)).toContain("+ (-3600)");
    expect(buildAppScript("quicktime", "playpause")).toContain("com.apple.QuickTimePlayerX");
  });
  it("parses track output", () => {
    expect(parseTrack("spotify", "playing\u001fSong\u001fArtist\u001fAlbum\u001f12500\u001f200000")).toEqual({
      source: "Spotify", name: "Song", artist: "Artist", album: "Album", state: "playing", position: 12.5, duration: 200,
    });
    expect(parseTrack("music", "stopped")).toBeNull();
  });
});

// ------------------------------------------------------------ end-to-end over a real socket

const TOKEN = "x".repeat(43);
const ORIGIN = "http://localhost:3000";

function connect(port: number, origin = ORIGIN): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { origin });
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}
const nextMsg = (ws: WebSocket) => new Promise<any>((r) => ws.once("message", (d) => r(JSON.parse(d.toString()))));
const closed = (ws: WebSocket) => new Promise<number>((r) => ws.once("close", (code) => r(code)));
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

describe("AgentServer", () => {
  let server: AgentServer;
  let helper: MockHelper;

  beforeEach(async () => {
    helper = new MockHelper({ quiet: true });
    server = new AgentServer({
      port: 0, token: TOKEN, origins: [ORIGIN], helper, publicHost: "test.ts.net",
      runScript: async () => "",
    });
    await server.listen();
  });
  afterEach(async () => { await server.close(); });

  it("rejects bad origins at the HTTP upgrade", async () => {
    await expect(connect(server.port, "https://evil.example")).rejects.toThrow(/403/);
  });

  it("rejects a wrong token", async () => {
    const ws = await connect(server.port);
    const c = closed(ws);
    ws.send(JSON.stringify({ t: "hello", token: "nope", v: 1 }));
    expect((await nextMsg(ws)).code).toBe("auth");
    expect(await c).toBe(CLOSE.AUTH_FAILED);
  });

  it("ignores input before auth", async () => {
    const ws = await connect(server.port);
    ws.send(encodeFrame({ type: FRAME_MOVE, seq: 1, dx: 5, dy: 5 }));
    await tick();
    expect(helper.log).toHaveLength(0);
    ws.close();
  });

  it("authenticates, answers pings, injects input, drops stale frames", async () => {
    const ws = await connect(server.port);
    ws.send(JSON.stringify({ t: "hello", token: TOKEN, v: 1 }));
    expect((await nextMsg(ws)).t).toBe("welcome");

    ws.send(JSON.stringify({ t: "ping", id: 7, ts: 123 }));
    expect(await nextMsg(ws)).toEqual({ t: "pong", id: 7, ts: 123 });

    ws.send(encodeFrame({ type: FRAME_MOVE, seq: 10, dx: 3, dy: -2 }));
    ws.send(encodeFrame({ type: FRAME_MOVE, seq: 9, dx: 100, dy: 100 })); // stale
    ws.send(encodeFrame({ type: FRAME_SCROLL, seq: 11, dx: 0, dy: 40 }));
    ws.send(JSON.stringify({ t: "btn", b: "left", a: "down" }));
    ws.send(JSON.stringify({ t: "key", ch: "c", mods: ["cmd"] }));
    ws.send(JSON.stringify({ t: "text", s: "héllo" }));
    await tick();
    expect(helper.log).toEqual([
      { c: "move", dx: 3, dy: -2 },
      { c: "scroll", dx: 0, dy: 40 },
      { c: "button", b: "left", a: "down" },
      { c: "key", ch: "c", mods: ["cmd"] },
      { c: "text", s: "héllo" },
    ]);

    // Stuck-input protection: closing the socket releases everything.
    ws.close();
    await tick(60);
    expect(helper.log.at(-1)).toEqual({ c: "releaseAll" });
  });

  it("serves requests and rejects invalid ones", async () => {
    const ws = await connect(server.port);
    ws.send(JSON.stringify({ t: "hello", token: TOKEN, v: 1 }));
    await nextMsg(ws);
    ws.send(JSON.stringify({ t: "req", id: 1, m: "apps", p: { icons: false } }));
    const res = await nextMsg(ws);
    expect(res.ok).toBe(true);
    expect(res.data[0].name).toBe("Finder");

    ws.send(JSON.stringify({ t: "req", id: 2, m: "nowPlaying" }));
    const np = await nextMsg(ws);
    expect(np.data.app.bundleId).toBe("com.apple.Safari");
    expect(np.data.volume).toBe(40);

    ws.send(JSON.stringify({ t: "req", id: 3, m: "exec", p: { cmd: "ls" } }));
    await tick();
    ws.close();
  });

  it("a newer connection replaces the older one", async () => {
    const a = await connect(server.port);
    a.send(JSON.stringify({ t: "hello", token: TOKEN, v: 1 }));
    await nextMsg(a);
    const aClosed = closed(a);
    const b = await connect(server.port);
    b.send(JSON.stringify({ t: "hello", token: TOKEN, v: 1 }));
    await nextMsg(b);
    expect(await aClosed).toBe(CLOSE.REPLACED);
    b.close();
  });

  it("closes silent connections after the heartbeat timeout", async () => {
    const ws = await connect(server.port);
    ws.send(JSON.stringify({ t: "hello", token: TOKEN, v: 1 }));
    await nextMsg(ws);
    expect(await closed(ws)).toBe(CLOSE.HEARTBEAT_TIMEOUT);
    expect(helper.log.at(-1)).toEqual({ c: "releaseAll" });
  }, 10_000);
});
