"use client";
// Feedback without vibration (iOS web apps cannot vibrate): optional short WebAudio ticks.
// Visual feedback lives in components (ripples, pressed states). Note: iOS silences WebAudio
// when the ring/silent switch is set to silent.
import { settingsStore } from "./settings";

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

type Kind = "tick" | "click" | "error" | "lock";
const TONES: Record<Kind, [number, number, number]> = {
  // frequency, duration (s), gain
  tick: [1800, 0.012, 0.05],
  click: [1200, 0.02, 0.08],
  lock: [700, 0.05, 0.08],
  error: [220, 0.08, 0.08],
};

export function feedback(kind: Kind = "tick"): void {
  if (!settingsStore.get().sound) return;
  const a = audio();
  if (!a) return;
  const [freq, dur, gain] = TONES[kind];
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = "square";
  osc.frequency.value = freq;
  g.gain.setValueAtTime(gain, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
  osc.connect(g).connect(a.destination);
  osc.start();
  osc.stop(a.currentTime + dur + 0.01);
}

/** Must be called from a user gesture once, so later sounds are allowed on iOS. */
export function unlockAudio(): void {
  if (settingsStore.get().sound) audio();
}
