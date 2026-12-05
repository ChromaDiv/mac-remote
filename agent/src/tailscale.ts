import { execFile } from "node:child_process";
import { existsSync } from "node:fs";

const CANDIDATES = [
  "/usr/local/bin/tailscale",
  "/opt/homebrew/bin/tailscale",
  "/Applications/Tailscale.app/Contents/MacOS/Tailscale",
  "C:\\Program Files\\Tailscale\\tailscale.exe",
];

export function tailscaleBin(): string | null {
  return CANDIDATES.find((p) => existsSync(p)) ?? null;
}

function run(args: string[]): Promise<string> {
  const bin = tailscaleBin();
  if (!bin) return Promise.reject(new Error("tailscale CLI not found"));
  return new Promise((resolve, reject) =>
    execFile(bin, args, { timeout: 5000 }, (err, out, stderr) => (err ? reject(new Error((stderr || err.message).trim())) : resolve(out))),
  );
}

export interface TailscaleInfo {
  running: boolean;
  dnsName: string | null;
  certDomains: string[];
}

export async function tailscaleInfo(): Promise<TailscaleInfo> {
  try {
    const s = JSON.parse(await run(["status", "--json"]));
    const dns = typeof s?.Self?.DNSName === "string" ? s.Self.DNSName.replace(/\.$/, "") : null;
    return { running: s?.BackendState === "Running", dnsName: dns || null, certDomains: s?.CertDomains ?? [] };
  } catch {
    return { running: false, dnsName: null, certDomains: [] };
  }
}

/** Returns the serve config text, or null if unavailable. */
export async function serveStatus(): Promise<string | null> {
  try {
    return await run(["serve", "status", "--json"]);
  } catch {
    return null;
  }
}

export function serveCommand(port: number): string {
  return `tailscale serve --bg --https=443 http://127.0.0.1:${port}`;
}

/** True if the serve config proxies HTTPS 443 to our local port. */
export function serveProxiesPort(statusJson: string | null, port: number): boolean {
  if (!statusJson) return false;
  return statusJson.includes(`127.0.0.1:${port}`) || statusJson.includes(`localhost:${port}`);
}

/** Login name (e.g. you@gmail.com) of the Tailscale user this Mac is signed in as. */
export async function ownerLogin(): Promise<string | null> {
  try {
    const s = JSON.parse(await run(["status", "--json"]));
    const login = s?.User?.[String(s?.Self?.UserID)]?.LoginName;
    return typeof login === "string" && login ? login : null;
  } catch {
    return null;
  }
}
