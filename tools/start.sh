#!/bin/sh
# Create the worktree for one parity change: ../gui-desktop-ft-<name> on branch ft/<name>, from main.
set -eu
name=$1
repo=$(cd "$(dirname "$0")/.." && pwd)
wt="$repo/../gui-desktop-ft-$name"
cd "$repo"
for d in $(python3 -I tools/gen_changes.py --deps "$name"); do
  test -d "openspec/changes/archive" && ls openspec/changes/archive | grep -q -- "-$d\$" || { echo "dep not landed: $d"; exit 1; }
done
git worktree add -q "$wt" -b "ft/$name" main
ln -s "$repo/node_modules" "$wt/node_modules"
echo "$wt"
