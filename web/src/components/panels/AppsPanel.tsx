"use client";
import { useEffect, useRef, useState } from "react";
import type { AppInfo, InstalledApp } from "@macremote/protocol";
import { request } from "@/lib/remote";
import { usePoll, useConnected } from "@/lib/hooks";
import { settingsStore } from "@/lib/settings";
import { useStore } from "@/lib/store";
import { feedback } from "@/lib/feedback";
import { Icon } from "../Icon";
import { PanelScroll, Pressable, Section, Sheet, cx, toast } from "../ui";

// Icons are fetched once per bundle id and cached; the 3s refresh only carries names/state.
const iconCache = new Map<string, string>();

function AppIcon({ bundleId, icon, size = 52 }: { bundleId: string; icon?: string; size?: number }) {
  const src = icon ?? iconCache.get(bundleId);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} className="pointer-events-none" draggable={false} />
  ) : (
    <div className="rounded-[22%] bg-surface-3" style={{ width: size * 0.86, height: size * 0.86, margin: size * 0.07 }} />
  );
}

export function AppsPanel() {
  const connected = useConnected();
  const { data: apps, refresh, setData } = usePoll("apps", { icons: false }, 3000);
  const favorites = useStore(settingsStore, (s) => s.favoriteApps);
  const [menu, setMenu] = useState<AppInfo | null>(null);
  const [picker, setPicker] = useState(false);
  const [installed, setInstalled] = useState<InstalledApp[] | null>(null);
  const [, force] = useState(0);
  const fetching = useRef(false);

  // Fetch icons for apps we haven't seen yet.
  useEffect(() => {
    if (!apps || !connected || fetching.current) return;
    if (apps.every((a) => iconCache.has(a.bundleId))) return;
    fetching.current = true;
    request("apps", { icons: true }, 10_000)
      .then((list) => { for (const a of list) iconCache.set(a.bundleId, a.icon ?? ""); force((n) => n + 1); })
      .catch(() => {})
      .finally(() => { fetching.current = false; });
  }, [apps, connected]);

  // Installed apps (names/icons for favourites).
  useEffect(() => {
    if (!connected || installed) return;
    request("installedApps", { icons: true }, 20_000)
      .then((list) => { for (const a of list) if (a.icon) iconCache.set(a.bundleId, a.icon); setInstalled(list); })
      .catch(() => {});
  }, [connected, installed]);

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast(ok); } catch (e) { feedback("error"); toast((e as Error).message); }
    setTimeout(refresh, 300);
  };

  const activate = (a: AppInfo) => {
    setData(apps?.map((x) => ({ ...x, active: x.pid === a.pid })) ?? null); // optimistic
    void act(() => request("activate", { pid: a.pid, bundleId: a.bundleId }));
  };

  const favApps = favorites.map((id) => installed?.find((a) => a.bundleId === id) ?? { bundleId: id, name: id.split(".").pop() ?? id, path: "" });

  return (
    <PanelScroll>
      <Section
        title="Favourites"
        right={<button type="button" className="control text-[14px] font-semibold text-accent" onClick={() => setPicker(true)}>Edit</button>}
      >
        <div className="grid grid-cols-4 gap-3">
          {favApps.map((a) => (
            <Pressable key={a.bundleId} onPress={() => act(() => request("launch", { bundleId: a.bundleId }), `Opening ${a.name}`)} className="flex flex-col items-center gap-1 rounded-[20px] py-2">
              <AppIcon bundleId={a.bundleId} icon={a.icon} />
              <span className="line-clamp-1 w-full text-center text-[11px]">{a.name}</span>
            </Pressable>
          ))}
        </div>
      </Section>

      <Section title="Running" right={<span className="text-[12px] text-fg-2">Long-press for options</span>}>
        {!apps ? (
          <p className="px-1 text-[14px] text-fg-2">{connected ? "Loading…" : "Not connected"}</p>
        ) : (
          <div className="grid grid-cols-4 gap-3">
            {apps.map((a) => (
              <Pressable
                key={a.pid}
                onPress={() => activate(a)}
                onLongPress={() => setMenu(a)}
                className={cx("relative flex flex-col items-center gap-1 rounded-[20px] py-2", a.active && "bg-accent/12", a.hidden && "opacity-50")}
              >
                <AppIcon bundleId={a.bundleId} />
                <span className="line-clamp-1 w-full text-center text-[11px]">{a.name}</span>
                {a.active && <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-accent" />}
              </Pressable>
            ))}
          </div>
        )}
      </Section>

      <Sheet open={!!menu} onClose={() => setMenu(null)} title={menu?.name}>
        {menu && (
          <div className="space-y-2">
            <SheetButton icon="right" label="Switch to" onClick={() => { activate(menu); setMenu(null); }} />
            <SheetButton icon="eyeOff" label="Hide" onClick={() => { void act(() => request("hide", { pid: menu.pid }), `${menu.name} hidden`); setMenu(null); }} />
            <SheetButton icon="x" label="Quit" danger onClick={() => { void act(() => request("quit", { pid: menu.pid }), `Quitting ${menu.name}`); setMenu(null); }} />
          </div>
        )}
      </Sheet>

      <Sheet open={picker} onClose={() => setPicker(false)} title="Favourite apps">
        <div className="scroll-y max-h-[60vh] space-y-1">
          {!installed && <p className="py-6 text-center text-fg-2">Loading apps…</p>}
          {installed?.map((a) => {
            const on = favorites.includes(a.bundleId);
            return (
              <button
                key={a.bundleId}
                type="button"
                className="pressable control flex min-h-12 w-full items-center gap-3 rounded-[14px] px-2 text-left active:bg-surface-2"
                onClick={() => settingsStore.set({ favoriteApps: on ? favorites.filter((f) => f !== a.bundleId) : [...favorites, a.bundleId] })}
              >
                <AppIcon bundleId={a.bundleId} icon={a.icon} size={34} />
                <span className="flex-1 truncate text-[15px]">{a.name}</span>
                {on && <Icon name="check" size={20} className="text-accent" />}
              </button>
            );
          })}
        </div>
      </Sheet>
    </PanelScroll>
  );
}

function SheetButton({ icon, label, onClick, danger }: { icon: Parameters<typeof Icon>[0]["name"]; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cx("pressable control flex min-h-12 w-full items-center gap-3 rounded-[20px] bg-surface-2 px-4 text-[16px] font-semibold", danger && "text-danger")}>
      <Icon name={icon} size={20} /> {label}
    </button>
  );
}
