"use client";
import { useEffect, useState } from "react";
import { useStore, createStore } from "@/lib/store";
import { autoPair, initPairing, pairingStore, parsePairing, savePairing } from "@/lib/pairing";
import { connect, connStore } from "@/lib/remote";
import { installLifecycle } from "@/lib/lifecycle";
import { customWallpaperStore, customWallpaperStyle } from "@/lib/wallpaper";
import "@/lib/device"; // captures Chrome's install prompt early
import { ACCENTS, orderedPanels, settingsStore, wallpaperOf, type PanelId } from "@/lib/settings";
import { Pairing } from "./Pairing";
import { ConnectionPill, ConnectionBanner } from "./ConnectionPill";
import { TabBar, PANEL_META } from "./TabBar";
import { ToastHost } from "./ui";
import { TrackpadPanel } from "./panels/TrackpadPanel";
import { KeyboardPanel } from "./panels/KeyboardPanel";
import { MediaPanel } from "./panels/MediaPanel";
import { BrowserPanel } from "./panels/BrowserPanel";
import { AppsPanel } from "./panels/AppsPanel";
import { PowerPanel } from "./panels/PowerPanel";
import { ClipboardPanel } from "./panels/ClipboardPanel";
import { PeekPanel } from "./panels/PeekPanel";
import { PresenterPanel } from "./panels/PresenterPanel";
import { SnippetsPanel } from "./panels/SnippetsPanel";
import { SettingsPanel } from "./panels/SettingsPanel";

export const uiStore = createStore<{ panel: PanelId }>({ panel: "trackpad" }, "macremote.ui.v1");

const PANELS: Record<PanelId, () => React.ReactNode> = {
  trackpad: () => <TrackpadPanel />,
  keyboard: () => <KeyboardPanel />,
  media: () => <MediaPanel />,
  browser: () => <BrowserPanel />,
  apps: () => <AppsPanel />,
  power: () => <PowerPanel />,
  clipboard: () => <ClipboardPanel />,
  peek: () => <PeekPanel />,
  presenter: () => <PresenterPanel />,
  snippets: () => <SnippetsPanel />,
  settings: () => <SettingsPanel />,
};

function useTheme() {
  const theme = useStore(settingsStore, (s) => s.theme);
  const accent = useStore(settingsStore, (s) => s.accent);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "auto" && mq.matches);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      document.documentElement.setAttribute("data-lg-theme", dark ? "dark" : "light"); // Glassy UI
      document.documentElement.style.setProperty("--accent", ACCENTS[accent]);
      // Match the status bar to the app (iOS applies the style at the next launch).
      document.querySelector('meta[name="theme-color"]:not([media])')?.setAttribute("content", dark ? "#060709" : "#eef0f5");
      document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.setAttribute("content", dark ? "black" : "default");
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme, accent]);
}

export function App() {
  const { pairing, loaded } = useStore(pairingStore);
  useTheme();

  useEffect(() => {
    document.documentElement.dataset.ready = "1";
    try { sessionStorage.removeItem("macremote.boot"); } catch { /* private mode */ }
    initPairing();
    installLifecycle();
    // Pairing link opened directly (works in Safari; in the Home Screen app use Scan or Paste).
    const readHash = () => {
      const fromHash = parsePairing(location.hash);
      if (fromHash) savePairing(fromHash);
      if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    };
    readHash();
    window.addEventListener("hashchange", readHash);
    const mockParam = new URLSearchParams(location.search).get("mock");
    if (mockParam !== null) {
      try { localStorage.setItem("macremote.mock.os", mockParam === "windows" ? "windows" : "mac"); } catch { /* private mode */ }
      savePairing({ host: "mock", token: "mock-token-mock-token-mock" });
    }
    if (location.search) history.replaceState(null, "", location.pathname);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    // iOS: block page pinch-zoom gestures on the whole app.
    const prevent = (e: Event) => e.preventDefault();
    document.addEventListener("gesturestart", prevent, { passive: false });
    document.addEventListener("gesturechange", prevent, { passive: false });
    return () => {
      window.removeEventListener("hashchange", readHash);
      document.removeEventListener("gesturestart", prevent);
      document.removeEventListener("gesturechange", prevent);
    };
  }, []);

  useEffect(() => {
    if (loaded) connect(pairing);
  }, [pairing, loaded]);

  // No pairing yet, or the Mac rejected it (token rotated): fetch it from the Mac automatically.
  const status = useStore(connStore, (s) => s.status);
  const [autoTried, setAutoTried] = useState(false);
  useEffect(() => {
    if (!loaded) return;
    if (!pairing || status === "unauthorized") {
      void autoPair().finally(() => setAutoTried(true));
    }
  }, [loaded, pairing, status]);
  // Retry when the app comes back to the foreground (e.g. Tailscale was just switched on).
  useEffect(() => {
    if (!loaded || pairing) return;
    const retry = () => { if (document.visibilityState === "visible") void autoPair(); };
    document.addEventListener("visibilitychange", retry);
    window.addEventListener("online", retry);
    const timer = setInterval(retry, 4000);
    return () => {
      document.removeEventListener("visibilitychange", retry);
      window.removeEventListener("online", retry);
      clearInterval(timer);
    };
  }, [loaded, pairing]);

  if (!loaded) return <div className="h-full bg-bg" />;
  if (!pairing && !autoTried) return <div className="flex h-full items-center justify-center bg-bg text-[16px] text-fg-2">Finding your computer…</div>;
  if (!pairing) return <Pairing />;
  return <Shell />;
}

function Shell() {
  const panel = useStore(uiStore, (s) => s.panel);
  const settings = useStore(settingsStore);
  const visible = orderedPanels(settings).filter((p) => !settings.hiddenPanels.includes(p) || p === "settings");
  const active = visible.includes(panel) ? panel : visible[0];
  const customImage = useStore(customWallpaperStore, (s) => s.image);
  const wallpaper = wallpaperOf(settings, !!customImage);

  return (
    <div className={`wallpaper wp-${wallpaper} relative flex h-full flex-col`} style={wallpaper === "custom" ? customWallpaperStyle(customImage, settings.wallpaperDim ?? 0.25) : undefined}>
      <header className="safe-top safe-x control z-20 shrink-0">
        <div className="flex h-[58px] items-end justify-between gap-3 pb-1.5 pl-5 pr-4 landscape:h-11 landscape:items-center landscape:pb-0">
          <h1 className="truncate text-[34px] font-bold leading-none tracking-[-0.025em] landscape:text-[22px]">{PANEL_META[active].label}</h1>
          <ConnectionPill />
        </div>
      </header>
      <ConnectionBanner />
      <main className="safe-x relative min-h-0 flex-1" key={active}>
        {PANELS[active]()}
      </main>
      <TabBar panels={visible} active={active} onSelect={(p) => uiStore.set({ panel: p })} />
      <ToastHost />
    </div>
  );
}
