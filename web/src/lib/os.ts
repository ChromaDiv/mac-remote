"use client";
// Which kind of computer the phone controls. The agent says so in its welcome message; the last
// answer is remembered so labels are right before the connection opens.
import type { DesktopOs } from "@macremote/protocol";
import { createStore, useStore } from "./store";

export const osStore = createStore<{ os: DesktopOs }>({ os: "mac" }, "macremote.os.v1");

export function useDesktopOs(): DesktopOs {
  return useStore(osStore, (s) => s.os);
}

export const desktopOs = (): DesktopOs => osStore.get().os;

/** "Mac" or "PC", for labels such as "Copy to Mac". */
export const computerName = (os: DesktopOs = desktopOs()): string => (os === "windows" ? "PC" : "Mac");

export function useComputerName(): string {
  return computerName(useDesktopOs());
}
