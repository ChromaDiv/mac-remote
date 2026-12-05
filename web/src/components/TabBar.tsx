"use client";
import { useState } from "react";
import type { PanelId } from "@/lib/settings";
import { Icon, type IconName } from "./Icon";
import { Sheet, cx } from "./ui";
import { feedback } from "@/lib/feedback";
import { GlassSurface } from "./glassyui/glass-surface";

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
  const count = tabs.length + (overflow ? 1 : 0);
  const activeIndex = moreActive ? tabs.length : tabs.indexOf(active);

  const select = (p: PanelId) => {
    feedback("tick");
    onSelect(p);
    setMoreOpen(false);
  };

  return (
    <>
      {/* iOS 26 Liquid Glass tab bar: a floating glass capsule; a lighter glass bubble slides to the
          selected tab. Content scrolls underneath and shows through. */}
      <nav
        className="safe-x control pointer-events-none absolute inset-x-0 z-30 px-4"
        style={{ bottom: "var(--tabbar-gap)" }}
      >
        <GlassSurface preset="prominent" className="pointer-events-auto relative mx-auto max-w-[480px] rounded-full p-[5px]" style={{ height: "var(--tabbar-h)" }}>
          {activeIndex >= 0 && (
            <span
              aria-hidden
              className="tab-bubble absolute bottom-[5px] left-[5px] top-[5px] rounded-full"
              style={{ width: `calc((100% - 10px) / ${count})`, transform: `translateX(${activeIndex * 100}%)` }}
            />
          )}
          <div className="relative flex h-full items-stretch">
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
        </GlassSurface>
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
  // Like iOS: the selected tab shows the filled glyph in the tint color; the others are outlines.
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex min-w-0 flex-1 flex-col items-center justify-center gap-[2px] rounded-full transition-colors duration-200",
        active ? "text-accent" : "text-fg active:opacity-50",
      )}
    >
      <Icon name={icon} size={24} filled={active} />
      <span className="w-full truncate px-0.5 text-center text-[10px] font-semibold leading-none">{label}</span>
    </button>
  );
}
