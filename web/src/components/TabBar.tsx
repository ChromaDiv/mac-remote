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
      {/* Floating Liquid Glass bar above the home indicator; content scrolls underneath it. */}
      <nav
        className="glass-float safe-x control absolute inset-x-3 z-30 mx-auto max-w-[520px] rounded-[30px] p-1.5"
        style={{ bottom: "var(--tabbar-gap)", height: "var(--tabbar-h)" }}
      >
        <div className="flex h-full items-stretch gap-0.5">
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
                "pressable control flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-[22px] text-[13px] font-semibold",
                p === active ? "bg-accent text-white" : "bg-surface",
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
      className={cx(
        "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-[3px] rounded-[24px] transition-all duration-300 ease-[cubic-bezier(0.2,1,0.3,1)]",
        active ? "text-accent" : "text-fg-2 active:scale-95",
      )}
    >
      {/* The active tab sits on a lens of its own tint. */}
      <span
        aria-hidden
        className={cx(
          "absolute inset-0 rounded-[24px] transition-all duration-300 ease-[cubic-bezier(0.2,1,0.3,1)]",
          active ? "scale-100 bg-accent/[0.13] opacity-100" : "scale-75 opacity-0",
        )}
      />
      <span className={cx("relative transition-transform duration-300", active && "-translate-y-px scale-110")}><Icon name={icon} size={23} /></span>
      <span className="relative w-full truncate px-0.5 text-center text-[10px] font-semibold tracking-tight">{label}</span>
    </button>
  );
}
