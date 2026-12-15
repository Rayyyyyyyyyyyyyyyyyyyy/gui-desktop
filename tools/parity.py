#!/usr/bin/env python3
"""WebStorm Git parity ledger.

Extracts the Git/VCS action groups from the installed WebStorm, flattens them to
leaf actions, and checks each label against this app's UI source (public/ and
features/, tests excluded). Writes
docs/parity.md. Rerun after every phase:  python3 -I tools/parity.py
"""
import glob, os, re, sys, tempfile, zipfile
import xml.etree.ElementTree as ET

APP = '/Applications/WebStorm.app/Contents'
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JARS = ['plugins/vcs-git/lib/vcs-git.jar', 'lib/modules/intellij.platform.vcs.impl.jar',
        'lib/modules/intellij.platform.vcs.log.impl.jar', 'lib/modules/intellij.platform.vcs.dvcs.impl.jar']
# The surfaces a Git user touches, in the order the ledger lists them.
SURFACES = ['Git.MainMenu', 'ChangesViewToolbar', 'ChangesViewPopupMenu', 'ChangesView.CommitToolbar',
            'Vcs.Log.ContextMenu', 'Vcs.Log.ChangesBrowser.Popup', 'Git.Branch', 'Git.Branches.List']
# Labels for actions whose text lives in Kotlin code, not in XML (Git.Branch items).
ANON = {
    'GitCheckoutAction': 'Checkout', 'GitCheckoutAsNewBranch': 'New Branch from', 'GitCheckoutWithRebaseAction': 'Checkout and Rebase onto',
    'GitCompareWithBranchAction': 'Compare with', 'GitShowDiffWithRefAction': 'Show Diff with Working Tree',
    'GitRebaseBranchAction': 'Rebase', 'GitMergeRefAction': 'Merge', 'GitUpdateSelectedBranchAction': 'Update',
    'GitPushBranchAction': 'Push…', 'GitPullBranchAction$WithRebase': 'Using Rebase', 'GitPullBranchAction$WithMerge': 'Using Merge',
    'GitPushTagsActionGroup': 'Push Tag', 'GitDeleteRefAction': 'Delete', 'GitNewBranchAction': 'New Branch…',
    'GitCheckoutFromInputAction': 'Checkout Tag or Revision…', 'Git.Rename.Local.Branch': 'Rename…',
    'Vcs.CherryPick': 'Cherry-Pick', 'Git.Ignore.File': 'Add to .gitignore', 'Git.CheckoutGroup': 'Checkout',
    'Git.ChangesView.Merge': 'Merge…', 'Git.ChangesView.AcceptTheirs': 'Accept Theirs', 'Git.ChangesView.AcceptYours': 'Accept Yours',
    'Vcs.OpenRepositoryVersion': 'Open Repository Version', 'Git.BranchOperationGroup': 'Branch',  # source label is `Branch ${q(name)}`; q adds the quotes
}
# The UI shows a shorter label than the action's text, as WebStorm's own toolbar does.
ALIASES = {'Vcs.ToggleAmendCommitMode': 'Amend', 'Git.Add': 'Add to VCS'}
# Left edge: a quote, an HTML tag end, or a template's '} '. Right edge: a quote, '…', a tag start, or ' ${' (maybe quoted).
LABEL_EDGE = (r"(?:['\"`]|>\s*|\} )", r"(?:['\"`…<]| ['\"]?\$\{)")
# Deliberate non-goals: IDE features with no meaning outside an editor, or IntelliJ-only models.
EXCLUDED = {
    'ChangesView.Move': 'changelists', 'ChangesView.NewChangeList': 'changelists', 'ChangesView.RemoveChangeList': 'changelists',
    'ChangesView.SetDefault': 'changelists', 'ChangesView.Rename': 'changelists', 'ChangesView.Changelists': 'changelists',
    'ChangesView.Shelve': 'shelf (use stash)', 'ChangesView.ShelveSilently': 'shelf (use stash)', 'Vcs.Show.Shelf': 'shelf (use stash)',
    'ChangesView.ToggleCommitUi': 'IDE layout toggle', 'ChangesView.Edit': 'Perforce-style checkout', 'ChangesView.RemoveDeleted': 'covered by commit -A',
    'Diff.ShowStandaloneDiff': 'no editor tabs', 'Vcs.Show.Log': 'log is always visible (⌘9)', 'Vcs.QuickListPopupAction': 'IDE popup',
    'GitHub.MainMenu': 'GitHub tooling', 'Vcs.UmlDiff': 'UML plugin', 'Vcs.ShowHistoryForBlock': 'needs an editor selection',
    'VersionControlsGroup': 'IDE VCS group', 'ChangesView.RevertFiles': 'same as Rollback', 'Git.Commit.Stage': 'staging-area mode',
    'Vcs.EditSource': 'same as Jump to Source', 'Vcs.GetVersion': 'same as Get from revision', 'Git.Hosting.Open.In.Browser.Group': None,
}


def extract(tmp):
    with zipfile.ZipFile(os.path.join(APP, 'lib/app-client.jar')) as z:  # platform action labels
        z.extract('messages/ActionsBundle.properties', os.path.join(tmp, 'platform'))
    for j in JARS:
        with zipfile.ZipFile(os.path.join(APP, j)) as z:
            for n in z.namelist():
                if n.endswith(('.xml', '.properties')):
                    z.extract(n, os.path.join(tmp, os.path.basename(j)))


def load(root):
    groups, meta, adds, texts, defined = {}, {}, [], {}, set()
    for f in glob.glob(os.path.join(root, '**', '*.properties'), recursive=True):
        for line in open(f, encoding='utf-8', errors='replace'):
            m = re.match(r'(?:action|group)\.([^=\s]+)\.text\s*=\s*(.*)', line)
            if m: texts.setdefault(m.group(1), m.group(2).strip().replace('_', '').replace('\\u2026', '…'))

    def walk(el, parent=None):
        for ch in el:
            if ch.tag in ('action', 'group'):
                i = ch.get('id') or 'anon:' + (ch.get('class') or '?').split('.')[-1]
                m = meta.setdefault(i, {})
                if ch.get('text'): m['text'] = ch.get('text').replace('_', '')
                for ks in ch.findall('keyboard-shortcut'):
                    if ks.get('keymap') in ('$default', 'Mac OS X 10.5+'): m.setdefault('keys', ks.get('first-keystroke'))
                if parent: groups.setdefault(parent, []).append(i)
                for a in ch.findall('add-to-group'):
                    adds.append((a.get('group-id'), i, a.get('anchor') or 'last', a.get('relative-to-action')))
                if ch.tag == 'group' and i not in defined:
                    defined.add(i); groups.setdefault(i, []); walk(ch, i)
            elif ch.tag == 'separator' and parent:
                groups.setdefault(parent, []).append('-')
            elif ch.tag == 'reference' and parent:
                groups.setdefault(parent, []).append(ch.get('ref') or ch.get('id'))

    for f in glob.glob(os.path.join(root, '**', '*.xml'), recursive=True):
        try: r = ET.parse(f).getroot()
        except ET.ParseError: continue
        for a in r.iter('actions'): walk(a)
    for g, c, anchor, rel in dict.fromkeys(adds):
        lst = groups.setdefault(g, [])
        if c in lst: continue
        if anchor == 'first': lst.insert(0, c)
        elif anchor in ('before', 'after') and rel in lst: lst.insert(lst.index(rel) + (anchor == 'after'), c)
        else: lst.append(c)
    return groups, meta, texts


def leaves(groups, gid, seen=()):
    for c in groups.get(gid, []):
        if c == '-' or c in seen: continue
        if groups.get(c) and c not in EXCLUDED: yield from leaves(groups, c, seen + (gid,))
        else: yield c


def main():
    with tempfile.TemporaryDirectory() as tmp:
        extract(tmp)
        groups, meta, texts = load(tmp)
    ui = glob.glob(os.path.join(REPO, 'public', '*.*')) + [f for f in glob.glob(os.path.join(REPO, 'features', '**', '*.*'), recursive=True)
                                                          if f'{os.sep}test{os.sep}' not in f]
    src = ''.join(open(f, encoding='utf-8').read() for f in ui)
    rows, counts, done_ids = [], {'done': 0, 'missing': 0, 'excluded': 0}, set()
    for s in SURFACES:
        rows.append(f'\n## {s}\n\n| Action | Label | Status |\n|---|---|---|')
        for a in leaves(groups, s):
            key = a.removeprefix('anon:')
            label = meta.get(a, {}).get('text') or texts.get(a) or ANON.get(key) or ''
            if a in EXCLUDED:
                if EXCLUDED[a] is None: continue
                status = f'excluded: {EXCLUDED[a]}'; k = 'excluded'
            # A label counts only as a whole UI string or template segment: 'Compare with' must not match 'Compare with Local'.
            elif (m := ALIASES.get(key, label)) and re.search(LABEL_EDGE[0] + re.escape(m) + LABEL_EDGE[1], src):
                status = 'done'; k = 'done'
            else:
                status = '**missing**'; k = 'missing'
            if a not in done_ids: counts[k] += 1; done_ids.add(a)
            rows.append(f'| `{key}` | {label} | {status} |')
    out = ['# WebStorm Git parity ledger', '',
           f'Generated by `tools/parity.py` from {APP}. A label found in `public/` or `features/` counts as done; the e2e tests prove behavior.', '',
           f"Unique actions: {counts['done']} done, {counts['missing']} missing, {counts['excluded']} excluded."] + rows
    open(os.path.join(REPO, 'docs', 'parity.md'), 'w').write('\n'.join(out) + '\n')
    print(f"done={counts['done']} missing={counts['missing']} excluded={counts['excluded']}")
    return 0


if __name__ == '__main__':
    sys.exit(main())
