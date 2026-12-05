import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CommandQueue, type HelperCommand } from "./queue";
import { emit, log } from "./log";

export interface Helper {
  /** Fire-and-forget command (input events). */
  send(cmd: HelperCommand): void;
  /** Command with a reply. Rejects on error or timeout. */
  request<T = unknown>(c: string, params?: Record<string, unknown>, timeoutMs?: number): Promise<T>;
  readonly alive: boolean;
  readonly permissions: { accessibility: boolean; screenRecording: boolean };
  stop(): void;
}

export function helperPath(): string {
  if (process.env.MACREMOTE_HELPER) return process.env.MACREMOTE_HELPER;
  // Works from src/ (tsx) and from dist/ (bundled): both are one level below the package root.
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, "..", "helper", "build", process.platform === "win32" ? "DeskRemote.exe" : "macremote-helper");
}

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout };

export class NativeHelper implements Helper {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private queue: CommandQueue | null = null;
  private pending = new Map<number, Pending>();
  private nextId = 1;
  private buf = "";
  private restarts = 0;
  private stopped = false;
  alive = false;
  permissions = { accessibility: false, screenRecording: false, postEvents: false as boolean | undefined };

  constructor(private readonly path = helperPath()) {
    if (!existsSync(this.path)) {
      throw new Error(`Helper binary not found at ${this.path}. Run: npm run build:helper -w agent`);
    }
    this.start();
  }

  private start(): void {
    // The menu bar app runs its own executable as the helper (MACREMOTE_HELPER_ARGS=--helper).
    const args = (process.env.MACREMOTE_HELPER_ARGS ?? "").split(" ").filter(Boolean);
    const proc = spawn(this.path, args, { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    this.proc = proc;
    this.buf = "";
    const queue = new CommandQueue((line) => proc.stdin.write(line));
    this.queue = queue;
    proc.stdin.on("drain", () => queue.drain());
    proc.stdin.on("error", () => { /* handled by exit */ });
    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", (chunk: string) => this.onData(chunk));
    proc.stderr.setEncoding("utf8");
    proc.stderr.on("data", (s: string) => log.warn(`[helper] ${s.trim()}`));
    proc.on("exit", (code, signal) => {
      this.alive = false;
      this.queue = null;
      for (const [, p] of this.pending) { clearTimeout(p.timer); p.reject(new Error("Helper exited")); }
      this.pending.clear();
      if (this.stopped) return;
      const delay = Math.min(250 * 2 ** this.restarts, 10_000);
      this.restarts++;
      log.error(`Helper exited (code ${code}, signal ${signal}); restarting in ${delay}ms`);
      setTimeout(() => this.start(), delay).unref();
    });
  }

  private onData(chunk: string): void {
    this.buf += chunk;
    let nl: number;
    while ((nl = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, nl);
      this.buf = this.buf.slice(nl + 1);
      if (!line) continue;
      let msg: { id?: number; ok?: boolean; data?: unknown; err?: string; ready?: boolean; permissions?: NativeHelper["permissions"] };
      try { msg = JSON.parse(line); } catch { log.warn(`[helper] bad line: ${line.slice(0, 120)}`); continue; }
      if (msg.ready) {
        this.alive = true;
        this.restarts = 0;
        if (msg.permissions) this.permissions = msg.permissions;
        const p = this.permissions;
        const mark = (v: boolean | undefined) => (v === undefined ? "?" : v ? "yes" : "NO");
        log.info(`Helper ready: Accessibility ${mark(p.accessibility)}, can post input events ${mark(p.postEvents)}, Screen Recording ${mark(p.screenRecording)}`);
        emit({ ev: "helper", ...p });
        if (process.platform === "darwin" && (!p.accessibility || p.postEvents === false)) {
          log.warn("macOS will ignore mouse and keyboard events: allow Desk Remote in System Settings → Privacy & Security → Accessibility.");
        }
        continue;
      }
      if (typeof msg.id === "number") {
        const p = this.pending.get(msg.id);
        if (!p) continue;
        this.pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.ok) p.resolve(msg.data ?? null);
        else p.reject(new Error(msg.err ?? "Helper error"));
      }
    }
  }

  send(cmd: HelperCommand): void {
    this.queue?.push(cmd);
  }

  request<T>(c: string, params: Record<string, unknown> = {}, timeoutMs = 5000): Promise<T> {
    const queue = this.queue;
    if (!queue) return Promise.reject(new Error("Helper not running"));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Helper timeout (${c})`));
      }, timeoutMs);
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
      queue.push({ ...params, c, id });
    });
  }

  stop(): void {
    this.stopped = true;
    this.proc?.stdin.end();
  }
}

/**
 * In-memory helper for `--mock` and tests: logs input, returns plausible data.
 * Lets the whole agent run on a machine without permissions (or without macOS).
 */
export class MockHelper implements Helper {
  alive = true;
  permissions = { accessibility: true, screenRecording: true };
  readonly log: HelperCommand[] = [];
  private clipboard: { text?: string; imagePng?: string } = { text: "Mock clipboard" };
  private volume = 40;
  private quiet: boolean;

  constructor(opts: { quiet?: boolean } = {}) {
    this.quiet = !!opts.quiet;
  }

  send(cmd: HelperCommand): void {
    this.log.push(cmd);
    if (cmd.c === "volume") this.volume = cmd.v as number;
    const pointer = cmd.c === "move" || cmd.c === "scroll";
    if (!this.quiet && (!pointer || process.env.MACREMOTE_VERBOSE)) log.info(`[mock] ${JSON.stringify(cmd)}`);
  }

  async request<T>(c: string, params: Record<string, unknown> = {}): Promise<T> {
    this.log.push({ c, ...params });
    const apps = [
      { pid: 101, name: "Finder", bundleId: "com.apple.finder", active: false, hidden: false },
      { pid: 102, name: "Safari", bundleId: "com.apple.Safari", active: true, hidden: false },
      { pid: 103, name: "Spotify", bundleId: "com.spotify.client", active: false, hidden: false },
    ];
    const result: Record<string, unknown> = {
      apps,
      installedApps: apps.map((a) => ({ name: a.name, bundleId: a.bundleId, path: `/Applications/${a.name}.app` })),
      frontmost: { pid: 102, name: "Safari", bundleId: "com.apple.Safari", windowTitle: "Mock video - YouTube" },
      volumeGet: { volume: this.volume, muted: false },
      clipboardGet: this.clipboard,
      permissions: this.permissions,
      screenshot: { jpeg: MOCK_JPEG, width: 2, height: 2 },
      ping: { version: "mock" },
    };
    if (c === "clipboardSet") this.clipboard = params as typeof this.clipboard;
    if (c === "volume") this.volume = params.v as number;
    return (result[c] ?? null) as T;
  }

  stop(): void {
    this.alive = false;
  }
}

// 2x2 grey JPEG
const MOCK_JPEG =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAACAAIBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
