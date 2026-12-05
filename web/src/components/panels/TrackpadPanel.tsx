"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseButton } from "@macremote/protocol";
import { GestureEngine } from "@/lib/gestures";
import { buttonDown, buttonUp, click, getTransport, sendKey, sender } from "@/lib/remote";
import { onSuspend } from "@/lib/lifecycle";
import { settingsStore } from "@/lib/settings";
import { useStore } from "@/lib/store";
import { feedback, unlockAudio } from "@/lib/feedback";
import { useWakeLock } from "@/lib/wakelock";
import { Icon } from "../Icon";
import { ModifierBar } from "./KeyboardPanel";
import { capture, cx, toast } from "../ui";

type Ripple = { id: number; x: number; y: number };

export function TrackpadPanel() {
  const settings = useStore(settingsStore);
  const [air, setAir] = useState(false);
  const wake = useWakeLock(settings.keepAwake);
  const left = settings.leftHanded;

  return (
    <div className="panel-in flex h-full flex-col gap-2 p-2 landscape:flex-row">
      <div className={cx("flex min-h-0 flex-1 gap-2", left && "flex-row-reverse")}>
        {air ? <AirSurface /> : <Surface />}
        {settings.showScrollStrip && <ScrollStrip />}
      </div>
      <div className="flex shrink-0 flex-col gap-2 landscape:w-[42%]">
        {settings.showMouseButtons && <MouseButtons leftHanded={left} />}
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1"><ModifierBar compact /></div>
          <button
            type="button"
            onClick={() => setAir((a) => !a)}
            className={cx("control flex h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold", air ? "bg-accent text-white" : "bg-surface shadow-[var(--shadow)]")}
          >
            <Icon name="air" size={18} /> Air
          </button>
        </div>
        {settings.keepAwake && wake === "error" && <p className="px-1 text-[11px] text-fg-2">Keep-awake isn’t available in this iOS version.</p>}
      </div>
    </div>
  );
}

function useRipples() {
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const n = useRef(0);
  const add = (x: number, y: number) => {
    const id = ++n.current;
    setRipples((r) => [...r.slice(-4), { id, x, y }]);
    setTimeout(() => setRipples((r) => r.filter((q) => q.id !== id)), 400);
  };
  return { ripples, add };
}

function Surface() {
  const ref = useRef<HTMLDivElement>(null);
  const { ripples, add } = useRipples();
  const [hint, setHint] = useState(true);
  const lastPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const engine = useMemo(
    () =>
      new GestureEngine({
        move: (dx, dy, dt) => sender.addMove(dx, dy, dt),
        scrollStart: () => sender.scrollStart(),
        scroll: (dx, dy, t) => sender.addScroll(dx, dy, t),
        scrollEnd: (t) => sender.scrollEnd(t),
        click: (b) => {
          click(b);
          feedback("click");
          add(lastPos.current.x, lastPos.current.y);
        },
        press: (b) => { buttonDown(b, true); feedback("lock"); },
        release: (b) => buttonUp(b),
        pinch: (dir) => { sendKey({ ch: dir > 0 ? "=" : "-" }, ["cmd"]); feedback("tick"); },
        touchStart: () => sender.scrollStart(),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => onSuspend(() => engine.reset()), [engine]);
  useEffect(() => () => engine.reset(), [engine]);

  const local = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  return (
    <div
      ref={ref}
      className="control no-touch pad-grid relative min-h-0 flex-1 overflow-hidden rounded-3xl shadow-[var(--shadow)]"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        capture(ref.current, e.pointerId);
        unlockAudio();
        setHint(false);
        lastPos.current = local(e);
        engine.down(e.pointerId, e.clientX, e.clientY, e.timeStamp);
      }}
      onPointerMove={(e) => {
        // Coalesced events give the full-resolution path when the browser batches moves.
        const events = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [];
        if (events.length > 1) for (const ce of events) engine.move(e.pointerId, ce.clientX, ce.clientY, ce.timeStamp);
        else engine.move(e.pointerId, e.clientX, e.clientY, e.timeStamp);
      }}
      onPointerUp={(e) => { lastPos.current = local(e); engine.up(e.pointerId, e.timeStamp); }}
      onPointerCancel={(e) => engine.up(e.pointerId, e.timeStamp, true)}
    >
      {ripples.map((r) => <span key={r.id} className="ripple" style={{ left: r.x, top: r.y }} />)}
      {hint && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 text-center text-[13px] text-fg-2">
          <Icon name="hand" size={30} />
          <p>Tap to click · two-finger tap = right click</p>
          <p>Two fingers to scroll · pinch to zoom · three to drag</p>
          <p>Double-tap and hold to drag</p>
        </div>
      )}
    </div>
  );
}

/** Vertical scroll strip: drag to scroll with momentum. */
function ScrollStrip() {
  const st = useRef({ id: -1, y: 0 });
  return (
    <div
      className="control no-touch relative flex w-12 shrink-0 flex-col items-center justify-between rounded-3xl bg-surface py-3 text-fg-2 shadow-[var(--shadow)]"
      onPointerDown={(e) => {
        capture(e.currentTarget, e.pointerId);
        st.current = { id: e.pointerId, y: e.clientY };
        sender.scrollStart();
      }}
      onPointerMove={(e) => {
        if (e.pointerId !== st.current.id) return;
        const dy = e.clientY - st.current.y;
        st.current.y = e.clientY;
        sender.addScroll(0, dy * 1.5, e.timeStamp);
      }}
      onPointerUp={(e) => { if (e.pointerId === st.current.id) { st.current.id = -1; sender.scrollEnd(e.timeStamp); } }}
      onPointerCancel={() => { st.current.id = -1; }}
    >
      <Icon name="up" size={18} />
      <div className="flex flex-col gap-1.5">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="h-1 w-5 rounded-full bg-surface-3" />)}</div>
      <Icon name="down" size={18} />
    </div>
  );
}

/**
 * Left / middle / right buttons. Press = down, release = up (so you can hold a button and
 * drag on the trackpad). Hold for over a second to lock it pressed; tap again to release.
 */
function MouseButtons({ leftHanded }: { leftHanded: boolean }) {
  const [locked, setLocked] = useState<MouseButton | null>(null);
  const [pressed, setPressed] = useState<MouseButton | null>(null);
  const st = useRef<{ b: MouseButton; t: number; timer: ReturnType<typeof setTimeout> | null; wasLocked: boolean } | null>(null);

  useEffect(() => onSuspend(() => { setLocked(null); setPressed(null); }), []);

  const down = (b: MouseButton) => {
    unlockAudio();
    feedback("click");
    setPressed(b);
    const wasLocked = locked === b;
    if (!wasLocked) buttonDown(b);
    const timer = wasLocked ? null : setTimeout(() => { setLocked(b); feedback("lock"); toast(`${b[0].toUpperCase()}${b.slice(1)} button locked — tap to release`); }, 1000);
    st.current = { b, t: performance.now(), timer, wasLocked };
  };
  const up = (cancelled: boolean) => {
    const s = st.current;
    st.current = null;
    setPressed(null);
    if (!s) return;
    if (s.timer) clearTimeout(s.timer);
    if (s.wasLocked) { buttonUp(s.b); setLocked(null); return; }
    const held = performance.now() - s.t;
    if (held >= 1000 && !cancelled) return; // now locked: keep it pressed
    buttonUp(s.b);
  };

  const order: MouseButton[] = leftHanded ? ["right", "middle", "left"] : ["left", "middle", "right"];
  return (
    <div className="control no-touch flex h-16 gap-2 landscape:h-24">
      {order.map((b) => (
        <div
          key={b}
          role="button"
          aria-label={`${b} mouse button`}
          className={cx(
            "pressable flex items-center justify-center rounded-2xl text-[13px] font-semibold shadow-[var(--shadow)]",
            b === "middle" ? "w-16" : "flex-1",
            locked === b ? "bg-accent text-white" : "bg-surface text-fg-2",
          )}
          data-pressed={pressed === b}
          onPointerDown={(e) => { capture(e.currentTarget, e.pointerId); down(b); }}
          onPointerUp={() => up(false)}
          onPointerCancel={() => up(true)}
        >
          {locked === b ? <span className="flex items-center gap-1"><Icon name="lock" size={14} />Locked</span> : b === "middle" ? "•" : b === "left" ? "Left" : "Right"}
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------ air mouse

type MotionPerm = "unknown" | "granted" | "denied" | "unsupported";

function AirSurface() {
  const air = useStore(settingsStore, (s) => s.airSensitivity);
  const [perm, setPerm] = useState<MotionPerm>("unknown");
  const [active, setActive] = useState(false);
  const activeRef = useRef(false);
  const touch = useRef({ id: -1, t: 0 });

  useEffect(() => {
    if (typeof DeviceMotionEvent === "undefined") { setPerm("unsupported"); return; }
    const needsPrompt = typeof (DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission === "function";
    if (!needsPrompt) setPerm("granted");
  }, []);

  useEffect(() => {
    if (perm !== "granted") return;
    const DEAD = 1.5; // deg/s: ignore hand tremor and gyro drift
    const onMotion = (e: DeviceMotionEvent) => {
      if (!activeRef.current || !e.rotationRate) return;
      const { alpha, beta, gamma } = e.rotationRate; // deg/s around z, x, y
      const dt = e.interval > 0 && e.interval < 1 ? e.interval : 1 / 60; // iOS reports seconds
      const yaw = alpha ?? 0, pitch = beta ?? 0, roll = gamma ?? 0;
      // Pointing the top of the phone at the screen: turning left/right rotates around z
      // (and y when held upright), tilting up/down rotates around x.
      const h = Math.abs(yaw) > Math.abs(roll) ? yaw : roll;
      const gain = 14 * air;
      const dx = Math.abs(h) > DEAD ? -h * dt * gain : 0;
      const dy = Math.abs(pitch) > DEAD ? -pitch * dt * gain : 0;
      if (dx || dy) sender.addRawMove(dx, dy);
    };
    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, [perm, air]);

  useEffect(() => onSuspend(() => { activeRef.current = false; setActive(false); }), []);

  const request = async () => {
    try {
      const res = await (DeviceMotionEvent as unknown as { requestPermission: () => Promise<string> }).requestPermission();
      setPerm(res === "granted" ? "granted" : "denied");
    } catch {
      setPerm("denied");
    }
  };

  if (perm === "unsupported") {
    return <Notice title="Motion sensors unavailable" text="This device or browser doesn't expose the gyroscope." />;
  }
  if (perm === "unknown") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-3xl bg-surface p-6 text-center shadow-[var(--shadow)]">
        <Icon name="air" size={36} />
        <p className="text-[15px] text-fg-2">Air mouse uses your iPhone’s gyroscope to move the pointer.</p>
        <button type="button" className="control min-h-12 rounded-2xl bg-accent px-6 font-semibold text-white" onClick={request}>Enable motion access</button>
      </div>
    );
  }
  if (perm === "denied") {
    return <Notice title="Motion access denied" text="Close the app completely and reopen it to be asked again. iOS only remembers the choice for this session." />;
  }

  return (
    <div
      className={cx("control no-touch flex flex-1 select-none flex-col items-center justify-center gap-3 rounded-3xl text-center shadow-[var(--shadow)] transition-colors", active ? "bg-accent text-white" : "bg-surface text-fg-2")}
      onPointerDown={(e) => {
        capture(e.currentTarget, e.pointerId);
        touch.current = { id: e.pointerId, t: performance.now() };
        activeRef.current = true;
        setActive(true);
      }}
      onPointerUp={(e) => {
        if (e.pointerId !== touch.current.id) return;
        activeRef.current = false;
        setActive(false);
        if (performance.now() - touch.current.t < 220) { click("left"); feedback("click"); }
      }}
      onPointerCancel={() => { activeRef.current = false; setActive(false); }}
    >
      <Icon name="air" size={40} />
      <p className="text-[16px] font-semibold">{active ? "Aiming…" : "Hold to aim · tap to click"}</p>
      <p className="max-w-[16rem] text-[13px] opacity-80">Point the top of your phone at the screen. The pointer only moves while you hold.</p>
      {!getTransport()?.isOpen && <p className="text-[12px] opacity-70">Not connected</p>}
    </div>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-3xl bg-surface p-6 text-center shadow-[var(--shadow)]">
      <p className="text-[16px] font-semibold">{title}</p>
      <p className="text-[14px] text-fg-2">{text}</p>
    </div>
  );
}
