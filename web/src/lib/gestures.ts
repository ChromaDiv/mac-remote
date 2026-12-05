// Trackpad gesture recogniser. Pure: feed it pointer down/move/up with timestamps and it
// calls the sink. No DOM, no timers — fully unit-testable.
//
//  1 finger move ............ cursor move (after a small slop so taps don't jitter)
//  1 finger tap ............. left click (quick successive taps become double/triple clicks on the Mac)
//  tap, then touch + move ... drag (double-tap-and-hold)
//  2 finger tap ............. right click
//  2 finger move ............ scroll (momentum on release)
//  2 finger pinch ........... zoom steps (Cmd +/−)
//  3 finger swipe ........... ← → switch Spaces, ↑ Mission Control, ↓ App Exposé (like a MacBook)
//                             or, with threeFinger "drag", 3 finger move = drag
//  3 finger tap ............. middle click

import type { MouseButton } from "@macremote/protocol";

export interface GestureSink {
  move(dx: number, dy: number, dtMs: number): void;
  scrollStart(): void;
  scroll(dx: number, dy: number, t: number): void;
  scrollEnd(t: number): void;
  click(button: MouseButton): void;
  press(button: MouseButton): void;
  release(button: MouseButton): void;
  pinch(direction: 1 | -1): void;
  /** Any new touch: stop inertia, etc. */
  touchStart?(): void;
  /** A three-finger swipe, once per gesture (direction the fingers moved). */
  swipe?(direction: SwipeDirection): void;
}

export type SwipeDirection = "left" | "right" | "up" | "down";

export interface GestureConfig {
  tapMs: number;          // max duration of a tap
  tapSlop: number;        // max movement (css px) of a tap
  moveSlop: number;       // movement before the cursor starts following a single finger
  doubleTapMs: number;    // window after a tap in which a new touch can start a drag
  doubleTapDist: number;  // max distance between the two taps of a double-tap-drag
  pinchStart: number;     // distance change that commits a two-finger gesture to pinch
  pinchStep: number;      // distance change per zoom step
  scrollStart: number;    // centroid movement that commits a two-finger gesture to scroll
  threeFinger: "swipe" | "drag"; // what moving three fingers does
  swipeDist: number;      // three-finger travel (css px) that counts as a swipe
}

export const DEFAULT_GESTURE_CONFIG: GestureConfig = {
  tapMs: 240, tapSlop: 10, moveSlop: 3, doubleTapMs: 280, doubleTapDist: 45,
  pinchStart: 34, pinchStep: 55, scrollStart: 6,
  threeFinger: "swipe", swipeDist: 44,
};

type Mode = "none" | "one" | "dragPending" | "drag" | "two" | "scroll" | "pinch" | "three" | "settle";

interface Pt { x: number; y: number; sx: number; sy: number }

export class GestureEngine {
  private pts = new Map<number, Pt>();
  private mode: Mode = "none";
  private primary = -1;
  private gStart = 0;
  private lastT = 0;
  private maxPointers = 0;
  private moved = 0;        // total path length for the current gesture (css px)
  private slopPassed = false;
  private held: { dx: number; dy: number } = { dx: 0, dy: 0 };
  private lastTap = { t: -1e9, x: 0, y: 0 };
  private dist0 = 0;
  private pinchAcc = 0;
  private centroid = { x: 0, y: 0 };
  private threePressed = false;
  private swipeAcc = { x: 0, y: 0 };
  private swiped = false;
  /** Mutable so settings can change it without rebuilding the engine. */
  cfg: GestureConfig;

  constructor(private readonly sink: GestureSink, cfg: Partial<GestureConfig> = {}) {
    this.cfg = { ...DEFAULT_GESTURE_CONFIG, ...cfg };
  }

  get currentMode(): Mode { return this.mode; }
  get pointerCount(): number { return this.pts.size; }

  private centroidOf(): { x: number; y: number } {
    let x = 0, y = 0;
    for (const p of this.pts.values()) { x += p.x; y += p.y; }
    const n = Math.max(this.pts.size, 1);
    return { x: x / n, y: y / n };
  }

  private spread(): number {
    const [a, b] = [...this.pts.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  down(id: number, x: number, y: number, t: number): void {
    if (this.pts.has(id) || this.pts.size >= 5) return;
    this.pts.set(id, { x, y, sx: x, sy: y });
    const n = this.pts.size;
    this.sink.touchStart?.();

    if (n === 1) {
      this.gStart = t;
      this.lastT = t;
      this.primary = id;
      this.maxPointers = 1;
      this.moved = 0;
      this.slopPassed = false;
      this.held = { dx: 0, dy: 0 };
      this.sink.scrollStart();
      const nearLastTap = t - this.lastTap.t < this.cfg.doubleTapMs &&
        Math.hypot(x - this.lastTap.x, y - this.lastTap.y) < this.cfg.doubleTapDist;
      this.mode = nearLastTap ? "dragPending" : "one";
      return;
    }

    this.maxPointers = Math.max(this.maxPointers, n);
    // Multi-finger gestures measure from the moment the extra finger lands.
    for (const q of this.pts.values()) { q.sx = q.x; q.sy = q.y; }
    if (n === 2 && (this.mode === "one" || this.mode === "dragPending")) {
      this.mode = "two";
      this.dist0 = this.spread();
      this.pinchAcc = 0;
      this.centroid = this.centroidOf();
      this.moved = 0;
    } else if (n === 3 && (this.mode === "two" || this.mode === "one" || this.mode === "dragPending")) {
      this.mode = "three";
      this.threePressed = false;
      this.swipeAcc = { x: 0, y: 0 };
      this.swiped = false;
      this.centroid = this.centroidOf();
      this.moved = 0;
    }
    // a 2nd finger during a drag (mode "drag") is ignored: keep dragging with the first
  }

  move(id: number, x: number, y: number, t: number): void {
    const p = this.pts.get(id);
    if (!p) return;
    const dx = x - p.x;
    const dy = y - p.y;
    p.x = x;
    p.y = y;
    const dt = t - this.lastT;

    switch (this.mode) {
      case "one":
      case "drag":
      case "dragPending": {
        if (id !== this.primary) return;
        this.lastT = t;
        this.moved += Math.hypot(dx, dy);
        if (this.mode === "dragPending") {
          if (this.moved < this.cfg.tapSlop) { this.held.dx += dx; this.held.dy += dy; return; }
          this.mode = "drag";
          this.sink.press("left");
          this.slopPassed = true;
          this.sink.move(this.held.dx + dx, this.held.dy + dy, dt);
          this.held = { dx: 0, dy: 0 };
          return;
        }
        if (!this.slopPassed) {
          this.held.dx += dx;
          this.held.dy += dy;
          if (this.moved < this.cfg.moveSlop) return;
          this.slopPassed = true;
          this.sink.move(this.held.dx, this.held.dy, dt);
          this.held = { dx: 0, dy: 0 };
          return;
        }
        this.sink.move(dx, dy, dt);
        return;
      }
      case "two":
      case "scroll":
      case "pinch": {
        if (this.pts.size < 2) return;
        const c = this.centroidOf();
        const cdx = c.x - this.centroid.x;
        const cdy = c.y - this.centroid.y;
        this.centroid = c;
        this.lastT = t;
        this.moved += Math.hypot(cdx, cdy);
        const spreadDelta = this.spread() - this.dist0;
        if (this.mode === "two") {
          const travel = Math.hypot(c.x - this.avgStart().x, c.y - this.avgStart().y);
          if (Math.abs(spreadDelta) > this.cfg.pinchStart && Math.abs(spreadDelta) > travel * 1.2) {
            this.mode = "pinch";
            this.pinchAcc = spreadDelta;
            this.dist0 = this.spread();
            this.emitPinchSteps();
            return;
          }
          // Pointer events arrive one finger at a time, so a pinch briefly looks like travel;
          // only commit to scrolling when travel clearly dominates the change in spread.
          if (travel > this.cfg.scrollStart && travel > Math.abs(spreadDelta)) {
            this.mode = "scroll";
            this.sink.scroll(c.x - this.avgStart().x, c.y - this.avgStart().y, t);
          }
          return;
        }
        if (this.mode === "scroll") {
          this.sink.scroll(cdx, cdy, t);
          return;
        }
        // pinch
        this.pinchAcc += this.spread() - this.dist0;
        this.dist0 = this.spread();
        this.emitPinchSteps();
        return;
      }
      case "three": {
        if (this.pts.size < 3) return;
        const c = this.centroidOf();
        const cdx = c.x - this.centroid.x;
        const cdy = c.y - this.centroid.y;
        this.centroid = c;
        this.lastT = t;
        this.moved += Math.hypot(cdx, cdy);
        if (this.cfg.threeFinger === "swipe") {
          // One swipe per gesture, in the dominant direction, once the fingers travel far enough.
          if (this.swiped) return;
          this.swipeAcc.x += cdx;
          this.swipeAcc.y += cdy;
          const { x: ax, y: ay } = this.swipeAcc;
          if (Math.hypot(ax, ay) < this.cfg.swipeDist) return;
          this.swiped = true;
          this.sink.swipe?.(Math.abs(ax) >= Math.abs(ay) ? (ax < 0 ? "left" : "right") : (ay < 0 ? "up" : "down"));
          return;
        }
        if (!this.threePressed) {
          if (this.moved < this.cfg.tapSlop) return;
          this.threePressed = true;
          this.sink.press("left");
        }
        this.sink.move(cdx, cdy, dt);
        return;
      }
      default:
        return;
    }
  }

  private avgStart(): { x: number; y: number } {
    let x = 0, y = 0;
    for (const p of this.pts.values()) { x += p.sx; y += p.sy; }
    const n = Math.max(this.pts.size, 1);
    return { x: x / n, y: y / n };
  }

  private emitPinchSteps(): void {
    while (Math.abs(this.pinchAcc) >= this.cfg.pinchStep) {
      const dir = this.pinchAcc > 0 ? 1 : -1;
      this.sink.pinch(dir);
      this.pinchAcc -= dir * this.cfg.pinchStep;
    }
  }

  up(id: number, t: number, cancelled = false): void {
    const p = this.pts.get(id);
    if (!p) return;
    this.pts.delete(id);
    const n = this.pts.size;
    const quick = t - this.gStart < this.cfg.tapMs;

    switch (this.mode) {
      case "one":
        if (n === 0) {
          if (!cancelled && quick && this.moved < this.cfg.tapSlop) {
            this.sink.click("left");
            this.lastTap = { t, x: p.x, y: p.y };
          }
          this.mode = "none";
        }
        return;
      case "dragPending":
        if (n === 0) {
          // Second tap of a double-tap: a plain click, which the Mac counts as a double-click.
          if (!cancelled) this.sink.click("left");
          this.lastTap = { t: -1e9, x: 0, y: 0 };
          this.mode = "none";
        }
        return;
      case "drag":
        if (id === this.primary || n === 0) {
          this.sink.release("left");
          this.lastTap = { t: -1e9, x: 0, y: 0 };
          this.mode = n === 0 ? "none" : "settle";
        }
        return;
      case "two":
        if (!cancelled && this.maxPointers === 2 && t - this.gStart < this.cfg.tapMs * 1.5 && this.moved < this.cfg.tapSlop) {
          this.sink.click("right");
        }
        this.mode = n === 0 ? "none" : "settle";
        return;
      case "scroll":
        this.sink.scrollEnd(t);
        this.mode = n === 0 ? "none" : "settle";
        return;
      case "pinch":
        this.mode = n === 0 ? "none" : "settle";
        return;
      case "three":
        if (this.threePressed) this.sink.release("left");
        else if (!this.swiped && !cancelled && t - this.gStart < this.cfg.tapMs * 1.5 && this.moved < this.cfg.tapSlop) this.sink.click("middle");
        this.threePressed = false;
        this.mode = n === 0 ? "none" : "settle";
        return;
      case "settle":
        if (n === 0) this.mode = "none";
        return;
      default:
        if (n === 0) this.mode = "none";
    }
  }

  /** Abort everything (pointercancel storm, page hidden). Releases any press it made. */
  reset(): void {
    if (this.mode === "drag" || (this.mode === "three" && this.threePressed)) this.sink.release("left");
    this.pts.clear();
    this.mode = "none";
    this.threePressed = false;
    this.swiped = false;
  }
}
