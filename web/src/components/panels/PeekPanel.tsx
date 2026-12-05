"use client";
import { computerName } from "@/lib/os";
import { useEffect, useRef, useState } from "react";
import { click, getTransport, request } from "@/lib/remote";
import { useConnected } from "@/lib/hooks";
import { settingsStore } from "@/lib/settings";
import { useStore } from "@/lib/store";
import { Icon } from "../Icon";
import { Row, Segmented, Toggle, cx } from "../ui";

const QUALITY = { low: { maxWidth: 640, quality: 0.4 }, medium: { maxWidth: 960, quality: 0.5 }, high: { maxWidth: 1440, quality: 0.6 } };

export function PeekPanel() {
  const connected = useConnected();
  const quality = useStore(settingsStore, (s) => s.peekQuality);
  const peekClick = useStore(settingsStore, (s) => s.peekClick);
  const [src, setSrc] = useState<string | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [marker, setMarker] = useState<{ x: number; y: number } | null>(null);
  const img = useRef<HTMLImageElement>(null);

  // Refresh ~1/s, one request in flight at a time, only while visible.
  useEffect(() => {
    if (!connected || paused) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      const t0 = performance.now();
      if (document.visibilityState === "visible") {
        try {
          const shot = await request("screenshot", QUALITY[quality], 10_000);
          if (stop) return;
          setSrc(`data:image/jpeg;base64,${shot.jpeg}`);
          setDims({ w: shot.width, h: shot.height });
          setError(null);
        } catch (e) {
          if (!stop && (e as Error).message !== "busy") setError((e as Error).message);
        }
      }
      if (!stop) timer = setTimeout(loop, Math.max(150, 1000 - (performance.now() - t0)));
    };
    void loop();
    return () => { stop = true; clearTimeout(timer); };
  }, [connected, paused, quality]);

  const tap = (e: React.PointerEvent) => {
    const el = img.current;
    if (!el || !dims) return;
    // Map through object-contain letterboxing to normalised screen coordinates.
    const r = el.getBoundingClientRect();
    const scale = Math.min(r.width / dims.w, r.height / dims.h);
    const w = dims.w * scale, h = dims.h * scale;
    const ox = r.left + (r.width - w) / 2, oy = r.top + (r.height - h) / 2;
    const x = (e.clientX - ox) / w, y = (e.clientY - oy) / h;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    getTransport()?.sendJson({ t: "moveTo", x, y });
    if (peekClick) setTimeout(() => click("left"), 30);
    setMarker({ x: e.clientX - r.left, y: e.clientY - r.top });
    setTimeout(() => setMarker(null), 500);
  };

  return (
    <div className="panel-in flex h-full flex-col gap-3 px-3 pt-2 pb-[calc(var(--tabbar-space)+12px)]">
      <div className="control no-touch relative min-h-0 flex-1 overflow-hidden rounded-[26px] bg-black shadow-[var(--shadow-lg)]" onPointerUp={tap}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img ref={img} src={src} alt={`${computerName()} screen`} className="h-full w-full object-contain" draggable={false} />
        ) : (
          <div className="flex h-full items-center justify-center p-6 text-center text-[15px] text-white/70">
            {error ?? (connected ? "Capturing…" : "Not connected")}
          </div>
        )}
        {marker && <span className="ripple" style={{ left: marker.x, top: marker.y }} />}
        {error && src && <div className="absolute inset-x-0 bottom-0 bg-black/70 px-3 py-2 text-[13px] text-white">{error}</div>}
      </div>
      <div className="shrink-0 space-y-2">
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <Segmented value={quality} onChange={(q) => settingsStore.set({ peekQuality: q })} options={[{ value: "low", label: "Low" }, { value: "medium", label: "Medium" }, { value: "high", label: "High" }]} />
          </div>
          <button type="button" onClick={() => setPaused((p) => !p)} className={cx("control flex h-9 items-center gap-1 rounded-[10px] px-3 text-[13px] font-semibold", paused ? "bg-accent text-white" : "bg-surface-2")}>
            <Icon name={paused ? "play" : "pause"} size={14} /> {paused ? "Resume" : "Pause"}
          </button>
        </div>
        <div className="card rounded-[22px]">
          <Row label="Tap also clicks" hint="Otherwise a tap just moves the pointer there"><Toggle value={peekClick} onChange={(v) => settingsStore.set({ peekClick: v })} /></Row>
        </div>
      </div>
    </div>
  );
}
