// Fixed, whitelisted AppleScript templates run through osascript with a hard timeout.
// They run out-of-process so a hung app (AppleEvents default to a 2-minute timeout) can never
// stall input injection. Arguments are validated numbers; no client text is ever interpolated.
import { execFile } from "node:child_process";
import type { ScriptApp, ScriptOp, TrackInfo } from "@macremote/protocol";

export function osascript(script: string, timeoutMs = 2500): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile("/usr/bin/osascript", ["-e", script], { timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) reject(new Error((stderr || err.message).trim()));
      else resolve(stdout.trim());
    });
  });
}

const BUNDLES: Record<ScriptApp, string> = {
  music: "com.apple.Music",
  spotify: "com.spotify.client",
  quicktime: "com.apple.QuickTimePlayerX",
  tv: "com.apple.TV",
};

export function scriptBundle(app: ScriptApp): string {
  return BUNDLES[app];
}

/** AppleScript for one whitelisted operation. `arg` (seconds) is already validated as a finite number. */
export function buildAppScript(app: ScriptApp, op: ScriptOp, arg = 0): string {
  const secs = Math.round(Math.max(-3600, Math.min(3600, arg)));
  const id = BUNDLES[app];
  const wrap = (body: string) => `with timeout of 2 seconds\ntell application id "${id}"\n${body}\nend tell\nend timeout`;
  if (app === "quicktime") {
    switch (op) {
      case "playpause":
        return wrap(`if (count of documents) > 0 then\nif playing of front document then\npause front document\nelse\nplay front document\nend if\nend if`);
      case "seek":
        return wrap(`if (count of documents) > 0 then\nset d to front document\nset t to (current time of d) + (${secs})\nif t < 0 then set t to 0\nif t > (duration of d) then set t to duration of d\nset current time of d to t\nend if`);
      case "next":
      case "prev":
        return wrap(`if (count of documents) > 0 then\nset current time of front document to (current time of front document) + (${op === "next" ? 60 : -60})\nend if`);
    }
  }
  switch (op) {
    case "playpause": return wrap("playpause");
    case "next": return wrap("next track");
    case "prev": return wrap("previous track");
    case "seek": return wrap(`set p to (player position) + (${secs})\nif p < 0 then set p to 0\nset player position to p`);
  }
}

const SEP = "\u001f";

/** Track info. Positions are returned as integer milliseconds to avoid locale decimal commas. */
export function buildTrackScript(app: "music" | "spotify"): string {
  const id = BUNDLES[app];
  const durMs = app === "spotify" ? "(duration of t)" : "((duration of t) * 1000)";
  return `with timeout of 2 seconds
tell application id "${id}"
if player state is stopped then return "stopped"
set t to current track
set s to (player state as text)
return s & "${SEP}" & (name of t) & "${SEP}" & (artist of t) & "${SEP}" & (album of t) & "${SEP}" & (((player position) * 1000) as integer) & "${SEP}" & (${durMs} as integer)
end tell
end timeout`;
}

export function parseTrack(app: "music" | "spotify", out: string): TrackInfo | null {
  const source = app === "spotify" ? "Spotify" : "Music";
  if (!out || out === "stopped") return null;
  const [state, name = "", artist = "", album = "", pos, dur] = out.split(SEP);
  const st = state === "playing" || state === "paused" ? state : "stopped";
  const position = Number(pos);
  const duration = Number(dur);
  return {
    source, name, artist, album, state: st,
    ...(Number.isFinite(position) ? { position: position / 1000 } : {}),
    ...(Number.isFinite(duration) ? { duration: duration / 1000 } : {}),
  };
}
