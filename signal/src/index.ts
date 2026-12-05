// Mac Remote relay + web host, on Cloudflare's free plan.
//
// - Serves the static iPhone app (web/out) as Workers static assets.
// - /signal/<room>?role=mac|phone is a WebSocket into a Durable Object for that room. The Mac
//   stays connected (hibernated, so it costs nothing while idle); a phone connects only for the
//   second or so it takes to set up WebRTC. The relay just forwards opaque, end-to-end encrypted
//   envelopes between them: it can't read them, and it never sees trackpad or keyboard traffic.
import { DurableObject } from "cloudflare:workers";

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  ASSETS: Fetcher;
}

const ROOM = /^\/signal\/([0-9a-f]{32})$/;
/** Envelopes are SDP / ICE candidates: a few KB at most. */
const MAX_MESSAGE = 32 * 1024;
/** Phones that may be setting up a connection to one Mac at the same time. */
const MAX_PHONES = 8;
/** Per-socket rate limit: messages per window. */
const RATE_WINDOW_MS = 10_000;
const RATE_MAX = 120;
/** Phones only need the relay briefly; drop ones that linger. */
const PHONE_MAX_AGE_MS = 2 * 60_000;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/signal/health") {
      return Response.json({ ok: true, app: "mac-remote-signal" }, { headers: { "cache-control": "no-store" } });
    }
    const m = ROOM.exec(url.pathname);
    if (m) {
      if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
      const role = url.searchParams.get("role");
      if (role !== "mac" && role !== "phone") return new Response("Bad role", { status: 400 });
      return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    }
    if (url.pathname.startsWith("/signal/")) return new Response("Not found", { status: 404 });
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;

interface Attachment {
  role: "mac" | "phone";
  id: string;
  at: number;
}

export class Room extends DurableObject<Env> {
  /** In-memory rate-limit counters. Lost on hibernation, which only makes them more lenient. */
  private rate = new Map<WebSocket, { start: number; n: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keepalives are answered by the runtime without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(req: Request): Promise<Response> {
    const role = new URL(req.url).searchParams.get("role") as "mac" | "phone";
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const id = role === "mac" ? "mac" : `p${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    if (role === "mac") {
      // One Mac per room: a newer connection (agent restarted, network changed) replaces the old one.
      for (const old of this.ctx.getWebSockets("mac")) close(old, 4000, "Replaced");
    } else {
      const phones = this.ctx.getWebSockets("phone")
        .map((ws) => ({ ws, a: ws.deserializeAttachment() as Attachment }))
        .sort((x, y) => x.a.at - y.a.at);
      const now = Date.now();
      for (const p of phones) if (now - p.a.at > PHONE_MAX_AGE_MS) close(p.ws, 4000, "Expired");
      const live = phones.filter((p) => now - p.a.at <= PHONE_MAX_AGE_MS);
      for (const p of live.slice(0, Math.max(0, live.length - (MAX_PHONES - 1)))) close(p.ws, 4000, "Too many phones");
    }

    this.ctx.acceptWebSocket(server, [role, id]);
    server.serializeAttachment({ role, id, at: Date.now() } satisfies Attachment);

    if (role === "phone") {
      server.send(JSON.stringify({ sys: this.ctx.getWebSockets("mac").length ? "online" : "offline" }));
    } else {
      for (const p of this.ctx.getWebSockets("phone")) send(p, { sys: "online" });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string" || message.length > MAX_MESSAGE) { close(ws, 1009, "Message too big"); return; }
    if (!this.allow(ws)) { close(ws, 1008, "Rate limited"); return; }
    let env: { to?: unknown; d?: unknown };
    try { env = JSON.parse(message); } catch { return; }
    if (!env || typeof env.d !== "string") return;
    const me = ws.deserializeAttachment() as Attachment;

    if (me.role === "phone") {
      const mac = this.ctx.getWebSockets("mac")[0];
      if (!mac) { send(ws, { sys: "offline" }); return; }
      send(mac, { from: me.id, d: env.d });
      return;
    }
    // From the Mac: deliver to the phone it names.
    if (typeof env.to !== "string" || !/^p[0-9a-f]{16}$/.test(env.to)) return;
    const phone = this.ctx.getWebSockets(env.to)[0];
    if (phone) send(phone, { from: "mac", d: env.d });
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    this.rate.delete(ws);
    const me = ws.deserializeAttachment() as Attachment | null;
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, "Closed"); } catch { /* already closed */ }
    if (me?.role === "mac" && this.ctx.getWebSockets("mac").every((w) => w === ws)) {
      for (const p of this.ctx.getWebSockets("phone")) send(p, { sys: "offline" });
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.rate.delete(ws);
  }

  private allow(ws: WebSocket): boolean {
    const now = Date.now();
    let r = this.rate.get(ws);
    if (!r || now - r.start > RATE_WINDOW_MS) { r = { start: now, n: 0 }; this.rate.set(ws, r); }
    return ++r.n <= RATE_MAX;
  }
}

function send(ws: WebSocket, msg: unknown): void {
  try { ws.send(JSON.stringify(msg)); } catch { /* closing */ }
}

function close(ws: WebSocket, code: number, reason: string): void {
  try { ws.close(code, reason); } catch { /* already closed */ }
}
