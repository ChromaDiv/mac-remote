import type { DesktopOs, Mod, NamedKey } from "@macremote/protocol";

export interface Shortcut { label: string; k?: NamedKey; ch?: string; mods: Mod[] }

export const MOD_SYMBOL: Record<Mod, string> = { cmd: "⌘", opt: "⌥", ctrl: "⌃", shift: "⇧", win: "⊞" };
const ORDER: Mod[] = ["ctrl", "opt", "shift", "cmd", "win"];

/** Windows key names: the agent maps cmd to Ctrl there. */
const WIN_MOD_NAME: Record<Mod, string> = { cmd: "Ctrl", ctrl: "Ctrl", opt: "Alt", shift: "Shift", win: "Win" };
const WIN_ORDER: Mod[] = ["win", "ctrl", "cmd", "opt", "shift"];

/** Short label for a modifier key on this computer: ⌘ on a Mac, "Ctrl" on Windows. */
export function modSymbol(m: Mod, os: DesktopOs = "mac"): string {
  return os === "windows" ? WIN_MOD_NAME[m] : MOD_SYMBOL[m];
}
export function modName(m: Mod, os: DesktopOs = "mac"): string {
  if (os === "windows") return WIN_MOD_NAME[m];
  return { cmd: "Cmd", opt: "Opt", ctrl: "Ctrl", shift: "Shift", win: "Win" }[m];
}

const KEY_SYMBOL: Partial<Record<NamedKey, string>> = {
  esc: "esc", tab: "⇥", return: "↩", enter: "⌤", delete: "⌫", fdelete: "⌦", space: "Space",
  up: "↑", down: "↓", left: "←", right: "→", home: "↖", end: "↘", pgup: "⇞", pgdn: "⇟",
};

const WIN_KEY_NAME: Partial<Record<NamedKey, string>> = {
  esc: "Esc", tab: "Tab", return: "Enter", enter: "Enter", delete: "Backspace", fdelete: "Del", space: "Space",
  up: "↑", down: "↓", left: "←", right: "→", home: "Home", end: "End", pgup: "PgUp", pgdn: "PgDn",
};

export function comboLabel(s: { k?: NamedKey; ch?: string; mods: Mod[] }, os: DesktopOs = "mac"): string {
  if (os === "windows") {
    // cmd and ctrl are both Ctrl there: name it once.
    const names = [...new Set(WIN_ORDER.filter((m) => s.mods.includes(m)).map((m) => WIN_MOD_NAME[m]))];
    const key = s.k ? WIN_KEY_NAME[s.k] ?? s.k.toUpperCase() : (s.ch ?? "").toUpperCase();
    return [...names, key].join("+");
  }
  const mods = ORDER.filter((m) => s.mods.includes(m)).map((m) => MOD_SYMBOL[m]).join("");
  const key = s.k ? KEY_SYMBOL[s.k] ?? s.k.toUpperCase() : (s.ch ?? "").toUpperCase();
  return mods + key;
}

export function systemShortcuts(os: DesktopOs): Shortcut[] {
  return os === "windows" ? WINDOWS_SHORTCUTS : SYSTEM_SHORTCUTS;
}

export const SYSTEM_SHORTCUTS: Shortcut[] = [
  { label: "Copy", ch: "c", mods: ["cmd"] },
  { label: "Paste", ch: "v", mods: ["cmd"] },
  { label: "Cut", ch: "x", mods: ["cmd"] },
  { label: "Undo", ch: "z", mods: ["cmd"] },
  { label: "Redo", ch: "z", mods: ["cmd", "shift"] },
  { label: "Select all", ch: "a", mods: ["cmd"] },
  { label: "Save", ch: "s", mods: ["cmd"] },
  { label: "Find", ch: "f", mods: ["cmd"] },
  { label: "Spotlight", k: "space", mods: ["cmd"] },
  { label: "Mission Control", k: "up", mods: ["ctrl"] },
  { label: "App windows", k: "down", mods: ["ctrl"] },
  { label: "Show desktop", k: "f11", mods: [] },
  { label: "Switch app", k: "tab", mods: ["cmd"] },
  { label: "Switch window", ch: "`", mods: ["cmd"] },
  { label: "Space left", k: "left", mods: ["ctrl"] },
  { label: "Space right", k: "right", mods: ["ctrl"] },
  { label: "New tab", ch: "t", mods: ["cmd"] },
  { label: "Close tab", ch: "w", mods: ["cmd"] },
  { label: "Minimize", ch: "m", mods: ["cmd"] },
  { label: "Hide app", ch: "h", mods: ["cmd"] },
  { label: "Quit app", ch: "q", mods: ["cmd"] },
  { label: "Force quit", k: "esc", mods: ["cmd", "opt"] },
  { label: "Screenshot", ch: "4", mods: ["cmd", "shift"] },
  { label: "Screen tools", ch: "5", mods: ["cmd", "shift"] },
  { label: "Full screen", ch: "f", mods: ["cmd", "ctrl"] },
  { label: "Emoji", k: "space", mods: ["cmd", "ctrl"] },
  { label: "Preferences", ch: ",", mods: ["cmd"] },
  { label: "Lock screen", ch: "q", mods: ["cmd", "ctrl"] },
];

export const WINDOWS_SHORTCUTS: Shortcut[] = [
  { label: "Copy", ch: "c", mods: ["ctrl"] },
  { label: "Paste", ch: "v", mods: ["ctrl"] },
  { label: "Cut", ch: "x", mods: ["ctrl"] },
  { label: "Undo", ch: "z", mods: ["ctrl"] },
  { label: "Redo", ch: "y", mods: ["ctrl"] },
  { label: "Select all", ch: "a", mods: ["ctrl"] },
  { label: "Save", ch: "s", mods: ["ctrl"] },
  { label: "Find", ch: "f", mods: ["ctrl"] },
  { label: "Search", ch: "s", mods: ["win"] },
  { label: "Task View", k: "tab", mods: ["win"] },
  { label: "Show desktop", ch: "d", mods: ["win"] },
  { label: "Switch app", k: "tab", mods: ["opt"] },
  { label: "Desktop left", k: "left", mods: ["win", "ctrl"] },
  { label: "Desktop right", k: "right", mods: ["win", "ctrl"] },
  { label: "File Explorer", ch: "e", mods: ["win"] },
  { label: "Settings", ch: "i", mods: ["win"] },
  { label: "New tab", ch: "t", mods: ["ctrl"] },
  { label: "Close tab", ch: "w", mods: ["ctrl"] },
  { label: "Minimize", k: "down", mods: ["win"] },
  { label: "Maximize", k: "up", mods: ["win"] },
  { label: "Snap left", k: "left", mods: ["win"] },
  { label: "Snap right", k: "right", mods: ["win"] },
  { label: "Close window", k: "f4", mods: ["opt"] },
  { label: "Task Manager", k: "esc", mods: ["ctrl", "shift"] },
  { label: "Screenshot", ch: "s", mods: ["win", "shift"] },
  { label: "Full screen", k: "f11", mods: [] },
  { label: "Emoji", ch: ".", mods: ["win"] },
  { label: "Lock screen", ch: "l", mods: ["win"] },
];
