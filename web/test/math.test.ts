import { describe, expect, it } from "vitest";
import { ACCEL_MAX_GAIN, ACCEL_MIN_GAIN, Inertia, SubpixelAccumulator, VelocityTracker, accelGain, transformMove } from "../src/lib/pointer-math";
import { backoffDelay } from "../src/lib/backoff";
import { sentinelDiff, textDiff } from "../src/lib/textdiff";
import { InputSender, SCROLL_GAIN, type FrameSink } from "../src/lib/input-sender";
import { FRAME_MOVE, FRAME_SCROLL, decodeFrame } from "@macremote/protocol";

describe("acceleration curve", () => {
  it("is 1 when disabled", () => {
    expect(accelGain(0, false)).toBe(1);
    expect(accelGain(10, false)).toBe(1);
  });
  it("is monotonic and bounded", () => {
    let prev = 0;
    for (let s = 0; s <= 10; s += 0.05) {
      const g = accelGain(s, true);
      expect(g).toBeGreaterThanOrEqual(prev);
      expect(g).toBeGreaterThanOrEqual(ACCEL_MIN_GAIN);
      expect(g).toBeLessThanOrEqual(ACCEL_MAX_GAIN);
      prev = g;
    }
    expect(accelGain(0.05, true)).toBeLessThan(1);   // slow = precise
    expect(accelGain(3, true)).toBeGreaterThan(2.5); // flick = far
  });
  it("applies sensitivity and guards zero dt", () => {
    const [x, y] = transformMove(4, -3, 0, { sensitivity: 2, acceleration: false });
    expect([x, y]).toEqual([8, -6]);
    const [ax] = transformMove(1, 0, 0, { sensitivity: 1, acceleration: true });
    expect(Number.isFinite(ax)).toBe(true);
  });
});

describe("sub-pixel accumulator", () => {
  it("never loses slow movement", () => {
    const a = new SubpixelAccumulator();
    let total = 0;
    for (let i = 0; i < 100; i++) {
      a.add(0.3, -0.3);
      total += a.take()[0];
    }
    const [rx] = a.remainder;
    expect(total).toBeGreaterThanOrEqual(29);
    expect(total + rx).toBeCloseTo(30, 9); // whole pixels sent + remainder kept = exact input
    expect(Math.abs(rx)).toBeLessThan(1);
  });
  it("truncates toward zero for negatives", () => {
    const a = new SubpixelAccumulator();
    a.add(-1.7, 2.7);
    expect(a.take()).toEqual([-1, 2]);
    expect(a.remainder[0]).toBeCloseTo(-0.7);
  });
});

describe("velocity + inertia", () => {
  it("estimates velocity over the recent window only", () => {
    const v = new VelocityTracker(90);
    v.add(0, 100, 0);   // old, outside window at t=200
    v.add(150, 5, 0);
    v.add(166, 5, 0);
    v.add(182, 5, 0);
    v.add(198, 5, 0);
    const [vx] = v.velocity(200);
    expect(vx).toBeGreaterThan(0.3);
    expect(vx).toBeLessThan(0.5);
  });
  it("decays to a stop, travelling a finite distance", () => {
    const i = new Inertia();
    i.start(2, 0);
    let dist = 0, frames = 0;
    while (i.active && frames < 1000) { dist += i.step(16)[0]; frames++; }
    expect(i.active).toBe(false);
    expect(frames).toBeLessThan(400);
    // analytic total: v0 / -k  with k = ln(0.06)/1000
    expect(dist).toBeGreaterThan(500);
    expect(dist).toBeLessThan(2 / (-Math.log(0.06) / 1000) + 1);
  });
  it("is frame-rate independent", () => {
    const total = (dt: number, n: number) => {
      const x = new Inertia();
      x.start(1, 0);
      let sum = 0;
      for (let k = 0; k < n; k++) sum += x.step(dt)[0];
      return sum;
    };
    expect(total(16, 30)).toBeCloseTo(total(8, 60), 6);
  });
});

describe("backoff", () => {
  it("grows exponentially with jitter and caps", () => {
    expect(backoffDelay(0, 300, 8000, () => 0)).toBe(150);
    expect(backoffDelay(0, 300, 8000, () => 1)).toBe(300);
    expect(backoffDelay(3, 300, 8000, () => 0.5)).toBe(1800);
    expect(backoffDelay(20, 300, 8000, () => 1)).toBe(8000);
    expect(backoffDelay(20, 300, 8000, () => 0)).toBe(4000);
  });
});

describe("text diff for native keyboard", () => {
  it("handles typing, deletion, autocorrect and emoji", () => {
    expect(textDiff("", "h")).toEqual({ backspaces: 0, insert: "h" });
    expect(textDiff("hel", "he")).toEqual({ backspaces: 1, insert: "" });
    expect(textDiff("teh ", "the ")).toEqual({ backspaces: 3, insert: "he " });
    expect(textDiff("hi 👋", "hi ")).toEqual({ backspaces: 1, insert: "" });
    expect(textDiff("nihao", "你好")).toEqual({ backspaces: 5, insert: "你好" });
  });
});

describe("sentinel diff (live typing field)", () => {
  const Z = "\u200B";
  it("ignores where the caret put the sentinel", () => {
    expect(sentinelDiff(Z, "H" + Z, Z)).toEqual({ backspaces: 0, insert: "H" });
    expect(sentinelDiff(Z + "ab", Z + "abc", Z)).toEqual({ backspaces: 0, insert: "c" });
  });
  it("treats deleting the sentinel as Backspace on the Mac", () => {
    expect(sentinelDiff(Z, "", Z)).toEqual({ backspaces: 1, insert: "" });
  });
  it("handles normal deletes and autocorrect", () => {
    expect(sentinelDiff(Z + "teh", Z + "te", Z)).toEqual({ backspaces: 1, insert: "" });
    expect(sentinelDiff(Z + "teh ", Z + "the ", Z)).toEqual({ backspaces: 3, insert: "he " });
  });
});

describe("InputSender", () => {
  function setup(canSend = true) {
    const frames: ReturnType<typeof decodeFrame>[] = [];
    let cb: ((ts: number) => void) | null = null;
    const sink: FrameSink & { can: boolean } = {
      can: canSend,
      get canSendFrame() { return this.can; },
      sendFrame(buf) { frames.push(decodeFrame(buf)); return true; },
    };
    const sched = { request: (f: (ts: number) => void) => { cb = f; return 1; }, cancel: () => { cb = null; } };
    const settings = { sensitivity: 1, acceleration: false, scrollSpeed: 1, naturalScroll: true };
    const s = new InputSender(() => sink, () => settings, sched);
    const run = (ts: number) => { const f = cb; cb = null; f?.(ts); };
    return { s, frames, sink, run, settings, pending: () => cb !== null };
  }

  it("coalesces many moves into one frame per animation frame", () => {
    const { s, frames, run } = setup();
    for (let i = 0; i < 10; i++) s.addMove(1.5, 0.5, 16);
    run(16);
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ type: FRAME_MOVE, dx: 15, dy: 5 });
  });

  it("holds frames while the socket is backed up and sends the merged total after", () => {
    const { s, frames, sink, run, pending } = setup(false);
    s.addMove(5, 0, 16); run(16);
    s.addMove(5, 0, 16); run(32);
    expect(frames).toHaveLength(0);
    expect(pending()).toBe(true);
    sink.can = true;
    run(48);
    expect(frames).toHaveLength(1);
    expect(frames[0]!.dx).toBe(10);
  });

  it("applies scroll direction and runs momentum after a flick", () => {
    const { s, frames, run, settings, pending } = setup();
    s.scrollStart();
    for (let t = 0; t <= 64; t += 16) s.addScroll(0, 10, t);
    run(64);
    expect(frames[0]).toMatchObject({ type: FRAME_SCROLL, dy: Math.trunc(50 * SCROLL_GAIN) });
    s.scrollEnd(70);
    expect(s.momentumActive).toBe(true);
    let ts = 80;
    while (pending() && ts < 5000) { run(ts); ts += 16; }
    expect(s.momentumActive).toBe(false);
    expect(frames.length).toBeGreaterThan(5);
    expect(frames.every((f) => f!.dy >= 0)).toBe(true);

    settings.naturalScroll = false;
    frames.length = 0;
    s.addScroll(0, 10, 9000); run(9000);
    expect(frames[0]!.dy).toBeLessThan(0);
  });

  it("increments sequence numbers", () => {
    const { s, frames, run } = setup();
    s.addMove(2, 0, 16); run(1);
    s.addMove(2, 0, 16); run(2);
    expect(frames[1]!.seq).toBe(((frames[0]!.seq + 1) & 0xffff));
  });
});
