import { execFile } from "node:child_process";
import type { PowerAction } from "@macremote/protocol";
import type { Helper } from "./helper";
import { osascript } from "./scripts";

const run = (cmd: string, args: string[]) =>
  new Promise<void>((resolve, reject) =>
    execFile(cmd, args, { timeout: 5000 }, (err, _o, stderr) => (err ? reject(new Error(stderr.trim() || err.message)) : resolve())),
  );

export async function power(action: PowerAction, helper: Helper): Promise<void> {
  switch (action) {
    case "lock":
      // Ctrl-Cmd-Q is the system "Lock Screen" shortcut; there is no public lock API.
      await helper.request("key", { ch: "q", mods: ["ctrl", "cmd"] });
      return;
    case "displaysleep":
      return run("/usr/bin/pmset", ["displaysleepnow"]);
    case "sleep":
      // Let the reply reach the phone before the network goes down.
      setTimeout(() => run("/usr/bin/pmset", ["sleepnow"]).catch(() => {}), 400);
      return;
    case "restart":
      setTimeout(() => osascript('tell application "System Events" to restart').catch(() => {}), 400);
      return;
    case "shutdown":
      setTimeout(() => osascript('tell application "System Events" to shut down').catch(() => {}), 400);
      return;
  }
}
