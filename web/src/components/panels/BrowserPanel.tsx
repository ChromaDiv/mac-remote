"use client";
import { useState } from "react";
import type { Mod, NamedKey } from "@macremote/protocol";
import { sendKey, sendText } from "@/lib/remote";
import { Icon, type IconName } from "../Icon";
import { Card, PanelScroll, Pressable, Section } from "../ui";

type B = { label: string; icon?: IconName; k?: NamedKey; ch?: string; mods: Mod[]; repeat?: boolean };

const MAIN: B[] = [
  { label: "Back", icon: "left", ch: "[", mods: ["cmd"] },
  { label: "Forward", icon: "right", ch: "]", mods: ["cmd"] },
  { label: "Reload", icon: "reload", ch: "r", mods: ["cmd"] },
];
const TABS: B[] = [
  { label: "Prev tab", icon: "left", ch: "[", mods: ["cmd", "shift"], repeat: true },
  { label: "New tab", icon: "plus", ch: "t", mods: ["cmd"] },
  { label: "Next tab", icon: "right", ch: "]", mods: ["cmd", "shift"], repeat: true },
  { label: "Close tab", icon: "x", ch: "w", mods: ["cmd"] },
  { label: "Reopen tab", icon: "restart", ch: "t", mods: ["cmd", "shift"] },
  { label: "New window", icon: "square", ch: "n", mods: ["cmd"] },
];
const VIEW: B[] = [
  { label: "Zoom out", icon: "zoomOut", ch: "-", mods: ["cmd"], repeat: true },
  { label: "Actual size", icon: "search", ch: "0", mods: ["cmd"] },
  { label: "Zoom in", icon: "zoomIn", ch: "=", mods: ["cmd"], repeat: true },
  { label: "Top", icon: "up", k: "up", mods: ["cmd"] },
  { label: "Find", icon: "search", ch: "f", mods: ["cmd"] },
  { label: "Bottom", icon: "down", k: "down", mods: ["cmd"] },
  { label: "Page up", icon: "up", k: "pgup", mods: [], repeat: true },
  { label: "Space / play", icon: "play", k: "space", mods: [] },
  { label: "Page down", icon: "down", k: "pgdn", mods: [], repeat: true },
];

function Grid({ items }: { items: B[] }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map((b) => (
        <Pressable key={b.label} repeat={b.repeat} onPress={() => sendKey({ k: b.k, ch: b.ch }, b.mods)} className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl bg-surface shadow-[var(--shadow)]">
          {b.icon && <Icon name={b.icon} size={22} />}
          <span className="text-[12px] font-medium text-fg-2">{b.label}</span>
        </Pressable>
      ))}
    </div>
  );
}

export function BrowserPanel() {
  const [url, setUrl] = useState("");

  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const target = url.trim();
    if (!target) { sendKey({ ch: "l" }, ["cmd"]); return; }
    sendKey({ ch: "l" }, ["cmd"]);
    // Give the address bar a moment to take focus before typing.
    setTimeout(() => { sendText(target); setTimeout(() => sendKey({ k: "return" }), 60); }, 120);
    setUrl("");
    (document.activeElement as HTMLElement | null)?.blur();
  };

  return (
    <PanelScroll>
      <form onSubmit={go} className="mb-4">
        <Card className="flex items-center gap-2 px-3">
          <Icon name="browser" size={20} className="text-fg-2" />
          <input
            className="min-h-12 flex-1 bg-transparent outline-none"
            placeholder="Search or enter address"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            enterKeyHint="go"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <button type="submit" className="control rounded-full bg-accent px-4 py-2 text-[14px] font-semibold text-white">Go</button>
        </Card>
        <p className="mt-1.5 px-1 text-[12px] text-fg-2">Focuses the address bar (⌘L) in the frontmost browser, types, and presses Return. Empty = just focus it.</p>
      </form>
      <Section title="Navigate"><Grid items={MAIN} /></Section>
      <Section title="Tabs"><Grid items={TABS} /></Section>
      <Section title="Page"><Grid items={VIEW} /></Section>
    </PanelScroll>
  );
}
