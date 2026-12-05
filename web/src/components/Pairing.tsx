"use client";
import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { parsePairing, savePairing } from "@/lib/pairing";
import { Icon } from "./Icon";
import { cx } from "./ui";
import { canInstall, deviceName, isStandalone, onInstallChange, platform, promptInstall } from "@/lib/device";

// Pairing happens inside the app: on iOS, the Home Screen app has its own storage, separate
// from Safari, so a QR code scanned with the Camera app would pair Safari, not this app.
// (On Android the installed app shares Chrome's storage, so either way works.)
export function Pairing() {
  const [mode, setMode] = useState<"menu" | "scan" | "manual">("menu");
  const [error, setError] = useState<string | null>(null);
  const [host, setHost] = useState("");
  const [token, setToken] = useState("");
  const standalone = isStandalone();
  const os = platform();
  const isDesktop = os === "mac" || os === "windows";
  const installable = useInstallable();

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
    <div className="app-bg safe-top safe-bottom safe-x scroll-y flex h-full flex-col">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pb-8 pt-12">
        <div className="panel-in mb-8 text-center">
          {/* App icon with a soft halo of its own color. */}
          <div className="relative mx-auto mb-5 h-[88px] w-[88px]">
            <div aria-hidden className="absolute -inset-6 rounded-full bg-accent/30 blur-2xl" />
            <div className="accent-fill relative flex h-full w-full items-center justify-center rounded-[24px] text-white">
              <Icon name="trackpad" size={46} />
            </div>
          </div>
          <h1 className="text-[34px] font-bold leading-tight tracking-[-0.025em]">Desk Remote</h1>
          <p className="mt-0.5 text-[13px] font-medium text-fg-2">by ChromaDiv</p>
          <p className="mx-auto mt-2 max-w-[300px] text-[17px] leading-snug text-fg-2">Your {deviceName()} becomes a trackpad, keyboard and remote for your Mac or PC.</p>
        </div>

        {isDesktop ? <DesktopInstall os={os === "windows" ? "windows" : "mac"} /> : (
          <ol className="card mb-6 space-y-3.5 rounded-[24px] p-4 text-[15px] leading-snug text-fg-2">
            {[
              <>On your Mac or Windows PC, install <b className="text-fg">Desk Remote</b>. Open this page on the computer for the one-line installer.</>,
              ...(standalone ? [] : os === "android" ? [
                installable
                  ? <>Tap <b className="text-fg">Install app</b> below, then open Desk Remote from your home screen.</>
                  : <>In Chrome, tap <b className="text-fg">⋮ → Add to Home screen</b> (or <b className="text-fg">Install app</b>), then open Desk Remote from your home screen.</>,
              ] : os === "ios" ? [
                <>In Safari, tap <b className="text-fg">Share → Add to Home Screen</b>, then open Desk Remote from your Home Screen.</>,
              ] : installable ? [
                <>Tap <b className="text-fg">Install app</b> below to add Desk Remote to this device.</>,
              ] : []),
              <>Tap <b className="text-fg">Scan QR code</b> and scan the code shown on your computer.</>,
            ].map((step, i) => (
              <li key={i} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[13px] font-bold text-accent">{i + 1}</span>
                <span className="pt-0.5">{step}</span>
              </li>
            ))}
          </ol>
        )}

        {mode === "scan" && <Scanner onResult={(p) => savePairing(p)} onCancel={() => setMode("menu")} />}

        {mode === "menu" && (
          <div className="space-y-3">
            {installable && !standalone && <BigButton icon="download" label="Install app" onClick={() => void promptInstall()} primary />}
            <BigButton icon="qr" label="Scan QR code" onClick={() => { setError(null); setMode("scan"); }} primary={!installable || standalone} />
            <BigButton icon="paste" label="Paste pairing link" onClick={paste} />
            <BigButton icon="edit" label="Enter manually" onClick={() => setMode("manual")} />
            <BigButton icon="eye" label="Try demo (simulated computer)" onClick={() => savePairing({ host: "mock", token: "mock-token-mock-token-mock" })} />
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
            <input className="card w-full rounded-[18px] px-4 py-3.5 outline-none focus:shadow-[0_0_0_2px_var(--accent)]" placeholder="Tailscale name (optional)" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={host} onChange={(e) => setHost(e.target.value)} />
            <input className="card w-full rounded-[18px] px-4 py-3.5 font-mono outline-none focus:shadow-[0_0_0_2px_var(--accent)]" placeholder="Pairing token" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={token} onChange={(e) => setToken(e.target.value)} />
            <button type="submit" className="pressable control min-h-[52px] w-full rounded-[18px] bg-accent font-semibold text-white">Pair</button>
            <button type="button" className="control min-h-12 w-full rounded-2xl text-accent" onClick={() => setMode("menu")}>Back</button>
          </form>
        )}

        {error && <p className="mt-4 text-center text-[15px] text-danger">{error}</p>}
      </div>
    </div>
  );
}

const SITE = "https://mac-remote.macremote-signal.workers.dev";
export const INSTALL_COMMAND = `curl -fsSL ${SITE}/install.sh | sh`;
export const WINDOWS_INSTALL_COMMAND = `irm ${SITE}/install.ps1 | iex`;

function DesktopInstall({ os }: { os: "mac" | "windows" }) {
  const [copied, setCopied] = useState(false);
  const command = os === "windows" ? WINDOWS_INSTALL_COMMAND : INSTALL_COMMAND;
  const copy = async () => {
    try { await navigator.clipboard.writeText(command); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* select manually */ }
  };
  return (
    <div className="card mb-6 space-y-3 rounded-[24px] p-4 text-[15px] text-fg-2">
      {os === "windows"
        ? <p><b className="text-fg">Install on this PC:</b> open PowerShell (press Win, type “PowerShell”, press Enter), paste this and press Enter.</p>
        : <p><b className="text-fg">Install on this Mac:</b> open Terminal (⌘ Space, type “Terminal”), paste this and press Return.</p>}
      <code className="block select-all break-all rounded-[14px] bg-bg p-3 font-mono text-[13px] text-fg shadow-[inset_0_0_0_0.5px_var(--hairline)]">{command}</code>
      <button type="button" onClick={copy} className="pressable control min-h-12 w-full rounded-[16px] bg-accent font-semibold text-white">{copied ? "Copied ✓" : "Copy command"}</button>
      <p>
        Desk Remote appears {os === "windows" ? "in the system tray" : "in the menu bar"} and shows QR codes for your iPhone or Android phone.
        {os === "windows" && " If Windows SmartScreen appears, choose More info → Run anyway."}
        {" "}Free and <a className="text-accent underline" href="https://github.com/ChromaDiv/mac-remote">open source</a>.
      </p>
    </div>
  );
}

/** Whether Chrome offered to install the app (Android, desktop Chrome); updates live. */
function useInstallable(): boolean {
  const [can, setCan] = useState(canInstall);
  useEffect(() => onInstallChange(() => setCan(canInstall())), []);
  return can;
}

function BigButton({ icon, label, onClick, primary }: { icon: Parameters<typeof Icon>[0]["name"]; label: string; onClick: () => void; primary?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx("pressable control flex min-h-[58px] w-full items-center gap-3 rounded-[20px] px-5 text-[17px] font-semibold active:scale-[0.97]", primary ? "bg-accent text-white" : "bg-surface")}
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
      <div className="relative aspect-square overflow-hidden rounded-[30px] bg-black shadow-[var(--shadow-lg)]">
        <video ref={video} className="h-full w-full object-cover" playsInline muted />
        <div className="pointer-events-none absolute inset-10 rounded-3xl border-2 border-white/80" />
      </div>
      {err && <p className="text-center text-[15px] text-danger">{err}</p>}
      <button type="button" className="pressable control min-h-[52px] w-full rounded-[18px] bg-surface font-semibold" onClick={onCancel}>Cancel</button>
    </div>
  );
}
