"use client";
import { useState } from "react";
import type { PowerAction } from "@macremote/protocol";
import { request } from "@/lib/remote";
import { feedback } from "@/lib/feedback";
import { computerName, useDesktopOs } from "@/lib/os";
import { Icon, type IconName } from "../Icon";
import { PanelScroll, Pressable, Sheet, cx, toast } from "../ui";

type PowerItem = { a: PowerAction; label: string; icon: IconName; confirm?: string; danger?: boolean };
const actions = (pc: string): PowerItem[] => [
  { a: "lock", label: "Lock screen", icon: "lock" },
  { a: "displaysleep", label: "Display off", icon: "display" },
  { a: "sleep", label: "Sleep", icon: "moon", confirm: `Put your ${pc} to sleep? The remote will disconnect until it wakes.` },
  { a: "restart", label: "Restart", icon: "restart", confirm: `Restart your ${pc}? Apps with unsaved changes may ask to save.`, danger: true },
  { a: "shutdown", label: "Shut down", icon: "power", confirm: `Shut down your ${pc}? You’ll need to turn it on by hand.`, danger: true },
];

export function PowerPanel() {
  const [pending, setPending] = useState<PowerItem | null>(null);
  const os = useDesktopOs();
  const ACTIONS = actions(computerName(os));

  const run = async (a: PowerAction, label: string) => {
    try {
      await request("power", { action: a });
      toast(`${label} sent`);
    } catch (e) {
      feedback("error");
      toast((e as Error).message);
    }
  };

  return (
    <PanelScroll>
      <div className="grid grid-cols-2 gap-3">
        {ACTIONS.map((x) => (
          <Pressable
            key={x.a}
            onPress={() => (x.confirm ? setPending(x) : run(x.a, x.label))}
            className={cx("flex min-h-28 flex-col items-center justify-center gap-2 rounded-[28px] bg-surface", x.danger && "text-danger")}
          >
            <Icon name={x.icon} size={30} />
            <span className="text-[16px] font-semibold">{x.label}</span>
          </Pressable>
        ))}
      </div>
      {os === "mac" && <p className="mt-4 px-1 text-[13px] text-fg-2">Restart and shut down ask macOS through System Events; the first time, macOS asks you to allow the agent to control it.</p>}

      <Sheet open={!!pending} onClose={() => setPending(null)} title={pending?.label}>
        {pending && (
          <>
            <p className="mb-4 text-center text-[16px] text-fg-2">{pending.confirm}</p>
            <div className="space-y-2">
              <button
                type="button"
                className={cx("pressable control min-h-12 w-full rounded-[20px] font-semibold text-white", pending.danger ? "bg-danger" : "bg-accent")}
                onClick={() => { void run(pending.a, pending.label); setPending(null); }}
              >
                {pending.label}
              </button>
              <button type="button" className="pressable control min-h-12 w-full rounded-[20px] bg-surface-2 font-semibold" onClick={() => setPending(null)}>Cancel</button>
            </div>
          </>
        )}
      </Sheet>
    </PanelScroll>
  );
}
