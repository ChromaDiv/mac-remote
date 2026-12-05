"use client";
import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { parsePairing, savePairing } from "@/lib/pairing";
import { Icon } from "./Icon";
import { cx } from "./ui";

// Pairing happens inside the app: on iOS, the Home Screen app has its own storage, separate
// from Safari, so a QR code scanned with the Camera app would pair Safari, not this app.
export function Pairing() {
  const [mode, setMode] = useState<"menu" | "scan" | "manual">("menu");
  const [error, setError] = useState<string | null>(null);
  const [host, setHost] = useState("");
  const [token, setToken] = useState("");
  const standalone = typeof window !== "undefined" && (matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone);

  const paste = async () => {
    setError(null);
    try {
      const text = await navigator.clipboard.readText();
      const p = parsePairing(text);
      if (p) savePairing(p);
      else setError("The clipboard doesn't contain a pairing link. Copy the link printed by the agent.");
    } catch {
      setError("Clipboard access was blocked. Use Scan QR or enter the details manually.");
    }
  };

  return (
    <div className="safe-top safe-bottom safe-x scroll-y flex h-full flex-col bg-bg">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-10">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-[22px] bg-accent text-white shadow-lg">
            <Icon name="trackpad" size={42} />
          </div>
          <h1 className="text-[28px] font-bold tracking-tight">Mac Remote</h1>
          <p className="mt-2 text-[15px] text-fg-2">
            Run <code className="rounded bg-surface-2 px-1.5 py-0.5 text-[13px]">npm run agent</code> on your Mac, then pair with the QR code it prints.
          </p>
          {!standalone && (
            <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-[13px] text-fg-2">
              Tip: add this page to your Home Screen first (Share → Add to Home Screen), then pair inside the installed app.
            </p>
          )}
        </div>

        {mode === "scan" && <Scanner onResult={(p) => savePairing(p)} onCancel={() => setMode("menu")} />}

        {mode === "menu" && (
          <div className="space-y-3">
            <BigButton icon="qr" label="Scan QR code" onClick={() => { setError(null); setMode("scan"); }} primary />
            <BigButton icon="paste" label="Paste pairing link" onClick={paste} />
            <BigButton icon="edit" label="Enter manually" onClick={() => setMode("manual")} />
            <BigButton icon="eye" label="Try demo (mock Mac)" onClick={() => savePairing({ host: "mock", token: "mock-token-mock-token-mock" })} />
          </div>
        )}

        {mode === "manual" && (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const params = new URLSearchParams({ t: token.trim() });
              if (host.trim()) params.set("h", host.trim());
              // This app's own server is also the relay for direct connections.
              if (location.protocol === "https:") params.set("s", location.origin);
              const p = parsePairing(`#pair&${params.toString()}`);
              if (p) savePairing(p);
              else setError("Check the token (and the Tailscale name, if you use Tailscale).");
            }}
          >
            <input className="w-full rounded-2xl bg-surface px-4 py-3.5 shadow-[var(--shadow)] outline-none" placeholder="Tailscale name (optional)" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={host} onChange={(e) => setHost(e.target.value)} />
            <input className="w-full rounded-2xl bg-surface px-4 py-3.5 font-mono shadow-[var(--shadow)] outline-none" placeholder="Pairing token" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={token} onChange={(e) => setToken(e.target.value)} />
            <button type="submit" className="control min-h-12 w-full rounded-2xl bg-accent font-semibold text-white">Pair</button>
            <button type="button" className="control min-h-12 w-full rounded-2xl text-accent" onClick={() => setMode("menu")}>Back</button>
          </form>
        )}

        {error && <p className="mt-4 text-center text-[14px] text-danger">{error}</p>}
      </div>
    </div>
  );
}

function BigButton({ icon, label, onClick, primary }: { icon: Parameters<typeof Icon>[0]["name"]; label: string; onClick: () => void; primary?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx("control flex min-h-14 w-full items-center gap-3 rounded-2xl px-5 text-[16px] font-semibold shadow-[var(--shadow)] active:scale-[0.98] transition-transform", primary ? "bg-accent text-white" : "bg-surface")}
    >
      <Icon name={icon} size={22} />
      {label}
    </button>
  );
}

function Scanner({ onResult, onCancel }: { onResult: (p: { host: string; token: string }) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
        if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        const scan = () => {
          if (stopped) return;
          if (v.readyState >= 2 && ctx) {
            const w = 480;
            const h = Math.round((v.videoHeight / v.videoWidth) * w) || 480;
            canvas.width = w;
            canvas.height = h;
            ctx.drawImage(v, 0, 0, w, h);
            const code = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
            const p = code ? parsePairing(code.data) : null;
            if (p) { onResult(p); return; }
          }
          raf = requestAnimationFrame(scan);
        };
        scan();
      } catch {
        setErr("Camera unavailable. Allow camera access, or use Paste / Enter manually.");
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onResult]);

  return (
    <div className="space-y-3">
      <div className="relative aspect-square overflow-hidden rounded-3xl bg-black">
        <video ref={video} className="h-full w-full object-cover" playsInline muted />
        <div className="pointer-events-none absolute inset-10 rounded-3xl border-2 border-white/80" />
      </div>
      {err && <p className="text-center text-[14px] text-danger">{err}</p>}
      <button type="button" className="control min-h-12 w-full rounded-2xl bg-surface font-semibold" onClick={onCancel}>Cancel</button>
    </div>
  );
}
