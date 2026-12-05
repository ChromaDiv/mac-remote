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
      {/* iOS tab bar: translucent material, hairline top edge, runs under the home indicator. */}
      <nav className="tabbar safe-x control absolute inset-x-0 bottom-0 z-30 pb-[var(--tabbar-bottom)]">
        <div className="mx-auto flex max-w-[560px] items-stretch" style={{ height: "var(--tabbar-h)" }}>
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
              <Icon name={PANEL_META[p].icon} size={28} filled={p === active} />
              {PANEL_META[p].label}
            </button>
          ))}
        </div>
      </Sheet>
    </>
  );
}

function TabButton({ icon, label, active, onClick }: { icon: IconName; label: string; active: boolean; onClick: () => void }) {
  // Like iOS: the selected tab shows the filled glyph in the tint color; the others are gray outlines.
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex min-w-0 flex-1 flex-col items-center justify-start gap-[3px] pt-[7px] transition-colors duration-150",
        active ? "text-accent" : "text-[var(--tab-inactive)] active:opacity-50",
      )}
    >
      <Icon name={icon} size={26} filled={active} />
      <span className="w-full truncate px-0.5 text-center text-[10px] font-medium leading-none tracking-[0.01em]">{label}</span>
    </button>
  );
}
