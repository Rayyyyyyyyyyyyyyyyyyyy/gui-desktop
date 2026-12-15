#!/bin/sh
# Builds "~/Applications/GUI Desktop.app" for double-click launching, plus a Desktop alias.
# It is a copy of the installed Electron.app, renamed, with our icon, whose Resources/app links back to
# this repo: code changes show up on the next launch without rebuilding. Rerun after `npm install`
# upgrades Electron or after editing assets/icon.svg.
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
name="GUI Desktop"
dest="$HOME/Applications/$name.app"
src="$repo/node_modules/electron/dist/Electron.app"
test -d "$src" || { echo "missing $src: run npm install"; exit 1; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# Icon: render the SVG headless (no network, no page URL), then the macOS iconset sizes.
node --input-type=module -e "
import { chromium } from 'playwright';
import fs from 'node:fs';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
await p.setContent('<style>html,body{margin:0;background:transparent}</style>' + fs.readFileSync('$repo/assets/icon.svg', 'utf8'));
await p.locator('svg').screenshot({ path: '$tmp/icon.png', omitBackground: true });
await b.close();
"
mkdir "$tmp/icon.iconset"
for s in 16 32 128 256 512; do
  sips -z $s $s "$tmp/icon.png" --out "$tmp/icon.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) "$tmp/icon.png" --out "$tmp/icon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$tmp/icon.iconset" -o "$tmp/icon.icns"

mkdir -p "$HOME/Applications"
rm -rf "$dest"
cp -Rc "$src" "$dest" 2>/dev/null || cp -R "$src" "$dest" # -c clones on APFS, so the copy costs no space
cp "$tmp/icon.icns" "$dest/Contents/Resources/electron.icns"
ln -s "$repo" "$dest/Contents/Resources/app"
plist="$dest/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleName $name" -c "Set :CFBundleIdentifier local.gui-desktop" "$plist"
/usr/libexec/PlistBuddy -c "Add :CFBundleDisplayName string $name" "$plist" 2>/dev/null ||
  /usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName $name" "$plist"
# Editing Info.plist breaks Electron's signature; an ad-hoc signature lets Apple Silicon run it.
codesign --force --deep -s - "$dest" 2>/dev/null
touch "$dest" # Finder and the Dock pick up the new icon
ln -sfn "$dest" "$HOME/Desktop/$name"
echo "$dest"
