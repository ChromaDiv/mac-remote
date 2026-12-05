#!/bin/sh
# Builds the native input helper. Requires Xcode Command Line Tools (xcode-select --install).
set -e
cd "$(dirname "$0")"
mkdir -p build
ARCH="$(uname -m)"
swiftc -O -swift-version 5 \
  -target "${ARCH}-apple-macos14.0" \
  -framework AppKit -framework ApplicationServices -framework Carbon \
  -framework CoreAudio -framework AudioToolbox -framework ScreenCaptureKit -framework ImageIO \
  -o build/macremote-helper Sources/*.swift
# Stable ad-hoc signature with a fixed identifier.
codesign --force --sign - --identifier dev.macremote.helper build/macremote-helper
echo "Built $(pwd)/build/macremote-helper"
