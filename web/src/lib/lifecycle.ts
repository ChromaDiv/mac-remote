"use client";
// App lifecycle: release held input when the app is hidden, reconnect instantly on resume.
import { clearMods, getTransport, releaseAll, sender } from "./remote";

type Listener = () => void;
const suspendListeners = new Set<Listener>();

/** Components with in-flight gestures (drag lock, three-finger drag) reset themselves here. */
export function onSuspend(fn: Listener): () => void {
  suspendListeners.add(fn);
  return () => suspendListeners.delete(fn);
}

let installed = false;

export function installLifecycle(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;

  const suspend = () => {
    for (const l of suspendListeners) l();
    sender.stopAll();
    releaseAll();
    clearMods(false); // the agent's release covers held modifiers
  };
  const resume = () => getTransport()?.resume();

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") suspend();
    else resume();
  });
  window.addEventListener("pagehide", suspend);
  window.addEventListener("pageshow", resume);
  window.addEventListener("online", () => getTransport()?.reconnectNow());
  window.addEventListener("focus", resume);
}
