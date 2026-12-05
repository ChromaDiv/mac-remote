#!/bin/sh
# Desk Remote installer for macOS (by ChromaDiv).
#
#   Install or update:  curl -fsSL https://mac-remote.macremote-signal.workers.dev/install.sh | sh
#   Uninstall:          curl -fsSL https://mac-remote.macremote-signal.workers.dev/install.sh | sh -s -- --uninstall
#
# Downloads the latest release from https://github.com/ChromaDiv/mac-remote/releases, checks it
# against the published SHA-256 checksums, puts "Desk Remote.app" in /Applications (or
# ~/Applications) and opens it. Nothing else on the system is changed.
set -eu

REPO="ChromaDiv/mac-remote"
APP_NAME="Desk Remote.app"
OLD_APP_NAME="Mac Remote.app" # the app's name before 1.3
BUNDLE_ID="dev.macremote.app"

say() { printf '%s\n' "$*"; }
fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || fail "This installer is for macOS. On Windows, run in PowerShell: irm https://mac-remote.macremote-signal.workers.dev/install.ps1 | iex"

quit_app() {
  osascript -e "tell application id \"$BUNDLE_ID\" to quit" >/dev/null 2>&1 || true
  i=0
  while { pgrep -x DeskRemote || pgrep -x MacRemote; } >/dev/null 2>&1 && [ $i -lt 10 ]; do sleep 0.5; i=$((i + 1)); done
  pkill -x DeskRemote >/dev/null 2>&1 || true
  pkill -x MacRemote >/dev/null 2>&1 || true
}

if [ "${1:-}" = "--uninstall" ]; then
  say "Uninstalling Desk Remote…"
  quit_app
  rm -rf "/Applications/$APP_NAME" "$HOME/Applications/$APP_NAME" "/Applications/$OLD_APP_NAME" "$HOME/Applications/$OLD_APP_NAME"
  rm -rf "$HOME/.config/mac-remote" "$HOME/Library/Logs/mac-remote.log" "$HOME/Library/Logs/desk-remote.log"
  defaults delete "$BUNDLE_ID" >/dev/null 2>&1 || true
  # Forget the permissions macOS granted to the app.
  tccutil reset All "$BUNDLE_ID" >/dev/null 2>&1 || true
  say "Done. You can also delete the Desk Remote app from your phone's Home Screen."
  exit 0
fi

major="$(sw_vers -productVersion | cut -d. -f1)"
[ "$major" -ge 14 ] 2>/dev/null || fail "Desk Remote needs macOS 14 (Sonoma) or later. This Mac has $(sw_vers -productVersion)."

# Apple Silicon reports x86_64 inside a Rosetta shell, so ask the hardware.
if [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = "1" ]; then ARCH=arm64; else ARCH=x86_64; fi

# Resolve "latest" to one version first, so the app and its checksums always come from the same
# release (two separate "latest" downloads can straddle a new release being published).
TAG="$(curl -fsSLI -o /dev/null -w '%{url_effective}' "https://github.com/$REPO/releases/latest" 2>/dev/null | sed -n 's#.*/releases/tag/##p')"
case "$TAG" in
  v[0-9]*) BASE="https://github.com/$REPO/releases/download/$TAG" ;;
  *) BASE="https://github.com/$REPO/releases/latest/download"; TAG="latest" ;;
esac
ZIP="DeskRemote-macos-$ARCH.zip"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

say "Downloading Desk Remote $TAG for $([ "$ARCH" = arm64 ] && echo "Apple silicon" || echo "Intel")…"
curl -fL --progress-bar "$BASE/$ZIP" -o "$TMP/$ZIP" || fail "Download failed. Check your internet connection and try again."
curl -fsSL "$BASE/SHA256SUMS.txt" -o "$TMP/SHA256SUMS.txt" || fail "Couldn't download the checksums."
(cd "$TMP" && grep " $ZIP\$" SHA256SUMS.txt | shasum -a 256 -c - >/dev/null 2>&1) || fail "The download is corrupted (checksum mismatch). Try again."

ditto -x -k "$TMP/$ZIP" "$TMP/unpacked"
[ -d "$TMP/unpacked/$APP_NAME" ] || fail "The download doesn't contain $APP_NAME."

DEST="/Applications"
if [ ! -w "$DEST" ]; then DEST="$HOME/Applications"; mkdir -p "$DEST"; fi

quit_app
rm -rf "${DEST:?}/${APP_NAME:?}"
# Renamed from "Mac Remote": remove the old copy, and let macOS ask for Accessibility afresh for
# the app under its new name (the old entry would point at a deleted app).
if [ -d "/Applications/$OLD_APP_NAME" ] || [ -d "$HOME/Applications/$OLD_APP_NAME" ]; then
  rm -rf "/Applications/$OLD_APP_NAME" "$HOME/Applications/$OLD_APP_NAME"
  tccutil reset Accessibility "$BUNDLE_ID" >/dev/null 2>&1 || true
  say "Replaced Mac Remote with Desk Remote (same app, new name). Allow it in Accessibility once more."
fi
mv "$TMP/unpacked/$APP_NAME" "$DEST/"
# Downloaded with curl, so it shouldn't be quarantined; clear the flag anyway in case it is.
xattr -dr com.apple.quarantine "$DEST/$APP_NAME" >/dev/null 2>&1 || true

say "Installed in $DEST. Opening Desk Remote…"
open "$DEST/$APP_NAME"
say ""
say "Next: follow the window that opens. Allow Accessibility, then scan the QR codes with your phone."
say "Desk Remote lives in the menu bar (top right) and starts automatically when you log in."
