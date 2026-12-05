<div align="center">

<img src="docs/images/hero.jpg" alt="Desk Remote: your phone is a trackpad, keyboard and remote for your Mac or PC" width="100%">

# Desk Remote

**Turn your phone into a trackpad, keyboard and media remote for your Mac or Windows PC.**<br>
Free, open source, no account needed.

[![Latest release](https://img.shields.io/github/v/release/ChromaDiv/mac-remote?label=release&color=0a84ff)](https://github.com/ChromaDiv/mac-remote/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/ChromaDiv/mac-remote/ci.yml?label=CI)](https://github.com/ChromaDiv/mac-remote/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-30d158)](LICENSE)
![macOS 14+](https://img.shields.io/badge/macOS-14%2B-000000?logo=apple&logoColor=white)
![Windows 10/11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078d4?logo=windows&logoColor=white)
![iPhone and Android](https://img.shields.io/badge/phone-iPhone%20%7C%20Android-8e8e93)

[**Install**](#-install) · [**Features**](docs/features.md) · [**Try the demo**](https://mac-remote.macremote-signal.workers.dev/?mock) · [**Help**](docs/troubleshooting.md)

<sub>by <b>ChromaDiv</b></sub>

</div>

---

## ✨ Why Desk Remote?

- **🛋️ Control your computer from the couch.** Play, pause and skip a movie, scroll a page, or type a search without getting up.
- **⚡ Feels instant.** The phone connects directly to your computer, peer to peer, so the pointer moves with your finger.
- **🔒 Private.** No account, no tracking, no cloud service in the middle. Everything is encrypted end to end.
- **📲 Nothing to buy.** No App Store, no subscription. The phone app installs from the browser in seconds.
- **🍎🪟 Mac and Windows, iPhone and Android.** One app, any combination.

## 📸 A look inside

<table>
  <tr>
    <td width="33%"><img src="docs/images/card-trackpad.jpg" alt="Trackpad with gestures"></td>
    <td width="33%"><img src="docs/images/card-keyboard.jpg" alt="Keyboard with shortcuts"></td>
    <td width="33%"><img src="docs/images/card-media.jpg" alt="Media controls with now playing"></td>
  </tr>
  <tr>
    <td><img src="docs/images/card-apps.jpg" alt="App switcher and launcher"></td>
    <td><img src="docs/images/card-peek.jpg" alt="Screen Peek"></td>
    <td><img src="docs/images/card-presenter.jpg" alt="Presenter"></td>
  </tr>
  <tr>
    <td><img src="docs/images/card-browser.jpg" alt="Browser controls"></td>
    <td><img src="docs/images/card-settings.jpg" alt="Themes and wallpapers"></td>
    <td><img src="docs/images/card-keyboard-windows.jpg" alt="Windows keyboard"></td>
  </tr>
</table>

## 🧰 Features

| | |
|---|---|
| 🖱️ **Trackpad** | Tap, scroll, pinch, three-finger swipes, drag, mouse buttons, full screen with rotation, air mouse |
| ⌨️ **Keyboard** | Your phone's keyboard in any language, F-keys, sticky modifiers, 28 shortcuts plus your own |
| 🎵 **Media** | Play/pause, seek, volume slider, brightness, now playing, smart controls for YouTube, Netflix, Spotify and more |
| 🌐 **Browser** | Back, forward, tabs, address bar, zoom, find |
| 🗂️ **Apps** | Switch, hide and quit running apps; launch favourites |
| 👀 **Screen Peek** | See the screen and tap to move the pointer there |
| 🎤 **Presenter** | Big next/previous buttons, timer, black screen |
| 📋 **Clipboard** | Send text and images both ways |
| ✍️ **Snippets** | Type saved text with one tap |
| ⏻ **Power** | Lock, display off, sleep, restart, shut down |
| 🎨 **Personalise** | Light/dark, 7 accents, 11 backgrounds or your own photo |

**[See every feature →](docs/features.md)**

## 🚀 Install

You need a computer app and the phone app. It takes about two minutes.

<table>
<tr>
<th width="50%">🍎 Mac <sub>(macOS 14+)</sub></th>
<th width="50%">🪟 Windows <sub>(10 or 11)</sub></th>
</tr>
<tr>
<td valign="top">

Open **Terminal**, paste, press Return:

```bash
curl -fsSL https://mac-remote.macremote-signal.workers.dev/install.sh | sh
```

Then click **Allow…** in the setup window and turn on **Desk Remote** under Accessibility.

</td>
<td valign="top">

Open **PowerShell**, paste, press Enter:

```powershell
irm https://mac-remote.macremote-signal.workers.dev/install.ps1 | iex
```

No admin rights needed. If Windows asks about **Node.js** and the network, choose **Allow**.

</td>
</tr>
</table>

**📱 Then on your phone:**

1. Scan the QR code in the setup window with your phone's camera.
2. Add the app to your Home Screen: **iPhone:** Safari → Share → **Add to Home Screen**. **Android:** Chrome → **Install app**.
3. Open **Desk Remote** from your Home Screen, tap **Scan QR code**, and scan the code again.

Done! It starts with your computer and connects whenever you open the app. To update, run the same command again.

**[Full install guide, uninstalling, and what gets installed →](docs/install.md)**

## 🔐 How it works

```mermaid
flowchart LR
    P["📱 Phone app<br/>(Home Screen web app)"]
    R["☁️ Tiny relay<br/>(introductions only)"]
    C["💻 Desk Remote<br/>on your Mac or PC"]
    P -. "encrypted setup" .-> R
    R -. "encrypted setup" .-> C
    P <== "direct, encrypted connection<br/>(all your input)" ==> C
```

1. Your phone and computer are **paired once** with a QR code holding a secret key that only they know.
2. A tiny relay helps them find each other. Even those setup messages are encrypted, so the relay can't read them.
3. They then talk **directly and encrypted** (WebRTC), on the same Wi-Fi or across the internet. Your clicks and keystrokes never pass through a server.

No internet? On the same Wi-Fi, **Local mode** connects straight to the computer. Already use Tailscale? It works with that too.

**[Architecture, protocol and security details →](docs/architecture.md)**

## ❓ FAQ

<details>
<summary><b>Is it really free?</b></summary>

Yes. Desk Remote is open source under the MIT license, with no ads, accounts or paid tiers. The relay runs on Cloudflare's free plan.
</details>

<details>
<summary><b>Why isn't it in the App Store?</b></summary>

The phone app is a web app you add to your Home Screen, so it doesn't need a store and updates itself. It looks and works like a normal app, full screen, with its own icon.
</details>

<details>
<summary><b>Why does the Mac installer use Terminal?</b></summary>

Apps downloaded in a browser are blocked by macOS unless they're signed with a paid Apple Developer account. Installing from Terminal avoids that. The installer only downloads from this repository's releases and checks every file against published SHA-256 checksums.
</details>

<details>
<summary><b>Does it work away from home?</b></summary>

Usually, yes. The phone connects directly to your computer across the internet when the networks allow it. Some strict networks (certain office Wi-Fi or mobile carriers) block direct connections; Tailscale or Local mode help there.
</details>

<details>
<summary><b>Can I try it without installing anything?</b></summary>

Yes: open the [demo](https://mac-remote.macremote-signal.workers.dev/?mock) on your phone. It simulates a computer so you can try every tab.
</details>

<details>
<summary><b>I used "Mac Remote" before. What changed?</b></summary>

It's the same app with a new name, since it now works on Windows too. Run the install command: it replaces Mac Remote with Desk Remote and keeps your pairing. macOS asks for Accessibility once more because of the new name.
</details>

**More help: [Troubleshooting](docs/troubleshooting.md) · [Platform notes](docs/platform-notes.md)**

## 📚 Documentation

| | |
|---|---|
| [Features](docs/features.md) | Everything each tab can do |
| [Install](docs/install.md) | Step-by-step setup, updating and uninstalling |
| [Troubleshooting](docs/troubleshooting.md) | Fixes for common problems |
| [Platform notes](docs/platform-notes.md) | What iOS, Android, macOS and Windows allow, and how Desk Remote handles it |
| [How it works](docs/architecture.md) | Connections, protocol, security and reliability |
| [Development](docs/development.md) | Build from source, self-host the relay, release |
| [Changelog](CHANGELOG.md) | What's new in each version |

## 🤝 Contributing

Bug reports, ideas and pull requests are welcome! Read the [contributing guide](CONTRIBUTING.md) to get started, and please report security issues privately as described in [SECURITY.md](SECURITY.md).

If Desk Remote is useful to you, a ⭐ on GitHub helps others find it.

## 📄 License

[MIT](LICENSE) © ChromaDiv. Third-party components are listed in [THIRD_PARTY_NOTICES](web/THIRD_PARTY_NOTICES.md).

<div align="center">
<sub>Made with ❤️ by <b>ChromaDiv</b></sub>
</div>
