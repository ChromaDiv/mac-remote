import type { Mod, NamedKey } from "@macremote/protocol";

export interface Shortcut { label: string; k?: NamedKey; ch?: string; mods: Mod[] }

export const MOD_SYMBOL: Record<Mod, string> = { cmd: "⌘", opt: "⌥", ctrl: "⌃", shift: "⇧" };
const ORDER: Mod[] = ["ctrl", "opt", "shift", "cmd"];

const KEY_SYMBOL: Partial<Record<NamedKey, string>> = {
  esc: "esc", tab: "⇥", return: "↩", enter: "⌤", delete: "⌫", fdelete: "⌦", space: "Space",
  up: "↑", down: "↓", left: "←", right: "→", home: "↖", end: "↘", pgup: "⇞", pgdn: "⇟",
};

export function comboLabel(s: { k?: NamedKey; ch?: string; mods: Mod[] }): string {
  const mods = ORDER.filter((m) => s.mods.includes(m)).map((m) => MOD_SYMBOL[m]).join("");
  const key = s.k ? KEY_SYMBOL[s.k] ?? s.k.toUpperCase() : (s.ch ?? "").toUpperCase();
  return mods + key;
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
