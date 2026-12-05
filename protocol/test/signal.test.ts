import { describe, expect, it } from "vitest";
import { deriveSignalKeys, fromB64url, b64url, newSid, open, relayUrl, seal, type SignalMsg } from "../src/signal";

const TOKEN = "x".repeat(43);

describe("signaling crypto", () => {
  it("derives a stable room id and key from the token", async () => {
    const a = await deriveSignalKeys(TOKEN);
    const b = await deriveSignalKeys(TOKEN);
    const c = await deriveSignalKeys("y".repeat(43));
    expect(a.room).toMatch(/^[0-9a-f]{32}$/);
    expect(a.room).toBe(b.room);
    expect(c.room).not.toBe(a.room);
    // The room id must not reveal the token.
    expect(a.room).not.toContain(TOKEN.slice(0, 8));
  });

  it("round-trips messages between two holders of the token", async () => {
    const mac = await deriveSignalKeys(TOKEN);
    const phone = await deriveSignalKeys(TOKEN);
    const msg: SignalMsg = { k: "offer", sid: newSid(), sdp: "v=0\r\n", ts: Date.now() };
    const sealed = await seal(phone.key, msg);
    expect(sealed).not.toContain("v=0");
    expect(await open(mac.key, sealed)).toEqual(msg);
  });

  it("uses a fresh IV every time", async () => {
    const { key } = await deriveSignalKeys(TOKEN);
    const msg: SignalMsg = { k: "bye", sid: newSid() };
    expect(await seal(key, msg)).not.toBe(await seal(key, msg));
  });

  it("rejects a different token, tampering, garbage and malformed payloads", async () => {
    const { key } = await deriveSignalKeys(TOKEN);
    const other = await deriveSignalKeys("z".repeat(43));
    const sealed = await seal(key, { k: "answer", sid: newSid(), sdp: "v=0" });
    expect(await open(other.key, sealed)).toBeNull();
    const bytes = fromB64url(sealed)!;
    bytes[20] ^= 1;
    expect(await open(key, b64url(bytes))).toBeNull();
    expect(await open(key, "not base64 !!")).toBeNull();
    expect(await open(key, "")).toBeNull();
    // Valid encryption of an invalid message shape is still refused.
    expect(await open(key, await seal(key, { k: "nope", sid: "abcdefgh" } as unknown as SignalMsg))).toBeNull();
    expect(await open(key, await seal(key, { k: "bye", sid: "bad sid!" } as unknown as SignalMsg))).toBeNull();
  });

  it("builds relay URLs", () => {
    expect(relayUrl("https://remote.example.dev/", "ab12", "mac")).toBe("wss://remote.example.dev/signal/ab12?role=mac");
    expect(relayUrl("http://localhost:8787", "ab12", "phone")).toBe("ws://localhost:8787/signal/ab12?role=phone");
  });
});

import { chunkText, Reassembler } from "../src/chunks";

describe("data channel chunking", () => {
  it("passes small messages through and reassembles large ones in any order", () => {
    const r = new Reassembler();
    expect(chunkText('{"t":"pong"}', 1)).toEqual(['{"t":"pong"}']);
    expect(r.push('{"t":"pong"}')).toBe('{"t":"pong"}');
    const big = JSON.stringify({ t: "res", id: 3, ok: true, data: "é".repeat(25_000) });
    const parts = chunkText(big, 7);
    expect(parts.length).toBe(3);
    expect(r.push(parts[2])).toBeNull();
    expect(r.push(parts[0])).toBeNull();
    expect(r.push(parts[1])).toBe(big);
  });

  it("interleaves concurrent messages and rejects bad chunks", () => {
    const r = new Reassembler(50_000);
    const a = chunkText("a".repeat(15_000), 1);
    const b = chunkText("b".repeat(15_000), 2);
    expect(r.push(a[0])).toBeNull();
    expect(r.push(b[0])).toBeNull();
    expect(r.push(b[1])).toBe("b".repeat(15_000));
    expect(r.push(a[1])).toBe("a".repeat(15_000));
    expect(r.push("\u0001garbage")).toBeNull();
    expect(r.push("\u00019:5:2:x")).toBeNull();
    // Over the size limit: dropped.
    const huge = chunkText("c".repeat(60_000), 3);
    expect(huge.map((c) => r.push(c)).every((x) => x === null)).toBe(true);
  });
});
