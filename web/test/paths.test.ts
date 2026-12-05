import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pairingFragment, parsePairing } from "../src/lib/pairing";
import { RaceSocket } from "../src/lib/race";
import type { SocketLike } from "../src/lib/transport";

const tok = "T".repeat(43);

describe("pairing links with WebRTC and local mode", () => {
  it("parses a token-only pairing with a relay and a local address", () => {
    expect(parsePairing(`https://remote.example.dev/#pair&t=${tok}&s=https%3A%2F%2Fremote.example.dev&l=Johns-MacBook.local%3A4950`)).toEqual({
      host: "", token: tok, relay: "https://remote.example.dev", lan: "Johns-MacBook.local:4950",
    });
  });

  it("keeps Tailscale pairings working", () => {
    expect(parsePairing(`#pair&h=mac.tail1.ts.net&t=${tok}`)).toEqual({ host: "mac.tail1.ts.net", token: tok });
  });

  it("requires at least one way to reach the Mac", () => {
    expect(parsePairing(`#pair&t=${tok}`)).toBeNull();
  });

  it("refuses insecure or malformed relays and local addresses", () => {
    expect(parsePairing(`#pair&t=${tok}&s=http%3A%2F%2Fevil.example`)).toBeNull();
    expect(parsePairing(`#pair&t=${tok}&s=javascript%3Aalert(1)`)).toBeNull();
    expect(parsePairing(`#pair&t=${tok}&s=not-a-url`)).toBeNull();
    expect(parsePairing(`#pair&t=${tok}&l=evil.com%2Fpath`)).toBeNull();
    expect(parsePairing(`#pair&t=${tok}&l=a%20b.local`)).toBeNull();
    // http is fine for a relay on this machine (development).
    expect(parsePairing(`#pair&t=${tok}&s=http%3A%2F%2Flocalhost%3A8787`)?.relay).toBe("http://localhost:8787");
  });

  it("round-trips through pairingFragment", () => {
    const p = { host: "mac.tail1.ts.net", token: tok, relay: "https://r.example.dev", lan: "mac.local:4950" };
    expect(parsePairing(pairingFragment(p))).toEqual(p);
  });
});

/** A socket whose fate the test decides. */
class FakeSocket implements SocketLike {
  binaryType = "blob";
  readyState = 0;
  bufferedAmount = 0;
  sent: unknown[] = [];
  closed = false;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code: number; reason?: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  constructor(readonly via: string) {}
  send(d: string | ArrayBuffer) { this.sent.push(d); }
  close() { this.closed = true; this.readyState = 3; }
  open() { this.readyState = 1; this.onopen?.({}); }
  fail(code: number, reason?: string) { this.readyState = 3; this.onclose?.({ code, reason }); }
}

describe("RaceSocket", () => {
  let made: FakeSocket[];
  const cand = (via: string, delayMs: number) => ({ create: () => { const s = new FakeSocket(via); made.push(s); return s; }, delayMs });
  beforeEach(() => { made = []; vi.useFakeTimers(); });
  afterEach(() => vi.useRealTimers());

  it("prefers the first path when it opens within its head start", () => {
    const r = new RaceSocket([cand("rtc", 0), cand("ts", 1500)]);
    const opened = vi.fn();
    r.onopen = opened;
    expect(made.map((s) => s.via)).toEqual(["rtc"]);
    made[0].open();
    expect(opened).toHaveBeenCalledOnce();
    expect(r.via).toBe("rtc");
    vi.advanceTimersByTime(5000);
    expect(made.length).toBe(1); // the fallback was never started
    r.send("x");
    expect(made[0].sent).toEqual(["x"]);
  });

  it("starts the fallback after the head start, and the first to open wins", () => {
    const r = new RaceSocket([cand("rtc", 0), cand("ts", 1500)]);
    vi.advanceTimersByTime(1500);
    expect(made.length).toBe(2);
    made[1].open();
    expect(r.via).toBe("ts");
    expect(made[0].closed).toBe(true);
  });

  it("starts the fallback immediately when the first path fails early", () => {
    const r = new RaceSocket([cand("rtc", 0), cand("ts", 1500)]);
    made[0].fail(4100, "Mac is offline");
    expect(made.length).toBe(2);
    made[1].open();
    expect(r.via).toBe("ts");
  });

  it("reports the preferred path's failure when everything fails", () => {
    const r = new RaceSocket([cand("rtc", 0), cand("ts", 1500)]);
    const closed = vi.fn();
    r.onclose = closed;
    made[0].fail(4100, "Mac is offline");
    made[1].fail(1006);
    expect(closed).toHaveBeenCalledWith({ code: 4100, reason: "Mac is offline" });
    expect(r.readyState).toBe(3);
  });

  it("forwards messages and close from the winner only", () => {
    const r = new RaceSocket([cand("rtc", 0), cand("ts", 1500)]);
    vi.advanceTimersByTime(1500);
    const msgs: unknown[] = [];
    r.onmessage = (ev) => msgs.push(ev.data);
    const closed = vi.fn();
    r.onclose = closed;
    made[0].open();
    made[0].onmessage?.({ data: "hello" });
    expect(msgs).toEqual(["hello"]);
    expect(made[1].closed).toBe(true);
    made[0].fail(4005);
    expect(closed).toHaveBeenCalledWith({ code: 4005, reason: undefined });
  });

  it("closing the race closes every attempt and cancels pending ones", () => {
    const r = new RaceSocket([cand("rtc", 0), cand("ts", 1500)]);
    r.close(1000, "bye");
    vi.advanceTimersByTime(5000);
    expect(made.length).toBe(1);
    expect(made[0].closed).toBe(true);
  });
});
