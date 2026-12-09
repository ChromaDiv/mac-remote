"use client";
import { useEffect, useState } from "react";
import { DEMO_URL, DOWNLOADS, MAC_COMMAND, PHONE_APP_URL, RELEASES_URL, WINDOWS_COMMAND } from "@/lib/site";

type Os = "mac" | "windows";
type Visitor = Os | "phone" | "other";

function detect(): Visitor {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod|Android/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "phone";
  if (/Windows/i.test(ua)) return "windows";
  if (/Macintosh|Mac OS X/i.test(ua)) return "mac";
  return "other";
}

/** Shared by the hero buttons and the install section: which computer the visitor is on. */
export function useVisitor() {
  const [v, setV] = useState<Visitor>("other");
  useEffect(() => setV(detect()), []);
  return v;
}

/** Start a download and bring the visitor to the steps for what to do with it. */
function downloadAndShowSteps(os: Os) {
  window.dispatchEvent(new CustomEvent("desk:os", { detail: os }));
  setTimeout(() => { location.hash = `install-${os}`; }, 150);
}

export function HeroDownload() {
  const v = useVisitor();
  const os: Os = v === "windows" ? "windows" : "mac";
  const other: Os = os === "mac" ? "windows" : "mac";
  if (v === "phone") {
    return (
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <a href={DEMO_URL} className="inline-flex h-12 items-center rounded-[14px] bg-ink px-5 text-[16px] font-semibold text-white shadow-[0_10px_24px_-12px_rgb(22_32_43/0.8)]">
          Try the demo
        </a>
        <a href="#install" className="inline-flex h-12 items-center rounded-[6px] px-1 text-[16px] font-semibold text-ink underline decoration-line decoration-2 underline-offset-[6px]">
          Install on your computer
        </a>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
      <a
        href={os === "mac" ? DOWNLOADS.macArm : DOWNLOADS.windows}
        onClick={() => downloadAndShowSteps(os)}
        className="inline-flex h-12 items-center gap-2.5 rounded-[14px] bg-ink px-5 text-[16px] font-semibold text-white shadow-[0_10px_24px_-12px_rgb(22_32_43/0.8)] transition-colors hover:bg-[#25313f]"
      >
        <DownloadIcon className="h-[18px] w-[18px]" />
        Download for {os === "mac" ? "Mac" : "Windows"}
      </a>
      <a
        href={other === "mac" ? DOWNLOADS.macArm : DOWNLOADS.windows}
        onClick={() => downloadAndShowSteps(other)}
        className="inline-flex h-12 items-center rounded-[6px] px-1 text-[16px] font-semibold text-ink underline decoration-line decoration-2 underline-offset-[6px] transition-colors hover:decoration-ink"
      >
        or for {other === "mac" ? "Mac" : "Windows"}
      </a>
    </div>
  );
}

export function Install() {
  const visitor = useVisitor();
  const [os, setOs] = useState<Os>("mac");
  const [release, setRelease] = useState<{ tag: string; date: string } | null>(null);

  useEffect(() => { if (visitor === "windows") setOs("windows"); }, [visitor]);
  useEffect(() => {
    const pick = (e: Event) => setOs((e as CustomEvent<Os>).detail);
    window.addEventListener("desk:os", pick);
    if (location.hash === "#install-windows") setOs("windows");
    return () => window.removeEventListener("desk:os", pick);
  }, []);
  useEffect(() => {
    fetch("https://api.github.com/repos/ChromaDiv/mac-remote/releases/latest")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j?.tag_name && setRelease({
        tag: String(j.tag_name).replace(/^v/, ""),
        date: new Date(j.published_at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }),
      }))
      .catch(() => {});
  }, []);

  const mac = os === "mac";
  return (
    <div>
      <span id="install-mac" className="block scroll-mt-28" aria-hidden />
      <span id="install-windows" className="block scroll-mt-28" aria-hidden />

      {visitor === "phone" && (
        <div className="mb-10 rounded-[20px] bg-ink p-6 text-white sm:p-7">
          <p className="text-[19px] font-semibold">You&apos;re on your phone.</p>
          <p className="mt-2 max-w-[56ch] text-white/75">
            Setup starts on your computer: open mymaclab.com there and download Desk Remote. Meanwhile, try everything with a simulated computer.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <a href={DEMO_URL} className="inline-flex h-11 items-center rounded-[12px] bg-white px-4 font-semibold text-ink">Try the demo</a>
            <a href={PHONE_APP_URL} className="inline-flex h-11 items-center rounded-[12px] px-4 font-semibold text-white ring-1 ring-white/30">Open the phone app</a>
          </div>
        </div>
      )}

      <div className="inline-flex rounded-[14px] bg-alu p-1 ring-1 ring-line" role="tablist" aria-label="Choose your computer">
        {(["mac", "windows"] as const).map((o) => (
          <button
            key={o}
            type="button"
            role="tab"
            aria-selected={os === o}
            aria-controls="install-panel"
            onClick={() => setOs(o)}
            className={`inline-flex h-10 items-center gap-2 rounded-[11px] px-4 text-[15px] font-semibold transition-colors ${os === o ? "bg-white text-ink shadow-[0_1px_3px_rgb(22_32_43/0.15)]" : "text-slate hover:text-ink"}`}
          >
            <OsIcon os={o} className="h-4 w-4" />
            {o === "mac" ? "Mac" : "Windows"}
          </button>
        ))}
      </div>

      <div id="install-panel" role="tabpanel">
        {/* Download: the first option */}
        <div className="mt-8 flex flex-col gap-5 rounded-[24px] bg-white p-6 ring-1 ring-line sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div>
            <p className="text-[22px] font-bold tracking-[-0.02em]">Desk Remote for {mac ? "Mac" : "Windows"}</p>
            <p className="mt-1 text-[15px] text-slate">
              {mac ? "macOS 14 Sonoma or later." : "Windows 10 or 11, 64-bit. No admin rights needed."}
              {release && <> Version {release.tag}, released {release.date}.</>}
            </p>
          </div>
          <div className="flex flex-col gap-2.5 sm:items-end">
            <a
              href={mac ? DOWNLOADS.macArm : DOWNLOADS.windows}
              className="inline-flex h-13 items-center justify-center gap-2.5 rounded-[14px] bg-signal px-6 py-3.5 text-[17px] font-semibold text-white shadow-[0_12px_24px_-12px_#0a84ff] transition-colors hover:bg-signal-ink"
            >
              <DownloadIcon className="h-5 w-5" />
              {mac ? "Download for Apple Silicon" : "Download for Windows"}
            </a>
            {mac && (
              <a href={DOWNLOADS.macIntel} className="text-[14.5px] font-semibold text-signal-ink hover:underline">
                Mac with an Intel chip? Download the Intel version
              </a>
            )}
          </div>
        </div>

        <ol className="mt-10 grid gap-10 lg:grid-cols-3 lg:gap-12">
          {mac ? (
            <>
              <Step n={1} title="Move it to Applications">
                <p>Open the download, then drag Desk Remote into your Applications folder.</p>
              </Step>
              <Step n={2} title="Open it once from Settings">
                <p>
                  Desk Remote is free, so it isn&apos;t notarized by Apple, and the first time macOS says it can&apos;t check it. Click Done, then go to System Settings, Privacy &amp; Security, scroll down and click Open Anyway.
                </p>
              </Step>
              <Step n={3} title="Allow and scan">
                <p>
                  In the setup window, click Allow next to Accessibility. Then scan the QR code with your phone&apos;s camera, add the app to your Home Screen, open it and scan once more.
                </p>
              </Step>
            </>
          ) : (
            <>
              <Step n={1} title="Extract and open">
                <p>Right-click the download, choose Extract All, then open DeskRemote.exe in the new folder.</p>
              </Step>
              <Step n={2} title="Get past SmartScreen">
                <p>
                  Windows may say it protected your PC, because the app is new and unsigned. Click More info, then Run anyway. If it asks whether Node.js may use the network, choose Allow.
                </p>
              </Step>
              <Step n={3} title="Scan with your phone">
                <p>
                  Scan the QR code with your phone&apos;s camera, add the app to your Home Screen, open it and scan once more. Tick Start Desk Remote when I sign in to keep it ready.
                </p>
              </Step>
            </>
          )}
        </ol>

        {/* The one-line install: second option */}
        <div className="mt-14 grid gap-6 border-t border-line pt-10 lg:grid-cols-[1fr_1.3fr] lg:items-center lg:gap-12">
          <div>
            <h3 className="text-[20px] font-bold tracking-[-0.02em]">Or install with one line</h3>
            <p className="mt-2 max-w-[48ch] text-[16px] leading-relaxed text-slate">
              {mac
                ? "Paste this into Terminal instead. It installs to Applications, skips the security prompt, starts Desk Remote at login, and updates it when you run it again."
                : "Paste this into PowerShell instead. It installs Desk Remote, adds it to the Start menu, starts it at sign-in, and updates it when you run it again."}
            </p>
          </div>
          <Command text={mac ? MAC_COMMAND : WINDOWS_COMMAND} />
        </div>

        <p className="mt-10 text-[14.5px] text-slate">
          Every download is published on GitHub with its{" "}
          <a className="font-semibold text-signal-ink hover:underline" href={DOWNLOADS.checksums}>SHA-256 checksums</a>. See{" "}
          <a className="font-semibold text-signal-ink hover:underline" href={RELEASES_URL}>all releases</a>.
        </p>
      </div>
    </div>
  );
}

function DownloadIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10 3v10M5.5 8.5 10 13l4.5-4.5M4 16.5h12" />
    </svg>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="min-w-0">
      <div className="flex items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-[15px] font-bold text-white tabular-nums">{n}</span>
        <h3 className="text-[20px] font-bold tracking-[-0.02em]">{title}</h3>
      </div>
      <div className="mt-3 space-y-4 text-[16px] leading-relaxed text-slate">{children}</div>
    </li>
  );
}

function Command({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-stretch overflow-hidden rounded-[14px] bg-ink text-white ring-1 ring-black/20">
      <code className="min-w-0 flex-1 break-all px-4 py-3.5 font-mono text-[13.5px] leading-6 text-[#d7e3ef]">{text}</code>
      <button
        type="button"
        onClick={async () => {
          try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* clipboard blocked */ }
        }}
        className="shrink-0 border-l border-white/10 px-4 text-[14px] font-semibold text-white/85 transition-colors hover:bg-white/5 hover:text-white"
        aria-live="polite"
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

export function OsIcon({ os, className }: { os: Os; className?: string }) {
  return os === "mac" ? (
    <svg viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="4" width="14" height="9.5" rx="1.6" />
      <path d="M1.5 16h17" strokeLinecap="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 20 20" className={className} fill="currentColor" aria-hidden>
      <path d="M2.5 4.2 8.6 3.4v6H2.5zM9.6 3.3l7.9-1v7.1H9.6zM2.5 10.4h6.1v6.1l-6.1-.8zM9.6 10.4h7.9v7.3l-7.9-1.1z" />
    </svg>
  );
}
