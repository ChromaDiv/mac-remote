#!/bin/sh
# Builds "Desk Remote.app" for one architecture: the menu bar app, the input helper, a Node runtime,
# the bundled agent with its WebRTC library, and the iPhone app (for local mode).
#
#   app/build.sh arm64|x86_64 [version]
#
# Runs on macOS (Xcode Command Line Tools). Output: app/build/<arch>/Desk Remote.app and a zip.
set -eu
ARCH="${1:?usage: build.sh arm64|x86_64 [version]}"
VERSION="${2:-0.0.0-dev}"
NODE_VERSION="${NODE_VERSION:-22.23.5}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/app/build/$ARCH"
APP="$OUT/Desk Remote.app"
case "$ARCH" in
  arm64) NODE_ARCH=arm64; NPM_CPU=arm64 ;;
  x86_64) NODE_ARCH=x64; NPM_CPU=x64 ;;
  *) echo "unknown arch $ARCH" >&2; exit 1 ;;
esac
TARGET="$ARCH-apple-macos14.0"

rm -rf "$OUT"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/agent"

echo "==> Swift: menu bar app with the input helper built in ($ARCH)"
# One executable: the app, and with --helper the input helper. Input events then come from the
# exact app the user allowed in System Settings. (The helper's own main.swift is left out.)
HELPER_SOURCES="$(find "$ROOT/agent/helper/Sources" -name '*.swift' ! -name main.swift)"
# shellcheck disable=SC2086
swiftc -O -swift-version 5 -target "$TARGET" \
  -framework AppKit -framework SwiftUI -framework ServiceManagement -framework CoreImage -framework ApplicationServices \
  -framework Carbon -framework CoreAudio -framework AudioToolbox -framework ScreenCaptureKit -framework ImageIO \
  -o "$APP/Contents/MacOS/DeskRemote" "$ROOT"/app/Sources/*.swift $HELPER_SOURCES

echo "==> Agent bundle"
(cd "$ROOT/agent" && npm run build:js >/dev/null)
cp "$ROOT/agent/dist/agent.js" "$APP/Contents/Resources/agent/agent.js"
# The WebRTC library is native: install it for the target CPU next to the bundle.
DC_VERSION="$(node -p "require('$ROOT/agent/package.json').dependencies['node-datachannel']")"
(cd "$APP/Contents/Resources/agent" \
  && echo '{"name":"mac-remote-agent","private":true,"type":"module"}' > package.json \
  && npm install --no-save --no-audit --no-fund --omit=dev --os=darwin --cpu="$NPM_CPU" "node-datachannel@$DC_VERSION" >/dev/null)
test -f "$APP/Contents/Resources/agent/node_modules/@node-datachannel/darwin-$NPM_CPU/package.json"

echo "==> iPhone app (local mode)"
test -f "$ROOT/web/out/index.html" || (cd "$ROOT/web" && npm run build >/dev/null)
cp -R "$ROOT/web/out" "$APP/Contents/Resources/web"

echo "==> Node $NODE_VERSION ($NODE_ARCH)"
CACHE="$ROOT/app/build/cache"
mkdir -p "$CACHE"
TARBALL="node-v$NODE_VERSION-darwin-$NODE_ARCH.tar.gz"
[ -f "$CACHE/$TARBALL" ] || curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/$TARBALL" -o "$CACHE/$TARBALL"
# Verify against the official checksums.
curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt" | grep " $TARBALL\$" | (cd "$CACHE" && shasum -a 256 -c -)
tar -xzf "$CACHE/$TARBALL" -C "$OUT" "node-v$NODE_VERSION-darwin-$NODE_ARCH/bin/node"
mv "$OUT/node-v$NODE_VERSION-darwin-$NODE_ARCH/bin/node" "$APP/Contents/Resources/node"
rm -rf "$OUT/node-v$NODE_VERSION-darwin-$NODE_ARCH"

echo "==> Info.plist + icon"
sed "s/__VERSION__/$VERSION/g" "$ROOT/app/Info.plist" > "$APP/Contents/Info.plist"
ICONSET="$OUT/AppIcon.iconset"
mkdir -p "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z $s $s "$ROOT/web/public/icons/icon-1024.png" --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  d=$((s * 2))
  sips -z $d $d "$ROOT/web/public/icons/icon-1024.png" --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns"
rm -rf "$ICONSET"

echo "==> Sign (ad hoc)"
# No paid Apple Developer ID: ad-hoc signatures, inside out. Native libraries first, then the
# executables, then the bundle, each with a stable identifier.
find "$APP/Contents/Resources" -name "*.node" -exec codesign --force --sign - {} \;
codesign --force --sign - --identifier dev.macremote.node "$APP/Contents/Resources/node"
codesign --force --sign - --identifier dev.macremote.app "$APP"
codesign --verify --deep --strict "$APP"

echo "==> Zip"
ZIP="$ROOT/app/build/DeskRemote-macos-$ARCH.zip"
rm -f "$ZIP"
(cd "$OUT" && ditto -c -k --sequesterRsrc --keepParent "Desk Remote.app" "$ZIP")
du -h "$ZIP"
echo "Built $APP"
