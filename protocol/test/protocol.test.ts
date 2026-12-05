import { describe, expect, it } from "vitest";
import {
  FRAME_MOVE, FRAME_SCROLL, FRAME_SIZE, clampI16, decodeFrame, encodeFrame, parseClientMsg,
  resolvePreset, seqNewer,
} from "../src";

describe("binary frames", () => {
  it("round-trips move and scroll frames", () => {
    for (const f of [
      { type: FRAME_MOVE, seq: 0, dx: 1, dy: -1 },
      { type: FRAME_SCROLL, seq: 65535, dx: -32768, dy: 32767 },
      { type: FRAME_MOVE, seq: 1234, dx: 0, dy: 0 },
    ] as const) {
      const buf = encodeFrame(f);
      expect(buf.byteLength).toBe(FRAME_SIZE);
      expect(decodeFrame(buf)).toEqual(f);
    }
  });

  it("decodes from a Node Buffer with a non-zero byteOffset", () => {
    const big = Buffer.alloc(20);
    Buffer.from(encodeFrame({ type: FRAME_MOVE, seq: 7, dx: 5, dy: -9 })).copy(big, 10);
    const view = big.subarray(10, 17);
    expect(decodeFrame(view)).toEqual({ type: FRAME_MOVE, seq: 7, dx: 5, dy: -9 });
  });

  it("wraps seq and clamps deltas", () => {
    expect(decodeFrame(encodeFrame({ type: FRAME_MOVE, seq: 65537, dx: 1e9, dy: -1e9 }))).toEqual({
      type: FRAME_MOVE, seq: 1, dx: 32767, dy: -32768,
    });
    expect(clampI16(NaN)).toBe(0);
    expect(clampI16(2.5)).toBe(3);
  });

  it("rejects malformed frames", () => {
    expect(decodeFrame(new ArrayBuffer(6))).toBeNull();
    expect(decodeFrame(new ArrayBuffer(8))).toBeNull();
    const bad = new Uint8Array(7); bad[0] = 9;
    expect(decodeFrame(bad)).toBeNull();
  });

  it("compares sequence numbers across wraparound", () => {
    expect(seqNewer(2, 1)).toBe(true);
    expect(seqNewer(1, 2)).toBe(false);
    expect(seqNewer(1, 1)).toBe(false);
    expect(seqNewer(0, 65535)).toBe(true);
    expect(seqNewer(65535, 0)).toBe(false);
    expect(seqNewer(100, 65000)).toBe(true);
  });
});

describe("JSON validation", () => {
  const ok = (o: unknown) => expect(parseClientMsg(JSON.stringify(o))).not.toBeNull();
  const bad = (o: unknown) => expect(parseClientMsg(typeof o === "string" ? o : JSON.stringify(o))).toBeNull();

  it("accepts well-formed messages", () => {
    ok({ t: "hello", token: "abc", v: 1 });
    ok({ t: "ping", id: 1, ts: 123 });
    ok({ t: "btn", b: "left", a: "click" });
    ok({ t: "key", k: "f5" });
    ok({ t: "key", ch: "c", mods: ["cmd"] });
    ok({ t: "key", ch: "é", mods: ["opt", "shift"] });
    ok({ t: "mod", m: "shift", down: true });
    ok({ t: "text", s: "héllo 👋" });
    ok({ t: "media", k: "brightup" });
    ok({ t: "volume", v: 42 });
    ok({ t: "moveTo", x: 0.5, y: 1 });
    ok({ t: "release" });
    ok({ t: "req", id: 3, m: "apps", p: { icons: true } });
    ok({ t: "req", id: 4, m: "power", p: { action: "lock" } });
    ok({ t: "req", id: 5, m: "appScript", p: { app: "spotify", op: "seek", arg: -10 } });
    ok({ t: "req", id: 6, m: "launch", p: { bundleId: "com.apple.Safari" } });
  });

  it("rejects malformed or dangerous messages", () => {
    bad("not json");
    bad([1, 2]);
    bad({ t: "nope" });
    bad({ t: "hello", v: 1 });
    bad({ t: "btn", b: "left", a: "smash" });
    bad({ t: "key" });
    bad({ t: "key", k: "f5", ch: "a" });
    bad({ t: "key", k: "rm -rf" });
    bad({ t: "key", ch: "ab" });
    bad({ t: "key", ch: "a", mods: ["hyper"] });
    bad({ t: "text", s: "" });
    bad({ t: "volume", v: 101 });
    bad({ t: "moveTo", x: 2, y: 0 });
    bad({ t: "req", id: 1, m: "exec", p: { cmd: "ls" } });
    bad({ t: "req", id: 1, m: "power", p: { action: "format" } });
    bad({ t: "req", id: 1, m: "appScript", p: { app: "Finder", op: "seek" } });
    bad({ t: "req", id: 1, m: "launch", p: { bundleId: "x\" & do shell script \"rm" } });
  });
});

describe("smart presets", () => {
  const np = (bundleId: string, windowTitle = "", track: null | { source: "Music" | "Spotify"; state: "playing" | "paused" } = null) => ({
    app: { name: "x", bundleId, pid: 1 },
    windowTitle,
    track: track ? { ...track, name: "", artist: "", album: "" } : null,
  });

  it("detects sites inside browsers by title", () => {
    expect(resolvePreset(np("com.google.Chrome", "Lofi beats - YouTube")).id).toBe("youtube");
    expect(resolvePreset(np("com.apple.Safari", "Netflix")).id).toBe("netflix");
    expect(resolvePreset(np("company.thebrowser.Browser", "Disney+ | Loki")).id).toBe("disney");
    expect(resolvePreset(np("org.mozilla.firefox", "Prime Video: The Boys")).id).toBe("prime");
    expect(resolvePreset(np("com.apple.Safari", "Hacker News")).id).toBe("browser");
  });

  it("detects native players", () => {
    expect(resolvePreset(np("com.colliderli.iina")).id).toBe("iina");
    expect(resolvePreset(np("org.videolan.vlc")).id).toBe("vlc");
    expect(resolvePreset(np("com.apple.QuickTimePlayerX")).id).toBe("quicktime");
    expect(resolvePreset(np("com.apple.TV")).id).toBe("tv");
    expect(resolvePreset(np("com.apple.Music")).id).toBe("music");
    expect(resolvePreset(np("com.spotify.client")).id).toBe("spotify");
  });

  it("falls back to a playing background app, then generic", () => {
    expect(resolvePreset(np("com.apple.Terminal", "", { source: "Spotify", state: "playing" })).id).toBe("spotify");
    expect(resolvePreset(np("com.apple.Terminal", "", { source: "Spotify", state: "paused" })).id).toBe("generic");
    expect(resolvePreset(null).id).toBe("generic");
  });
});

import { getPreset as gp, routeMediaAction } from "../src/presets";

describe("media routing when the player isn't frontmost", () => {
  const yt = gp("youtube");
  const target = { pid: 42, bundleId: "com.google.Chrome", name: "Chrome", presetId: "youtube" };

  it("sends keys straight through when the player is in front", () => {
    expect(routeMediaAction(yt, "playPause", yt.playPause, 42, target)).toEqual({ action: yt.playPause });
    expect(routeMediaAction(yt, "back", yt.back, 42, target)).toEqual({ action: yt.back });
  });

  it("uses system media keys for play/pause/next/prev when another app is in front", () => {
    expect(routeMediaAction(yt, "playPause", yt.playPause, 7, target).action).toEqual({ type: "media", k: "play" });
    expect(routeMediaAction(yt, "next", yt.next, 7, target).action).toEqual({ type: "media", k: "next" });
    expect(routeMediaAction(yt, "prev", yt.prev, 7, target).action).toEqual({ type: "media", k: "prev" });
  });

  it("brings the player to the front before seeking", () => {
    expect(routeMediaAction(yt, "forward", yt.forward, 7, target)).toEqual({ action: yt.forward, activate: { pid: 42, bundleId: "com.google.Chrome" } });
  });

  it("leaves media-key presets alone", () => {
    const g = gp("generic") ?? null;
    if (g) expect(routeMediaAction(g, "playPause", g.playPause, 7, target)).toEqual({ action: g.playPause });
  });
});
