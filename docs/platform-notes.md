# Platform notes

What the platforms allow, and what Desk Remote does about it.

## Phones and macOS

1. **Pairing has to happen inside the installed app.** On iOS, a Home Screen app has its own storage, separate from Safari. If you scan the agent's QR code with the Camera app, the pairing is saved in Safari, not in the app. So the PWA has its own QR scanner, plus "Paste pairing link" and manual entry. The token travels in the URL `#fragment`, so it never reaches the server or its logs.
2. **macOS gives permissions to the process that launched the agent.** If you run the agent from a terminal, that terminal app (Terminal, iTerm…) needs Accessibility. When the launchd service runs it, the `node` binary needs it. `npm run doctor` tells you exactly which one, with its path.
3. **iPhones can't vibrate from a web app.** Feedback there is visual (ripples, pressed states) plus an optional WebAudio tick, which the ring/silent switch silences. Android phones also get a short vibration (Settings → Vibration).
4. **Brightness keys:** a synthesized brightness key is unreliable on Apple Silicon built-in displays. The helper uses DisplayServices instead (loaded at runtime) and falls back to the media key, which external monitors may ignore.
5. **Volume slider:** media keys only step the volume, so the slider sets an absolute level through CoreAudio. Some outputs, such as HDMI and some USB DACs, have no software volume. On those the slider is replaced by −/+ buttons.
6. **Keep-awake** uses the Screen Wake Lock API. It works in Home Screen apps from iOS 18.4. On older iOS versions the app says it is unavailable instead of pretending.
7. **Screen Peek needs Screen Recording permission** (it uses ScreenCaptureKit). macOS 15 and later periodically asks you to re-confirm it.
8. **Now playing** uses only public APIs: Accessibility for the window title, and AppleScript for Music/Spotify track info. AppleScript is only sent to apps that are already running, so it never launches them. It runs out of process with a 2 s timeout, so a hung app can't freeze input.
9. **Lock screen** has no public API, so it sends ⌃⌘Q. **Restart and Shut down** go through System Events; macOS asks once to allow automation.
10. **Three-finger gestures:** iOS reserves some three-finger gestures (undo/redo) in text fields. The trackpad surface isn't editable, so this rarely triggers.

## Windows

- On Windows, ⌘ in your shortcuts becomes Ctrl and ⌥ becomes Alt; the keyboard shows Ctrl, Alt, Win and Shift.
- Three-finger swipes switch virtual desktops (← →), open Task View (↑) and show the desktop (↓).
- Windows doesn't let any app control windows that run as administrator (Task Manager, installers) unless that app also runs as administrator.
- The first time, Windows may ask whether Node.js may use the network. Choose **Allow**: that's how the phone connects.

## Signing

There's no paid Apple Developer signature, because the project is free. That's why it installs from Terminal: apps downloaded in a browser are blocked by macOS until they're notarized. After an update, macOS may ask for Accessibility again. If the pointer stops moving, toggle Desk Remote off and on in System Settings → Privacy & Security → Accessibility.

The Windows app isn't code-signed either. The PowerShell installer checks every download against the release's published SHA-256 checksums before installing it.

---

[← Back to README](../README.md) · [Features](features.md) · [Install](install.md) · [Troubleshooting](troubleshooting.md) · [Architecture](architecture.md) · [Development](development.md)
