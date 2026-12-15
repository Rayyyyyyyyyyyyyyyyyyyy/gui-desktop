#!/bin/sh
# tools/make-app.sh        builds "~/Applications/GUI Desktop.app" for double-click launching, plus a Desktop alias.
#                          Its Resources/app links back to this repo: code changes show up on the next launch
#                          without rebuilding. Rerun after `npm install` upgrades Electron or after editing assets/icon.svg.
# tools/make-app.sh --dmg  builds dist/GUI-Desktop-<version>-<arch>.dmg to hand out: the app holds a copy of the
#                          committed HEAD (no tests, docs or node_modules), next to an Applications link to drag it onto.
# Either way the app is a copy of the installed Electron.app, renamed, with our icon. Electron runs the .ts files as they are.
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
name="GUI Desktop"
dmg=${1:-}
dest="$HOME/Applications/$name.app"
src="$repo/node_modules/electron/dist/Electron.app"
test -d "$src" || { echo "missing $src: run npm install"; exit 1; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
if [ "$dmg" = --dmg ]; then mkdir "$tmp/stage"; dest="$tmp/stage/$name.app"; fi
version=$(node -p "require('$repo/package.json').version")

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

mkdir -p "$(dirname "$dest")"
rm -rf "$dest"
cp -Rc "$src" "$dest" 2>/dev/null || cp -R "$src" "$dest" # -c clones on APFS, so the copy costs no space
cp "$tmp/icon.icns" "$dest/Contents/Resources/electron.icns"
if [ "$dmg" = --dmg ]; then
  app="$dest/Contents/Resources/app"
  mkdir "$app"
  git -C "$repo" archive HEAD -- package.json main.ts server.ts git.ts public features | tar -x -C "$app"
  rm -rf "$app"/features/*/test "$dest/Contents/Resources/default_app.asar"
else
  ln -s "$repo" "$dest/Contents/Resources/app"
fi
plist="$dest/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleName $name" -c "Set :CFBundleIdentifier local.gui-desktop" \
  -c "Set :CFBundleShortVersionString $version" -c "Set :CFBundleVersion $version" "$plist"
/usr/libexec/PlistBuddy -c "Add :CFBundleDisplayName string $name" "$plist" 2>/dev/null ||
  /usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName $name" "$plist"
# Editing Info.plist breaks Electron's signature; an ad-hoc signature lets Apple Silicon run it.
codesign --force --deep -s - "$dest" 2>/dev/null
if [ "$dmg" = --dmg ]; then
  ln -s /Applications "$tmp/stage/Applications"
  out="$repo/dist/GUI-Desktop-$version-$(uname -m).dmg"
  mkdir -p "$repo/dist"
  rm -f "$out"
  hdiutil create -quiet -volname "$name" -srcfolder "$tmp/stage" -format UDZO "$out"
  echo "$out"
  exit
fi
touch "$dest" # Finder and the Dock pick up the new icon
ln -sfn "$dest" "$HOME/Desktop/$name"
echo "$dest"
