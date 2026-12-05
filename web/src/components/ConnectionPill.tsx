"use client";
import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { connStore, getTransport } from "@/lib/remote";
import { pairingStore, savePairing } from "@/lib/pairing";
import { Sheet, cx } from "./ui";
import { Icon } from "./Icon";

function useNow(active: boolean) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

export function ConnectionPill() {
  const s = useStore(connStore);
  const [open, setOpen] = useState(false);
  const pairing = useStore(pairingStore, (p) => p.pairing);

  const color =
    s.status === "open" ? (s.latencyMs != null && s.latencyMs > 120 ? "bg-warn" : "bg-ok") :
    s.status === "unauthorized" ? "bg-danger" : "bg-warn";
  const label =
    s.status === "open" ? (s.latencyMs != null ? `${s.latencyMs} ms` : "Connected") :
    s.status === "connecting" ? "Connecting" :
    s.status === "waiting" ? "Offline" :
    s.status === "unauthorized" ? "Not paired" : "Idle";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="control flex h-8 items-center gap-2 rounded-full bg-surface-2 pl-2.5 pr-3 text-[13px] font-medium tabular-nums"
        aria-label={`Connection: ${label}`}
      >
        <span className={cx("h-2 w-2 rounded-full", color, s.status === "connecting" && "animate-pulse")} />
        {label}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Connection">
        <div className="mb-4 space-y-1 rounded-2xl bg-surface-2 p-4 text-[14px]">
          <div className="flex justify-between"><span className="text-fg-2">Status</span><span>{label}</span></div>
          <div className="flex justify-between gap-4"><span className="text-fg-2">Mac</span><span className="truncate">{s.host ?? pairing?.host ?? "—"}</span></div>
          <div className="flex justify-between"><span className="text-fg-2">Latency</span><span className="tabular-nums">{s.latencyMs != null ? `${s.latencyMs} ms` : "—"}</span></div>
          {s.lastError && s.status !== "open" && <div className="pt-1 text-[13px] text-danger">{s.lastError}</div>}
        </div>
        <div className="flex gap-3">
          <button type="button" className="control min-h-12 flex-1 rounded-2xl bg-accent font-semibold text-white" onClick={() => { getTransport()?.reconnectNow(); if (s.status === "open") getTransport()?.resume(); setOpen(false); }}>
            Reconnect
          </button>
          <button type="button" className="control min-h-12 flex-1 rounded-2xl bg-surface-2 font-semibold text-danger" onClick={() => { setOpen(false); savePairing(null); }}>
            Unpair
          </button>
        </div>
      </Sheet>
    </>
  );
}

/** Non-blocking banner while disconnected. The UI stays fully interactive underneath. */
export function ConnectionBanner() {
  const s = useStore(connStore);
  const show = s.status === "waiting" || s.status === "unauthorized" || (s.status === "connecting" && s.attempt > 0);
  const now = useNow(show);
  if (!show) return null;
  const secs = s.nextRetryAt ? Math.max(0, Math.ceil((s.nextRetryAt - now) / 1000)) : 0;
  return (
    <div className="control fade-in z-10 flex items-center justify-between gap-3 bg-warn/15 px-4 py-2 text-[13px]">
      <div className="flex min-w-0 items-center gap-2">
        <Icon name={s.status === "unauthorized" ? "lock" : "reload"} size={16} />
        <span className="truncate">
          {s.status === "unauthorized"
            ? "The Mac rejected this pairing. Re-pair from the agent's QR code."
            : s.status === "waiting" ? `Mac unreachable — retrying in ${secs}s` : "Reconnecting…"}
        </span>
      </div>
      {s.status === "unauthorized" ? (
        <button type="button" className="shrink-0 rounded-full bg-accent px-3 py-1.5 font-semibold text-white" onClick={() => savePairing(null)}>Re-pair</button>
      ) : (
        <button type="button" className="shrink-0 rounded-full bg-accent px-3 py-1.5 font-semibold text-white" onClick={() => getTransport()?.reconnectNow()}>Retry now</button>
      )}
    </div>
  );
}
