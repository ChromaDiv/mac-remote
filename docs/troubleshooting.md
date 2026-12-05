# Troubleshooting

Start with the checklist, then find your symptom in the tables.

## Quick checklist

1. Is Desk Remote running? Look for its icon in the **menu bar** (Mac) or the **system tray** near the clock (Windows).
2. Does its menu say **Ready** or **Connected**? If it says Offline, the computer has no internet. On the same Wi-Fi you can still use **Local mode** from the banner in the phone app.
3. On a Mac, is **Desk Remote** turned on in System Settings → Privacy & Security → **Accessibility**? If it's on but the pointer doesn't move, turn it off and on again.
4. Still stuck? Choose **Open Log** from the app's menu, and [open an issue](https://github.com/ChromaDiv/mac-remote/issues/new/choose) with what you see.

## Windows

| Symptom | Fix |
|---|---|
| No QR code in the window | Wait a few seconds for the agent to start. If it stays empty, choose **Restart Agent** from the tray menu, then **Open Log**. |
| Phone can't connect | When Windows asked whether Node.js may use the network, it may have been blocked. Open Windows Security → Firewall → Allow an app, and allow **Node.js**. |
| Pointer doesn't move in some windows | Windows blocks input to apps running as administrator (Task Manager, installers). |
| PowerShell says scripts are disabled | The one-line installer doesn't need script execution to be enabled. Paste it exactly as shown into PowerShell (not Command Prompt). |

## Mac, and running from source

| Symptom | Fix |
|---|---|
| Pill says **Offline** / "Mac is offline" | The agent isn't running, or the Mac has no internet. Run `npm run doctor`. On the same Wi-Fi, use **Local mode** from the banner. |
| Direct connection times out | Some networks (strict corporate Wi-Fi, some cellular carriers) block peer-to-peer connections. Use Tailscale, or local mode on the same Wi-Fi. |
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

---

[← Back to README](../README.md) · [Features](features.md) · [Install](install.md) · [Troubleshooting](troubleshooting.md) · [Architecture](architecture.md) · [Development](development.md)
