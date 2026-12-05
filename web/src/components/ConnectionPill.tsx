"use client";
import { computerName } from "@/lib/os";
import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { connStore, getTransport } from "@/lib/remote";
import { isLocalMode, pairingFragment, pairingStore, savePairing, type Pairing } from "@/lib/pairing";
import { Sheet, cx } from "./ui";
import { GlassSurface } from "./glassyui/glass-surface";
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
      <GlassSurface preset="control" className="shrink-0 rounded-full">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="control flex h-9 shrink-0 items-center gap-2 rounded-full pl-3 pr-3.5 text-[13px] font-semibold tabular-nums transition-transform active:scale-95"
        aria-label={`Connection: ${label}`}
      >
        <span className={cx("h-2 w-2 rounded-full", color, s.status === "connecting" && "animate-pulse", s.status === "open" && "live-dot")} />
        {label}
      </button>
      </GlassSurface>
      <Sheet open={open} onClose={() => setOpen(false)} title="Connection">
        <div className="mb-4 space-y-2 rounded-[22px] bg-surface-2/70 p-4 text-[15px] shadow-[inset_0_0_0_0.5px_var(--hairline)]">
          <div className="flex justify-between"><span className="text-fg-2">Status</span><span>{label}</span></div>
          <div className="flex justify-between gap-4"><span className="text-fg-2">{computerName()}</span><span className="truncate">{s.host ?? (pairing?.host || pairing?.lan) ?? "—"}</span></div>
          <div className="flex justify-between gap-4"><span className="text-fg-2">Path</span><span className="truncate">{s.status === "open" ? s.via ?? "—" : "—"}</span></div>
          <div className="flex justify-between"><span className="text-fg-2">Latency</span><span className="tabular-nums">{s.latencyMs != null ? `${s.latencyMs} ms` : "—"}</span></div>
          {s.lastError && s.status !== "open" && <div className="pt-1 text-[13px] text-danger">{s.lastError}</div>}
          {s.status === "open" && s.via === "Local network" && (
            <div className="pt-1 text-[13px] text-fg-2">Local mode isn&apos;t encrypted. Use it only on a Wi-Fi network you trust.</div>
          )}
        </div>
        {pairing && s.status !== "open" && canUseLocalMode(pairing) && (
          <button type="button" className="pressable control mb-3 min-h-[52px] w-full rounded-[18px] bg-surface font-semibold" onClick={() => openLocalMode(pairing)}>
            Use local mode (same Wi-Fi)
          </button>
        )}
        <div className="flex gap-3">
          <button type="button" className="pressable control min-h-[52px] flex-1 rounded-[18px] bg-accent font-semibold text-white" onClick={() => { getTransport()?.reconnectNow(); if (s.status === "open") getTransport()?.resume(); setOpen(false); }}>
            Reconnect
          </button>
          <button type="button" className="pressable control min-h-[52px] flex-1 rounded-[18px] bg-surface font-semibold text-danger" onClick={() => { setOpen(false); savePairing(null); }}>
            Unpair
          </button>
        </div>
      </Sheet>
    </>
  );
}

/** Local mode is the fallback when the Mac can't be reached directly: the app served by the Mac itself. */
function canUseLocalMode(p: Pairing): boolean {
  return !!p.lan && !isLocalMode(p);
}

function openLocalMode(p: Pairing): void {
  // Opens in Safari: a page on another origin can't load inside this Home Screen app.
  window.open(`http://${p.lan}/${pairingFragment(p)}`, "_blank", "noopener");
}

/** Non-blocking banner while disconnected. The UI stays fully interactive underneath. */
export function ConnectionBanner() {
  const s = useStore(connStore);
  const pairing = useStore(pairingStore, (p) => p.pairing);
  const show = s.status === "waiting" || s.status === "unauthorized" || (s.status === "connecting" && s.attempt > 0);
  const now = useNow(show);
  if (!show) return null;
  const secs = s.nextRetryAt ? Math.max(0, Math.ceil((s.nextRetryAt - now) / 1000)) : 0;
  return (
    <div className="control fade-in z-10 mx-3 mb-1 flex items-center justify-between gap-3 rounded-[20px] bg-warn/15 px-3.5 py-2 text-[13px] font-medium shadow-[inset_0_0_0_0.5px_color-mix(in_srgb,var(--warn)_35%,transparent)]">
      <div className="flex min-w-0 items-center gap-2">
        <Icon name={s.status === "unauthorized" ? "lock" : "reload"} size={16} />
        <span className="truncate">
          {s.status === "unauthorized"
            ? `The ${computerName()} rejected this pairing. Re-pair from the QR code in Desk Remote.`
            : s.status === "waiting" ? `${computerName()} ${s.lastError?.includes("is offline") ? "is offline" : "unreachable"} — retrying in ${secs}s` : "Reconnecting…"}
        </span>
      </div>
      {s.status === "unauthorized" ? (
        <button type="button" className="shrink-0 rounded-full bg-accent px-3 py-1.5 font-semibold text-white" onClick={() => savePairing(null)}>Re-pair</button>
      ) : (
        <div className="flex shrink-0 gap-2">
          {pairing && canUseLocalMode(pairing) && s.attempt >= 2 && (
            <button type="button" className="rounded-full bg-surface-2 px-3 py-1.5 font-semibold" onClick={() => openLocalMode(pairing)}>Local mode</button>
          )}
          <button type="button" className="rounded-full bg-accent px-3 py-1.5 font-semibold text-white" onClick={() => getTransport()?.reconnectNow()}>Retry now</button>
        </div>
      )}
    </div>
  );
}
