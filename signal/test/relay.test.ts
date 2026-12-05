// Runs the real Worker + Durable Object locally (workerd via Wrangler) and talks to it over WebSockets.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { unstable_startWorker } from "wrangler";
import WebSocket from "ws";
import { join } from "node:path";

let worker: Awaited<ReturnType<typeof unstable_startWorker>>;
let base = "";
const ROOM = "0123456789abcdef0123456789abcdef";

beforeAll(async () => {
  worker = await unstable_startWorker({
    config: join(import.meta.dirname, "..", "wrangler.test.jsonc"),
    dev: { server: { port: 0 }, inspector: false, logLevel: "error" },
  });
  const url = await worker.url;
  base = url.toString().replace(/\/$/, "").replace(/^http/, "ws");
}, 60_000);

afterAll(async () => { await worker?.dispose(); });

/** A WebSocket client that buffers incoming JSON so tests can await the next message. */
async function client(path: string) {
  const ws = new WebSocket(`${base}${path}`);
  const queue: unknown[] = [];
  const waiters: ((m: unknown) => void)[] = [];
  ws.on("message", (d) => {
    const m = d.toString() === "pong" ? "pong" : JSON.parse(d.toString());
    const w = waiters.shift();
    if (w) w(m); else queue.push(m);
  });
  const closed = new Promise<number>((r) => ws.on("close", (code) => r(code)));
  await new Promise<void>((res, rej) => { ws.once("open", () => res()); ws.once("error", rej); });
  return {
    ws,
    closed,
    next: (ms = 3000) => new Promise<unknown>((res, rej) => {
      if (queue.length) return res(queue.shift());
      const t = setTimeout(() => rej(new Error("timeout waiting for message")), ms);
      waiters.push((m) => { clearTimeout(t); res(m); });
    }),
    send: (m: unknown) => ws.send(typeof m === "string" ? m : JSON.stringify(m)),
  };
}

describe("signaling relay", () => {
  it("serves health and static assets, refuses bad rooms and roles", async () => {
    const http = base.replace(/^ws/, "http");
    expect(await (await fetch(`${http}/signal/health`)).json()).toMatchObject({ ok: true });
    expect(await (await fetch(`${http}/`)).text()).toContain("fixture");
    expect((await fetch(`${http}/signal/${ROOM}?role=mac`)).status).toBe(426);
    expect((await fetch(`${http}/signal/not-a-room`)).status).toBe(404);
    await expect(client(`/signal/${ROOM}?role=admin`)).rejects.toThrow();
  });

  it("tells a phone when the Mac is offline", async () => {
    const room = "f".repeat(32);
    const phone = await client(`/signal/${room}?role=phone`);
    expect(await phone.next()).toEqual({ sys: "offline" });
    phone.send({ d: "hello" });
    expect(await phone.next()).toEqual({ sys: "offline" });
    phone.ws.close();
  });

  it("relays between the Mac and a phone, and announces the Mac coming online", async () => {
    const room = "a".repeat(32);
    const phone = await client(`/signal/${room}?role=phone`);
    expect(await phone.next()).toEqual({ sys: "offline" });
    const mac = await client(`/signal/${room}?role=mac`);
    expect(await phone.next()).toEqual({ sys: "online" });

    phone.send({ d: "sealed-offer" });
    const got = (await mac.next()) as { from: string; d: string };
    expect(got.d).toBe("sealed-offer");
    expect(got.from).toMatch(/^p[0-9a-f]{16}$/);

    mac.send({ to: got.from, d: "sealed-answer" });
    expect(await phone.next()).toEqual({ from: "mac", d: "sealed-answer" });

    // Keepalive is answered without waking the object.
    mac.send("ping");
    expect(await mac.next()).toBe("pong");

    mac.ws.close();
    expect(await phone.next()).toEqual({ sys: "offline" });
    phone.ws.close();
  });

  it("keeps rooms isolated and replaces an older Mac connection", async () => {
    const r1 = "b".repeat(32);
    const r2 = "c".repeat(32);
    const mac1 = await client(`/signal/${r1}?role=mac`);
    const other = await client(`/signal/${r2}?role=mac`);
    const mac2 = await client(`/signal/${r1}?role=mac`);
    // The relay sends a close frame; local workerd doesn't always end the TCP stream promptly, so
    // check that the socket is closing rather than waiting for the final close event.
    await expect.poll(() => mac1.ws.readyState, { timeout: 3000 }).toBeGreaterThanOrEqual(WebSocket.CLOSING);
    const phone = await client(`/signal/${r1}?role=phone`);
    expect(await phone.next()).toEqual({ sys: "online" });
    phone.send({ d: "x" });
    expect(((await mac2.next()) as { d: string }).d).toBe("x");
    await expect(other.next(500)).rejects.toThrow("timeout");
    for (const c of [mac2, other, phone]) c.ws.close();
  });

  it("drops oversized messages and ignores a Mac addressing an unknown phone", async () => {
    const room = "d".repeat(32);
    const mac = await client(`/signal/${room}?role=mac`);
    mac.send({ to: "p0000000000000000", d: "nobody" });
    mac.send({ to: "../../etc", d: "bad" });
    const phone = await client(`/signal/${room}?role=phone`);
    expect(await phone.next()).toEqual({ sys: "online" });
    phone.send({ d: "x".repeat(40 * 1024) });
    expect(await phone.closed).toBe(1009);
    mac.ws.close();
  });
});
