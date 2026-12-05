"use client";
import { useEffect, useRef, useState } from "react";
import type { RequestMethod, RequestParams, RequestResults } from "@macremote/protocol";
import { connStore, request } from "./remote";
import { useStore } from "./store";

export function useConnected(): boolean {
  return useStore(connStore, (s) => s.status === "open");
}

/**
 * Poll a request while the component is mounted, connected and the page is visible.
 * The next poll only starts after the previous one finished, so slow replies never pile up.
 */
export function usePoll<M extends RequestMethod>(m: M, p: RequestParams[M] | undefined, intervalMs: number, enabled = true) {
  const connected = useConnected();
  const [data, setData] = useState<RequestResults[M] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const params = useRef(p);
  params.current = p;
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!connected || !enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      if (stopped) return;
      if (document.visibilityState === "visible") {
        const started = performance.now();
        try {
          const d = await request(m, params.current);
          if (!stopped) { setData(d); setError(null); }
        } catch (e) {
          if (!stopped && (e as Error).message !== "busy") setError((e as Error).message);
        }
        if (stopped) return;
        timer = setTimeout(run, Math.max(0, intervalMs - (performance.now() - started)));
      } else {
        timer = setTimeout(run, intervalMs);
      }
    };
    void run();
    return () => { stopped = true; clearTimeout(timer); };
  }, [m, intervalMs, connected, enabled, tick]);

  return { data, error, refresh: () => setTick((t) => t + 1), setData };
}

/** Fire `fn` at most once per animation frame with the latest value. */
export function useRafThrottle<T>(fn: (v: T) => void) {
  const latest = useRef<T | null>(null);
  const raf = useRef<number | null>(null);
  const f = useRef(fn);
  f.current = fn;
  return (v: T) => {
    latest.current = v;
    if (raf.current != null) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = null;
      if (latest.current !== null) f.current(latest.current);
    });
  };
}
