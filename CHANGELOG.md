# Changelog

All notable changes to Desk Remote. The phone app updates itself whenever the website is updated; the Mac and Windows apps update when you run the install command again.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- **Full-screen trackpad**: the trackpad fills the whole screen. **Rotate** turns it in 90° steps for holding the phone sideways, and every gesture turns with it. On Android it also hides the system bars. *(Live in the phone app already.)*

## [1.3.0] - 2026-12-05

### Changed
- The Mac app is now called **Desk Remote** (by ChromaDiv), matching the Windows app. The installer replaces "Mac Remote" and keeps your pairing; macOS asks for Accessibility once more.
- A proper About window on Mac and Windows.
- Release downloads are now named `DeskRemote-macos-arm64.zip`, `DeskRemote-macos-x86_64.zip` and `DeskRemote-windows-x64.zip`.

## [1.2.0] - 2026-12-05

### Added
- **Windows support**: a tray app for Windows 10 and 11 with a one-line PowerShell installer. Ctrl/Alt/Win keys, Windows shortcuts, desktop-switching swipes, volume, brightness, now playing and Start-menu apps.
- **Android support**: install button in Chrome, phone-aware wording, and vibration feedback.
- **Mocha, Olive and Horizon** background themes, and **your own photo** as the wallpaper with a dim slider.

## [1.1.6] - 2026-12-05

### Fixed
- The app icon stays visible in iOS's Clear Home Screen mode.

## [1.1.5] - 2026-12-05

### Added
- MacBook-style **three-finger swipes**: Spaces, Mission Control and App Exposé.
- Eight new background themes designed for the glass look.
- An app icon ready for iOS dark, tinted and clear Home Screens.

## [1.1.4] - 2026-12-05

### Added
- A new minimal app icon, and a modern setup window and menu for the Mac app.

### Changed
- Apple Liquid Glass look across the phone app.
- The play/pause button follows what's really playing.

### Fixed
- Layout fits the iPhone Home Screen app precisely (status bar, tab bar and rounded corners).
- The installer downloads the app and its checksums from the same release.

## [1.1.3] - 2026-12-05

### Fixed
- The pointer sometimes didn't move after connecting.
- Media keys work when the player isn't the front window.

### Changed
- iOS-style icons, tab bar and type.

## [1.1.2] - 2026-12-05

### Changed
- Redesigned phone app, built for one-handed use.

### Fixed
- Connections survive brief network blips, and macOS App Nap no longer pauses the app.

## [1.1.1] - 2026-12-05

### Fixed
- Mouse and keyboard input from the menu bar app.

## [1.1.0] - 2026-12-05

### Added
- First public release: the Mac menu bar app with a one-line installer, and the phone app.
- Direct, encrypted connections over the internet (WebRTC) without Tailscale, with a local Wi-Fi fallback.

[Unreleased]: https://github.com/ChromaDiv/mac-remote/compare/v1.3.0...HEAD
[1.3.0]: https://github.com/ChromaDiv/mac-remote/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/ChromaDiv/mac-remote/compare/v1.1.6...v1.2.0
[1.1.6]: https://github.com/ChromaDiv/mac-remote/compare/v1.1.5...v1.1.6
[1.1.5]: https://github.com/ChromaDiv/mac-remote/compare/v1.1.4...v1.1.5
[1.1.4]: https://github.com/ChromaDiv/mac-remote/compare/v1.1.3...v1.1.4
[1.1.3]: https://github.com/ChromaDiv/mac-remote/compare/v1.1.2...v1.1.3
[1.1.2]: https://github.com/ChromaDiv/mac-remote/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/ChromaDiv/mac-remote/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/ChromaDiv/mac-remote/releases/tag/v1.1.0
