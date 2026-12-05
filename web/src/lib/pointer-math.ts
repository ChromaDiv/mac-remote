// Pure pointer math: acceleration curve, sub-pixel accumulation, scroll inertia.

export interface MotionSettings {
  sensitivity: number;   // 0.3 … 4, multiplier
  acceleration: boolean;
}

export const ACCEL_MIN_GAIN = 0.5;
export const ACCEL_MAX_GAIN = 4;

/**
 * Gain as a function of finger speed (CSS px per ms). Slow, precise movements are damped,
 * fast flicks travel far. Monotonic non-decreasing and bounded.
 */
export function accelGain(speedPxPerMs: number, enabled: boolean): number {
  if (!enabled) return 1;
  const s = Math.max(0, speedPxPerMs);
  return Math.min(ACCEL_MAX_GAIN, ACCEL_MIN_GAIN + 1.3 * s ** 1.15);
}

/** Convert a raw finger delta into a cursor delta (float, not yet rounded). */
export function transformMove(dx: number, dy: number, dtMs: number, s: MotionSettings): [number, number] {
  const dt = Math.max(dtMs, 4); // coalesced events can report ~0ms; avoid infinite speed
  const speed = Math.hypot(dx, dy) / dt;
  const g = accelGain(speed, s.acceleration) * s.sensitivity;
  return [dx * g, dy * g];
}

/**
 * Accumulates float deltas and hands out whole pixels, carrying the remainder so slow
 * movements (e.g. 0.3 px per event) are never lost to rounding.
 */
export class SubpixelAccumulator {
  private x = 0;
  private y = 0;

  add(dx: number, dy: number): void {
    this.x += dx;
    this.y += dy;
  }

  /** Whole-pixel part (truncated toward zero); the fractional remainder stays. */
  take(): [number, number] {
    const ix = Math.trunc(this.x);
    const iy = Math.trunc(this.y);
    this.x -= ix;
    this.y -= iy;
    return [ix, iy];
  }

  get hasWhole(): boolean {
    return Math.abs(this.x) >= 1 || Math.abs(this.y) >= 1;
  }

  reset(): void {
    this.x = 0;
    this.y = 0;
  }

  get remainder(): [number, number] {
    return [this.x, this.y];
  }
}

/** Tracks recent samples to estimate release velocity (px/ms) for momentum scrolling. */
export class VelocityTracker {
  private samples: { t: number; dx: number; dy: number }[] = [];

  constructor(private readonly windowMs = 90) {}

  add(t: number, dx: number, dy: number): void {
    this.samples.push({ t, dx, dy });
    while (this.samples.length && t - this.samples[0].t > this.windowMs) this.samples.shift();
  }

  velocity(now: number): [number, number] {
    const recent = this.samples.filter((s) => now - s.t <= this.windowMs);
    if (recent.length < 2) return [0, 0];
    const span = Math.max(now - recent[0].t, 16);
    let sx = 0, sy = 0;
    for (const s of recent) { sx += s.dx; sy += s.dy; }
    return [sx / span, sy / span];
  }

  reset(): void {
    this.samples = [];
  }
}

/**
 * Momentum after a scroll flick: exponential decay of velocity (px/ms).
 * `step` returns the displacement for an elapsed `dtMs` and updates the velocity.
 */
export class Inertia {
  vx = 0;
  vy = 0;
  /** Fraction of velocity kept per second (iOS uses ~0.998/ms ≈ 0.135/s). */
  constructor(private readonly keepPerSecond = 0.06, private readonly stopBelow = 0.02) {}

  start(vx: number, vy: number): void {
    this.vx = vx;
    this.vy = vy;
  }

  get active(): boolean {
    return Math.hypot(this.vx, this.vy) >= this.stopBelow;
  }

  step(dtMs: number): [number, number] {
    if (!this.active) { this.vx = this.vy = 0; return [0, 0]; }
    const k = Math.log(this.keepPerSecond) / 1000; // per ms (negative)
    const decay = Math.exp(k * dtMs);
    // Integral of v*e^(kt) over dt = v*(e^(k dt) - 1)/k
    const factor = (decay - 1) / k;
    const dx = this.vx * factor;
    const dy = this.vy * factor;
    this.vx *= decay;
    this.vy *= decay;
    return [dx, dy];
  }

  stop(): void {
    this.vx = this.vy = 0;
  }
}
