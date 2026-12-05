// Shared message definitions for the PWA <-> agent WebSocket protocol.
//
// Hot-path pointer data (move/scroll) travels as 7-byte binary frames (see binary.ts).
// Everything else is small JSON objects with a `t` discriminator.

export const PROTOCOL_VERSION = 1;

/**
 * Modifiers. On a Mac: Command, Option, Control, Shift. On Windows the agent maps `cmd` to Ctrl
 * (the primary shortcut key there), `opt` to Alt, `ctrl` to Ctrl, and `win` to the Windows key.
 */
export type Mod = "cmd" | "opt" | "ctrl" | "shift" | "win";
/** The modifier keys shown on a Mac. */
export const MODS: readonly Mod[] = ["cmd", "opt", "ctrl", "shift"] as const;
/** The modifier keys shown for a Windows PC. */
export const WIN_MODS: readonly Mod[] = ["ctrl", "opt", "win", "shift"] as const;
/** Every modifier the protocol accepts. */
export const ALL_MODS: readonly Mod[] = ["cmd", "opt", "ctrl", "shift", "win"] as const;

/** The computer's operating system, sent in the welcome message. */
export type DesktopOs = "mac" | "windows";

export type MouseButton = "left" | "right" | "middle";
/** `drag` = press without counting toward a double-click (double-tap-and-hold, three-finger drag). */
export type ButtonAction = "down" | "up" | "click" | "dbl" | "drag";

export const NAMED_KEYS = [
  "esc", "tab", "return", "enter", "delete", "fdelete", "space",
  "up", "down", "left", "right",
  "home", "end", "pgup", "pgdn",
  "f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10", "f11", "f12",
] as const;
export type NamedKey = (typeof NAMED_KEYS)[number];

export const MEDIA_KEYS = [
  "play", "next", "prev", "volup", "voldown", "mute", "brightup", "brightdown",
] as const;
export type MediaKey = (typeof MEDIA_KEYS)[number];

export type PowerAction = "lock" | "displaysleep" | "sleep" | "restart" | "shutdown";
export const POWER_ACTIONS: readonly PowerAction[] = ["lock", "displaysleep", "sleep", "restart", "shutdown"];

/** Apps the agent can drive with fixed, whitelisted AppleScript templates. */
export type ScriptApp = "music" | "spotify" | "quicktime" | "tv";
export type ScriptOp = "seek" | "playpause" | "next" | "prev";

// ---------------------------------------------------------------- client -> agent

export interface HelloMsg { t: "hello"; token: string; v: number; client?: string }
export interface PingMsg { t: "ping"; id: number; ts: number }
export interface ButtonMsg { t: "btn"; b: MouseButton; a: ButtonAction }
/** Either a named key (`k`) or a character (`ch`) typed through the current Mac layout, with modifiers. */
export interface KeyMsg { t: "key"; k?: NamedKey; ch?: string; mods?: Mod[] }
/** Press/release a modifier on its own (sticky modifiers held on the Mac side). */
export interface ModMsg { t: "mod"; m: Mod; down: boolean }
export interface TextMsg { t: "text"; s: string }
export interface MediaMsg { t: "media"; k: MediaKey }
export interface VolumeMsg { t: "volume"; v: number }
/** Absolute cursor position, normalised 0..1 across the main display. */
export interface MoveToMsg { t: "moveTo"; x: number; y: number }
/** Release every held button and modifier (page hidden, gesture cancelled…). */
export interface ReleaseMsg { t: "release" }
export interface RequestMsg<M extends RequestMethod = RequestMethod> {
  t: "req"; id: number; m: M; p?: RequestParams[M];
}

export type ClientMsg =
  | HelloMsg | PingMsg | ButtonMsg | KeyMsg | ModMsg | TextMsg | MediaMsg
  | VolumeMsg | MoveToMsg | ReleaseMsg | RequestMsg;

// ---------------------------------------------------------------- requests

export interface AppInfo {
  pid: number;
  name: string;
  bundleId: string;
  active: boolean;
  hidden: boolean;
  /** data:image/png;base64,… — only sent when `icons` was requested */
  icon?: string;
}
export interface InstalledApp { name: string; bundleId: string; path: string; icon?: string }

export interface TrackInfo {
  /** The player: "Music", "Spotify", or on Windows the app that owns the media session. */
  source: string;
  name: string;
  artist: string;
  album: string;
  state: "playing" | "paused" | "stopped";
  position?: number;
  duration?: number;
}
export interface NowPlaying {
  app: { name: string; bundleId: string; pid: number } | null;
  windowTitle: string;
  track: TrackInfo | null;
  volume: number | null;
  muted: boolean | null;
}

export interface ClipboardData { text?: string; imagePng?: string /* base64 */ }

export interface Screenshot { jpeg: string /* base64 */; width: number; height: number }

export interface AgentStatus {
  version: string;
  os?: DesktopOs;
  host: string;
  accessibility: boolean;
  screenRecording: boolean;
  helper: boolean;
}

export interface RequestParams {
  status: undefined;
  apps: { icons?: boolean };
  installedApps: { icons?: boolean };
  activate: { pid?: number; bundleId?: string };
  hide: { pid: number };
  quit: { pid: number };
  launch: { bundleId: string };
  nowPlaying: undefined;
  clipboardGet: undefined;
  clipboardSet: ClipboardData;
  screenshot: { maxWidth?: number; quality?: number };
  power: { action: PowerAction };
  appScript: { app: ScriptApp; op: ScriptOp; arg?: number };
  volumeGet: undefined;
}
export type RequestMethod = keyof RequestParams;

export interface RequestResults {
  status: AgentStatus;
  apps: AppInfo[];
  installedApps: InstalledApp[];
  activate: null;
  hide: null;
  quit: null;
  launch: null;
  nowPlaying: NowPlaying;
  clipboardGet: ClipboardData;
  clipboardSet: null;
  screenshot: Screenshot;
  power: null;
  appScript: null;
  volumeGet: { volume: number | null; muted: boolean | null };
}

export const REQUEST_METHODS: readonly RequestMethod[] = [
  "status", "apps", "installedApps", "activate", "hide", "quit", "launch", "nowPlaying",
  "clipboardGet", "clipboardSet", "screenshot", "power", "appScript", "volumeGet",
];

// ---------------------------------------------------------------- agent -> client

export interface WelcomeMsg { t: "welcome"; v: number; host: string; version: string; os?: DesktopOs }
export interface PongMsg { t: "pong"; id: number; ts: number }
export interface ResponseMsg { t: "res"; id: number; ok: boolean; data?: unknown; err?: string }
export interface ErrorMsg { t: "error"; code: "auth" | "rate" | "proto" | "helper"; msg: string }

/**
 * Sent just before the agent closes a WebRTC connection. Data channels have no close codes, so
 * the code travels in-band; the client treats it like a WebSocket close with that code.
 */
export interface CloseMsg { t: "close"; code: number; reason?: string }

export type AgentMsg = WelcomeMsg | PongMsg | ResponseMsg | ErrorMsg | CloseMsg;

/** WebSocket close codes used by the agent (4000-4999 are application-defined). */
export const CLOSE = {
  AUTH_FAILED: 4001,
  AUTH_TIMEOUT: 4002,
  RATE_LIMITED: 4003,
  HEARTBEAT_TIMEOUT: 4004,
  REPLACED: 4005,
  /** Client side only: the relay reports the Mac is not connected to it. */
  MAC_OFFLINE: 4100,
  /** Client side only: a WebRTC connection could not be established in time. */
  RTC_FAILED: 4101,
} as const;
