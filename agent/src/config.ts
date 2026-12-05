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
}

export const CONFIG_PATH = process.env.MACREMOTE_CONFIG ?? join(homedir(), ".config", "mac-remote", "config.json");
export const DEFAULT_PORT = 4949;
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
    webUrl: typeof raw.webUrl === "string" ? raw.webUrl.replace(/\/+$/, "") : "",
    allowedOrigins: Array.isArray(raw.allowedOrigins) ? raw.allowedOrigins.filter((o) => typeof o === "string") : [],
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
  writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + "\n", { mode: 0o600 });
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

export function pairingUrl(config: AgentConfig, host: string): string {
  const base = config.webUrl || "http://localhost:3000";
  const params = new URLSearchParams({ h: host, t: config.token });
  // Fragment, not query: browsers never send it to the server, so the token stays out of Vercel logs.
  return `${base}/#pair&${params.toString()}`;
}
