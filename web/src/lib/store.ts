"use client";
import { useSyncExternalStore } from "react";

export interface Store<T> {
  get(): T;
  set(patch: Partial<T> | ((s: T) => Partial<T>)): void;
  subscribe(fn: () => void): () => void;
}

export function safeRead(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function safeWrite(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* private mode / quota: settings just won't persist */ }
}

/** Tiny observable store; optionally persisted to localStorage (merged over defaults). */
export function createStore<T extends object>(initial: T, persistKey?: string): Store<T> {
  let state = initial;
  let hydrated = false;
  const listeners = new Set<() => void>();

  const hydrate = () => {
    if (hydrated || !persistKey || typeof window === "undefined") return;
    hydrated = true;
    const raw = safeRead(persistKey);
    if (raw) {
      try { state = { ...initial, ...JSON.parse(raw) }; } catch { /* corrupt: keep defaults */ }
    }
  };

  return {
    get() { hydrate(); return state; },
    set(patch) {
      hydrate();
      const p = typeof patch === "function" ? patch(state) : patch;
      state = { ...state, ...p };
      if (persistKey) safeWrite(persistKey, JSON.stringify(state));
      for (const l of listeners) l();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export function useStore<T extends object>(store: Store<T>): T;
export function useStore<T extends object, U>(store: Store<T>, select: (s: T) => U): U;
export function useStore<T extends object, U>(store: Store<T>, select?: (s: T) => U): T | U {
  const get = () => (select ? select(store.get()) : store.get());
  return useSyncExternalStore(store.subscribe, get, get);
}
