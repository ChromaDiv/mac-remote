#!/usr/bin/env node
import qrcode from "qrcode-terminal";
import { execFileSync } from "node:child_process";
import { hostname } from "node:os";
import { CONFIG_PATH, allowedOrigins, lanOriginAllowed, loadConfig, newToken, pairingUrl, relayOrigin, saveConfig, type AgentConfig } from "./config";
import { MockHelper, NativeHelper, type Helper } from "./helper";
import { AgentServer } from "./server";
import { ownerLogin, serveCommand, tailscaleInfo } from "./tailscale";
import { color, emit, log } from "./log";
import { doctor } from "./doctor";
import { installService, uninstallService } from "./service";
import { startStaticServer } from "./static";
import { RtcListener } from "./rtc";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(name);

function applyFlags() {
  const { config } = loadConfig();
  let changed = false;
  const webUrl = arg("--web-url");
  if (webUrl) {
    try { config.webUrl = new URL(webUrl).origin; changed = true; } catch { throw new Error(`--web-url is not a valid URL: ${webUrl}`); }
  }
  const origin = arg("--allow-origin");
  if (origin) { config.allowedOrigins = [...new Set([...config.allowedOrigins, origin])]; changed = true; }
  const port = arg("--port");
  if (port) { config.port = Number(port); changed = true; }
  const relay = arg("--relay");
  if (relay) {
    if (relay === "off") config.relayUrl = "off";
    else { try { config.relayUrl = new URL(relay).origin; } catch { throw new Error(`--relay is not a valid URL: ${relay}`); } }
    changed = true;
  }
  if (flag("--no-relay")) { config.relayUrl = "off"; changed = true; }
  if (flag("--no-lan")) { config.lan = false; changed = true; }
  if (flag("--lan")) { config.lan = true; changed = true; }
  if (flag("--rotate-token")) { config.token = newToken(); changed = true; log.ok("Generated a new pairing token; re-pair your phone."); }
  if (changed) saveConfig(config);
  return config;
}

async function publicHost(port: number, mock: boolean): Promise<string> {
  const override = arg("--host");
  if (override) return override;
  const ts = await tailscaleInfo();
  if (ts.dnsName) return ts.dnsName;
  if (!mock) log.info("Tailscale not found (optional): the phone will connect directly over WebRTC or in local mode.");
  return `ws://localhost:${port}`;
}

/** This Mac's Bonjour name, e.g. "Johns-MacBook.local". */
function lanName(): string {
  const override = arg("--lan-host");
  if (override) return override;
  if (process.platform === "darwin") {
    try {
      const n = execFileSync("scutil", ["--get", "LocalHostName"], { encoding: "utf8", timeout: 2000 }).trim();
      if (n) return `${n}.local`;
    } catch { /* fall through */ }
  }
  const h = hostname().replace(/\.local$/, "");
  return `${h}.local`;
}

const lanEnabled = (config: AgentConfig) => config.lan !== false;

function pairingLink(config: AgentConfig, host: string): string {
  return pairingUrl(config, host, {
    relay: relayOrigin(config),
    lan: lanEnabled(config) ? `${lanName()}:${config.port + 1}` : null,
  });
}

function printPairing(url: string) {
  console.log("");
  console.log(color.bold("Pair your phone"));
  console.log("Open the Desk Remote app on your phone, tap “Scan QR”, and point it at this code:");
  qrcode.generate(url, { small: true }, (q) => console.log(q));
  console.log(color.dim("Or copy this link and use “Paste pairing link” in the app:"));
  console.log(url);
  console.log("");
}

/** Owner login, re-read at most once a minute (pairing requests are rare). */
function cachedOwner() {
  let value: string | null = null;
  let at = 0;
  return async () => {
    if (!value || Date.now() - at > 60_000) { value = (await ownerLogin()) ?? value; at = Date.now(); }
    return value;
  };
}

async function start() {
  const mock = flag("--mock");
  const config = applyFlags();
  const host = await publicHost(config.port, mock);
  let helper: Helper;
  if (mock) {
    helper = new MockHelper();
    log.warn("Mock mode: no real input is injected.");
  } else {
    helper = new NativeHelper();
  }
  const server = new AgentServer({
    port: config.port, token: config.token, origins: allowedOrigins(config), helper, publicHost: host,
  });
  try {
    await server.listen();
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code === "EADDRINUSE") {
      log.error(`Port ${config.port} is in use. Is the agent already running as a service? (npm run doctor)`);
      process.exit(1);
    }
    throw e;
  }
  log.ok(`Agent listening on http://127.0.0.1:${config.port} (WebSocket at /ws)`);
  // Also host the iPhone app itself (tailscale serve maps :8443 → this port), and in local mode
  // serve it to the local network too.
  const webPort = config.port + 1;
  const lan = lanEnabled(config) ? lanName() : null;
  const relay = relayOrigin(config);
  const autoPairing = { host, token: config.token, ...(relay ? { relay } : {}), ...(lan ? { lan: `${lan}:${webPort}` } : {}) };
  const web = await startStaticServer(
    webPort, undefined,
    mock ? undefined : { owner: cachedOwner(), pairing: autoPairing },
    lan ? { upgrade: (req, socket, head) => server.handleUpgrade(req, socket, head), originAllowed: (o) => lanOriginAllowed(o, lan, webPort) } : undefined,
  ).catch((e: NodeJS.ErrnoException) => {
    log.warn(`Could not serve the web app on port ${webPort}: ${e.code ?? e.message}`);
    return null;
  });
  if (web && lan) log.ok(`Local mode: http://${lan}:${webPort} (phones on the same Wi-Fi; not encrypted)`);
  else if (web) log.ok(`Web app served on http://127.0.0.1:${webPort}`);
  else log.warn("Web app not built (web/out missing); run: npm run build -w web");

  // Direct connections without Tailscale.
  let rtc: RtcListener | null = null;
  if (relay) {
    rtc = new RtcListener({ relay, token: config.token, server });
    rtc.onStatus((status) => emit({ ev: "relay", status }));
    await rtc.start();
  } else {
    log.info("Direct connections (WebRTC) are off: set the app URL with --web-url, or --relay URL.");
  }
  log.info(`Allowed origins: ${allowedOrigins(config).join(", ")}`);
  if (!host.startsWith("ws")) log.info(`Expose to your tailnet (once): ${serveCommand(config.port)}`);
  if (!flag("--no-qr") && (process.stdout.isTTY || flag("--qr"))) printPairing(pairingLink(config, host));
  emit({
    ev: "ready",
    pairing: pairingLink(config, host),
    relay: relay ?? null,
    lan: lan ? `http://${lan}:${webPort}` : null,
    helper: helper.alive,
  });

  const shutdown = () => {
    log.info("Shutting down…");
    // Closing the helper's stdin makes it release every held button/modifier and exit.
    helper.stop();
    rtc?.stop();
    void server.close().then(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  // Under the menu bar app, stdin is a pipe from the app: when the app quits, it closes, and the
  // agent follows, so it never outlives the app.
  if (flag("--events")) {
    process.stdin.on("end", shutdown);
    process.stdin.on("close", shutdown);
    process.stdin.resume();
  }
}

async function main() {
  const cmd = process.argv[2] && !process.argv[2].startsWith("-") ? process.argv[2] : "start";
  switch (cmd) {
    case "start": return start();
    case "pair": {
      const config = applyFlags();
      printPairing(pairingLink(config, await publicHost(config.port, false)));
      return;
    }
    case "doctor": process.exitCode = await doctor(); return;
    case "install-service":
    case "uninstall-service":
      if (process.platform !== "darwin") { log.error("The background service is macOS only. On Windows, the Desk Remote tray app starts the agent."); process.exitCode = 1; return; }
      return cmd === "install-service" ? installService() : uninstallService();
    case "config": console.log(CONFIG_PATH); return;
    default:
      console.log("Usage: mac-remote-agent [start|pair|doctor|install-service|uninstall-service|config] [--mock] [--web-url URL] [--allow-origin ORIGIN] [--port N] [--host NAME] [--relay URL|off] [--no-lan] [--lan-host NAME] [--rotate-token]");
      process.exitCode = 1;
  }
}

main().catch((e) => {
  log.error((e as Error).message);
  process.exit(1);
});
