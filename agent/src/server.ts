import { createServer, type IncomingMessage, type Server } from "node:http";
import { timingSafeEqual, createHash } from "node:crypto";
import { WebSocketServer, type WebSocket, type RawData } from "ws";
import {
  CLOSE, FRAME_MOVE, PROTOCOL_VERSION, decodeFrame, parseClientMsg, seqNewer,
  type AgentMsg, type AgentStatus, type ClientMsg, type NowPlaying, type RequestMethod, type RequestMsg,
  type TrackInfo, type DesktopOs,
} from "@macremote/protocol";
import type { Helper } from "./helper";
import { AuthGuard, TokenBucket } from "./ratelimit";
import { originAllowed } from "./config";
import { buildAppScript, buildTrackScript, osascript, parseTrack } from "./scripts";
import { power } from "./power";
import { emit, log } from "./log";

export const AGENT_VERSION = "1.0.0";

/** This computer's OS as the phone sees it. MACREMOTE_OS overrides it (tests, demos). */
export function hostOs(): DesktopOs {
  const env = process.env.MACREMOTE_OS;
  if (env === "windows" || env === "mac") return env;
  return process.platform === "win32" ? "windows" : "mac";
}
export const HEARTBEAT_TIMEOUT_MS = 6000;
const AUTH_TIMEOUT_MS = 4000;

export interface ServerOptions {
  port: number;
  host?: string;
  token: string;
  origins: string[];
  helper: Helper;
  publicHost: string;
  /** Inject osascript for tests. */
  runScript?: (script: string) => Promise<string>;
  /** The computer's OS (default: this process's platform). */
  os?: DesktopOs;
}

/**
 * One client connection, whatever carries it: a WebSocket (Tailscale or local network) or a pair
 * of WebRTC data channels. Sessions only see this interface.
 */
export interface Conn {
  /** Who is connecting, for logs. */
  readonly who: string;
  /**
   * True when pointer frames may arrive out of order (an unordered WebRTC channel). Pointer deltas
   * add up the same in any order, so then late frames are applied instead of dropped.
   */
  readonly unorderedFrames?: boolean;
  isOpen(): boolean;
  send(text: string): void;
  close(code: number, reason: string): void;
  /** Hard-kill after a close that didn't complete. */
  terminate(): void;
  onMessage(fn: (data: Buffer | string, isBinary: boolean) => void): void;
  /** `why` is a short reason for the log when the transport knows it. */
  onClose(fn: (why?: string) => void): void;
}

/** Wrap a `ws` WebSocket as a Conn. */
export function wsConn(ws: WebSocket, req: IncomingMessage): Conn {
  const user = req.headers["tailscale-user-login"];
  const who = typeof user === "string" ? user : (req.headers["x-forwarded-for"] as string) ?? req.socket.remoteAddress ?? "?";
  ws.binaryType = "nodebuffer";
  return {
    who,
    isOpen: () => ws.readyState === ws.OPEN,
    send: (text) => ws.send(text),
    close: (code, reason) => ws.close(code, reason),
    terminate: () => ws.terminate(),
    onMessage: (fn) => ws.on("message", (data: RawData, isBinary) => {
      const buf = Array.isArray(data) ? Buffer.concat(data) : Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
      fn(isBinary ? buf : buf.toString(), isBinary);
    }),
    onClose: (fn) => {
      ws.on("close", (code) => fn(code === 1000 || code === 1001 ? "closed by the phone" : `closed (${code})`));
      ws.on("error", (e) => fn(`error: ${e.message}`));
    },
  };
}

export function tokenMatches(given: string, expected: string): boolean {
  // Hash both so lengths match and comparison is constant-time.
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export class AgentServer {
  readonly http: Server;
  private wss: WebSocketServer;
  private active: Session | null = null;
  readonly guard = new AuthGuard();
  private npCache: { at: number; value: Promise<NowPlaying> } | null = null;
  private installedCache: { at: number; icons: boolean; value: Promise<unknown> } | null = null;
  readonly runScript: (s: string) => Promise<string>;
  readonly os: DesktopOs;

  constructor(readonly opts: ServerOptions) {
    this.runScript = opts.runScript ?? osascript;
    this.os = opts.os ?? hostOs();
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024, perMessageDeflate: false });
    this.http = createServer((req, res) => {
      const url = req.url ?? "/";
      if (url === "/health") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, app: "mac-remote" }));
        return;
      }
      if (url === "/status") {
        const auth = req.headers.authorization ?? "";
        if (!auth.startsWith("Bearer ") || !tokenMatches(auth.slice(7), opts.token)) {
          res.writeHead(401).end();
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(this.status()));
        return;
      }
      res.writeHead(404, { "content-type": "text/plain" }).end("mac-remote agent\n");
    });
    this.http.on("upgrade", (req, socket, head) => {
      const origin = req.headers.origin;
      if ((req.url ?? "").split("?")[0] !== "/ws") {
        socket.end("HTTP/1.1 404 Not Found\r\n\r\n");
        return;
      }
      if (!originAllowed(origin, opts.origins)) {
        log.warn(`Rejected WebSocket from origin ${origin ?? "(none)"}`);
        socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => this.attach(wsConn(ws, req)));
    });
  }

  /** Start a session on a new connection (from the WebSocket server, the LAN server or WebRTC). */
  attach(conn: Conn): void {
    new Session(this, conn);
  }

  /** Accept a WebSocket upgrade from another HTTP server (the local-network listener). */
  handleUpgrade(req: IncomingMessage, socket: import("node:stream").Duplex, head: Buffer): void {
    this.wss.handleUpgrade(req, socket, head, (ws) => this.attach(wsConn(ws, req)));
  }

  listen(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.http.once("error", reject);
      // Loopback only. The tailnet reaches us exclusively through `tailscale serve`.
      this.http.listen(this.opts.port, this.opts.host ?? "127.0.0.1", () => resolve());
    });
  }

  close(): Promise<void> {
    for (const c of this.wss.clients) c.terminate();
    this.active?.close(CLOSE.REPLACED, "Agent shutting down");
    return new Promise((r) => this.http.close(() => r()));
  }

  get port(): number {
    const a = this.http.address();
    return typeof a === "object" && a ? a.port : this.opts.port;
  }

  status(): AgentStatus {
    return {
      version: AGENT_VERSION,
      os: this.os,
      host: this.opts.publicHost,
      helper: this.opts.helper.alive,
      // Accessibility alone isn't enough if macOS still refuses synthesized events.
      accessibility: this.opts.helper.permissions.accessibility && (this.opts.helper.permissions as { postEvents?: boolean }).postEvents !== false,
      screenRecording: this.opts.helper.permissions.screenRecording,
    };
  }

  /** Make `s` the controlling session; an older one (e.g. a half-dead socket from before iOS suspended us) is closed. */
  activate(s: Session): void {
    if (this.active && this.active !== s) this.active.close(CLOSE.REPLACED, "Replaced by a newer connection");
    this.active = s;
  }

  ended(s: Session): void {
    if (this.active === s) {
      this.active = null;
      this.opts.helper.send({ c: "releaseAll" });
    }
  }

  isActive(s: Session): boolean {
    return this.active === s;
  }

  // ------------------------------------------------------------ requests

  async handleRequest(m: RequestMethod, p: Record<string, unknown> | undefined): Promise<unknown> {
    const h = this.opts.helper;
    switch (m) {
      case "status": {
        if (h.alive) {
          try {
            const perms = await h.request<{ accessibility: boolean; screenRecording: boolean }>("permissions", {}, 2000);
            Object.assign(h.permissions, perms);
          } catch { /* keep last known */ }
        }
        return this.status();
      }
      case "apps":
        return h.request("apps", { icons: !!p?.icons });
      case "installedApps": {
        const icons = !!p?.icons;
        const c = this.installedCache;
        if (c && c.icons === icons && Date.now() - c.at < 60_000) return c.value;
        const value = h.request("installedApps", { icons }, 15_000);
        value.catch(() => { this.installedCache = null; });
        this.installedCache = { at: Date.now(), icons, value };
        return value;
      }
      case "activate": return h.request("activate", p ?? {});
      case "hide": return h.request("hide", p ?? {});
      case "quit": return h.request("quit", p ?? {});
      case "launch": return h.request("launch", p ?? {});
      case "nowPlaying": {
        const c = this.npCache;
        if (c && Date.now() - c.at < 800) return c.value;
        const value = this.nowPlaying();
        value.catch(() => { this.npCache = null; });
        this.npCache = { at: Date.now(), value };
        return value;
      }
      case "clipboardGet": return h.request("clipboardGet");
      case "clipboardSet": return h.request("clipboardSet", p ?? {});
      case "screenshot": return h.request("screenshot", { maxWidth: p?.maxWidth ?? 800, quality: p?.quality ?? 0.5 }, 8000);
      case "power": {
        const action = p?.action as Parameters<typeof power>[0];
        log.info(`Power action: ${action}`);
        if (this.os === "windows") await h.request("power", { action });
        else await power(action, h);
        return null;
      }
      case "appScript": {
        const { app, op, arg } = p as { app: "music" | "spotify" | "quicktime" | "tv"; op: "seek" | "playpause" | "next" | "prev"; arg?: number };
        if (this.os === "windows") {
          // No AppleScript: the system media keys reach the player.
          const key = op === "playpause" ? "play" : op === "next" ? "next" : op === "prev" ? "prev" : null;
          if (!key) throw new Error("Seeking isn't available for this player on Windows");
          h.send({ c: "media", k: key });
          return null;
        }
        await this.runScript(buildAppScript(app, op, arg ?? 0));
        this.npCache = null;
        return null;
      }
      case "volumeGet": return h.request("volumeGet");
    }
  }

  private async nowPlaying(): Promise<NowPlaying> {
    const h = this.opts.helper;
    const [front, vol, apps] = await Promise.all([
      h.request<{ pid: number; name: string; bundleId: string; windowTitle: string }>("frontmost"),
      h.request<{ volume: number | null; muted: boolean | null }>("volumeGet").catch(() => ({ volume: null, muted: null })),
      this.os === "windows" ? Promise.resolve([] as { bundleId: string }[]) : h.request<{ bundleId: string }[]>("apps", { icons: false }).catch(() => []),
    ]);
    if (this.os === "windows") {
      // The system media session (any player that shows in the Windows volume flyout).
      const track = await h.request<TrackInfo | null>("track", {}, 3000).catch(() => null);
      return {
        app: front.pid ? { name: front.name, bundleId: front.bundleId, pid: front.pid } : null,
        windowTitle: front.windowTitle, track, volume: vol.volume, muted: vol.muted,
      };
    }
    const running = new Set(apps.map((a) => a.bundleId));
    // Only script apps that are already running: scripting a closed app would launch it.
    const queries: Promise<TrackInfo | null>[] = [];
    for (const [app, bundle] of [["music", "com.apple.Music"], ["spotify", "com.spotify.client"]] as const) {
      if (running.has(bundle)) {
        queries.push(this.runScript(buildTrackScript(app)).then((o) => parseTrack(app, o)).catch(() => null));
      }
    }
    const tracks = (await Promise.all(queries)).filter((t): t is TrackInfo => !!t);
    const frontSource = front.bundleId === "com.spotify.client" ? "Spotify" : front.bundleId === "com.apple.Music" ? "Music" : null;
    const track =
      tracks.find((t) => t.source === frontSource) ?? tracks.find((t) => t.state === "playing") ?? tracks[0] ?? null;
    return {
      app: front.pid ? { name: front.name, bundleId: front.bundleId, pid: front.pid } : null,
      windowTitle: front.windowTitle,
      track,
      volume: vol.volume,
      muted: vol.muted,
    };
  }
}

class Session {
  private authed = false;
  private lastSeq = -1;
  private lastSeen = Date.now();
  private timers: NodeJS.Timeout[] = [];
  private frames = new TokenBucket(600, 1200);
  private messages = new TokenBucket(150, 400);
  private heavy = new Set<string>();
  private readonly who: string;

  constructor(private readonly server: AgentServer, private readonly conn: Conn) {
    this.who = conn.who;
    this.timers.push(setTimeout(() => { if (!this.authed) this.close(CLOSE.AUTH_TIMEOUT, "Auth timeout"); }, AUTH_TIMEOUT_MS));
    this.timers.push(setInterval(() => {
      if (Date.now() - this.lastSeen > HEARTBEAT_TIMEOUT_MS) this.close(CLOSE.HEARTBEAT_TIMEOUT, "Heartbeat timeout");
    }, 1000));
    conn.onMessage((data, isBinary) => this.onMessage(data, isBinary));
    conn.onClose((why) => this.cleanup(why));
  }

  close(code: number, reason: string): void {
    this.closeReason = reason;
    try { this.conn.close(code, reason); } catch { /* already closed */ }
    // Don't wait for the closing handshake to release held input.
    this.cleanup();
    setTimeout(() => this.conn.terminate(), 1000).unref();
  }

  private cleaned = false;
  private closeReason: string | null = null;
  private cleanup(why?: string): void {
    if (this.cleaned) return;
    this.cleaned = true;
    for (const t of this.timers) clearTimeout(t);
    if (this.authed) {
      log.info(`Disconnected ${this.who} (${this.closeReason ?? why ?? "connection closed"})`);
      emit({ ev: "phone", connected: false, who: this.who });
    }
    this.server.ended(this);
  }

  private send(msg: AgentMsg): void {
    if (this.conn.isOpen()) this.conn.send(JSON.stringify(msg));
  }

  private onMessage(data: Buffer | string, isBinary: boolean): void {
    this.lastSeen = Date.now();
    const helper = this.server.opts.helper;

    if (isBinary) {
      if (!this.authed || !this.server.isActive(this)) return;
      if (!this.frames.take()) return; // over the limit: drop pointer frames silently
      if (!this.sawInput) {
        this.sawInput = true;
        log.info(`First input from ${this.who}: pointer (helper ${helper.alive ? "running" : "NOT running"})`);
      }
      const buf = typeof data === "string" ? Buffer.from(data) : data;
      const f = decodeFrame(buf);
      if (!f) return;
      // Drop duplicates / out-of-order frames. On an unordered channel there are no duplicates,
      // and a late delta still belongs to the motion, so it is applied.
      if (!this.conn.unorderedFrames) {
        if (this.lastSeq >= 0 && !seqNewer(f.seq, this.lastSeq)) return;
        this.lastSeq = f.seq;
      }
      helper.send({ c: f.type === FRAME_MOVE ? "move" : "scroll", dx: f.dx, dy: f.dy });
      return;
    }

    if (!this.messages.take()) {
      this.send({ t: "error", code: "rate", msg: "Too many messages" });
      this.close(CLOSE.RATE_LIMITED, "Rate limited");
      return;
    }
    const msg = parseClientMsg(typeof data === "string" ? data : data.toString());
    if (!msg) {
      if (!this.authed) this.close(CLOSE.AUTH_FAILED, "Bad hello");
      return;
    }
    if (!this.authed) return this.onHello(msg);
    if (!this.server.isActive(this)) return;
    this.dispatch(msg);
  }

  private onHello(msg: ClientMsg): void {
    const { guard, opts } = this.server;
    if (msg.t !== "hello" || guard.locked() || !tokenMatches(msg.token, opts.token)) {
      if (msg.t === "hello") guard.fail();
      log.warn(`Auth failed from ${this.who}${guard.locked() ? " (locked out)" : ""}`);
      this.send({ t: "error", code: "auth", msg: guard.locked() ? "Too many failed attempts, try again in a minute" : "Invalid pairing token" });
      this.close(CLOSE.AUTH_FAILED, "Auth failed");
      return;
    }
    guard.succeed();
    this.authed = true;
    this.server.activate(this);
    log.ok(`Connected ${this.who}${msg.client ? ` (${msg.client})` : ""}`);
    emit({ ev: "phone", connected: true, who: this.who, client: msg.client ?? null });
    this.send({ t: "welcome", v: PROTOCOL_VERSION, host: opts.publicHost, version: AGENT_VERSION, os: this.server.os });
  }

  private sawInput = false;

  private dispatch(msg: ClientMsg): void {
    const helper = this.server.opts.helper;
    if (!this.sawInput && msg.t !== "ping" && msg.t !== "req") {
      this.sawInput = true;
      log.info(`First input from ${this.who}: ${msg.t} (helper ${helper.alive ? "running" : "NOT running"})`);
    }
    switch (msg.t) {
      case "ping": this.send({ t: "pong", id: msg.id, ts: msg.ts }); return;
      case "btn": helper.send({ c: "button", b: msg.b, a: msg.a }); return;
      case "key": helper.send({ c: "key", ...(msg.k ? { k: msg.k } : { ch: msg.ch }), mods: msg.mods ?? [] }); return;
      case "mod": helper.send({ c: "mod", m: msg.m, down: msg.down }); return;
      case "text": helper.send({ c: "text", s: msg.s }); return;
      case "media": helper.send({ c: "media", k: msg.k }); return;
      case "volume": helper.send({ c: "volume", v: msg.v }); return;
      case "moveTo": helper.send({ c: "moveTo", x: msg.x, y: msg.y }); return;
      case "release": helper.send({ c: "releaseAll" }); return;
      case "hello": return;
      case "req": void this.request(msg); return;
    }
  }

  private async request(msg: RequestMsg): Promise<void> {
    // One in flight per heavy method; extra requests are refused instead of piling up.
    const heavy = msg.m === "screenshot" || msg.m === "installedApps" || msg.m === "clipboardGet" || msg.m === "nowPlaying";
    if (heavy && this.heavy.has(msg.m)) {
      this.send({ t: "res", id: msg.id, ok: false, err: "busy" });
      return;
    }
    if (heavy) this.heavy.add(msg.m);
    try {
      const data = await this.server.handleRequest(msg.m, msg.p as Record<string, unknown> | undefined);
      this.send({ t: "res", id: msg.id, ok: true, data });
    } catch (e) {
      this.send({ t: "res", id: msg.id, ok: false, err: (e as Error).message });
    } finally {
      if (heavy) this.heavy.delete(msg.m);
    }
  }
}
