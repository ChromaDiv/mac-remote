import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { CONFIG_PATH, allowedOrigins, loadConfig, relayOrigin } from "./config";
import { helperPath } from "./helper";
import { serveCommand, serveProxiesPort, serveStatus, tailscaleBin, tailscaleInfo } from "./tailscale";
import { LABEL, LOG_PATH, PLIST_PATH, serviceLoaded } from "./service";
import { color } from "./log";

type Result = "ok" | "warn" | "fail";
let failures = 0;

function report(result: Result, title: string, fix?: string | string[]) {
  const icon = result === "ok" ? color.green("✔") : result === "warn" ? color.yellow("!") : color.red("✖");
  console.log(`${icon} ${title}`);
  if (result !== "ok" && fix) for (const line of Array.isArray(fix) ? fix : [fix]) console.log(`    ${color.dim("→")} ${line}`);
  if (result === "fail") failures++;
}

async function fetchJson(url: string, token?: string): Promise<{ status: number; body: unknown } | null> {
  try {
    const res = await fetch(url, { headers: token ? { authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(2000) });
    return { status: res.status, body: res.status === 200 ? await res.json() : null };
  } catch {
    return null;
  }
}

export async function doctor(): Promise<number> {
  failures = 0;
  console.log(color.bold("\nDesk Remote doctor\n"));

  // Node
  const major = Number(process.versions.node.split(".")[0]);
  report(major >= 20 ? "ok" : "fail", `Node ${process.versions.node}`, "Install Node 20 or newer (e.g. `brew install node`).");

  // macOS
  if (process.platform !== "darwin") report("fail", "Not running on macOS", "The agent only runs on macOS.");

  // Config + token
  const { config } = loadConfig();
  const mode = statSync(CONFIG_PATH).mode & 0o777;
  report(mode === 0o600 ? "ok" : "warn", `Config ${CONFIG_PATH} (token ${config.token.slice(0, 4)}…, mode ${mode.toString(8)})`, `chmod 600 ${CONFIG_PATH}`);
  report(config.webUrl ? "ok" : "warn", config.webUrl ? `Web app URL: ${config.webUrl}` : "Web app URL not set (pairing QR will point at localhost)",
    "npm run agent -- --web-url https://<your-app>.vercel.app");
  console.log(color.dim(`    allowed origins: ${allowedOrigins(config).join(", ")}`));

  // Helper binary + permissions (as seen from this terminal)
  const hp = helperPath();
  if (!existsSync(hp)) {
    report("fail", `Helper binary missing at ${hp}`, "npm run build:helper -w agent   (needs Xcode CLT: xcode-select --install)");
  } else {
    report("ok", `Helper binary ${hp}`);
    try {
      const perms = JSON.parse(execFileSync(hp, ["--check"], { encoding: "utf8", timeout: 5000 }));
      const tp = process.env.TERM_PROGRAM ?? "";
      const term = ({ Apple_Terminal: "Terminal", "iTerm.app": "iTerm", vscode: "Visual Studio Code", WarpTerminal: "Warp", ghostty: "Ghostty" } as Record<string, string>)[tp] ?? (tp || "your terminal app");
      report(perms.accessibility ? "ok" : "warn", `Accessibility (when run from ${term}): ${perms.accessibility ? "granted" : "not granted"}`, [
        `System Settings → Privacy & Security → Accessibility → enable ${term}`,
        `Or trigger the prompt: ${hp} --request-permissions`,
      ]);
      report(perms.screenRecording ? "ok" : "warn", `Screen Recording (for Screen Peek, from ${term}): ${perms.screenRecording ? "granted" : "not granted"}`,
        `System Settings → Privacy & Security → Screen & System Audio Recording → enable ${term}`);
    } catch (e) {
      report("fail", `Helper failed to run: ${(e as Error).message}`, "Rebuild it: npm run build:helper -w agent");
    }
  }

  // Running agent
  const health = await fetchJson(`http://127.0.0.1:${config.port}/health`);
  if (!health) {
    report("warn", `No agent responding on 127.0.0.1:${config.port}`, ["Start it: npm run agent", "Or install the background service: npm run install-service"]);
  } else {
    const st = await fetchJson(`http://127.0.0.1:${config.port}/status`, config.token);
    const s = st?.body as { helper: boolean; accessibility: boolean; screenRecording: boolean; host: string } | null;
    if (!s) {
      report("fail", `Something on port ${config.port} answered, but not with this config's token`,
        [`Another agent instance with a different config may be running. Check: lsof -nP -iTCP:${config.port} -sTCP:LISTEN`]);
    } else {
      report(s.helper ? "ok" : "fail", `Agent running (public host ${s.host}); helper ${s.helper ? "alive" : "NOT running"}`, `Check logs: ${LOG_PATH}`);
      const who = serviceLoaded() ? `node (${process.execPath}) — the launchd service` : "the terminal running the agent";
      report(s.accessibility ? "ok" : "fail", `Running agent has Accessibility: ${s.accessibility}`, [
        `Grant Accessibility to ${who}`,
        "System Settings → Privacy & Security → Accessibility → + → ⇧⌘G → paste the path",
        serviceLoaded() ? `Then: launchctl kickstart -k gui/${process.getuid?.()}/${LABEL}` : "Then restart the agent.",
      ]);
      report(s.screenRecording ? "ok" : "warn", `Running agent has Screen Recording: ${s.screenRecording} (only needed for Screen Peek)`,
        `Grant Screen & System Audio Recording to ${who}, then restart the agent.`);
    }
  }

  // launchd
  if (existsSync(PLIST_PATH)) {
    report(serviceLoaded() ? "ok" : "warn", `launchd service ${LABEL} ${serviceLoaded() ? "loaded" : "installed but not loaded"}`,
      `launchctl bootstrap gui/${process.getuid?.()} ${PLIST_PATH}`);
  } else {
    report("warn", "Autostart service not installed", "npm run install-service");
  }

  // Direct connections (WebRTC through the relay)
  const relay = relayOrigin(config);
  if (!relay) {
    report("warn", "Direct connections (WebRTC) are off",
      ["Set the app URL once: npm run agent -- --web-url https://<your-app>.workers.dev", "Without it, the phone needs Tailscale or local mode."]);
  } else {
    const health = await fetchJson(`${relay}/signal/health`);
    report(health?.status === 200 ? "ok" : "fail",
      health?.status === 200 ? `Relay reachable at ${relay}` : `Relay ${relay} did not answer`,
      ["Check this Mac's internet connection.", "Check the web URL: npm run agent -- --web-url https://<your-app>.workers.dev"]);
  }
  if (config.lan === false) report("ok", "Local mode is off (--no-lan)");
  else report("ok", `Local mode on port ${config.port + 1} (phones on the same Wi-Fi; turn off with --no-lan)`);

  // Tailscale: optional once direct connections work.
  const tsMissing: Result = relay ? "warn" : "fail";
  if (!tailscaleBin()) {
    report(tsMissing, relay ? "Tailscale not installed (optional)" : "Tailscale CLI not found",
      relay ? "Not needed: the phone connects directly over WebRTC." : ["Install Tailscale from https://tailscale.com/download/mac", "Then: Tailscale menu → Settings → Install CLI"]);
  } else {
    const ts = await tailscaleInfo();
    if (!ts.running && relay) {
      report("warn", "Tailscale not running (optional)", "Not needed: the phone connects directly over WebRTC.");
      console.log(failures ? color.red(`\n${failures} problem(s) found.\n`) : color.green("\nAll critical checks passed.\n"));
      return failures ? 1 : 0;
    }
    report(ts.running ? "ok" : "fail", `Tailscale ${ts.running ? "connected" : "not running"}${ts.dnsName ? ` as ${ts.dnsName}` : ""}`, "Open Tailscale and sign in (tailscale up)");
    if (ts.running) {
      report(ts.certDomains.length ? "ok" : "fail", ts.certDomains.length ? "HTTPS certificates enabled" : "HTTPS certificates are not enabled for your tailnet",
        ["Admin console → DNS → enable MagicDNS and HTTPS Certificates: https://login.tailscale.com/admin/dns"]);
      const serve = await serveStatus();
      report(serveProxiesPort(serve, config.port) ? "ok" : "fail",
        serveProxiesPort(serve, config.port) ? `tailscale serve → 127.0.0.1:${config.port}` : `tailscale serve is not proxying to 127.0.0.1:${config.port}`,
        serveCommand(config.port));
      if (ts.dnsName) {
        const remote = await fetchJson(`https://${ts.dnsName}/health`);
        report(remote?.status === 200 ? "ok" : "warn", remote?.status === 200 ? `Reachable at https://${ts.dnsName}` : `https://${ts.dnsName}/health did not answer from this Mac`,
          "First HTTPS request can take ~30s while the certificate is issued; retry. Otherwise re-run the serve command above.");
      }
    }
  }

  console.log(failures ? color.red(`\n${failures} problem(s) found.\n`) : color.green("\nAll critical checks passed.\n"));
  return failures ? 1 : 0;
}
