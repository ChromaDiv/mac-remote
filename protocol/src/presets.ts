// Smart media presets: map the frontmost app (and browser tab title) to the right controls.
import type { DesktopOs, MediaKey, Mod, NamedKey, NowPlaying, ScriptApp, ScriptOp } from "./messages";

export type Action =
  | { type: "key"; k?: NamedKey; ch?: string; mods?: Mod[] }
  | { type: "media"; k: MediaKey }
  | { type: "script"; app: ScriptApp; op: ScriptOp; arg?: number };

export interface MediaPreset {
  id: string;
  label: string;
  /** what the target app is — the user sees this in the now-playing bar */
  target: string;
  /** For keyboard-driven presets the target app must be frontmost to receive keys. */
  needsFocus: boolean;
  playPause: Action;
  back: Action;
  forward: Action;
  next: Action;
  prev: Action;
  fullscreen: Action | null;
  seekSeconds: number;
}

export const BROWSER_BUNDLES = new Set([
  "com.apple.Safari", "com.apple.SafariTechnologyPreview", "com.google.Chrome", "com.google.Chrome.canary",
  "company.thebrowser.Browser", "org.mozilla.firefox", "com.microsoft.edgemac", "com.brave.Browser",
  "com.vivaldi.Vivaldi", "com.operasoftware.Opera", "app.zen-browser.zen", "com.kagi.kagimacOS",
  // Windows: the agent identifies apps by their executable name.
  "chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "opera.exe", "vivaldi.exe", "arc.exe", "zen.exe",
]);

const k = (key: NamedKey, mods?: Mod[]): Action => ({ type: "key", k: key, ...(mods ? { mods } : {}) });
const ch = (c: string, mods?: Mod[]): Action => ({ type: "key", ch: c, ...(mods ? { mods } : {}) });
const media = (key: MediaKey): Action => ({ type: "media", k: key });
const script = (app: ScriptApp, op: ScriptOp, arg?: number): Action => ({ type: "script", app, op, ...(arg !== undefined ? { arg } : {}) });

export const GENERIC_PRESET: MediaPreset = {
  id: "generic", label: "System", target: "System media keys", needsFocus: false,
  playPause: media("play"), back: k("left"), forward: k("right"),
  next: media("next"), prev: media("prev"), fullscreen: ch("f", ["cmd", "ctrl"]), seekSeconds: 5,
};

/** Windows: the same system media keys; full screen is F11 there. */
export const GENERIC_PRESET_WIN: MediaPreset = { ...GENERIC_PRESET, fullscreen: k("f11") };

const PRESETS: Record<string, MediaPreset> = {
  youtube: {
    id: "youtube", label: "YouTube", target: "YouTube", needsFocus: true,
    playPause: ch("k"), back: ch("j"), forward: ch("l"),
    next: ch("n", ["shift"]), prev: ch("p", ["shift"]), fullscreen: ch("f"), seekSeconds: 10,
  },
  netflix: {
    id: "netflix", label: "Netflix", target: "Netflix", needsFocus: true,
    playPause: k("space"), back: k("left"), forward: k("right"),
    next: media("next"), prev: media("prev"), fullscreen: ch("f"), seekSeconds: 10,
  },
  disney: {
    id: "disney", label: "Disney+", target: "Disney+", needsFocus: true,
    playPause: k("space"), back: k("left"), forward: k("right"),
    next: media("next"), prev: media("prev"), fullscreen: ch("f"), seekSeconds: 10,
  },
  prime: {
    id: "prime", label: "Prime Video", target: "Prime Video", needsFocus: true,
    playPause: k("space"), back: k("left"), forward: k("right"),
    next: media("next"), prev: media("prev"), fullscreen: ch("f"), seekSeconds: 10,
  },
  browser: {
    id: "browser", label: "Browser video", target: "Browser", needsFocus: true,
    playPause: k("space"), back: k("left"), forward: k("right"),
    next: media("next"), prev: media("prev"), fullscreen: ch("f"), seekSeconds: 5,
  },
  iina: {
    id: "iina", label: "IINA", target: "IINA", needsFocus: true,
    playPause: k("space"), back: k("left"), forward: k("right"),
    next: ch("n", ["cmd"]), prev: ch("p", ["cmd"]), fullscreen: ch("f", ["cmd", "ctrl"]), seekSeconds: 5,
  },
  vlc: {
    id: "vlc", label: "VLC", target: "VLC", needsFocus: true,
    playPause: k("space"), back: k("left", ["cmd", "opt"]), forward: k("right", ["cmd", "opt"]),
    next: k("right", ["cmd"]), prev: k("left", ["cmd"]), fullscreen: ch("f", ["cmd"]), seekSeconds: 10,
  },
  vlcwin: {
    id: "vlcwin", label: "VLC", target: "VLC", needsFocus: true,
    playPause: k("space"), back: k("left", ["opt"]), forward: k("right", ["opt"]),
    next: ch("n"), prev: ch("p"), fullscreen: ch("f"), seekSeconds: 10,
  },
  quicktime: {
    id: "quicktime", label: "QuickTime", target: "QuickTime Player", needsFocus: false,
    playPause: script("quicktime", "playpause"), back: script("quicktime", "seek", -10), forward: script("quicktime", "seek", 10),
    next: script("quicktime", "seek", 60), prev: script("quicktime", "seek", -60), fullscreen: ch("f", ["cmd", "ctrl"]), seekSeconds: 10,
  },
  tv: {
    id: "tv", label: "Apple TV", target: "TV", needsFocus: false,
    playPause: script("tv", "playpause"), back: script("tv", "seek", -10), forward: script("tv", "seek", 10),
    next: script("tv", "next"), prev: script("tv", "prev"), fullscreen: ch("f", ["cmd", "ctrl"]), seekSeconds: 10,
  },
  music: {
    id: "music", label: "Music", target: "Music", needsFocus: false,
    playPause: script("music", "playpause"), back: script("music", "seek", -10), forward: script("music", "seek", 10),
    next: script("music", "next"), prev: script("music", "prev"), fullscreen: null, seekSeconds: 10,
  },
  spotify: {
    id: "spotify", label: "Spotify", target: "Spotify", needsFocus: false,
    playPause: script("spotify", "playpause"), back: script("spotify", "seek", -10), forward: script("spotify", "seek", 10),
    next: script("spotify", "next"), prev: script("spotify", "prev"), fullscreen: null, seekSeconds: 10,
  },
};

export const PRESET_IDS = Object.keys(PRESETS);
const MAC_ONLY = new Set(["iina", "vlc", "quicktime", "tv", "music", "spotify"]);
/** The presets that make sense for this computer. */
export function presetIdsFor(os: DesktopOs): string[] {
  return PRESET_IDS.filter((id) => (os === "windows" ? !MAC_ONLY.has(id) : id !== "vlcwin"));
}
export function getPreset(id: string, os: DesktopOs = "mac"): MediaPreset {
  return PRESETS[id] ?? (os === "windows" ? GENERIC_PRESET_WIN : GENERIC_PRESET);
}

const APP_PRESETS: Record<string, string> = {
  "com.colliderli.iina": "iina",
  "org.videolan.vlc": "vlc",
  "com.apple.QuickTimePlayerX": "quicktime",
  "com.apple.TV": "tv",
  "com.apple.Music": "music",
  "com.spotify.client": "spotify",
  "vlc.exe": "vlcwin",
};

export function siteFromTitle(title: string): string | null {
  const t = title.toLowerCase();
  if (t.includes("youtube")) return "youtube";
  if (t.includes("netflix")) return "netflix";
  if (t.includes("disney+") || t.includes("disney plus")) return "disney";
  if (t.includes("prime video") || t.includes("amazon.com: watch") || t.includes("primevideo")) return "prime";
  return null;
}

/**
 * Pick the preset for the current state.
 * Priority: frontmost known player > frontmost browser (by tab title) > a background
 * Music/Spotify that is playing > generic system media keys.
 */
export function resolvePreset(np: Pick<NowPlaying, "app" | "windowTitle" | "track"> | null, os: DesktopOs = "mac"): MediaPreset {
  const generic = os === "windows" ? GENERIC_PRESET_WIN : GENERIC_PRESET;
  if (!np) return generic;
  const bundle = np.app?.bundleId ?? "";
  const appPreset = APP_PRESETS[bundle];
  if (appPreset) return PRESETS[appPreset];
  if (BROWSER_BUNDLES.has(bundle)) {
    const site = siteFromTitle(np.windowTitle);
    return PRESETS[site ?? "browser"];
  }
  // Music/Spotify are driven by AppleScript on a Mac; on Windows the media keys reach the player.
  if (os === "mac" && np.track && np.track.state === "playing") return PRESETS[np.track.source === "Spotify" ? "spotify" : "music"];
  return generic;
}

// ---------------------------------------------------------------- routing when the player isn't frontmost

/** The app last seen playing with a keyboard-driven preset (a browser on YouTube, VLC…). */
export interface MediaTarget {
  pid: number;
  bundleId: string;
  name: string;
  presetId: string;
}

export type MediaActionKind = "playPause" | "next" | "prev" | "back" | "forward" | "fullscreen";

export interface RoutedAction {
  action: Action;
  /** Bring this app to the front first (keys only reach the frontmost app). */
  activate?: { pid: number; bundleId: string };
}

/**
 * Keyboard shortcuts only reach the frontmost app, so when the player isn't in front:
 * play/pause, next and previous use the system media keys instead (macOS routes those to whatever
 * is playing, including a browser tab, without changing focus), and seeking or fullscreen bring the
 * player to the front first.
 */
export function routeMediaAction(
  preset: MediaPreset, kind: MediaActionKind, action: Action, frontmostPid: number | null, target: MediaTarget | null,
): RoutedAction {
  if (action.type !== "key" || !preset.needsFocus) return { action };
  if (target && frontmostPid === target.pid) return { action };
  if (!target && frontmostPid != null) return { action }; // nothing better known: the frontmost app
  if (kind === "playPause") return { action: media("play") };
  if (kind === "next") return { action: media("next") };
  if (kind === "prev") return { action: media("prev") };
  return target ? { action, activate: { pid: target.pid, bundleId: target.bundleId } } : { action };
}
