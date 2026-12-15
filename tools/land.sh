#!/bin/sh
# Land one parity change on main: scope check, merge, tests, archive, ledger, cleanup.
# Stops at the first failure and leaves main as it was before the merge.
set -eu
name=$1
repo=$(cd "$(dirname "$0")/.." && pwd)
wt="$repo/../gui-desktop-ft-$name"
cd "$repo"
test -z "$(git status --porcelain)" || { echo "main checkout is dirty"; exit 1; }
test -z "$(git -C "$wt" status --porcelain)" || { echo "worktree has uncommitted changes"; exit 1; }
base=$(git merge-base main "ft/$name")
# EXTRA_SCOPE: extra paths (space-separated) this landing may touch, e.g. a dependency's test its behaviour changes. Named per run, so it shows in history.
allowed=$(python3 -I tools/gen_changes.py --files "$name"; for f in ${EXTRA_SCOPE:-}; do echo "$f"; done)
bad=$(git diff --name-only "$base" "ft/$name" | while read -r f; do
  case "$f" in (features/"$name"/*|openspec/changes/"$name"/*) continue;; esac
  echo "$allowed" | grep -qx -- "$f" || echo "$f"
done)
test -z "$bad" || { echo "out-of-scope files:"; echo "$bad"; exit 1; }
before=$(git rev-parse HEAD)
git merge -q --no-ff "ft/$name" -m "Merge $name

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" || { git merge --abort; echo "merge conflict"; exit 1; }
mkdir -p test-results
# e2e gets one retry: parallel worktrees load the machine and Playwright can time out. The first failure stays in the log.
e2e() { npm run e2e >>"$repo/test-results/land-$name.log" 2>&1 || { echo "e2e retry" >>"$repo/test-results/land-$name.log"; npm run e2e >>"$repo/test-results/land-$name.log" 2>&1; }; }
if ! npm test >"$repo/test-results/land-$name.log" 2>&1 || ! e2e; then
  git reset -q --hard "$before"; echo "tests failed on merged main (reset); see "$repo/test-results/land-$name.log""; exit 1
fi
openspec archive "$name" -y >/dev/null
python3 -I tools/parity.py
git add -A openspec docs/parity.md
git commit -qm "Archive $name; update parity ledger

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
rm -f "$wt/node_modules"
git worktree remove "$wt"
git branch -q -d "ft/$name"
grep -E '^# (pass|fail)' "$repo/test-results/land-$name.log" | tr '\n' ' '; echo
