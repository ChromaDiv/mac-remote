import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export interface AgentConfig {
  token: string;
  port: number;
  /** Where the PWA is deployed, e.g. https://mac-remote.vercel.app — used for the pairing link. */
  webUrl: string;
  /** Extra allowed WebSocket origins. Supports one leading wildcard label: https://*.vercel.app */
  allowedOrigins: string[];
  /**
   * WebRTC relay origin. Unset means "same as webUrl" (the Cloudflare Worker hosts both);
   * "off" disables direct connections without Tailscale.
   */
  relayUrl?: string;
  /** Serve the app and accept connections on the local network (local mode). Default true. */
  lan?: boolean;
}

export const CONFIG_PATH = process.env.MACREMOTE_CONFIG ?? join(homedir(), ".config", "mac-remote", "config.json");
export const DEFAULT_PORT = 4949;
/**
 * The public Mac Remote app and relay (Cloudflare free plan). Used when no --web-url is set, so a
 * new install works with no configuration. Self-hosters point --web-url at their own Worker.
 */
export const DEFAULT_WEB_URL = "https://mac-remote.macremote-signal.workers.dev";
const DEV_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"];

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function loadConfig(): { config: AgentConfig; created: boolean } {
  let created = false;
  let raw: Partial<AgentConfig> = {};
  if (existsSync(CONFIG_PATH)) {
    try {
      raw = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
    } catch (e) {
      throw new Error(`Config file ${CONFIG_PATH} is not valid JSON: ${(e as Error).message}`);
    }
  }
  const config: AgentConfig = {
    token: typeof raw.token === "string" && raw.token.length >= 32 ? raw.token : "",
    port: typeof raw.port === "number" ? raw.port : DEFAULT_PORT,
    webUrl: typeof raw.webUrl === "string" && raw.webUrl ? raw.webUrl.replace(/\/+$/, "") : DEFAULT_WEB_URL,
    allowedOrigins: Array.isArray(raw.allowedOrigins) ? raw.allowedOrigins.filter((o) => typeof o === "string") : [],
    ...(typeof raw.relayUrl === "string" ? { relayUrl: raw.relayUrl.replace(/\/+$/, "") } : {}),
    ...(typeof raw.lan === "boolean" ? { lan: raw.lan } : {}),
  };
  if (!config.token) {
    config.token = newToken();
    created = true;
  }
  if (created || !existsSync(CONFIG_PATH)) saveConfig(config);
  return { config, created };
}

export function saveConfig(config: AgentConfig): void {
  mkdirSync(dirname(CONFIG_PATH), { recursive: true, mode: 0o700 });
  // Don't pin the default URL in the file, so installs follow it if it ever moves.
  const { webUrl, ...rest } = config;
  const stored = webUrl === DEFAULT_WEB_URL ? { ...rest, webUrl: "" } : config;
  writeFileSync(CONFIG_PATH, JSON.stringify(stored, null, 2) + "\n", { mode: 0o600 });
  chmodSync(CONFIG_PATH, 0o600);
}

/** Every origin allowed to open the WebSocket: the deployed web app, extras, and local dev. */
export function allowedOrigins(config: AgentConfig): string[] {
  const list = new Set<string>(DEV_ORIGINS);
  if (config.webUrl) {
    try { list.add(new URL(config.webUrl).origin); } catch { /* invalid url: ignored, doctor reports it */ }
  }
  for (const o of config.allowedOrigins) list.add(o.replace(/\/+$/, ""));
  return [...list];
}

export function originAllowed(origin: string | undefined, allowed: string[]): boolean {
  if (!origin) return false;
  let url: URL;
  try { url = new URL(origin); } catch { return false; }
  const norm = url.origin;
  for (const rule of allowed) {
    if (rule === norm) return true;
    const m = /^(https?):\/\/\*\.(.+)$/.exec(rule);
    if (m && url.protocol === `${m[1]}:` && url.hostname.endsWith(`.${m[2]}`) && url.port === "") {
      // exactly one extra label, no nested subdomains
      const label = url.hostname.slice(0, -(m[2].length + 1));
      if (/^[a-z0-9-]+$/i.test(label)) return true;
    }
  }
  return false;
}

/** The relay to use for WebRTC, or null when direct connections are off or no https origin is known. */
export function relayOrigin(config: AgentConfig): string | null {
  const raw = config.relayUrl ?? config.webUrl;
  if (!raw || raw === "off") return null;
  try {
    const u = new URL(raw);
    if (u.protocol === "https:" || (u.protocol === "http:" && /^(localhost|127\.0\.0\.1)$/.test(u.hostname))) return u.origin;
  } catch { /* invalid: doctor reports it */ }
  return null;
}

export interface PairingExtras {
  /** WebRTC relay origin. */
  relay?: string | null;
  /** Local-network address of the app served by this Mac, e.g. "Johns-MacBook.local:4950". */
  lan?: string | null;
}

/**
 * The link the phone opens or scans. `host` is the Tailscale name; it is left out when Tailscale
 * isn't set up and another path exists.
 */
export function pairingUrl(config: AgentConfig, host: string, extras: PairingExtras = {}): string {
  const base = config.webUrl || "http://localhost:3000";
  const params = new URLSearchParams({ t: config.token });
  const viaLocalhost = host.startsWith("ws://localhost") || host.startsWith("ws://127.");
  if (host && !(viaLocalhost && (extras.relay || extras.lan))) params.set("h", host);
  if (extras.relay) params.set("s", extras.relay);
  if (extras.lan) params.set("l", extras.lan);
  // Fragment, not query: browsers never send it to the server, so the token stays out of server logs.
  return `${base}/#pair&${params.toString()}`;
}

/**
 * Origins allowed to open the WebSocket on the local-network listener: the app as served by this
 * Mac, addressed by its .local name or a private IPv4 address. (The token is still required.)
 */
export function lanOriginAllowed(origin: string | undefined, lanName: string, port: number): boolean {
  if (!origin) return false;
  let u: URL;
  try { u = new URL(origin); } catch { return false; }
  if (u.protocol !== "http:" || u.port !== String(port)) return false;
  const h = u.hostname.toLowerCase();
  if (h === lanName.toLowerCase()) return true;
  return /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/.test(h);
}
