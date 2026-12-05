"use client";
import { useState } from "react";
import type { PanelId } from "@/lib/settings";
import { Icon, type IconName } from "./Icon";
import { Sheet, cx } from "./ui";
import { feedback } from "@/lib/feedback";

export const PANEL_META: Record<PanelId, { label: string; icon: IconName }> = {
  trackpad: { label: "Trackpad", icon: "trackpad" },
  keyboard: { label: "Keyboard", icon: "keyboard" },
  media: { label: "Media", icon: "media" },
  browser: { label: "Browser", icon: "browser" },
  apps: { label: "Apps", icon: "apps" },
  power: { label: "Power", icon: "power" },
  clipboard: { label: "Clipboard", icon: "clipboard" },
  peek: { label: "Screen Peek", icon: "peek" },
  presenter: { label: "Presenter", icon: "presenter" },
  snippets: { label: "Snippets", icon: "snippets" },
  settings: { label: "Settings", icon: "settings" },
};

const MAX_TABS = 5;

export function TabBar({ panels, active, onSelect }: { panels: PanelId[]; active: PanelId; onSelect: (p: PanelId) => void }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const overflow = panels.length > MAX_TABS;
  const tabs = overflow ? panels.slice(0, MAX_TABS - 1) : panels;
  const rest = overflow ? panels.slice(MAX_TABS - 1) : [];
  const moreActive = rest.includes(active);

  const select = (p: PanelId) => {
    feedback("tick");
    onSelect(p);
    setMoreOpen(false);
  };

  return (
    <>
      <nav className="glass safe-bottom safe-x control z-20 shrink-0 border-t border-line">
        <div className="flex h-[54px] items-stretch">
          {tabs.map((p) => (
            <TabButton key={p} icon={PANEL_META[p].icon} label={PANEL_META[p].label} active={p === active} onClick={() => select(p)} />
          ))}
          {overflow && (
            <TabButton
              icon={moreActive ? PANEL_META[active].icon : "more"}
              label={moreActive ? PANEL_META[active].label : "More"}
              active={moreActive}
              onClick={() => { feedback("tick"); setMoreOpen(true); }}
            />
          )}
        </div>
      </nav>
      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)}>
        <div className="grid grid-cols-3 gap-3 pb-2">
          {rest.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => select(p)}
              className={cx(
                "control flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl text-[13px] font-medium",
                p === active ? "bg-accent text-white" : "bg-surface-2",
              )}
            >
              <Icon name={PANEL_META[p].icon} size={26} />
              {PANEL_META[p].label}
            </button>
          ))}
        </div>
      </Sheet>
    </>
  );
}

function TabButton({ icon, label, active, onClick }: { icon: IconName; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cx("flex flex-1 flex-col items-center justify-center gap-0.5 transition-colors", active ? "text-accent" : "text-fg-2")}
    >
      <Icon name={icon} size={24} />
      <span className="text-[10px] font-medium">{label}</span>
    </button>
  );
}
