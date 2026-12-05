"use client";
// Screen Wake Lock (Safari 16.4+; works in Home Screen apps from iOS 18.4).
import { useEffect, useState } from "react";

export type WakeState = "unsupported" | "off" | "on" | "error";

export function useWakeLock(enabled: boolean): WakeState {
  const supported = typeof navigator !== "undefined" && "wakeLock" in navigator;
  const [state, setState] = useState<WakeState>(supported ? "off" : "unsupported");

  useEffect(() => {
    if (!supported || !enabled) { setState(supported ? "off" : "unsupported"); return; }
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      if (document.visibilityState !== "visible" || sentinel) return;
      try {
        sentinel = await navigator.wakeLock.request("screen");
        if (cancelled) { void sentinel.release(); sentinel = null; return; }
        setState("on");
        sentinel.addEventListener("release", () => { sentinel = null; if (!cancelled) setState("off"); });
      } catch {
        setState("error");
      }
    };
    // The lock is dropped whenever the page is hidden; take it again on return.
    const onVis = () => { if (document.visibilityState === "visible") void acquire(); };
    void acquire();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
      void sentinel?.release();
      sentinel = null;
    };
  }, [enabled, supported]);

  return state;
}
