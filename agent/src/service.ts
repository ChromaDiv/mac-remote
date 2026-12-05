import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { helperPath } from "./helper";
import { loadConfig } from "./config";
import { serveCommand } from "./tailscale";
import { color, log } from "./log";

export const LABEL = "dev.macremote.agent";
export const PLIST_PATH = join(homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);
export const LOG_PATH = join(homedir(), "Library", "Logs", "mac-remote.log");

const packageRoot = () => resolve(dirname(fileURLToPath(import.meta.url)), "..");

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function renderPlist(nodePath: string, scriptPath: string, workDir: string): string {
  const template = readFileSync(join(packageRoot(), "launchd", "dev.macremote.agent.plist.template"), "utf8");
  return template
    .replaceAll("{{LABEL}}", LABEL)
    .replaceAll("{{NODE}}", xml(nodePath))
    .replaceAll("{{SCRIPT}}", xml(scriptPath))
    .replaceAll("{{WORKDIR}}", xml(workDir))
    .replaceAll("{{LOG}}", xml(LOG_PATH))
    .replaceAll("{{PATH}}", xml(`${dirname(nodePath)}:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin`));
}

const uid = () => process.getuid?.() ?? 501;

export function serviceLoaded(): boolean {
  try {
    execFileSync("/bin/launchctl", ["print", `gui/${uid()}/${LABEL}`], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

export function installService(): void {
  const script = join(packageRoot(), "dist", "agent.js");
  if (!existsSync(script)) throw new Error(`Build output missing (${script}). Run: npm run build -w agent`);
  if (!existsSync(helperPath())) throw new Error("Helper not built. Run: npm run build:helper -w agent");
  loadConfig(); // make sure a token exists before the service starts
  mkdirSync(dirname(PLIST_PATH), { recursive: true });
  mkdirSync(dirname(LOG_PATH), { recursive: true });
  writeFileSync(PLIST_PATH, renderPlist(process.execPath, script, packageRoot()));
  if (serviceLoaded()) {
    try { execFileSync("/bin/launchctl", ["bootout", `gui/${uid()}/${LABEL}`], { stdio: "ignore" }); } catch { /* not loaded */ }
  }
  // bootout returns before the old job is fully gone; bootstrapping too early fails with "5: Input/output error".
  for (let attempt = 1; ; attempt++) {
    const deadline = Date.now() + 5000;
    while (serviceLoaded() && Date.now() < deadline) execFileSync("/bin/sleep", ["0.2"]);
    try {
      execFileSync("/bin/launchctl", ["bootstrap", `gui/${uid()}`, PLIST_PATH], { stdio: "pipe" });
      break;
    } catch (e) {
      if (attempt >= 5) throw new Error(`launchctl bootstrap failed: ${String((e as { stderr?: Buffer }).stderr ?? e).trim()}`);
      execFileSync("/bin/sleep", ["1"]);
    }
  }
  log.ok(`Installed and started ${LABEL}`);
  console.log(`  plist: ${PLIST_PATH}`);
  console.log(`  logs:  ${LOG_PATH}`);
  console.log("");
  console.log(color.bold("Important: permissions for the background service"));
  console.log("macOS grants Accessibility and Screen Recording to the process launchd starts, which is Node:");
  console.log(`  ${color.yellow(process.execPath)}`);
  console.log("Add it in System Settings → Privacy & Security → Accessibility (and Screen & System Audio Recording):");
  console.log("press +, then ⇧⌘G and paste the path above. Then run:");
  console.log(`  launchctl kickstart -k gui/${uid()}/${LABEL}`);
  console.log("");
  console.log(`If you haven't yet, expose it to your tailnet: ${serveCommand(loadConfig().config.port)}`);
  console.log("Check everything with: npm run doctor");
}

export function uninstallService(): void {
  if (serviceLoaded()) {
    try { execFileSync("/bin/launchctl", ["bootout", `gui/${uid()}/${LABEL}`], { stdio: "inherit" }); } catch { /* ignore */ }
  }
  if (existsSync(PLIST_PATH)) unlinkSync(PLIST_PATH);
  log.ok("Service removed");
}
