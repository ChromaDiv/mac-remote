"use client";
import type { Mod, NamedKey } from "@macremote/protocol";
import { createStore } from "./store";

export type PanelId =
  | "trackpad" | "keyboard" | "media" | "browser" | "apps"
  | "power" | "clipboard" | "peek" | "presenter" | "snippets" | "settings";

export const ALL_PANELS: PanelId[] = [
  "trackpad", "keyboard", "media", "browser", "apps", "presenter", "peek", "clipboard", "snippets", "power", "settings",
];

export interface CustomShortcut {
  id: string;
  label: string;
  k?: NamedKey;
  ch?: string;
  mods: Mod[];
}

export interface Snippet {
  id: string;
  name: string;
  text: string;
  pressReturn: boolean;
}

export type Theme = "auto" | "light" | "dark";
export type Accent = "blue" | "indigo" | "purple" | "pink" | "orange" | "green" | "teal";
export type PadRotation = 0 | 90 | 180 | 270;
export type Wallpaper = "graphite" | "dune" | "ember" | "forest" | "lagoon" | "glacier" | "silk" | "sunrise" | "mocha" | "olive" | "horizon" | "custom";

/** Background themes, made to sit behind the glass. Each has a dark and a light version. */
export const WALLPAPERS: { id: Wallpaper; label: string }[] = [
  { id: "graphite", label: "Graphite" },
  { id: "dune", label: "Dune" },
  { id: "ember", label: "Ember" },
  { id: "forest", label: "Forest" },
  { id: "lagoon", label: "Lagoon" },
  { id: "glacier", label: "Glacier" },
  { id: "silk", label: "Silk" },
  { id: "sunrise", label: "Sunrise" },
  { id: "mocha", label: "Mocha" },
  { id: "olive", label: "Olive" },
  { id: "horizon", label: "Horizon" },
];

/** The saved wallpaper, or the default for values from older versions (none, aurora…). */
export function wallpaperOf(s: Pick<Settings, "wallpaper">, hasCustomImage = false): Wallpaper {
  if (s.wallpaper === "custom") return hasCustomImage ? "custom" : "graphite";
  return WALLPAPERS.some((w) => w.id === s.wallpaper) ? s.wallpaper : "graphite";
}

export interface Settings {
  sensitivity: number;
  acceleration: boolean;
  scrollSpeed: number;
  naturalScroll: boolean;
  leftHanded: boolean;
  airSensitivity: number;
  sound: boolean;
  /** Vibrate on clicks (Android only; iOS web apps can't vibrate). */
  haptics: boolean;
  keepAwake: boolean;
  theme: Theme;
  accent: Accent;
  wallpaper: Wallpaper;
  /** How much the custom photo is darkened (dark theme) or lightened (light theme), 0–0.7. */
  wallpaperDim: number;
  /** Three fingers: MacBook swipes (Spaces, Mission Control) or drag. */
  threeFinger: "swipe" | "drag";
  /** Full-screen trackpad rotation, in degrees clockwise (for holding the phone sideways). */
  padRotation: PadRotation;
  panelOrder: PanelId[];
  hiddenPanels: PanelId[];
  showMouseButtons: boolean;
  showScrollStrip: boolean;
  peekQuality: "low" | "medium" | "high";
  peekClick: boolean;
  shortcuts: CustomShortcut[];
  snippets: Snippet[];
  favoriteApps: string[];
  presetOverride: string | null;
}

export const DEFAULT_SETTINGS: Settings = {
  sensitivity: 1.4,
  acceleration: true,
  scrollSpeed: 1,
  naturalScroll: true,
  leftHanded: false,
  airSensitivity: 1,
  sound: false,
  haptics: true,
  keepAwake: true,
  theme: "auto",
  accent: "blue",
  wallpaper: "graphite",
  wallpaperDim: 0.25,
  threeFinger: "swipe",
  padRotation: 0,
  panelOrder: ALL_PANELS,
  hiddenPanels: [],
  showMouseButtons: true,
  showScrollStrip: true,
  peekQuality: "medium",
  peekClick: false,
  shortcuts: [],
  snippets: [
    { id: "s1", name: "Email", text: "me@example.com", pressReturn: false },
    { id: "s2", name: "Greeting", text: "Hi! Thanks for reaching out.", pressReturn: false },
  ],
  favoriteApps: ["com.apple.Safari", "com.apple.finder", "com.spotify.client", "com.apple.Music"],
  presetOverride: null,
};

export const settingsStore = createStore<Settings>(DEFAULT_SETTINGS, "macremote.settings.v1");

/** Panel order with any panels added in newer versions appended. */
export function orderedPanels(s: Settings): PanelId[] {
  const known = s.panelOrder.filter((p) => ALL_PANELS.includes(p));
  return [...known, ...ALL_PANELS.filter((p) => !known.includes(p))];
}

export const ACCENTS: Record<Accent, string> = {
  blue: "#0a84ff", indigo: "#5e5ce6", purple: "#bf5af2", pink: "#ff375f", orange: "#ff9f0a", green: "#30d158", teal: "#40c8e0",
};

export const uid = () => Math.random().toString(36).slice(2, 10);
