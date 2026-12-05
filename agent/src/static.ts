import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { log } from "./log";

/** Serves the built PWA (web/out) on loopback, so the agent alone hosts both the app and the socket. */
export const webRoot = () => resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "web", "out");

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml",
  ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".woff2": "font/woff2", ".map": "application/json",
};

const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' wss: ws://localhost:* ws://127.0.0.1:*; media-src 'self' blob:; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'";

function resolveFile(root: string, urlPath: string): string | null {
  let p: string;
  try { p = decodeURIComponent(urlPath.split("?")[0]); } catch { return null; }
  const full = normalize(join(root, p));
  if (full !== root && !full.startsWith(root + sep)) return null;
  for (const c of [full, `${full}.html`, join(full, "index.html")]) {
    try { if (statSync(c).isFile()) return c; } catch { /* next */ }
  }
  return null;
}

export interface AutoPair {
  /** Tailscale login of the Mac's owner; only that user's devices get the pairing. */
  owner: () => Promise<string | null>;
  pairing: { host: string; token: string };
}

/**
 * Zero-touch pairing. `tailscale serve` adds a Tailscale-User-Login header naming the tailnet user
 * behind each request (and strips any copy a client sends), so the token is only handed to devices
 * signed in to the same Tailscale account as this Mac. Tagged/shared devices get no header: refused.
 */
async function handlePair(req: IncomingMessage, res: ServerResponse, auto: AutoPair | undefined) {
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(body));
  };
  const user = req.headers["tailscale-user-login"];
  if (!auto) return send(404, { error: "auto-pairing disabled" });
  if (typeof user !== "string" || !user) return send(403, { error: "not a Tailscale user request" });
  const owner = await auto.owner();
  if (!owner || owner.toLowerCase() !== user.toLowerCase()) {
    log.warn(`Refused auto-pairing for ${user} (Mac owner: ${owner ?? "unknown"})`);
    return send(403, { error: "not the Mac owner" });
  }
  log.info(`Auto-paired a device of ${user}`);
  send(200, auto.pairing);
}

export function startStaticServer(port: number, root = webRoot(), auto?: AutoPair): Promise<Server | null> {
  if (!existsSync(join(root, "index.html"))) return Promise.resolve(null);
  const server = createServer((req, res) => {
    if (req.url?.split("?")[0] === "/api/pair" && req.method === "GET") { void handlePair(req, res, auto); return; }
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405).end(); return; }
    const file = resolveFile(root, req.url ?? "/") ?? join(root, "404.html");
    const status = existsSync(file) && !file.endsWith(`${sep}404.html`) ? 200 : 404;
    const ext = extname(file);
    const immutable = file.includes(`${sep}_next${sep}static${sep}`);
    res.writeHead(status, {
      "Content-Type": TYPES[ext] ?? "application/octet-stream",
      "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Permissions-Policy": "camera=(self), accelerometer=(self), gyroscope=(self), clipboard-read=(self), clipboard-write=(self), screen-wake-lock=(self)",
      ...(ext === ".html" ? { "Content-Security-Policy": CSP } : {}),
    });
    if (req.method === "HEAD" || !existsSync(file)) { res.end(); return; }
    res.end(readFileSync(file));
  });
  return new Promise((resolveP, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolveP(server));
  });
}
