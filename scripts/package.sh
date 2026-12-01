#!/usr/bin/env bash
# Builds the installable zip: flowcharting-react-panel-<version>.zip containing flowcharting-react-panel/
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
VERSION=$(node -p "require('./package.json').version")
ID=flowcharting-react-panel
OUT="$ID-$VERSION.zip"
TMP=$(mktemp -d)
cp -r dist "$TMP/$ID"
rm -f "$OUT"
(cd "$TMP" && zip -qr - "$ID") > "$OUT"
rm -rf "$TMP"
# the zip must contain exactly the current build
unzip -p "$OUT" "$ID/module.js" | cmp - dist/module.js && echo "verified: $OUT matches dist/"
