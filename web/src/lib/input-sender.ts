// Batches pointer input into at most one move frame and one scroll frame per animation frame.
// Keeps sub-pixel remainders, applies acceleration, runs scroll momentum, and holds frames back
// (merging them) while the socket has a backlog so latency never builds up.
import { FRAME_MOVE, FRAME_SCROLL, encodeFrame } from "@macremote/protocol";
import { Inertia, SubpixelAccumulator, VelocityTracker, transformMove } from "./pointer-math";

export interface FrameSink {
  readonly canSendFrame: boolean;
  sendFrame(buf: ArrayBuffer): boolean;
}

export interface SenderSettings {
  sensitivity: number;
  acceleration: boolean;
  scrollSpeed: number;
  naturalScroll: boolean;
}

export interface Scheduler {
  request(cb: (ts: number) => void): number;
  cancel(h: number): void;
}

const rafScheduler: Scheduler = {
  request: (cb) => requestAnimationFrame(cb),
  cancel: (h) => cancelAnimationFrame(h),
};

/** CSS px of finger travel → Mac scroll pixels at scrollSpeed 1. */
export const SCROLL_GAIN = 1.8;

export class InputSender {
  private move = new SubpixelAccumulator();
  private scroll = new SubpixelAccumulator();
  private velocity = new VelocityTracker();
  private inertia = new Inertia();
  private seq = 0;
  private raf: number | null = null;
  private lastFrameTs: number | null = null;
  framesSent = 0;

  constructor(
    private readonly sink: () => FrameSink | null,
    private readonly settings: () => SenderSettings,
    private readonly scheduler: Scheduler = rafScheduler,
  ) {}

  private scrollFactor(): number {
    const s = this.settings();
    // Natural: content follows the finger (finger down → content down → wheel "up", positive).
    return SCROLL_GAIN * s.scrollSpeed * (s.naturalScroll ? 1 : -1);
  }

  /** Raw finger delta from the trackpad (acceleration applied here). */
  addMove(dx: number, dy: number, dtMs: number): void {
    const [mx, my] = transformMove(dx, dy, dtMs, this.settings());
    this.move.add(mx, my);
    this.schedule();
  }

  /** Already-scaled cursor delta (air mouse, scroll strip). */
  addRawMove(dx: number, dy: number): void {
    this.move.add(dx, dy);
    this.schedule();
  }

  scrollStart(): void {
    this.inertia.stop();
    this.velocity.reset();
  }

  addScroll(dx: number, dy: number, t: number): void {
    const f = this.scrollFactor();
    this.scroll.add(dx * f, dy * f);
    this.velocity.add(t, dx, dy);
    this.schedule();
  }

  scrollEnd(t: number): void {
    const [vx, vy] = this.velocity.velocity(t);
    this.velocity.reset();
    if (Math.hypot(vx, vy) > 0.25) {
      this.inertia.start(vx, vy);
      this.lastFrameTs = null;
      this.schedule();
    }
  }

  stopAll(): void {
    this.inertia.stop();
    this.move.reset();
    this.scroll.reset();
  }

  get momentumActive(): boolean {
    return this.inertia.active;
  }

  private schedule(): void {
    if (this.raf == null) this.raf = this.scheduler.request((ts) => this.frame(ts));
  }

  /** One animation frame: integrate momentum, then send ≤1 move and ≤1 scroll frame. */
  frame(ts: number): void {
    this.raf = null;
    if (this.inertia.active) {
      const dt = this.lastFrameTs == null ? 16 : Math.min(ts - this.lastFrameTs, 50);
      const [dx, dy] = this.inertia.step(dt);
      const f = this.scrollFactor();
      this.scroll.add(dx * f, dy * f);
    }
    this.lastFrameTs = ts;

    const sink = this.sink();
    if (!sink) {
      this.stopAll();
      return;
    }
    if (sink.canSendFrame) {
      if (this.move.hasWhole) {
        const [x, y] = this.move.take();
        if (sink.sendFrame(encodeFrame({ type: FRAME_MOVE, seq: this.seq = (this.seq + 1) & 0xffff, dx: x, dy: y }))) this.framesSent++;
      }
      if (this.scroll.hasWhole) {
        const [x, y] = this.scroll.take();
        if (sink.sendFrame(encodeFrame({ type: FRAME_SCROLL, seq: this.seq = (this.seq + 1) & 0xffff, dx: x, dy: y }))) this.framesSent++;
      }
    }
    // Keep ticking while momentum runs or a backlog is waiting for the socket to drain.
    if (this.inertia.active || this.move.hasWhole || this.scroll.hasWhole) this.schedule();
    else this.lastFrameTs = null;
  }

  /** New connection: sequence numbers restart from zero on the agent side. */
  resetSeq(): void {
    this.seq = 0;
  }
}
