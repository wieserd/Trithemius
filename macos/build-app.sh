#!/usr/bin/env bash
# Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
# Get the latest version: https://github.com/wieserd/Trithemius
#
# Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
# and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="$ROOT_DIR/dist/Trithemius.app"
CONTENTS_DIR="$APP_DIR/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"

if [[ "${1:-}" != "--skip-web-build" ]]; then
  echo "Building Trithemius web client & server..."
  (cd "$ROOT_DIR" && npm run build)
fi

echo "Assembling macOS app bundle at $APP_DIR..."
rm -rf "$APP_DIR"
mkdir -p "$MACOS_DIR" "$RESOURCES_DIR" "$ROOT_DIR/server/bin"

swiftc -O -swift-version 5 \
  -framework Cocoa \
  -framework WebKit \
  -o "$ROOT_DIR/server/bin/trithemius-html2pdf" \
  "$ROOT_DIR/macos/TrithemiusHtmlToPdf.swift"

swiftc -O -swift-version 5 \
  -framework Cocoa \
  -framework WebKit \
  -framework Speech \
  -framework AVFoundation \
  -o "$MACOS_DIR/Trithemius" \
  "$ROOT_DIR/macos/TrithemiusApp.swift"

if [[ -f "$ROOT_DIR/macos/AppIcon.icns" ]]; then
  cp "$ROOT_DIR/macos/AppIcon.icns" "$RESOURCES_DIR/AppIcon.icns"
fi

sed "s|__TRITHEMIUS_CORE_PATH__|$ROOT_DIR|g" \
  "$ROOT_DIR/macos/Info.plist.template" > "$CONTENTS_DIR/Info.plist"

plutil -lint "$CONTENTS_DIR/Info.plist"
codesign --force --deep --sign - "$APP_DIR"
codesign -v "$APP_DIR"

DOWNLOADS_APP="$HOME/Downloads/Trithemius.app"
rm -rf "$DOWNLOADS_APP"
ditto "$APP_DIR" "$DOWNLOADS_APP"
codesign -v "$DOWNLOADS_APP"

echo "Built macOS app cleanly: $APP_DIR"
echo "Copied macOS app to: $DOWNLOADS_APP"
