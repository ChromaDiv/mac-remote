# Install

Desk Remote has two pieces: a small app on your **computer** and a web app on your **phone**. Setup takes about two minutes.

| Computer | Requirements |
|---|---|
| 🍎 **Mac** | macOS 14 Sonoma or later, Apple Silicon or Intel |
| 🪟 **Windows** | Windows 10 or 11, 64-bit |

| Phone | Browser |
|---|---|
| **iPhone** | Safari (keep-awake needs iOS 18.4 or later) |
| **Android** | Chrome |

## 🍎 Mac

**1. Install the app.** Open **Terminal** (press ⌘ Space, type *Terminal*, press Return), paste this line and press Return:

```bash
curl -fsSL https://mac-remote.macremote-signal.workers.dev/install.sh | sh
```

**2. Allow Accessibility.** Desk Remote appears in the menu bar and opens a setup window. Click **Allow…** next to Accessibility and turn on **Desk Remote** in System Settings. (macOS requires this for any app that moves the pointer or types.)

**3. Connect your phone.** Follow the [phone steps](#-phone) below.

Desk Remote starts automatically when you log in.

| | |
|---|---|
| **Update** | Run the install command again. |
| **Uninstall** | `curl -fsSL https://mac-remote.macremote-signal.workers.dev/install.sh \| sh -s -- --uninstall` |

> Upgrading from **Mac Remote** (before v1.3)? The installer replaces it with Desk Remote and keeps your pairing. macOS asks for Accessibility once more because of the new name.

## 🪟 Windows

**1. Install the app.** Open **PowerShell** (press Win, type *PowerShell*, press Enter), paste this line and press Enter:

```powershell
irm https://mac-remote.macremote-signal.workers.dev/install.ps1 | iex
```

No admin rights are needed. If Windows asks whether **Node.js** may use the network, choose **Allow**: that's how your phone connects.

**2. Connect your phone.** Desk Remote appears in the system tray (near the clock) and opens a window with a QR code. Follow the [phone steps](#-phone) below.

| | |
|---|---|
| **Update** | Run the install command again. |
| **Uninstall** | `$env:DESKREMOTE_UNINSTALL=1; irm https://mac-remote.macremote-signal.workers.dev/install.ps1 \| iex` |

## 📱 Phone

1. **Scan the QR code** in the setup window with your phone's camera. The Desk Remote web app opens.
2. **Add it to your Home Screen:**
   - **iPhone:** in Safari, tap **Share** → **Add to Home Screen**.
   - **Android:** in Chrome, tap **Install app** (or ⋮ → **Add to Home screen**).
3. **Open Desk Remote from your Home Screen**, tap **Scan QR code**, and scan the code again. (On iPhone, the Home Screen app has its own storage, so it needs to be paired from inside the app.)

That's it. The app connects whenever you open it, on the same Wi-Fi or across the internet.

> **Just want to look around?** Open the app and choose **Try demo** to use every feature with a simulated computer.

## What gets installed

| | Mac | Windows |
|---|---|---|
| App | `/Applications/Desk Remote.app` | `%LOCALAPPDATA%\Programs\Desk Remote` |
| Settings and pairing | `~/.config/mac-remote/` | `%USERPROFILE%\.config\mac-remote\` |
| Log | `~/Library/Logs/desk-remote.log` | `%LOCALAPPDATA%\DeskRemote\desk-remote.log` |
| Starts at login | Login item | Start-at-sign-in entry |

Every download comes from this repository's [GitHub Releases](https://github.com/ChromaDiv/mac-remote/releases) and is checked against the release's SHA-256 checksums before it's installed.

---

[← Back to README](../README.md) · [Features](features.md) · [Troubleshooting](troubleshooting.md)
