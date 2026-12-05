"use client";
import { deviceName, platform } from "@/lib/device";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DesktopOs, Mod, MouseButton, NamedKey } from "@macremote/protocol";
import { desktopOs, useDesktopOs } from "@/lib/os";
import { GestureEngine, type SwipeDirection } from "@/lib/gestures";
import { buttonDown, buttonUp, click, getTransport, sendKey, sender } from "@/lib/remote";
import { onSuspend } from "@/lib/lifecycle";
import { settingsStore } from "@/lib/settings";
import { useStore } from "@/lib/store";
import { feedback, unlockAudio } from "@/lib/feedback";
import { useWakeLock } from "@/lib/wakelock";
import { Icon } from "../Icon";
import { ModifierBar } from "./KeyboardPanel";
import { capture, cx, toast } from "../ui";
import { GlassSurface } from "../glassyui/glass-surface";

type Ripple = { id: number; x: number; y: number };

export function TrackpadPanel() {
  const settings = useStore(settingsStore);
  const [air, setAir] = useState(false);
  const wake = useWakeLock(settings.keepAwake);
  const left = settings.leftHanded;

  return (
    <div className="panel-in flex h-full flex-col gap-2.5 px-3 pt-1 pb-[calc(var(--tabbar-space)+12px)] landscape:flex-row">
      <div className={cx("flex min-h-0 flex-1 gap-2.5", left && "flex-row-reverse")}>
        {air ? <AirSurface /> : <Surface />}
        {settings.showScrollStrip && <ScrollStrip />}
      </div>
      <div className="flex shrink-0 flex-col gap-2.5 landscape:w-[42%]">
        {settings.showMouseButtons && <MouseButtons leftHanded={left} />}
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1"><ModifierBar compact /></div>
          <button
            type="button"
            onClick={() => setAir((a) => !a)}
            className={cx("pressable control flex h-11 shrink-0 items-center gap-1.5 rounded-[14px] px-3.5 text-[13px] font-semibold", air ? "bg-accent text-white" : "bg-surface")}
          >
            <Icon name="air" size={20} /> Air
          </button>
        </div>
        {settings.keepAwake && wake === "error" && <p className="px-1 text-[12px] text-fg-2">{platform() === "ios" ? "Couldn’t keep the screen awake. iOS blocks it in Low Power Mode." : "Couldn’t keep the screen awake. Battery Saver may be blocking it."}</p>}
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

const HINT_KEY = "macremote.trackpadHintSeen.v2"; // v2: shown again for the three-finger swipes

/**
 * A soft light under each finger. Updated straight on the DOM from pointer events (no React
 * re-render per move), so it tracks at full frame rate.
 */
function useTouchGlow() {
  const layer = useRef<HTMLDivElement>(null);
  const glows = useRef(new Map<number, HTMLSpanElement>());
  const place = (el: HTMLSpanElement, x: number, y: number) => { el.style.transform = `translate3d(${x}px, ${y}px, 0)`; };
  return {
    layer,
    down(id: number, x: number, y: number) {
      const host = layer.current;
      if (!host) return;
      const el = document.createElement("span");
      el.className = "touch-glow";
      place(el, x, y);
      host.appendChild(el);
      glows.current.set(id, el);
    },
    move(id: number, x: number, y: number) {
      const el = glows.current.get(id);
      if (el) place(el, x, y);
    },
    up(id: number) {
      const el = glows.current.get(id);
      if (!el) return;
      glows.current.delete(id);
      el.style.opacity = "0";
      setTimeout(() => el.remove(), 300);
    },
  };
}

const gestures = (os: DesktopOs): [string, string][] => [
  ["Tap", "Click"],
  ["Two-finger tap", "Right-click"],
  ["Two fingers", "Scroll"],
  ["Pinch", "Zoom"],
  ["3 fingers ← →", os === "windows" ? "Switch desktop" : "Switch Space"],
  ["3 fingers ↑", os === "windows" ? "Task View" : "Mission Control"],
  ["3 fingers ↓", os === "windows" ? "Show desktop" : "App Exposé"],
  ["Double-tap & hold", "Drag"],
];

/**
 * MacBook three-finger swipes, as the Mac's default Mission Control shortcuts. Swiping left
 * reveals the Space to the right, like on a trackpad.
 */
type Swipe = { k?: NamedKey; ch?: string; mods: Mod[]; label: string };
const SWIPES: Record<SwipeDirection, Swipe> = {
  left: { k: "right", mods: ["ctrl"], label: "Next Space" },
  right: { k: "left", mods: ["ctrl"], label: "Previous Space" },
  up: { k: "up", mods: ["ctrl"], label: "Mission Control" },
  down: { k: "down", mods: ["ctrl"], label: "App Exposé" },
};
/** Windows' own touchpad gestures: virtual desktops, Task View, show desktop. */
const WIN_SWIPES: Record<SwipeDirection, Swipe> = {
  left: { k: "right", mods: ["win", "ctrl"], label: "Next desktop" },
  right: { k: "left", mods: ["win", "ctrl"], label: "Previous desktop" },
  up: { k: "tab", mods: ["win"], label: "Task View" },
  down: { ch: "d", mods: ["win"], label: "Show desktop" },
};

function Surface() {
  const ref = useRef<HTMLDivElement>(null);
  const os = useDesktopOs();
  const { ripples, add } = useRipples();
  const glow = useTouchGlow();
  // The gesture guide shows until the trackpad is first used, then stays out of the way.
  const [hint, setHint] = useState(() => {
    try { return localStorage.getItem(HINT_KEY) !== "1"; } catch { return true; }
  });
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
        pinch: (dir) => { sendKey({ ch: dir > 0 ? "=" : "-" }, ["cmd"]); feedback("tick"); }, // Ctrl +/- on Windows
        touchStart: () => sender.scrollStart(),
        swipe: (dir) => {
          const s = (desktopOs() === "windows" ? WIN_SWIPES : SWIPES)[dir];
          sendKey({ k: s.k, ch: s.ch }, s.mods);
          feedback("click");
          toast(s.label);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const threeFinger = useStore(settingsStore, (st) => st.threeFinger);
  useEffect(() => { engine.cfg.threeFinger = threeFinger ?? "swipe"; }, [engine, threeFinger]);
  useEffect(() => onSuspend(() => engine.reset()), [engine]);
  useEffect(() => () => engine.reset(), [engine]);

  const local = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  return (
    <GlassSurface
      ref={ref}
      preset="standard"
      className="control no-touch relative min-h-0 flex-1 rounded-[32px]"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        capture(ref.current, e.pointerId);
        unlockAudio();
        if (hint) {
          setHint(false);
          try { localStorage.setItem(HINT_KEY, "1"); } catch { /* private mode */ }
        }
        lastPos.current = local(e);
        glow.down(e.pointerId, lastPos.current.x, lastPos.current.y);
        engine.down(e.pointerId, e.clientX, e.clientY, e.timeStamp);
      }}
      onPointerMove={(e) => {
        // Coalesced events give the full-resolution path when the browser batches moves.
        const events = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [];
        if (events.length > 1) for (const ce of events) engine.move(e.pointerId, ce.clientX, ce.clientY, ce.timeStamp);
        else engine.move(e.pointerId, e.clientX, e.clientY, e.timeStamp);
        const p = local(e);
        glow.move(e.pointerId, p.x, p.y);
      }}
      onPointerUp={(e) => { lastPos.current = local(e); glow.up(e.pointerId); engine.up(e.pointerId, e.timeStamp); }}
      onPointerCancel={(e) => { glow.up(e.pointerId); engine.up(e.pointerId, e.timeStamp, true); }}
    >
      <div className="pad-dots pointer-events-none absolute inset-0" aria-hidden />
      <div ref={glow.layer} className="pointer-events-none absolute inset-0" aria-hidden />
      {ripples.map((r) => <span key={r.id} className="ripple" style={{ left: r.x, top: r.y }} />)}
      {hint && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-5 px-5 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-accent/[0.12] text-accent shadow-[inset_0_0_0_0.5px_color-mix(in_srgb,var(--accent)_30%,transparent)]">
            <Icon name="hand" size={28} />
          </div>
          <div className="grid w-full max-w-[300px] grid-cols-2 gap-2">
            {gestures(os).map(([g, a]) => (
              <div key={g} className="rounded-[14px] bg-surface-2/60 px-3 py-2 text-left shadow-[inset_0_0_0_0.5px_var(--hairline)]">
                <div className="text-[13px] font-semibold text-fg">{a}</div>
                <div className="text-[12px] text-fg-2">{g}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </GlassSurface>
  );
}

/** Vertical scroll strip: drag to scroll with momentum. */
function ScrollStrip() {
  const st = useRef({ id: -1, y: 0 });
  return (
    <GlassSurface
      preset="standard"
      className="control no-touch relative flex w-11 shrink-0 flex-col items-center justify-between rounded-[22px] py-3 text-fg-2"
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
      <Icon name="up" size={20} />
      <div className="flex flex-col gap-[7px]">{[0, 1, 2, 3, 4, 5, 6].map((i) => <span key={i} className="h-[3px] w-4 rounded-full bg-fg-2/25" />)}</div>
      <Icon name="down" size={20} />
    </GlassSurface>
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
    <div className="control no-touch keycap flex h-[60px] overflow-hidden rounded-[22px] landscape:h-24">
      {order.map((b, i) => (
        <div
          key={b}
          role="button"
          aria-label={`${b} mouse button`}
          className={cx(
            "flex items-center justify-center text-[13px] font-semibold transition-[background-color,color] duration-100",
            b === "middle" ? "w-14" : "flex-1",
            i > 0 && "border-l border-line",
            locked === b ? "accent-fill text-white" : pressed === b ? "bg-[var(--key-pressed)] text-fg" : "text-fg-2",
          )}
          onPointerDown={(e) => { capture(e.currentTarget, e.pointerId); down(b); }}
          onPointerUp={() => up(false)}
          onPointerCancel={() => up(true)}
        >
          {locked === b
            ? <span className="flex items-center gap-1"><Icon name="lock" size={14} />Locked</span>
            : b === "middle" ? <span className="h-1.5 w-1.5 rounded-full bg-current opacity-60" /> : b === "left" ? "Left" : "Right"}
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
      <div className="flex flex-1 flex-col items-center justify-center gap-4 card rounded-[30px] p-6 text-center">
        <Icon name="air" size={36} />
        <p className="text-[16px] text-fg-2">Air mouse uses your {deviceName()}’s gyroscope to move the pointer.</p>
        <button type="button" className="pressable control min-h-[52px] rounded-[18px] bg-accent px-6 font-semibold text-white" onClick={request}>Enable motion access</button>
      </div>
    );
  }
  if (perm === "denied") {
    return <Notice title="Motion access denied" text="Close the app completely and reopen it to be asked again. iOS only remembers the choice for this session." />;
  }

  return (
    <div
      className={cx("control no-touch flex flex-1 select-none flex-col items-center justify-center gap-3 rounded-[30px] text-center transition-colors", active ? "accent-fill text-white" : "pad-surface text-fg-2")}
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
      <p className="text-[17px] font-semibold">{active ? "Aiming…" : "Hold to aim · tap to click"}</p>
      <p className="max-w-[16rem] text-[13px] opacity-80">Point the top of your phone at the screen. The pointer only moves while you hold.</p>
      {!getTransport()?.isOpen && <p className="text-[13px] opacity-70">Not connected</p>}
    </div>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 card rounded-[30px] p-6 text-center">
      <p className="text-[17px] font-semibold">{title}</p>
      <p className="text-[15px] text-fg-2">{text}</p>
    </div>
  );
}
