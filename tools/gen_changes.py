#!/usr/bin/env python3
"""Generate the parity OpenSpec change proposals and docs/parity-plan.md from one table.

Rerun after editing CHANGES:  python3 -I tools/gen_changes.py
It runs `openspec new change` for missing changes and seeds proposal.md only where missing.
"""
import os, subprocess

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FOLDER = 'Built as a feature folder per `docs/features.md` (from change `feature-modules`).'

# name: (why, [what], deps, files edited beyond features/<name>/**)
# Every parity change waits for these on main (they own shared core files, so the overlap check treats them as ordered).
BASE = ['core-hooks']

CHANGES = {
    'core-hooks': (
        'The parity specs found gaps in the feature API that would make five changes edit core files in parallel.',
        ['openMenuById, addChangesGroup, get/setMessage, replace anchor, global settings, openRepo, provide/use.'],
        [], ['public/core.js', 'public/components.js', 'public/menu.js', 'public/changes.js', 'server.js', 'main.js', 'docs/features.md']),
    'repo-state-banner': (
        'A merge, rebase, cherry-pick or revert left in progress can only be finished or abandoned from a terminal.',
        ['Detect the in-progress operation (MERGE_HEAD, rebase-merge/, rebase-apply/, CHERRY_PICK_HEAD, REVERT_HEAD) on every refresh.',
         'Show a banner naming it, with Abort Merge / Abort Rebase / Continue Rebase / Skip Commit / Abort Cherry-Pick / Abort Revert as applicable.',
         'Add the same actions to the Git main menu in WebStorm order (Merge and Rebase submenus).'],
        [], []),
    'conflict-list': (
        'With conflicts, WebStorm lists the conflicted files and resolves them with Accept Yours or Accept Theirs. Here the files show only as modified.',
        ['Mark conflicted files (status `UU`, `AA`, `DU`…) in the Changes tree as a "Merge Conflicts" group.',
         '**Resolve Conflicts…** dialog: the conflicted files with Accept Yours, Accept Theirs, Merge… (Merge… is disabled until `merge-viewer` lands).',
         'Conflicts group at the top of the Changes menu: Accept Yours, Accept Theirs.',
         'Commit during a merge keeps MERGE_HEAD. The commit op skips the index rebuild when a merge is in progress and every conflict is resolved. This is the only core edit, it is in `server.js`, and it needs a test.'],
        [], ['server.js']),
    'merge-viewer': (
        "WebStorm's 3-way merge tool resolves conflicts chunk by chunk without leaving the IDE.",
        ['3-way viewer: yours on the left, the editable result in the middle, theirs on the right. Each chunk has » (apply) and × (ignore). Also "Apply all non-conflicting changes".',
         'Apply saves the result, then `git add`s it. Cancel leaves the file untouched.',
         'Enable Merge… in the Resolve Conflicts dialog and the Changes menu.'],
        ['conflict-list'], []),
    'stash': (
        'WebStorm has Stash Changes…, Unstash Changes… and a Stash tab. Here, stashing needs a terminal.',
        ['**Stash Changes…** dialog (message, Keep index, Include untracked).',
         '**Unstash Changes…** dialog (pick stash, Pop, Reinstate index, As new branch).',
         '**Show Git Stash**: `Stash` tab in the Commit tool window. Each stash shows its files and diff. Its menu has Apply, Pop, Drop, Unstash As…, and Clear with a confirm.'],
        [], []),
    'rebase-engine': (
        'Every WebStorm history-rewrite action is an interactive rebase with a prepared plan. That engine and its dialog come first.',
        ['Plan model: ordered rows of { action: pick|edit|reword|squash|fixup|drop, hash, message }. Pure, unit-tested todo generation.',
         'Run `git rebase -i` with `GIT_SEQUENCE_EDITOR` writing the planned todo and `GIT_EDITOR` supplying reword and squash messages. No interactive terminal.',
         '**Interactively Rebase from Here…** dialog: commit table, drag or ⌥↑/⌥↓ reorder, per-row action, editable message.',
         'Disabled for ranges containing merges or commits not on the current branch.'],
        [], []),
    'rebase-log-actions': (
        "WebStorm's log offers one-click history edits built on the rebase engine.",
        ['Log menu: Fixup…, Squash Into…, Drop Commits, Squash Commits… (multi-select), Edit Commit Message… for non-HEAD commits.',
         'Each builds a preset plan for `rebase-engine`. Enabled and disabled exactly as WebStorm decides.'],
        ['rebase-engine'], []),
    'file-history': (
        'WebStorm shows the history of one file. Here there is none.',
        ['**Show History**: closable `History: <file>` tab in the Git window listing the commits that touched the file (`git log --follow`), with the per-commit file diff.',
         'Reached from the Changes menu, the changes-browser menu and the Git menu (path prompt). **History Up to Here** starts at a commit.'],
        [], []),
    'annotate': (
        "WebStorm's Annotate (blame) shows who last changed each line.",
        ['**Annotate**: closable `Annotate: <file>` tab with a gutter of short hash, author and date per line, coloured by age (`git blame --porcelain`), next to the file text.',
         'Clicking a hash selects that commit in the log. Hovering shows the full message.',
         'Reached from the Changes menu, the changes-browser menu and the file-history tab.'],
        [], []),
    'compare-commits': (
        'WebStorm compares any two versions of the repository or a file. Here only one commit at a time is visible.',
        ['Compare Versions (2 selected commits), Compare with Local, Compare Before with Local, Show Changes to Parents (merge commits).',
         'Compare with the Same Repository Version and Compare with Revision… for a changed file.',
         'Results open through `api.showChanges` (files plus diff).'],
        [], []),
    'compare-branches': (
        "WebStorm's branch menu compares branches and shows the diff of a branch against the working tree.",
        ["Compare with '<current>' (branch menu): a tab with commits only in each side and the files diff.",
         'Show Diff with Working Tree (branch menu) and Compare with Branch or Tag… (Git menu, ref prompt).'],
        [], []),
    'repo-at-revision': (
        'WebStorm can browse the whole repository as it was at a commit.',
        ['**Show Repository at Revision**: closable tab with a read-only file tree at the commit (`git ls-tree`) and a file content view.',
         '**Open Repository Version** in the changes-browser menu opens one file at that commit.'],
        [], []),
    'patches': (
        'WebStorm creates and applies patch files. Here only "Copy as Patch to Clipboard" exists.',
        ['Create Patch from Local Changes… (selected or checked files) and Create Patch… (selected commits): saved through the download flow.',
         'Apply Patch… (file picker) and Apply Patch from Clipboard…: preview the files, then `git apply --3way`.',
         'Git menu Patch submenu in WebStorm order.'],
        [], []),
    'selected-changes': (
        'WebStorm can cherry-pick or revert only some files of a commit.',
        ['Changes-browser menu: Cherry-Pick Selected Changes and Revert Selected Changes. Each applies or reverse-applies the chosen files of the commit to the working tree.'],
        [], []),
    'push-dialog': (
        "WebStorm's Push… shows exactly what will be pushed before it goes. Here Push runs blind.",
        ['**Push…** dialog: outgoing commits per branch, their files on selection, target branch editable, Push Tags option.',
         'Force Push uses `--force-with-lease` and asks for confirmation.',
         '⌘⇧K, the toolbar Push, Commit and Push, and the Git menu Push… all open it.'],
        [], []),
    'pull-merge-rebase-dialogs': (
        "WebStorm's Pull…, Merge…, Rebase…, Reset HEAD… and Checkout Tag or Revision… take options. Here they are missing or run without options.",
        ['Pull… (remote, branch, --rebase / --ff-only / --no-ff / --squash), Merge… (branch, --no-ff / --ff-only / --squash / message), Rebase… (onto, branch, --interactive hands off to `rebase-engine` when present).',
         'Reset HEAD… (ref plus the 4 modes) and Checkout Tag or Revision… (ref input with completion).'],
        [], []),
    'remotes-clone': (
        'Managing remotes and cloning need a terminal here.',
        ['Manage Remotes… (list, add, edit URL, remove), Clone… (URL plus directory, then open it), Unshallow Repository (only when shallow).',
         'Push Tags submenu in the branch menu.'],
        [], []),
    'commit-message-history': (
        'WebStorm recalls recent commit messages and labels the toggle "Amend".',
        ['Commit Message History: ⌥⌘↓ in the message box or a toolbar button lists recent messages (yours from `git log` plus ones typed this session). Picking one fills the box.',
         'Rename the amend checkbox label to "Amend" in core and add the alias to `tools/parity.py`.'],
        [], ['tools/parity.py']),
    'diff-display-modes': (
        "WebStorm's diff highlights changed words, ignores whitespace on request, switches side-by-side or unified, and collapses unchanged fragments.",
        ['Word-level highlighting inside changed line pairs.',
         'Viewer toolbar: Side-by-side / Unified, Ignore whitespace (none / trim / all), Highlight words, Collapse unchanged. The settings persist.',
         'F7/⇧F7 keep working across collapsed fragments.'],
        [], ['public/diff.js', 'public/diffmodel.js']),
    'diff-line-selection': (
        'WebStorm commits single lines of a change. Here the smallest unit is a hunk.',
        ['Per-line checkboxes in local diffs. The selection model extends from hunks to lines.',
         'Line-level patch builder in `git.js` (unit-tested), used by the commit op.'],
        ['diff-display-modes', 'conflict-list', 'commit-message-history'], ['public/diff.js', 'public/diffmodel.js', 'public/changes.js', 'git.js', 'server.js', 'docs/features.md']),
    'diff-chunk-revert': (
        "WebStorm's » arrows revert one chunk of a local change.",
        ['» on each local hunk reverse-applies it to the working tree after a confirm. Undo is offered in the error bar for 10 s (re-apply the saved patch).'],
        ['diff-line-selection'], ['public/diff.js']),
    'diff-syntax': (
        "WebStorm's diff is syntax-coloured.",
        ['A small built-in tokenizer (no dependency) for JS/TS, JSON, CSS, HTML, MD, Python, Go, Java, Kotlin, Shell. Colours from Material Darker.'],
        ['diff-chunk-revert'], ['public/diff.js']),
    'branches-popup-layout': (
        "WebStorm's branches popup is organised and keyboard-driven. Ours is a flat list.",
        ['Sections in WebStorm order: actions (New Branch…, Checkout Tag or Revision…), Recent (reflog, last 5), Local, Remote, Tags. Prefix groups (`feature/`) are collapsible.',
         'Speed search highlights matched characters. ↑/↓ move and → opens the branch submenu.'],
        [], ['public/branches.js', 'public/branchmodel.js']),
    'branch-favorites-tracking': (
        'WebStorm stars favourite branches and shows incoming and outgoing commit counts.',
        ['★ favorites persisted per repo in `.git/gui-desktop.json`. `main`/`master` are favorites by default and shown first.',
         'Incoming ↙n and outgoing ↗n per local branch with upstream. The toolbar branch widget shows them for the current branch.',
         'The log branch tree gets the same grouping and stars.'],
        ['branches-popup-layout'], ['public/branches.js', 'public/branchmodel.js']),
}


def proposal(name, why, what, deps, files):
    edits = f'Edits `features/{name}/**`' + (', plus ' + ', '.join(f'`{f}`' for f in files) if files else ' only') + '.'
    dep = ('Depends on: ' + ', '.join(f'`{d}`' for d in deps) + '.') if deps else 'Depends on: `feature-modules` only.'
    return '\n'.join([
        '## Why', '', why, '',
        '## What Changes', '', *[f'- {w}' for w in what], '',
        '## Capabilities', '', '### New Capabilities', f'- `{name}`: the behavior listed under What Changes.', '',
        '## Impact', '', f'{FOLDER} {edits} {dep}', ''])


def deps_of(n):
    return CHANGES[n][2] + ([] if n in BASE else BASE)


def reaches(a, b):
    return b in deps_of(a) or any(reaches(x, b) for x in deps_of(a))
    return b in CHANGES[a][2] or any(reaches(x, b) for x in CHANGES[a][2])


def check_core_conflicts():
    # Two changes editing the same core file must be ordered by deps, or parallel worktrees conflict.
    names = list(CHANGES)
    bad = [(a, b, f) for i, a in enumerate(names) for b in names[i + 1:] for f in set(CHANGES[a][3]) & set(CHANGES[b][3])
           if not (reaches(a, b) or reaches(b, a))]
    for a, b, f in bad: print(f'unordered core edit: {a} and {b} both edit {f}')
    return not bad


def main():
    if not check_core_conflicts(): raise SystemExit(1)
    changes_dir = os.path.join(REPO, 'openspec', 'changes')
    for name, (why, what, deps, files) in CHANGES.items():
        if not os.path.isdir(os.path.join(changes_dir, name)):
            subprocess.run(['openspec', 'new', 'change', name], cwd=REPO, check=True, capture_output=True)
        p = os.path.join(changes_dir, name, 'proposal.md')
        # Proposals are owned by their change once written (spec writers refine them); only seed missing ones.
        if not os.path.exists(p) or os.path.getsize(p) == 0:
            open(p, 'w').write(proposal(name, why, what, deps, files))
    # Plan: waves by dependency depth; changes editing the same core file are chained by deps above.
    depth = {}
    def d(n): depth.setdefault(n, 1 + max((d(x) for x in deps_of(n)), default=0)); return depth[n]
    for n in CHANGES: d(n)
    lines = ['# Parity plan', '', 'Generated by `tools/parity.py`\'s sibling `tools/gen_changes.py`. Every change waits for `feature-modules`, and every parity change also waits for `core-hooks`.',
             'Run at most 4 worktrees at once. A change starts when its deps are merged to main.', '']
    for w in sorted(set(depth.values())):
        lines += [f'## Wave {w}', '', '| Change | Depends on | Core files |', '|---|---|---|']
        lines += [f'| `{n}` | {", ".join(CHANGES[n][2]) or "-"} | {", ".join(CHANGES[n][3]) or "-"} |' for n in CHANGES if depth[n] == w]
        lines.append('')
    open(os.path.join(REPO, 'docs', 'parity-plan.md'), 'w').write('\n'.join(lines))
    print(len(CHANGES), 'changes;', 'waves:', {w: sum(1 for v in depth.values() if v == w) for w in sorted(set(depth.values()))})


if __name__ == '__main__':
    import sys
    if sys.argv[1:2] == ['--files']:  # core files a change may edit, for tools/land.sh
        print('\n'.join(CHANGES[sys.argv[2]][3]))
    elif sys.argv[1:2] == ['--deps']:
        print('\n'.join(deps_of(sys.argv[2])))
    else:
        main()
