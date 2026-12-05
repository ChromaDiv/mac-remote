import { beforeEach, describe, expect, it } from "vitest";
import { GestureEngine, type GestureSink } from "../src/lib/gestures";

type Ev = [string, ...unknown[]];

function makeSink() {
  const events: Ev[] = [];
  const sink: GestureSink = {
    move: (dx, dy) => events.push(["move", Math.round(dx), Math.round(dy)]),
    scrollStart: () => events.push(["scrollStart"]),
    scroll: (dx, dy) => events.push(["scroll", Math.round(dx), Math.round(dy)]),
    scrollEnd: () => events.push(["scrollEnd"]),
    click: (b) => events.push(["click", b]),
    press: (b) => events.push(["press", b]),
    release: (b) => events.push(["release", b]),
    pinch: (d) => events.push(["pinch", d]),
    swipe: (d) => events.push(["swipe", d]),
  };
  return { sink, events, of: (k: string) => events.filter((e) => e[0] === k) };
}

describe("GestureEngine", () => {
  let s: ReturnType<typeof makeSink>;
  let g: GestureEngine;
  beforeEach(() => { s = makeSink(); g = new GestureEngine(s.sink); });

  it("one-finger tap = left click", () => {
    g.down(1, 100, 100, 0);
    g.move(1, 102, 101, 50);
    g.up(1, 100);
    expect(s.of("click")).toEqual([["click", "left"]]);
    expect(s.of("move")).toEqual([]); // under the slop: no jitter
  });

  it("long press without movement is not a click", () => {
    g.down(1, 100, 100, 0);
    g.up(1, 600);
    expect(s.of("click")).toEqual([]);
  });

  it("one-finger move moves the cursor after the slop, without losing the slop distance", () => {
    g.down(1, 100, 100, 0);
    g.move(1, 102, 100, 10);
    g.move(1, 110, 100, 20);
    g.move(1, 120, 100, 30);
    g.up(1, 400);
    const total = s.of("move").reduce((a, e) => a + (e[1] as number), 0);
    expect(total).toBe(20);
    expect(s.of("click")).toEqual([]);
  });

  it("double tap = two clicks (Mac counts a double-click)", () => {
    g.down(1, 100, 100, 0); g.up(1, 80);
    g.down(1, 102, 101, 180); g.up(1, 250);
    expect(s.of("click")).toEqual([["click", "left"], ["click", "left"]]);
    expect(s.of("press")).toEqual([]);
  });

  it("double-tap-and-hold then move = drag", () => {
    g.down(1, 100, 100, 0); g.up(1, 80);
    g.down(1, 100, 100, 200);
    g.move(1, 115, 100, 250);
    g.move(1, 140, 120, 300);
    g.up(1, 400);
    expect(s.events.filter((e) => e[0] !== "scrollStart")).toEqual([
      ["click", "left"], ["press", "left"], ["move", 15, 0], ["move", 25, 20], ["release", "left"],
    ]);
  });

  it("a tap long after the last one does not start a drag", () => {
    g.down(1, 100, 100, 0); g.up(1, 80);
    g.down(1, 100, 100, 1000);
    g.move(1, 130, 100, 1050);
    g.up(1, 1100);
    expect(s.of("press")).toEqual([]);
  });

  it("two-finger tap = right click", () => {
    g.down(1, 100, 100, 0);
    g.down(2, 150, 100, 20);
    g.up(1, 120); g.up(2, 130);
    expect(s.of("click")).toEqual([["click", "right"]]);
  });

  it("two-finger move = scroll with an end for momentum; remaining finger doesn't move the cursor", () => {
    g.down(1, 100, 100, 0);
    g.down(2, 160, 100, 5);
    for (let i = 1; i <= 5; i++) { g.move(1, 100, 100 + i * 10, i * 16); g.move(2, 160, 100 + i * 10, i * 16); }
    g.up(1, 100);
    g.move(2, 160, 300, 120);
    g.up(2, 140);
    const dy = s.of("scroll").reduce((a, e) => a + (e[2] as number), 0);
    expect(dy).toBe(50);
    expect(s.of("scrollEnd")).toHaveLength(1);
    expect(s.of("move")).toEqual([]);
    expect(s.of("click")).toEqual([]);
  });

  it("pinch out/in = zoom steps", () => {
    g.down(1, 100, 200, 0);
    g.down(2, 140, 200, 5);
    for (let i = 1; i <= 10; i++) { g.move(1, 100 - i * 10, 200, i * 16); g.move(2, 140 + i * 10, 200, i * 16); }
    g.up(1, 300); g.up(2, 300);
    const steps = s.of("pinch");
    expect(steps.length).toBeGreaterThanOrEqual(2);
    expect(steps.every((e) => e[1] === 1)).toBe(true);
    expect(s.of("scroll")).toEqual([]);

    s.events.length = 0;
    g.down(1, 0, 200, 1000);
    g.down(2, 300, 200, 1005);
    for (let i = 1; i <= 10; i++) { g.move(1, i * 12, 200, 1000 + i * 16); g.move(2, 300 - i * 12, 200, 1000 + i * 16); }
    g.up(1, 1300); g.up(2, 1300);
    expect(s.of("pinch").every((e) => e[1] === -1)).toBe(true);
    expect(s.of("pinch").length).toBeGreaterThanOrEqual(3);
  });

  it("three-finger drag presses, moves with the centroid, releases", () => {
    g = new GestureEngine(s.sink, { threeFinger: "drag" });
    g.down(1, 100, 100, 0); g.down(2, 140, 100, 5); g.down(3, 180, 100, 10);
    for (let i = 1; i <= 4; i++) for (const id of [1, 2, 3]) g.move(id, 100 + (id - 1) * 40 + i * 6, 100, 10 + i * 16);
    g.up(1, 200); g.up(2, 210); g.up(3, 220);
    expect(s.of("press")).toEqual([["press", "left"]]);
    expect(s.of("release")).toEqual([["release", "left"]]);
    expect(s.of("move").length).toBeGreaterThan(0);
  });

  const threeFingerSwipe = (dx: number, dy: number) => {
    g.down(1, 100, 300, 0); g.down(2, 140, 300, 5); g.down(3, 180, 300, 10);
    for (let i = 1; i <= 8; i++) for (const id of [1, 2, 3]) g.move(id, 100 + (id - 1) * 40 + (dx * i) / 8, 300 + (dy * i) / 8, 10 + i * 16);
    g.up(1, 200); g.up(2, 205); g.up(3, 210);
  };

  it("three-finger swipes map to the four directions, once per gesture", () => {
    threeFingerSwipe(-120, 0);
    threeFingerSwipe(120, 8);
    threeFingerSwipe(5, -120);
    threeFingerSwipe(-6, 120);
    expect(s.of("swipe")).toEqual([["swipe", "left"], ["swipe", "right"], ["swipe", "up"], ["swipe", "down"]]);
    // A swipe never moves the pointer, presses a button or clicks.
    expect(s.of("move")).toEqual([]);
    expect(s.of("press")).toEqual([]);
    expect(s.of("click")).toEqual([]);
  });

  it("a small three-finger wobble is not a swipe", () => {
    threeFingerSwipe(20, 10);
    expect(s.of("swipe")).toEqual([]);
  });

  it("three-finger tap = middle click", () => {
    g.down(1, 100, 100, 0); g.down(2, 140, 100, 5); g.down(3, 180, 100, 10);
    g.up(1, 100); g.up(2, 100); g.up(3, 100);
    expect(s.of("click")).toEqual([["click", "middle"]]);
  });

  it("reset releases a drag in progress (stuck-input protection)", () => {
    g.down(1, 100, 100, 0); g.up(1, 80);
    g.down(1, 100, 100, 200);
    g.move(1, 130, 100, 250);
    g.reset();
    expect(s.of("release")).toEqual([["release", "left"]]);
    expect(g.pointerCount).toBe(0);
  });

  it("cancelled touches never click", () => {
    g.down(1, 100, 100, 0);
    g.up(1, 50, true);
    expect(s.of("click")).toEqual([]);
  });
});
