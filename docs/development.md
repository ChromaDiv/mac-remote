# Development

Build Desk Remote from source, run it locally, self-host the relay, and publish releases. Everyday users don't need any of this: see [Install](install.md).

## Repository layout

| Path | What |
|---|---|
| `protocol/` | Shared TypeScript: message types, 7-byte binary pointer frames, strict validation, smart media presets |
| `agent/src/` | WebSocket server (127.0.0.1 only), WebRTC listener (`rtc.ts`), local mode, auth, rate limiting, helper bridge with backpressure, AppleScript templates, doctor, launchd installer |
| `agent/helper/` | Swift helper: mouse/keyboard/media injection, volume, brightness, apps, clipboard, screenshots |
| `web/` | Next.js App Router + Tailwind v4, static export, PWA (manifest, service worker, icons, splash screens) |
| `signal/` | Cloudflare Worker: hosts the PWA and relays WebRTC setup through one Durable Object per paired Mac |
| `app/` | Menu bar app (Swift) that bundles the agent, helper and a Node runtime into `Desk Remote.app`; `app/build.sh` builds it |
| `windows/` | Windows tray app (C#, .NET Framework 4.8, built into Windows) that is also the input helper (`SendInput`, Core Audio, the media session, the clipboard, screenshots); `windows/build.ps1` bundles it with the agent and a Node runtime |
| `.github/workflows/` | CI (tests, macOS and Windows app builds with smoke tests) and Release (builds the Apple Silicon, Intel and Windows apps when a `v*` tag is pushed) |

## Setup from source (macOS)

This is the developer route. Everyday users should use the [installer](#install) above. The agent uses the public relay by default, so steps 3 and later are only needed to self-host.

### 1. Requirements (on the Mac)

- macOS 14 or later, Apple Silicon or Intel
- Node 20 or later: `brew install node`
- Xcode Command Line Tools, for the Swift helper: `xcode-select --install`
- Optional: Tailscale. It isn't needed for direct connections or local mode (see [Tailscale](#optional-tailscale) below).

### 2. Install and build

```bash
cd mac-remote
npm install
npm run build -w agent        # builds the Swift helper + bundles the agent
```

### 3. Optional: self-host the app and relay on Cloudflare (free)

By default, the agent uses the public app and relay at `https://mac-remote.macremote-signal.workers.dev`. To run your own: one Cloudflare Worker hosts the iPhone app and the relay. It runs on the free plan; no payment method is needed.

```bash
npm run build -w web          # builds the static app into web/out
cd signal
npx wrangler login            # once: sign in to your Cloudflare account in the browser
npx wrangler deploy           # prints https://mac-remote.<your-subdomain>.workers.dev
```

Then tell the agent the app's URL. It's used for the pairing link, the origin check and the relay:

```bash
npm run agent -- --web-url https://mac-remote.<your-subdomain>.workers.dev
```

To use a relay at a different address, pass `--relay https://…`. To turn direct connections off, pass `--relay off`.

**Free plan limits.** Each phone connection costs a handful of relay messages, and an idle Mac costs nothing: its connection hibernates, and keepalives are answered without waking it. This stays far inside the free plan's daily allowance, even with many users.

### 4. Run the agent

```bash
npm run agent                 # first run creates ~/.config/mac-remote/config.json (token, 0600)
```

The agent connects to the relay and waits for phones. It logs "Online for direct connections". It also serves local mode on port 4950 to the local network. Turn that off with `--no-lan`; the setting is saved.

#### Optional: Tailscale

If you already use Tailscale, the app can use it as an extra path:

```bash
tailscale serve --bg --https=443 http://127.0.0.1:4949
```

This needs **MagicDNS** and **HTTPS Certificates** enabled in the [admin console → DNS](https://login.tailscale.com/admin/dns). The pairing link then also carries the Mac's MagicDNS name.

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

1. Open your `workers.dev` URL in **Safari** → Share → **Add to Home Screen**.
2. Open **Remote** from the Home Screen.
3. Tap **Scan QR code** and point the phone at the QR code in the agent's terminal. Alternatives:
   - Copy the printed link to your phone and use **Paste pairing link**.
   - Use **Enter manually** with the token (and the MagicDNS name, if you use Tailscale). `npm run pair` prints the link again.

**Local mode.** If the app can't reach the Mac directly, for example because the internet is down but the Wi-Fi still works, the connection banner offers **Local mode**. That opens the copy of the app served by the Mac (`http://<your-mac>.local:4950`) in Safari, already paired. Local mode isn't encrypted and has no offline support, keep-awake or air mouse, so use it only on a network you trust.

### 7. Start automatically at login

```bash
npm run install-service       # builds, writes ~/Library/LaunchAgents/dev.macremote.agent.plist, starts it
```

It prints the `node` path that needs Accessibility (and Screen Recording). Add it in System Settings: press **+**, then **⇧⌘G**, and paste the path. Then restart the service:

```bash
launchctl kickstart -k gui/$(id -u)/dev.macremote.agent
```

The service also serves the built iPhone app (`web/out`) on port 4950 (agent port + 1). To host the app from the Mac over Tailscale instead of Cloudflare, run `tailscale serve --bg --https=8443 http://127.0.0.1:4950` once. After that, nothing needs starting by hand: connect Tailscale on the phone and open the app. After changing the web code, run `npm run build -w web`. The phone picks up the new version the next time the app opens.

Logs go to `~/Library/Logs/mac-remote.log`. To remove the service: `npm run uninstall-service -w agent`.

### 8. Check everything

```bash
npm run doctor
```

It checks Node, the config file and its permissions, the helper binary, both permissions (for your terminal and for the running agent), the agent on its port, the launchd service, Tailscale status, HTTPS certificates, `tailscale serve` and remote reachability. Every failure comes with the exact fix.

## Building the Windows app

The Windows app is C# on .NET Framework 4.8, which is built into Windows 10 and 11. On a Windows machine with the .NET SDK and Node.js 20+:

```powershell
npm install
windows\build.ps1 -Version 0.0.0-dev   # output: windows\build\DeskRemote-windows-x64.zip
```

The script builds the tray app (which is also the input helper when started with `--helper`), bundles the agent with its WebRTC library, adds the phone app for local mode and a checksum-verified Node runtime, and zips it. CI builds and smoke-tests it on every push.

## Development

```bash
npm run dev:web                       # http://localhost:3000
open "http://localhost:3000/?mock"    # in-browser simulated Mac: no agent needed
npm run mock -w agent                 # real agent + server, fake helper (logs every event)
npm test                              # protocol, relay (local workerd), agent (incl. WebRTC + socket e2e), web
npm run typecheck
npm run icons -w web                  # regenerate icons + splash screens
```

`localhost:3000` is always an allowed origin. To use the real agent from the dev server, pair with host `ws://localhost:4949`.

## Releasing

Push a version tag. GitHub Actions builds the Apple Silicon and Intel Mac apps and the Windows app and publishes them as a release, and the installer picks up the latest release automatically.

```bash
git tag v1.4.0 && git push origin v1.4.0
```

To build the app locally on a Mac: `app/build.sh arm64` (or `x86_64`). The output goes to `app/build/`.

---

[← Back to README](../README.md) · [Features](features.md) · [Install](install.md) · [Troubleshooting](troubleshooting.md) · [Architecture](architecture.md) · [Development](development.md)
