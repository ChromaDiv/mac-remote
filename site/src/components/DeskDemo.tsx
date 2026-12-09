"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type Tab = "trackpad" | "media";
type Finger = { x: number; y: number; tap: number } | null;

const CLIP_SECONDS = 160;
const GAIN = 1.9;
const APPS = [
  { id: "notes", name: "Notes", bg: "#f5c84c", glyph: "M5 4h10v12H5z M7.5 8h5 M7.5 11h5" },
  { id: "music", name: "Music", bg: "#f2465e", glyph: "M8 14.5a1.8 1.8 0 1 1-1.8-1.8H8V5l6-1.4v8.9a1.8 1.8 0 1 1-1.8-1.8H14" },
  { id: "player", name: "Player", bg: "#0a84ff", glyph: "M7.5 5.5v9l7-4.5z" },
  { id: "files", name: "Files", bg: "#56b8e8", glyph: "M4 6.5h5l1.5 1.5H16v7.5H4z" },
  { id: "mail", name: "Mail", bg: "#3ab865", glyph: "M4 6h12v8.5H4z M4 6.5l6 4.5 6-4.5" },
] as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The hero: a desk mat with a screen and a phone. Dragging on the phone moves the pointer on
 * the screen, a tap clicks whatever is under it, and the Media tab works the little player.
 */
export function DeskDemo() {
  const screenRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const pos = useRef({ x: 0.28, y: 0.72 });
  const hovered = useRef<HTMLElement | null>(null);
  const interacted = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(38);
  const [volume, setVolume] = useState(0.6);
  const [hudAt, setHudAt] = useState(0);
  const [front, setFront] = useState<"player" | "notes">("player");
  const [frontName, setFrontName] = useState("Player");
  const [bounce, setBounce] = useState<string | null>(null);
  const [ripple, setRipple] = useState<{ id: number; x: number; y: number } | null>(null);
  const [tab, setTab] = useState<Tab>("trackpad");
  const [finger, setFinger] = useState<Finger>(null);
  const [hint, setHint] = useState(false);

  // The clip plays in real time.
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setTime((s) => (s + 0.25) % CLIP_SECONDS), 250);
    return () => clearInterval(t);
  }, [playing]);

  // Volume HUD fades after a moment.
  const [hudVisible, setHudVisible] = useState(false);
  useEffect(() => {
    if (!hudAt) return;
    setHudVisible(true);
    const t = setTimeout(() => setHudVisible(false), 1100);
    return () => clearTimeout(t);
  }, [hudAt]);

  const targetAt = useCallback((): HTMLElement | null => {
    const s = screenRef.current?.getBoundingClientRect();
    if (!s) return null;
    const el = document.elementFromPoint(s.left + pos.current.x * s.width, s.top + pos.current.y * s.height);
    const t = el?.closest<HTMLElement>("[data-act]") ?? null;
    return t && screenRef.current!.contains(t) ? t : null;
  }, []);

  const paint = useCallback(() => {
    const c = cursorRef.current;
    if (c) {
      c.style.left = `${pos.current.x * 100}%`;
      c.style.top = `${pos.current.y * 100}%`;
    }
    const t = targetAt();
    if (t !== hovered.current) {
      hovered.current?.removeAttribute("data-hover");
      t?.setAttribute("data-hover", "");
      hovered.current = t;
    }
  }, [targetAt]);

  useEffect(() => { paint(); }, [paint]);

  const moveBy = useCallback((dx: number, dy: number) => {
    const s = screenRef.current?.getBoundingClientRect();
    if (!s) return;
    pos.current.x = clamp(pos.current.x + (dx * GAIN) / s.width, 0, 0.985);
    pos.current.y = clamp(pos.current.y + (dy * GAIN) / s.height, 0, 0.97);
    paint();
  }, [paint]);

  const togglePlay = useCallback(() => setPlaying((p) => !p), []);
  const seek = useCallback((d: number) => setTime((s) => clamp(s + d, 0, CLIP_SECONDS - 1)), []);
  const changeVolume = useCallback((v: number) => { setVolume(clamp(v, 0, 1)); setHudAt(performance.now()); }, []);

  const click = useCallback(() => {
    setRipple({ id: performance.now(), x: pos.current.x, y: pos.current.y });
    const t = targetAt();
    const act = t?.dataset.act;
    if (!t || !act) return;
    if (act === "play") { togglePlay(); setFront("player"); setFrontName("Player"); }
    else if (act === "seek") {
      const r = t.getBoundingClientRect(), s = screenRef.current!.getBoundingClientRect();
      const px = s.left + pos.current.x * s.width;
      setTime(clamp((px - r.left) / r.width, 0, 0.995) * CLIP_SECONDS);
    } else if (act === "window:notes") { setFront("notes"); setFrontName("Notes"); }
    else if (act === "window:player") { setFront("player"); setFrontName("Player"); }
    else if (act.startsWith("dock:")) {
      const id = act.slice(5);
      const app = APPS.find((a) => a.id === id)!;
      setBounce(null);
      requestAnimationFrame(() => setBounce(id));
      setFrontName(app.name);
      if (id === "notes" || id === "player") setFront(id);
    }
  }, [targetAt, togglePlay]);

  // Opening moment: a finger drags the pointer to Play and taps it. Then it's your turn.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setHint(true); return; }
    let cancelled = false;
    const run = async () => {
      await sleep(900);
      const s = screenRef.current, btn = s?.querySelector<HTMLElement>("[data-intro-target]");
      if (cancelled || interacted.current || !s || !btn) return;
      const sr = s.getBoundingClientRect(), br = btn.getBoundingClientRect();
      const to = { x: (br.left + br.width / 2 - sr.left) / sr.width, y: (br.top + br.height / 2 - sr.top) / sr.height };
      const from = { ...pos.current };
      const f0 = { x: 0.32, y: 0.72 }, f1 = { x: 0.32 + (to.x - from.x) * 0.7, y: 0.72 + (to.y - from.y) * 0.7 };
      const t0 = performance.now(), ms = 1300;
      await new Promise<void>((done) => {
        const step = (now: number) => {
          if (cancelled || interacted.current) return done();
          const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
          pos.current = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
          setFinger({ x: f0.x + (f1.x - f0.x) * e, y: f0.y + (f1.y - f0.y) * e, tap: 0 });
          paint();
          if (k < 1) requestAnimationFrame(step); else done();
        };
        requestAnimationFrame(step);
      });
      if (cancelled || interacted.current) return;
      await sleep(250);
      setFinger((f) => (f ? { ...f, tap: performance.now() } : f));
      click();
      await sleep(700);
      if (!cancelled && !interacted.current) setFinger(null);
      setHint(true);
    };
    void run();
    return () => { cancelled = true; };
  }, [click, paint]);

  const takeOver = useCallback(() => {
    if (!interacted.current) { interacted.current = true; setHint(true); }
  }, []);

  const phone = (framed: boolean) => (
    <PhoneScreen
      framed={framed}
      tab={tab}
      onTab={(t) => { takeOver(); setTab(t); }}
      finger={finger}
      onFinger={setFinger}
      onMove={moveBy}
      onClick={click}
      onTakeOver={takeOver}
      playing={playing}
      time={time}
      volume={volume}
      onPlay={() => { takeOver(); togglePlay(); }}
      onSeek={(d) => { takeOver(); seek(d); }}
      onVolume={(v) => { takeOver(); changeVolume(v); }}
    />
  );

  const p = time / CLIP_SECONDS;
  return (
    <div className="relative">
      <div className="felt rounded-[28px] p-[5%] pb-[7%] shadow-[0_30px_60px_-30px_rgb(22_32_43/0.55)] sm:aspect-[4/3.1] sm:p-0">
        {/* Screen on a stand */}
        <div className="relative sm:absolute sm:left-[5%] sm:top-[8%] sm:w-[67%]">
          <div className="rounded-[14px] bg-[#1b2129] p-[1.6%] shadow-[0_18px_40px_-12px_rgb(0_0_0/0.55)] ring-1 ring-black/40">
            <div
              ref={screenRef}
              className="relative aspect-[16/10] cursor-none select-none overflow-hidden rounded-[8px] [container-type:inline-size]"
              style={{ background: "linear-gradient(165deg,#5d7f9e 0%,#9bb6c9 48%,#c9c2b6 100%)" }}
              aria-label="Demo computer screen"
              role="img"
            >
              <MenuBar name={frontName} />
              <NotesWindow front={front === "notes"} />
              <PlayerWindow front={front === "player"} playing={playing} time={time} volume={volume} p={p} />
              <Dock bounce={bounce} />
              <VolumeHud visible={hudVisible} volume={volume} />
              {ripple && (
                <span
                  key={ripple.id}
                  className="click-ripple pointer-events-none absolute h-[5cqw] w-[5cqw] rounded-full border-2 border-white/90"
                  style={{ left: `${ripple.x * 100}%`, top: `${ripple.y * 100}%` }}
                />
              )}
              <div ref={cursorRef} className="pointer-events-none absolute z-30 w-[2.7cqw] drop-shadow-[0_1px_1.5px_rgb(0_0_0/0.45)]" aria-hidden>
                <svg viewBox="0 0 20 28" className="w-full"><path d="M2 1.5v21.2l5.3-5.1 3.4 8 3.3-1.4-3.4-7.9h7.3z" fill="#111" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" /></svg>
              </div>
            </div>
          </div>
          <div className="mx-auto hidden h-[9%] w-[16%] bg-gradient-to-b from-[#8f99a3] to-[#b9c1c8] sm:block sm:h-12 [clip-path:polygon(12%_0,88%_0,100%_100%,0_100%)]" />
          <div className="mx-auto hidden h-2 w-[34%] rounded-full bg-[#aab3bb] shadow-[0_6px_10px_-4px_rgb(0_0_0/0.5)] sm:block" />
        </div>

        {/* Phone lying on the mat (from small tablets up) */}
        <div className="absolute bottom-[5%] right-[4.5%] hidden w-[26%] rotate-[-4deg] [container-type:inline-size] sm:block">
          <IPhone>{phone(true)}</IPhone>
        </div>

        {/* On a phone, your own screen is the trackpad */}
        <div className="mt-5 sm:hidden">
          <div className="relative h-[320px] overflow-hidden rounded-[24px] bg-[#141a21] ring-1 ring-white/10">{phone(false)}</div>
        </div>
      </div>

      <p className={`mt-4 text-[15px] text-slate transition-opacity duration-500 ${hint ? "opacity-100" : "opacity-0"}`} aria-live="polite">
        <span className="hidden sm:inline">Your turn: drag on the phone to move the pointer, tap to click. Try the Media tab too.</span>
        <span className="sm:hidden">Your turn: drag on the trackpad above, tap to click.</span>
      </p>
    </div>
  );
}

/** Sizes inside the iPhone mockup scale with the phone (cqw); the full-width panel on phones uses pixels. */
const SIZES = {
  framed: {
    header: "px-[7.5cqw] pt-[16.5cqw]",
    title: "text-[8.2cqw]",
    pill: "gap-[1.2cqw] px-[2.4cqw] py-[0.9cqw] text-[3.9cqw]",
    dot: "h-[1.8cqw] w-[1.8cqw]",
    body: "mx-[5.5cqw] mb-[4.5cqw] mt-[4cqw]",
    pad: "rounded-[6cqw]",
    finger: "h-[15cqw] w-[15cqw]",
    card: "rounded-[5cqw] p-[4.5cqw]",
    cardTitle: "text-[5cqw]",
    cardSub: "mt-[0.6cqw] text-[4.2cqw]",
    play: "h-[25cqw] w-[25cqw]",
    playIcon: "h-[10.5cqw] w-[10.5cqw]",
    round: "h-[16cqw] w-[16cqw]",
    roundIcon: "h-[8cqw] w-[8cqw]",
    volLabel: "mb-[2.5cqw] text-[4.2cqw]",
    tabs: "mx-[7.5cqw] mb-[10.5cqw] p-[1.1cqw] gap-[1cqw]",
    tab: "py-[2.3cqw] text-[4.6cqw]",
  },
  panel: {
    header: "px-5 pt-5",
    title: "text-[19px]",
    pill: "gap-1 px-2 py-0.5 text-[11px]",
    dot: "h-1.5 w-1.5",
    body: "mx-4 mb-4 mt-3",
    pad: "rounded-[16px]",
    finger: "h-10 w-10",
    card: "rounded-[12px] p-3",
    cardTitle: "text-[13px]",
    cardSub: "mt-0.5 text-[12px]",
    play: "h-14 w-14",
    playIcon: "h-6 w-6",
    round: "h-11 w-11",
    roundIcon: "h-5 w-5",
    volLabel: "mb-2 text-[12px]",
    tabs: "mx-4 mb-4 p-1 gap-1",
    tab: "py-2 text-[13px]",
  },
} as const;

/** A current iPhone: thin titanium frame, Dynamic Island, status bar and home indicator. */
function IPhone({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative rounded-[16.5cqw] bg-[linear-gradient(145deg,#6b727c,#2b3139_30%,#1b2027_65%,#565d67)] p-[2.3cqw] shadow-[0_24px_40px_-14px_rgb(0_0_0/0.65)] ring-1 ring-black/60">
      {/* side buttons */}
      <span className="absolute -left-[0.9cqw] top-[17%] h-[5%] w-[1.1cqw] rounded-l-[0.6cqw] bg-[#4a515a]" />
      <span className="absolute -left-[0.9cqw] top-[25%] h-[9%] w-[1.1cqw] rounded-l-[0.6cqw] bg-[#4a515a]" />
      <span className="absolute -left-[0.9cqw] top-[36%] h-[9%] w-[1.1cqw] rounded-l-[0.6cqw] bg-[#4a515a]" />
      <span className="absolute -right-[0.9cqw] top-[29%] h-[13%] w-[1.1cqw] rounded-r-[0.6cqw] bg-[#4a515a]" />
      <div className="relative aspect-[9/19.5] overflow-hidden rounded-[14.2cqw] bg-[#10151b] ring-1 ring-black">
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex h-[13.5cqw] items-center justify-between px-[9cqw] pt-[1.2cqw] text-[4.5cqw] font-semibold text-white">
          <span className="tabular-nums">9:41</span>
          <span className="flex items-center gap-[1.3cqw]">
            <svg viewBox="0 0 18 12" className="h-[2.9cqw]" fill="currentColor" aria-hidden><rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5.5" width="3" height="6.5" rx="1" /><rect x="10" y="3" width="3" height="9" rx="1" /><rect x="15" y="0" width="3" height="12" rx="1" /></svg>
            <svg viewBox="0 0 16 12" className="h-[2.9cqw]" fill="currentColor" aria-hidden><path d="M8 2.2c2.3 0 4.4.9 6 2.4l1.3-1.4A10.6 10.6 0 0 0 8 .3 10.6 10.6 0 0 0 .7 3.2L2 4.6a8.6 8.6 0 0 1 6-2.4zm0 3.7c1.3 0 2.5.5 3.4 1.3l1.3-1.4A6.8 6.8 0 0 0 8 4a6.8 6.8 0 0 0-4.7 1.8l1.3 1.4C5.5 6.4 6.7 5.9 8 5.9zm0 3.6c.5 0 .9.2 1.2.5L8 11.6 6.8 10c.3-.3.7-.5 1.2-.5z" /></svg>
            <span className="flex items-center">
              <span className="flex h-[3.2cqw] w-[6.4cqw] items-center rounded-[1cqw] border-[0.35cqw] border-white/45 p-[0.4cqw]"><span className="h-full w-[80%] rounded-[0.5cqw] bg-white" /></span>
              <span className="ml-[0.3cqw] h-[1.2cqw] w-[0.45cqw] rounded-r bg-white/45" />
            </span>
          </span>
        </div>
        <div className="pointer-events-none absolute left-1/2 top-[2.7cqw] z-30 flex h-[8.6cqw] w-[29cqw] -translate-x-1/2 items-center justify-end rounded-full bg-black pr-[2.4cqw]">
          <span className="h-[2.6cqw] w-[2.6cqw] rounded-full bg-[radial-gradient(circle_at_35%_35%,#2b3a55,#0b0f16_70%)]" />
        </div>
        {children}
        <div className="pointer-events-none absolute bottom-[2.4cqw] left-1/2 z-20 h-[1.4cqw] w-[34cqw] -translate-x-1/2 rounded-full bg-white/75" />
      </div>
    </div>
  );
}

function PhoneScreen(props: {
  framed: boolean;
  tab: Tab;
  onTab: (t: Tab) => void;
  finger: Finger;
  onFinger: (f: Finger) => void;
  onMove: (dx: number, dy: number) => void;
  onClick: () => void;
  onTakeOver: () => void;
  playing: boolean;
  time: number;
  volume: number;
  onPlay: () => void;
  onSeek: (d: number) => void;
  onVolume: (v: number) => void;
}) {
  const { tab, finger } = props;
  const z = props.framed ? SIZES.framed : SIZES.panel;
  const drag = useRef<{ id: number; x: number; y: number; t: number; moved: number } | null>(null);
  const padRef = useRef<HTMLDivElement>(null);

  const local = (e: React.PointerEvent) => {
    const r = padRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  return (
    <div className="flex h-full flex-col text-white">
      <div className={`flex items-center justify-between ${z.header}`}>
        <span className={`${z.title} font-bold tracking-[-0.02em]`}>{tab === "trackpad" ? "Trackpad" : "Media"}</span>
        <span className={`flex shrink-0 items-center whitespace-nowrap rounded-full bg-white/10 font-semibold text-white/75 ${z.pill}`}>
          <span className={`rounded-full bg-[#34c759] ${z.dot}`} />12 ms
        </span>
      </div>

      {tab === "trackpad" ? (
        <div
          ref={padRef}
          tabIndex={0}
          role="application"
          aria-label="Demo trackpad. Drag to move the pointer, tap to click. Arrow keys also move it, Enter clicks."
          className={`pad-dots relative flex-1 cursor-grab touch-none bg-gradient-to-b from-[#252d37] to-[#1c232c] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] active:cursor-grabbing ${z.body} ${z.pad}`}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            props.onTakeOver();
            drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, moved: 0 };
            props.onFinger({ ...local(e), tap: 0 });
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || d.id !== e.pointerId) return;
            const dx = e.clientX - d.x, dy = e.clientY - d.y;
            d.x = e.clientX; d.y = e.clientY; d.moved += Math.abs(dx) + Math.abs(dy);
            props.onMove(dx, dy);
            props.onFinger({ ...local(e), tap: 0 });
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            drag.current = null;
            if (d && d.moved < 6 && e.timeStamp - d.t < 350) {
              props.onFinger({ ...local(e), tap: performance.now() });
              props.onClick();
              setTimeout(() => props.onFinger(null), 300);
            } else props.onFinger(null);
          }}
          onPointerCancel={() => { drag.current = null; props.onFinger(null); }}
          onKeyDown={(e) => {
            const step = 14;
            const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
            if (moves[e.key]) { e.preventDefault(); props.onTakeOver(); props.onMove(...moves[e.key]); }
            else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); props.onTakeOver(); props.onClick(); }
          }}
        >
          {finger && (
            <span
              key={finger.tap || "drag"}
              className={`pointer-events-none absolute ${z.finger} -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/25 ring-1 ring-white/40 ${finger.tap ? "finger-tap" : ""}`}
              style={{ left: `${finger.x * 100}%`, top: `${finger.y * 100}%` }}
            />
          )}
        </div>
      ) : (
        <div className={`flex flex-1 flex-col justify-center gap-[8%] ${z.body}`}>
          <div className={`bg-white/[0.07] ${z.card}`}>
            <div className={`${z.cardTitle} font-semibold`}>Sunrise.mov</div>
            <div className={`${z.cardSub} text-white/55`}>{mmss(props.time)} of {mmss(CLIP_SECONDS)}</div>
          </div>
          <div className="flex items-center justify-between">
            <RoundButton size={z.round} icon={z.roundIcon} label="Back 10 seconds" onClick={() => props.onSeek(-10)}>
              <path d="M9 5 4 9.5 9 14M4.5 9.5H12a4 4 0 0 1 0 8h-2" />
            </RoundButton>
            <button
              type="button"
              onClick={props.onPlay}
              aria-label={props.playing ? "Pause" : "Play"}
              className={`flex ${z.play} items-center justify-center rounded-full bg-signal shadow-[0_6px_18px_-6px_#0a84ff] transition-transform active:scale-95`}
            >
              <svg viewBox="0 0 20 20" className={`${z.playIcon} fill-white`}>{props.playing ? <path d="M6 4h3v12H6zM11 4h3v12h-3z" /> : <path d="M6.5 4v12l9.5-6z" />}</svg>
            </button>
            <RoundButton size={z.round} icon={z.roundIcon} label="Forward 10 seconds" onClick={() => props.onSeek(10)}>
              <path d="M11 5l5 4.5-5 4.5M15.5 9.5H8a4 4 0 0 0 0 8h2" />
            </RoundButton>
          </div>
          <label className="block">
            <span className={`block font-medium text-white/55 ${z.volLabel}`}>Volume</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(props.volume * 100)}
              onChange={(e) => props.onVolume(Number(e.target.value) / 100)}
              className="volume w-full"
              style={{ "--v": `${props.volume * 100}%` } as React.CSSProperties}
              aria-label="Volume"
            />
          </label>
        </div>
      )}

      <div className={`grid grid-cols-2 rounded-full bg-white/[0.08] ${z.tabs}`} role="tablist" aria-label="Demo tabs">
        {(["trackpad", "media"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => props.onTab(t)}
            className={`rounded-full font-semibold transition-colors ${z.tab} ${tab === t ? "bg-white/90 text-ink" : "text-white/70 hover:text-white"}`}
          >
            {t === "trackpad" ? "Trackpad" : "Media"}
          </button>
        ))}
      </div>
    </div>
  );
}

function RoundButton({ label, onClick, children, size, icon }: { label: string; onClick: () => void; children: React.ReactNode; size: string; icon: string }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className={`flex ${size} items-center justify-center rounded-full bg-white/10 transition-transform active:scale-95`}>
      <svg viewBox="0 0 20 20" className={`${icon} fill-none stroke-white`} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
    </button>
  );
}

function MenuBar({ name }: { name: string }) {
  return (
    <div className="absolute inset-x-0 top-0 z-20 flex h-[4.4cqw] items-center justify-between bg-white/45 px-[2cqw] text-[1.55cqw] text-[#1c242d] backdrop-blur-md">
      <div className="flex items-center gap-[2cqw]">
        <span className="h-[1.6cqw] w-[1.6cqw] rounded-full bg-[#1c242d]" />
        <span className="font-bold">{name}</span>
        <span className="hidden sm:inline">File</span>
        <span className="hidden sm:inline">Edit</span>
        <span className="hidden sm:inline">View</span>
      </div>
      <span className="font-medium tabular-nums">9:41</span>
    </div>
  );
}

function TrafficLights() {
  return (
    <span className="flex gap-[0.7cqw]">
      <i className="h-[1.2cqw] w-[1.2cqw] rounded-full bg-[#ff5f57]" />
      <i className="h-[1.2cqw] w-[1.2cqw] rounded-full bg-[#febc2e]" />
      <i className="h-[1.2cqw] w-[1.2cqw] rounded-full bg-[#28c840]" />
    </span>
  );
}

function NotesWindow({ front }: { front: boolean }) {
  return (
    <div
      data-act="window:notes"
      className={`absolute right-[4%] top-[12%] w-[30%] overflow-hidden rounded-[1.2cqw] bg-[#fffdf5] shadow-[0_1.2cqw_3cqw_-0.8cqw_rgb(0_0_0/0.45)] ${front ? "z-10" : "z-[5]"}`}
    >
      <div className="flex items-center gap-[1.4cqw] border-b border-black/5 bg-[#f4f1e6] px-[1.4cqw] py-[1cqw] text-[1.4cqw] font-semibold text-[#3b3a33]">
        <TrafficLights />
        Notes
      </div>
      <div className="space-y-[1cqw] px-[2cqw] py-[1.8cqw] text-[1.5cqw] leading-snug text-[#3b3a33]">
        <p className="font-bold">Movie night</p>
        <p>Popcorn on the stove</p>
        <p>Dim the lights</p>
        <p className="text-[#8b897d]">Don&apos;t get up again</p>
      </div>
    </div>
  );
}

function PlayerWindow({ front, playing, time, volume, p }: { front: boolean; playing: boolean; time: number; volume: number; p: number }) {
  return (
    <div
      data-act="window:player"
      className={`absolute left-[5%] top-[10%] w-[58%] overflow-hidden rounded-[1.2cqw] bg-[#1d232a] shadow-[0_1.4cqw_3.5cqw_-0.8cqw_rgb(0_0_0/0.55)] ${front ? "z-10" : "z-[5]"}`}
    >
      <div className="flex items-center gap-[1.4cqw] px-[1.4cqw] py-[1cqw] text-[1.4cqw] font-semibold text-white/80">
        <TrafficLights />
        Sunrise.mov
      </div>
      <div data-act="play" className="relative aspect-video overflow-hidden" style={{ "--p": p } as React.CSSProperties}>
        <div
          className="absolute inset-0"
          style={{ background: "linear-gradient(180deg, hsl(calc(225 - 190 * var(--p)) 55% calc(22% + 38% * var(--p))) 0%, hsl(calc(260 - 230 * var(--p)) 60% calc(40% + 30% * var(--p))) 62%, #1b2633 62%, #2a3848 100%)" }}
        />
        <div
          className="absolute left-1/2 aspect-square w-[16%] -translate-x-1/2 rounded-full bg-[#ffd58a] shadow-[0_0_6cqw_2cqw_rgb(255_200_120/0.5)]"
          style={{ top: "calc(66% - 52% * var(--p))" }}
        />
        <div className="absolute inset-x-0 top-[62%] h-[38%] bg-gradient-to-b from-[#2a3848]/30 to-[#1b2633]" />
        <div className={`absolute inset-0 flex items-center justify-center transition-opacity duration-300 ${playing ? "opacity-0" : "opacity-100"}`}>
          <span data-intro-target className="play-ring flex h-[18%] aspect-square items-center justify-center rounded-full bg-black/40 ring-1 ring-white/40 backdrop-blur-sm transition-transform">
            <svg viewBox="0 0 20 20" className="ml-[8%] h-1/2 w-1/2 fill-white"><path d="M6 4v12l10-6z" /></svg>
          </span>
        </div>
      </div>
      <div className="flex items-center gap-[1.4cqw] px-[1.6cqw] py-[1.1cqw] text-[1.3cqw] text-white/80">
        <span data-act="play" className="flex h-[2.6cqw] w-[2.6cqw] items-center justify-center rounded-full">
          <svg viewBox="0 0 20 20" className="h-full w-full fill-white">{playing ? <path d="M6 4h3v12H6zM11 4h3v12h-3z" /> : <path d="M6 4v12l10-6z" />}</svg>
        </span>
        <span className="tabular-nums">{mmss(time)}</span>
        <span data-act="seek" className="relative h-[2.2cqw] flex-1 cursor-none">
          <span className="absolute inset-x-0 top-1/2 h-[0.5cqw] -translate-y-1/2 rounded-full bg-white/20" />
          <span className="absolute left-0 top-1/2 h-[0.5cqw] -translate-y-1/2 rounded-full bg-white" style={{ width: `${p * 100}%` }} />
        </span>
        <span className="tabular-nums text-white/55">{mmss(CLIP_SECONDS)}</span>
        <svg viewBox="0 0 20 20" className="h-[2.2cqw] w-[2.2cqw] fill-none stroke-white/80" strokeWidth="1.8" strokeLinecap="round">
          <path d="M3 8h3l4-3.5v11L6 12H3z" fill="currentColor" />
          {volume > 0.05 && <path d="M13 7.5a3.5 3.5 0 0 1 0 5" />}
          {volume > 0.5 && <path d="M15.5 5a7 7 0 0 1 0 10" />}
        </svg>
      </div>
    </div>
  );
}

function Dock({ bounce }: { bounce: string | null }) {
  return (
    <div className="absolute bottom-[2.2cqw] left-1/2 z-20 flex -translate-x-1/2 gap-[1.2cqw] rounded-[2cqw] bg-white/35 p-[1cqw] ring-1 ring-white/40 backdrop-blur-md">
      {APPS.map((a) => (
        <span
          key={a.id}
          data-act={`dock:${a.id}`}
          title={a.name}
          className={`flex h-[5cqw] w-[5cqw] items-center justify-center rounded-[1.3cqw] shadow-[0_0.4cqw_0.8cqw_-0.3cqw_rgb(0_0_0/0.35)] ${bounce === a.id ? "dock-bounce" : ""}`}
          style={{ background: a.bg }}
        >
          <svg viewBox="0 0 20 20" className="h-[62%] w-[62%] fill-none stroke-white" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={a.glyph} /></svg>
        </span>
      ))}
    </div>
  );
}

function VolumeHud({ visible, volume }: { visible: boolean; volume: number }) {
  return (
    <div
      className={`pointer-events-none absolute left-1/2 top-[40%] z-20 w-[26%] -translate-x-1/2 -translate-y-1/2 rounded-[1.6cqw] bg-[#1d232a]/75 px-[2cqw] py-[1.6cqw] text-white backdrop-blur-md transition-opacity duration-300 ${visible ? "opacity-100" : "opacity-0"}`}
      aria-hidden
    >
      <div className="text-[1.4cqw] font-semibold">Volume</div>
      <div className="mt-[1cqw] h-[0.9cqw] rounded-full bg-white/20">
        <div className="h-full rounded-full bg-white" style={{ width: `${volume * 100}%` }} />
      </div>
    </div>
  );
}
