# How it works

Desk Remote has three parts:

- **The phone app**: a web app (PWA) you add to your Home Screen. No App Store needed.
- **The desktop app**: a menu bar app on the Mac or a tray app on Windows. It runs a small agent (Node.js) plus a native helper that moves the pointer, types and controls media.
- **A tiny relay** on Cloudflare's free plan that serves the phone app and introduces the phone to the computer. It never sees your input.

## Connections

The phone reaches the computer in one of three ways, tried in this order:

1. **Direct (WebRTC)**, the default. A tiny relay on Cloudflare's free plan introduces the phone and the computer. They then connect peer to peer, encrypted, over the same Wi-Fi or across the internet when the networks allow it. Setup messages are end-to-end encrypted with a key derived from the pairing token, so the relay can't read or alter them. All input travels directly between phone and Mac.
2. **Tailscale**, optional. If the pairing includes a MagicDNS name, it's tried 1.5 s after WebRTC, or immediately if WebRTC fails.
3. **Local mode**, the fallback. The Mac serves the app itself at `http://<your-mac>.local:4950` to phones on the same Wi-Fi. It needs no internet and no relay, but it isn't encrypted.

```
                       ┌──────── relay (Cloudflare Worker, free) ────────┐
                       │  serves the PWA · forwards encrypted setup msgs  │
                       └────────▲─────────────────────────────▲───────────┘
                                │ wss (setup only)            │ wss (kept open, idle)
iPhone PWA ◀════════ WebRTC data channels (direct, DTLS) ════════▶ agent (Node) ──NDJSON──▶ macremote-helper (Swift)
   │                                                               ▲  127.0.0.1:4949          CGEvent · NSEvent · CoreAudio
   ├── optional: wss://my-mac.tailXXXX.ts.net/ws ─ tailscale serve ┘                           ScreenCaptureKit · NSWorkspace
   └── local mode: http://my-mac.local:4950 (same Wi-Fi) ──────────┘
```

On Windows the helper is the tray app itself (`DeskRemote.exe --helper`), using `SendInput`, Core Audio and the media session API instead of the Swift helper.

## Protocol

**Pointer hot path** (binary, 7 bytes): `u8 type (1 move, 2 scroll) · u16 seq · i16 dx · i16 dy`, little-endian.

- The client accumulates float deltas, keeps the sub-pixel remainder, and sends at most one move frame and one scroll frame per animation frame.
- While `ws.bufferedAmount` exceeds 4 KB, it holds frames back and merges them, so lag never builds up.

**Everything else** is small JSON with a `t` discriminator:

- **Client → agent:** `hello{token}`, `ping`, `btn{b,a: down|up|click|dbl|drag}`, `key{k|ch, mods}`, `mod{m,down}`, `text{s}`, `media{k}`, `volume{v}`, `moveTo{x,y}`, `release`, and `req{id,m,p}`.
- **`req` methods:** `status`, `apps`, `installedApps`, `activate`, `hide`, `quit`, `launch`, `nowPlaying`, `clipboardGet`, `clipboardSet`, `screenshot`, `power`, `appScript`, `volumeGet`.
- **Agent → client:** `welcome`, `pong`, `res{id,ok,data|err}`, `error`.

Every message is validated against a strict schema. AppleScript only comes from fixed templates: only clamped numbers are interpolated, and no text from the client ever is.

**Swift helper:** one JSON command per line on stdin, for example:

```json
{"c":"move","dx":3,"dy":-1}
{"c":"key","ch":"c","mods":["cmd"]}
{"c":"screenshot","id":7,"maxWidth":960}
```

Replies come back as `{"id",ok,data|err}` lines. Consecutive moves and scrolls that queue up are merged. When stdin closes, it releases everything that is held and exits.

## Reliability and safety

- **Stuck input.** All held buttons and modifiers are released when:
  - the socket closes or is replaced by a newer connection;
  - the 6 s heartbeat times out;
  - the page is hidden or backgrounded (the client sends `release`);
  - the agent exits (the helper's stdin closes) or the helper gets SIGTERM.
- **Connection.** The client pings every 2 s and shows a smoothed RTT.
  - A missing pong for 5 s forces a reconnect.
  - Reconnects use exponential backoff with equal jitter (300 ms to 8 s).
  - Returning to the app (visibilitychange, pageshow, focus, online) verifies the socket immediately and replaces it within 1.5 s if it's dead. The UI never blocks.
- **Security.**
  - A 256-bit token is compared in constant time, and the first message must authenticate within 4 s.
  - Origins are checked against an allowlist at the HTTP upgrade.
  - After 8 failed logins in a minute, logins are locked for 60 s.
  - Rate limits are 600 pointer frames/s and 150 JSON messages/s per connection.
  - The agent's WebSocket server binds to loopback only. The local-mode server listens on the network, accepts sockets only from the Mac's own page (its `.local` name or a private IPv4 address), and still requires the token. Auto-pairing through the `Tailscale-User-Login` header is accepted only from loopback, where `tailscale serve` connects, never from the network.
  - The config file is mode 0600, and the app is served with a strict CSP.
- **WebRTC.**
  - The relay room id and the AES-256-GCM key for setup messages are both derived from the token with HKDF, so the relay can't read, forge or alter offers, answers or candidates. That includes swapping in its own DTLS fingerprint.
  - Offers older than 2 minutes or already seen are refused.
  - After the channels open, the session authenticates with the token exactly as over a WebSocket.
  - Pointer frames use an unordered channel with no retransmits. Late frames are still applied, because deltas add up the same in any order.
  - Messages larger than 10,000 characters, such as screenshots and clipboard images, are split into chunks and reassembled.

---

[← Back to README](../README.md) · [Features](features.md) · [Install](install.md) · [Troubleshooting](troubleshooting.md) · [Architecture](architecture.md) · [Development](development.md)
