# Mac Remote

An iPhone Home Screen web app (PWA) that turns your phone into a trackpad, keyboard, media remote and more for your Mac. It talks directly to a small agent on the Mac over your Tailscale tailnet.

```
iPhone PWA (Vercel, static) ──wss://my-mac.tailXXXX.ts.net/ws──▶ tailscale serve (HTTPS)
                                                                        │
                                                          http://127.0.0.1:4949
                                                                        ▼
                                                   agent (Node) ──stdin/stdout NDJSON──▶ macremote-helper (Swift)
                                                                                          CGEvent · NSEvent · CoreAudio
                                                                                          ScreenCaptureKit · NSWorkspace
```

## Repository layout

| Path | What |
|---|---|
| `protocol/` | Shared TypeScript: message types, 7-byte binary pointer frames, strict validation, smart media presets |
| `agent/src/` | WebSocket server (127.0.0.1 only), auth, rate limiting, helper bridge with backpressure, AppleScript templates, doctor, launchd installer |
| `agent/helper/` | Swift helper: mouse/keyboard/media injection, volume, brightness, apps, clipboard, screenshots |
| `web/` | Next.js App Router + Tailwind v4, static export, PWA (manifest, service worker, icons, splash screens) |

## Features

- **Trackpad**: move, tap to click, double-tap for a double-click, two-finger tap for right-click, two-finger scroll with momentum, pinch for ⌘+/⌘−, three-finger drag (a three-finger tap is a middle click), double-tap-and-hold to drag.
  - Left, middle and right buttons. Hold one for more than 1 s to lock it pressed; tap it again to release.
  - Scroll strip, air mouse (gyroscope), left-handed layout, adjustable speed, acceleration and scroll direction.
- **Keyboard**: uses the native iOS keyboard, so any language, autocorrect and dictation work. Text is sent as Unicode.
  - Special keys: Esc, Tab, arrows, Delete, F1–F12, Home/End/PgUp/PgDn.
  - Sticky modifiers. Tap once to apply to the next key, tap again to hold, long-press to send the modifier alone.
  - 28 built-in Mac shortcuts plus your own custom shortcut buttons.
- **Media**: play/pause, ±seek, next/previous, absolute volume slider, mute, brightness, fullscreen.
  - Smart presets pick the right controls for YouTube, Netflix, Disney+ and Prime Video (in any browser), IINA, VLC, QuickTime, Apple TV, Music and Spotify.
  - A now-playing bar shows the frontmost app, its window title and the current track.
- **Browser**: back, forward, reload, tabs, reopen closed tab, address bar with typed URL, zoom, find, page scrolling.
- **Apps**: running apps with icons. Tap to switch; long-press to hide or quit. Favourite apps launcher.
- **Power**: lock, display off, sleep, restart, shut down. Sleep, restart and shut down ask for confirmation.
- **Clipboard**: send iPhone text or images to the Mac, and pull Mac text or images to the iPhone.
- **Screen Peek**: about one low-resolution frame per second. Tap the image to move the pointer there (optionally click).
- **Presenter**: big next/previous buttons, a timer, black screen, start and end show.
- **Snippets**: saved text you can type on the Mac with one tap, optionally followed by Return.
- **App shell**: reorderable and hideable tabs, light/dark/auto theme, 7 accent colours, 5 wallpapers, optional click sounds, a live connection pill (status, latency, reconnect), keep-awake, and a demo mode with a simulated Mac.

## Platform limits, and what this project does instead

1. **Pairing has to happen inside the installed app.** On iOS, a Home Screen app has its own storage, separate from Safari. If you scan the agent's QR code with the Camera app, the pairing is saved in Safari, not in the app. So the PWA has its own QR scanner, plus "Paste pairing link" and manual entry. The token travels in the URL `#fragment`, so it never reaches Vercel's servers or logs.
2. **macOS gives permissions to the process that launched the agent.** If you run the agent from a terminal, that terminal app (Terminal, iTerm…) needs Accessibility. When the launchd service runs it, the `node` binary needs it. `npm run doctor` tells you exactly which one, with its path.
3. **iPhones can't vibrate from a web app.** Feedback is visual (ripples, pressed states) plus an optional WebAudio tick. The tick is silenced by the ring/silent switch.
4. **Brightness keys:** a synthesized brightness key is unreliable on Apple Silicon built-in displays. The helper uses DisplayServices instead (loaded at runtime) and falls back to the media key, which external monitors may ignore.
5. **Volume slider:** media keys only step the volume, so the slider sets an absolute level through CoreAudio. Some outputs, such as HDMI and some USB DACs, have no software volume. On those the slider is replaced by −/+ buttons.
6. **Keep-awake** uses the Screen Wake Lock API. It works in Home Screen apps from iOS 18.4. On older iOS versions the app says it is unavailable instead of pretending.
7. **Screen Peek needs Screen Recording permission** (it uses ScreenCaptureKit). macOS 15 and later periodically asks you to re-confirm it.
8. **Now playing** uses only public APIs: Accessibility for the window title, and AppleScript for Music/Spotify track info. AppleScript is only sent to apps that are already running, so it never launches them. It runs out of process with a 2 s timeout, so a hung app can't freeze input.
9. **Lock screen** has no public API, so it sends ⌃⌘Q. **Restart and Shut down** go through System Events; macOS asks once to allow automation.
10. **Three-finger gestures:** iOS reserves some three-finger gestures (undo/redo) in text fields. The trackpad surface isn't editable, so this rarely triggers.

## Setup

### 1. Requirements (on the Mac)

- macOS 14 or later, Apple Silicon or Intel
- Node 20 or later: `brew install node`
- Xcode Command Line Tools, for the Swift helper: `xcode-select --install`
- Tailscale, signed in, with **MagicDNS** and **HTTPS Certificates** enabled in the [admin console → DNS](https://login.tailscale.com/admin/dns). Install the CLI from Tailscale's menu → Settings → Install CLI.

### 2. Install and build

```bash
cd mac-remote
npm install
npm run build -w agent        # builds the Swift helper + bundles the agent
```

### 3. Deploy the web app to Vercel

Option A, the dashboard:
1. Import the repo.
2. Set **Root Directory** to `web`. The framework is detected as Next.js.
3. Deploy.

Option B, the CLI:
```bash
cd web && npx vercel --prod
```

The app is fully static (`output: "export"`) and holds no secrets. Then tell the agent your app's URL. It's used for the origin check and the pairing link:

```bash
npm run agent -- --web-url https://your-app.vercel.app
```

Preview deployments get different hostnames. To allow them, add `--allow-origin "https://*-yourteam.vercel.app"` (a single wildcard label is supported).

### 4. Run the agent and expose it to the tailnet

```bash
npm run agent                 # first run creates ~/.config/mac-remote/config.json (token, 0600)
tailscale serve --bg --https=443 http://127.0.0.1:4949
```

The agent only listens on 127.0.0.1. `tailscale serve` provides HTTPS/WSS at `https://<your-mac>.tailXXXX.ts.net`, reachable only from your tailnet. The first HTTPS request may take about 30 s while the certificate is issued.

### 5. Grant permissions

Open System Settings → Privacy & Security:

- **Accessibility**: required for mouse, keyboard and window titles.
- **Screen & System Audio Recording**: only needed for Screen Peek.

Grant them to your terminal app while you run the agent from a terminal, or to `node` once it runs as a service (see step 7). To trigger the system prompts:

```bash
agent/helper/build/macremote-helper --request-permissions
```

Restart the agent after granting.

### 6. Install on the iPhone and pair

1. Open your Vercel URL in **Safari** → Share → **Add to Home Screen**.
2. Open **Remote** from the Home Screen.
3. Tap **Scan QR code** and point the phone at the QR code in the agent's terminal. Alternatives:
   - Copy the printed link to your phone and use **Paste pairing link**.
   - Use **Enter manually** with the MagicDNS name and token. `npm run pair` prints them again.

### 7. Start automatically at login

```bash
npm run install-service       # builds, writes ~/Library/LaunchAgents/dev.macremote.agent.plist, starts it
```

It prints the `node` path that needs Accessibility (and Screen Recording). Add it in System Settings: press **+**, then **⇧⌘G**, and paste the path. Then restart the service:

```bash
launchctl kickstart -k gui/$(id -u)/dev.macremote.agent
```

The service also serves the built iPhone app (`web/out`) on port 4950 (agent port + 1). To host the app from the Mac instead of Vercel, run `tailscale serve --bg --https=8443 http://127.0.0.1:4950` once. After that, nothing needs starting by hand: connect Tailscale on the phone and open the app. After changing the web code, run `npm run build -w web`. The phone picks up the new version the next time the app opens.

Logs go to `~/Library/Logs/mac-remote.log`. To remove the service: `npm run uninstall-service -w agent`.

### 8. Check everything

```bash
npm run doctor
```

It checks Node, the config file and its permissions, the helper binary, both permissions (for your terminal and for the running agent), the agent on its port, the launchd service, Tailscale status, HTTPS certificates, `tailscale serve` and remote reachability. Every failure comes with the exact fix.

## Development

```bash
npm run dev:web                       # http://localhost:3000
open "http://localhost:3000/?mock"    # in-browser simulated Mac: no agent needed
npm run mock -w agent                 # real agent + server, fake helper (logs every event)
npm test                              # protocol, agent (incl. real-socket e2e), web
npm run typecheck
npm run icons -w web                  # regenerate icons + splash screens
```

`localhost:3000` is always an allowed origin. To use the real agent from the dev server, pair with host `ws://localhost:4949`.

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
  - The server binds to loopback only, and the config file is mode 0600.
  - Vercel serves a strict CSP.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Pill says **Offline** | Run `npm run doctor`. Usually Tailscale is off on the Mac or phone, the agent isn't running, or `tailscale serve` isn't set up. Check that the phone's Tailscale app is connected. |
| **"The Mac rejected this pairing"** | The token changed (`--rotate-token` or a new config). Re-pair from `npm run pair`. |
| Connects but **nothing moves** | Accessibility isn't granted to the process running the agent. `npm run doctor` names it. After granting, restart the agent. If you rebuilt the helper, toggle the permission off and on. |
| **403** in the agent log ("Rejected WebSocket from origin") | Set your URL with `npm run agent -- --web-url https://…` or add `--allow-origin`. |
| HTTPS errors on `*.ts.net` | Enable HTTPS Certificates in the Tailscale admin console; the first request can take ~30 s. |
| Peek shows "Screen capture failed" | Grant Screen & System Audio Recording, then restart the agent. |
| Track info missing for Music/Spotify | Allow the agent's process to control Music/Spotify when macOS asks (System Settings → Privacy & Security → Automation). |
| Restart/Shut down do nothing | Allow automation of **System Events** (same Automation pane). |
| Brightness buttons do nothing | External displays usually ignore software brightness; use the monitor's buttons or a DDC tool. |
| Volume slider replaced by −/+ | The current output device has no software volume (e.g. HDMI). |
| Air mouse says "denied" | Fully close the app (swipe it away) and reopen it to be asked again. |
| Keep-awake unavailable | Needs iOS 18.4+ for Home Screen apps. |
| Keys in Media do nothing for YouTube/Netflix | Keyboard presets go to the frontmost app; click the video once so the player has focus. |
| Port 4949 in use | The service is probably already running (`launchctl print gui/$(id -u)/dev.macremote.agent`), or change it with `--port`. |
