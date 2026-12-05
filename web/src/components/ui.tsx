"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { feedback, unlockAudio } from "@/lib/feedback";
import { GlassSurface } from "./glassyui/glass-surface";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export { cx };

/** Pointer capture keeps a gesture alive when the finger leaves the element. Never let it throw. */
export function capture(el: Element | null | undefined, pointerId: number): void {
  try { el?.setPointerCapture(pointerId); } catch { /* pointer already gone (e.g. cancelled by iOS) */ }
}

export interface PressableProps {
  onPress?: () => void;
  onLongPress?: () => void;
  onDown?: () => void;
  onUp?: (cancelled: boolean, heldMs: number) => void;
  /** Auto-repeat onPress while held (arrows, delete). */
  repeat?: boolean;
  longPressMs?: number;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  disabled?: boolean;
  active?: boolean;
  label?: string;
  sound?: boolean;
}

/**
 * Button with instant pointer-down visual feedback (no :active lag on iOS), fires on release
 * like native controls, supports long-press and key-repeat. Never selects text.
 */
export function Pressable({
  onPress, onLongPress, onDown, onUp, repeat, longPressMs = 500, className, style, children, disabled, active, label, sound = true,
}: PressableProps) {
  const [pressed, setPressed] = useState(false);
  const st = useRef({ id: -1, t: 0, long: false, timer: 0 as unknown as ReturnType<typeof setTimeout>, rep: 0 as unknown as ReturnType<typeof setInterval>, x: 0, y: 0 });

  const clear = () => { clearTimeout(st.current.timer); clearInterval(st.current.rep); };
  useEffect(() => clear, []);

  const end = (e: React.PointerEvent, cancelled: boolean) => {
    if (e.pointerId !== st.current.id) return;
    st.current.id = -1;
    clear();
    setPressed(false);
    const held = performance.now() - st.current.t;
    onUp?.(cancelled, held);
    if (!cancelled && !st.current.long && !(repeat && held > 400)) onPress?.();
  };

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      data-pressed={pressed}
      className={cx("pressable control no-touch select-none outline-none disabled:opacity-40", className)}
      style={style}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (disabled || st.current.id !== -1) return;
        capture(e.currentTarget, e.pointerId);
        unlockAudio();
        st.current = { ...st.current, id: e.pointerId, t: performance.now(), long: false, x: e.clientX, y: e.clientY };
        setPressed(true);
        if (sound) feedback("tick");
        onDown?.();
        if (onLongPress) {
          st.current.timer = setTimeout(() => { st.current.long = true; setPressed(false); feedback("lock"); onLongPress(); }, longPressMs);
        } else if (repeat && onPress) {
          st.current.timer = setTimeout(() => { onPress(); st.current.rep = setInterval(onPress, 55); }, 400);
        }
      }}
      onPointerMove={(e) => {
        if (e.pointerId !== st.current.id) return;
        // Sliding a finger off a key cancels it, like native buttons.
        if (Math.hypot(e.clientX - st.current.x, e.clientY - st.current.y) > 40) end(e, true);
      }}
      onPointerUp={(e) => end(e, false)}
      onPointerCancel={(e) => end(e, true)}
    >
      {children}
    </button>
  );
}

export function Key({ children, className, wide, accent, active, ...p }: PressableProps & { wide?: boolean; accent?: boolean }) {
  return (
    <Pressable
      {...p}
      active={active}
      className={cx(
        "min-h-11 min-w-11 rounded-[14px] px-3 text-[17px] font-medium tracking-[-0.01em] flex items-center justify-center gap-1.5",
        active ? "bg-accent text-white" : accent ? "bg-accent text-white" : "bg-surface text-fg",
        wide && "flex-1",
        className,
      )}
    >
      {children}
    </Pressable>
  );
}

export function Section({ title, children, right, className }: { title?: string; children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <section className={cx("mb-5", className)}>
      {(title || right) && (
        <div className="mb-2 flex items-center justify-between px-1">
          {title && <h2 className="text-[13px] font-normal uppercase tracking-[0.02em] text-fg-2">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <GlassSurface preset="standard" className={cx("rounded-[24px]", className)}>{children}</GlassSurface>;
}

export function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[52px] items-center justify-between gap-3 border-b border-line px-4 py-2 last:border-b-0">
      <div className="min-w-0">
        <div className="text-[17px] leading-tight tracking-[-0.01em]">{label}</div>
        {hint && <div className="mt-0.5 text-[13px] leading-snug text-fg-2">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      aria-label={label}
      onClick={() => { feedback("tick"); onChange(!value); }}
      className={cx("control relative h-[31px] w-[51px] rounded-full transition-colors duration-200", value ? "bg-ok" : "bg-surface-3")}
    >
      <span className={cx("absolute left-0 top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow transition-transform duration-200", value ? "translate-x-[22px]" : "translate-x-[2px]")} />
    </button>
  );
}

export function Slider({ value, min, max, step = 1, onChange, onCommit, className, label, fat }: {
  value: number; min: number; max: number; step?: number; onChange: (v: number) => void; onCommit?: (v: number) => void; className?: string; label?: string;
  /** Control Center style: a tall bar that fills. */
  fat?: boolean;
}) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <input
      type="range"
      aria-label={label}
      className={cx("control w-full", fat && "fat", className)}
      style={{ "--fill": `${fill}%` } as CSSProperties}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      onPointerUp={(e) => onCommit?.(Number((e.target as HTMLInputElement).value))}
    />
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="control flex rounded-[12px] bg-surface-2 p-[3px] shadow-[inset_0_0_0_0.5px_var(--hairline)]">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => { feedback("tick"); onChange(o.value); }}
          className={cx("min-h-8 flex-1 rounded-[9px] px-3 text-[13px] font-semibold transition-all duration-200", value === o.value ? "bg-surface text-fg shadow-[var(--shadow)]" : "text-fg-2")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  if (!open || typeof document === "undefined") return null;
  // Rendered at the top of the page: a sheet opened from inside the header or a panel must still
  // cover the floating tab bar.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true">
      <div className="fade-in absolute inset-0 bg-black/45 backdrop-blur-[2px]" onClick={onClose} />
      <GlassSurface preset="prominent" className="sheet-in relative mb-[max(env(safe-area-inset-bottom),8px)] w-[calc(100%-16px)] max-w-lg rounded-[36px] px-4 pb-4 pt-2">
        <div className="mx-auto mb-3 h-[5px] w-9 rounded-full bg-fg-2/40" />
        {title && <h3 className="mb-4 text-center text-[17px] font-semibold">{title}</h3>}
        {children}
      </GlassSurface>
    </div>,
    document.body,
  );
}

export function PanelScroll({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("scroll-y panel-in h-full px-4 pt-3 pb-[calc(var(--tabbar-space)+16px)]", className)}>{children}</div>;
}

let toastSet: ((m: string | null) => void) | null = null;
export function toast(msg: string) { toastSet?.(msg); }
export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    toastSet = setMsg;
    return () => { toastSet = null; };
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2200);
    return () => clearTimeout(t);
  }, [msg]);
  if (!msg) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+56px)] z-[110] flex justify-center px-6">
      <div className="fade-in glass-float rounded-full px-4 py-2.5 text-[15px] font-semibold">{msg}</div>
    </div>
  );
}
