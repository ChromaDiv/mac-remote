"use client";
// What phone the app runs on, so text and install steps match it (iPhone, iPad or Android).
// Only called after mount (the app renders nothing until its stores load), so no SSR mismatch.

export type Platform = "ios" | "android" | "mac" | "windows" | "other";

export function platform(): Platform {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "android";
  if (/Windows NT/.test(ua)) return "windows";
  if (/iPhone|iPad|iPod/.test(ua)) return "ios";
  // iPadOS reports "Macintosh" but has touch.
  if (/Macintosh/.test(ua)) return navigator.maxTouchPoints > 1 ? "ios" : "mac";
  return "other";
}

/** "iPhone", "iPad" or "phone": the word used in labels such as "Keep iPhone awake". */
export function deviceName(): string {
  if (typeof navigator === "undefined") return "phone";
  const ua = navigator.userAgent;
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/iPhone|iPod/.test(ua)) return "iPhone";
  return /Android/i.test(ua) && !/Mobile/i.test(ua) ? "tablet" : "phone";
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return matchMedia("(display-mode: standalone)").matches || !!(navigator as unknown as { standalone?: boolean }).standalone;
}

// ---- Install prompt (Chrome / Android) ------------------------------------------------------
// Chrome fires beforeinstallprompt once, possibly before React mounts, so it's captured at
// module load (this module is imported by the app entry) and kept for the Install button.

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // show our own button instead of the mini-infobar
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => { deferred = null; notify(); });
}

export function canInstall(): boolean {
  return deferred !== null;
}

export function onInstallChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Shows Chrome's install dialog. Returns true if the user installed the app. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null;
  notify();
  await e.prompt();
  const { outcome } = await e.userChoice;
  return outcome === "accepted";
}

/** Short vibration on Android (iOS web apps can't vibrate; there it's a no-op). */
export function vibrate(ms: number | number[]): void {
  try { navigator.vibrate?.(ms); } catch { /* not allowed before a user gesture */ }
}

export const canVibrate = (): boolean => typeof navigator !== "undefined" && typeof navigator.vibrate === "function" && platform() === "android";
