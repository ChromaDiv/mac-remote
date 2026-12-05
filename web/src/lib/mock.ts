"use client";
// In-browser fake agent so the whole UI can be developed and demoed without a Mac.
// Speaks the real protocol: auth, ping/pong with simulated latency, requests, binary frames.
import {
  FRAME_MOVE, decodeFrame,
  type AppInfo, type ClientMsg, type InstalledApp, type NowPlaying, type RequestMethod,
} from "@macremote/protocol";
import type { SocketLike } from "./transport";

const W = 1440, H = 900;

const icon = (letter: string, color: string) =>
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="14" fill="${color}"/><text x="32" y="43" font-family="-apple-system,Helvetica" font-size="30" font-weight="600" fill="white" text-anchor="middle">${letter}</text></svg>`,
  );

const APPS: Omit<AppInfo, "active" | "hidden">[] = [
  { pid: 1, name: "Finder", bundleId: "com.apple.finder", icon: icon("F", "#1e88e5") },
  { pid: 2, name: "Safari", bundleId: "com.apple.Safari", icon: icon("S", "#0a84ff") },
  { pid: 3, name: "Spotify", bundleId: "com.spotify.client", icon: icon("♫", "#1db954") },
  { pid: 4, name: "Keynote", bundleId: "com.apple.iWork.Keynote", icon: icon("K", "#2f6df6") },
  { pid: 5, name: "Visual Studio Code", bundleId: "com.microsoft.VSCode", icon: icon("{}", "#007acc") },
  { pid: 6, name: "IINA", bundleId: "com.colliderli.iina", icon: icon("▶", "#6e44ff") },
];

export class MockSocket implements SocketLike {
  binaryType = "arraybuffer";
  readyState = 0;
  bufferedAmount = 0;
  readonly via = mockOs() === "windows" ? "Demo (simulated PC)" : "Demo (simulated Mac)";
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  onerror: SocketLike["onerror"] = null;

  private authed = false;
  private cursor = { x: W / 2, y: H / 2 };
  private front = 1;
  private hidden = new Set<number>();
  private clipboard = "Hello from the mock Mac clipboard";
  private volume = 35;
  private muted = false;
  private playing = true;
  private trackPos = 42;
  private log: string[] = [];

  constructor(private readonly latency = () => 12 + Math.random() * 18) {
    setTimeout(() => {
      this.readyState = 1;
      this.onopen?.({});
    }, 60);
  }

  private reply(obj: unknown) {
    setTimeout(() => {
      if (this.readyState === 1) this.onmessage?.({ data: JSON.stringify(obj) });
    }, this.latency());
  }

  send(data: string | ArrayBuffer): void {
    if (this.readyState !== 1) return;
    if (typeof data !== "string") {
      const f = decodeFrame(data);
      if (f && f.type === FRAME_MOVE) {
        this.cursor.x = Math.min(W - 1, Math.max(0, this.cursor.x + f.dx));
        this.cursor.y = Math.min(H - 1, Math.max(0, this.cursor.y + f.dy));
        (globalThis as { __mockCursor?: { x: number; y: number } }).__mockCursor = { ...this.cursor }; // for automated UI checks
      }
      return;
    }
    const msg = JSON.parse(data) as ClientMsg;
    if (!this.authed) {
      if (msg.t === "hello") {
        this.authed = true;
        const os = mockOs();
        this.reply({ t: "welcome", v: 1, host: os === "windows" ? "mock-pc.tail0000.ts.net" : "mock-mac.tail0000.ts.net", version: "mock", os });
      }
      return;
    }
    switch (msg.t) {
      case "ping": this.reply({ t: "pong", id: msg.id, ts: msg.ts }); return;
      case "moveTo": this.cursor = { x: msg.x * W, y: msg.y * H }; return;
      case "volume": this.volume = msg.v; this.muted = false; return;
      case "media":
        if (msg.k === "mute") this.muted = !this.muted;
        if (msg.k === "play") this.playing = !this.playing;
        if (msg.k === "volup") this.volume = Math.min(100, this.volume + 6);
        if (msg.k === "voldown") this.volume = Math.max(0, this.volume - 6);
        break;
      case "req": void this.request(msg.id, msg.m, msg.p as Record<string, unknown> | undefined); return;
    }
    this.log.push(JSON.stringify(msg));
    if (this.log.length > 6) this.log.shift();
    if (typeof console !== "undefined") console.debug("[mock agent]", msg);
  }

  private async request(id: number, m: RequestMethod, p: Record<string, unknown> | undefined) {
    const ok = (data: unknown) => this.reply({ t: "res", id, ok: true, data });
    switch (m) {
      case "status": return ok({ version: "mock", host: "mock-mac.tail0000.ts.net", accessibility: true, screenRecording: true, helper: true });
      case "apps": return ok(APPS.filter((a) => a.pid !== 99).map((a) => ({ ...a, active: a.pid === this.front, hidden: this.hidden.has(a.pid), icon: p?.icons ? a.icon : undefined })));
      case "installedApps":
        return ok([...APPS, { pid: 0, name: "Music", bundleId: "com.apple.Music", icon: icon("♪", "#fa2d48") }, { pid: 0, name: "Terminal", bundleId: "com.apple.Terminal", icon: icon(">", "#333") }]
          .map((a): InstalledApp => ({ name: a.name, bundleId: a.bundleId, path: `/Applications/${a.name}.app`, icon: p?.icons ? a.icon : undefined })));
      case "activate": {
        const app = APPS.find((a) => a.pid === p?.pid || a.bundleId === p?.bundleId);
        if (app) { this.front = app.pid; this.hidden.delete(app.pid); }
        return ok(null);
      }
      case "hide": this.hidden.add(p?.pid as number); return ok(null);
      case "quit": return ok(null);
      case "launch": return ok(null);
      case "nowPlaying": {
        if (this.playing) this.trackPos += 2;
        const app = APPS.find((a) => a.pid === this.front)!;
        const titles: Record<number, string> = { 2: "Lofi Girl - beats to relax/study to - YouTube", 4: "Quarterly review.key", 5: "index.ts — mac-remote", 6: "Big Buck Bunny.mp4" };
        const np: NowPlaying = {
          app: { name: app.name, bundleId: app.bundleId, pid: app.pid },
          windowTitle: titles[app.pid] ?? app.name,
          track: { source: "Spotify", name: "Midnight City", artist: "M83", album: "Hurry Up, We're Dreaming", state: this.playing ? "playing" : "paused", position: this.trackPos % 243, duration: 243 },
          volume: this.volume,
          muted: this.muted,
        };
        return ok(np);
      }
      case "clipboardGet": return ok({ text: this.clipboard });
      case "clipboardSet": this.clipboard = (p?.text as string) ?? "(image)"; return ok(null);
      case "screenshot": return ok(this.screenshot((p?.maxWidth as number) ?? 800));
      case "power": return ok(null);
      case "appScript":
        if (p?.op === "playpause") this.playing = !this.playing;
        if (p?.op === "seek") this.trackPos = Math.max(0, this.trackPos + ((p.arg as number) ?? 0));
        return ok(null);
      case "volumeGet": return ok({ volume: this.volume, muted: this.muted });
    }
  }

  private screenshot(maxWidth: number) {
    const w = Math.min(maxWidth, W);
    const h = Math.round((w * H) / W);
    if (typeof document === "undefined") return { jpeg: "", width: w, height: h };
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d")!;
    const s = w / W;
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#3a1c71"); grad.addColorStop(0.5, "#d76d77"); grad.addColorStop(1, "#ffaf7b");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(255,255,255,0.85)"; g.fillRect(0, 0, w, 24 * s);
    g.fillStyle = "#222"; g.font = `${13 * s}px -apple-system, sans-serif`; g.fillText((mockOs() === "windows" ? "  Mock PC — " : "  Mock Mac — ") + new Date().toLocaleTimeString(), 6 * s, 16 * s);
    g.fillStyle = "rgba(255,255,255,0.95)"; g.fillRect(160 * s, 120 * s, 760 * s, 480 * s);
    g.fillStyle = "#333";
    this.log.forEach((l, i) => g.fillText(l.slice(0, 80), 180 * s, (170 + i * 26) * s));
    g.fillStyle = "rgba(30,30,30,0.85)"; g.fillRect(420 * s, H * s - 70 * s, 600 * s, 56 * s);
    // cursor
    const cx = this.cursor.x * s, cy = this.cursor.y * s;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy + 18 * s * 1.4); g.lineTo(cx + 5 * s * 1.4, cy + 13 * s * 1.4); g.lineTo(cx + 12 * s * 1.4, cy + 13 * s * 1.4); g.closePath();
    g.fillStyle = "#000"; g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.fill(); g.stroke();
    const jpeg = c.toDataURL("image/jpeg", 0.6).split(",")[1];
    return { jpeg, width: w, height: h };
  }

  close(): void {
    if (this.readyState >= 2) return;
    this.readyState = 3;
    setTimeout(() => this.onclose?.({ code: 1000 }), 0);
  }
}

/** Demo computer type: `?mock=windows` (remembered) shows a Windows PC, otherwise a Mac. */
function mockOs(): "mac" | "windows" {
  try { return localStorage.getItem("macremote.mock.os") === "windows" ? "windows" : "mac"; } catch { return "mac"; }
}
