"use client";
import { useEffect, useState } from "react";
import { sendKey } from "@/lib/remote";
import { useWakeLock } from "@/lib/wakelock";
import { Icon } from "../Icon";
import { Pressable, cx } from "../ui";

const fmt = (ms: number) => {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`;
};

// Arrow keys work in Keynote, PowerPoint, Google Slides, PDF viewers. "B" blacks the screen
// in Keynote / PowerPoint / Google Slides presentations.
export function PresenterPanel() {
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [startedAt, setStartedAt] = useState(0);
  const [black, setBlack] = useState(false);
  useWakeLock(true);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setElapsed(performance.now() - startedAt), 250);
    return () => clearInterval(t);
  }, [running, startedAt]);

  const toggleTimer = () => {
    if (running) { setRunning(false); setElapsed(performance.now() - startedAt); }
    else { setStartedAt(performance.now() - elapsed); setRunning(true); }
  };

  return (
    <div className="panel-in flex h-full flex-col gap-3 p-3">
      <div className="flex shrink-0 items-center justify-between gap-2 rounded-2xl bg-surface px-4 py-2 shadow-[var(--shadow)]">
        <button type="button" onClick={toggleTimer} className="control flex items-center gap-2">
          <Icon name="timer" size={22} className={running ? "text-accent" : "text-fg-2"} />
          <span className="text-[30px] font-semibold tabular-nums tracking-tight">{fmt(elapsed)}</span>
        </button>
        <div className="flex gap-2">
          <button type="button" onClick={toggleTimer} className="control min-h-10 rounded-full bg-accent px-4 text-[14px] font-semibold text-white">{running ? "Pause" : elapsed ? "Resume" : "Start"}</button>
          <button type="button" onClick={() => { setRunning(false); setElapsed(0); }} className="control min-h-10 rounded-full bg-surface-2 px-4 text-[14px] font-semibold">Reset</button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 landscape:flex-row-reverse">
        <Pressable label="Next slide" onPress={() => sendKey({ k: "right" })} className="flex flex-[2] flex-col items-center justify-center gap-2 rounded-3xl bg-accent text-white shadow-[var(--shadow)]">
          <Icon name="right" size={56} strokeWidth={2.4} />
          <span className="text-[18px] font-semibold">Next</span>
        </Pressable>
        <Pressable label="Previous slide" onPress={() => sendKey({ k: "left" })} className="flex flex-1 flex-col items-center justify-center gap-1 rounded-3xl bg-surface shadow-[var(--shadow)]">
          <Icon name="left" size={40} strokeWidth={2.2} />
          <span className="text-[15px] font-semibold">Previous</span>
        </Pressable>
      </div>

      <div className="grid shrink-0 grid-cols-3 gap-2">
        <Pressable onPress={() => { sendKey({ ch: "b" }); setBlack((b) => !b); }} className={cx("flex min-h-14 flex-col items-center justify-center rounded-2xl text-[12px] font-semibold shadow-[var(--shadow)]", black ? "bg-fg text-bg" : "bg-surface")}>
          <Icon name="square" size={20} /> {black ? "Unblack" : "Black screen"}
        </Pressable>
        <Pressable onPress={() => sendKey({ ch: "p" }, ["cmd", "opt"])} className="flex min-h-14 flex-col items-center justify-center rounded-2xl bg-surface text-[12px] font-semibold shadow-[var(--shadow)]">
          <Icon name="play" size={18} /> Start (Keynote)
        </Pressable>
        <Pressable onPress={() => { sendKey({ k: "esc" }); setBlack(false); }} className="flex min-h-14 flex-col items-center justify-center rounded-2xl bg-surface text-[12px] font-semibold shadow-[var(--shadow)]">
          <Icon name="x" size={20} /> End show
        </Pressable>
      </div>
    </div>
  );
}
