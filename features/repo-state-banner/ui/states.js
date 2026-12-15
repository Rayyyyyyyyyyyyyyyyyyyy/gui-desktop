// In-progress operations, checked in this order by repoState. Rebase comes first because an interactive rebase that
// picks a conflicting commit can also leave CHERRY_PICK_HEAD. Texts are WebStorm's git.status.bar.widget.text.* strings.
export const STATES = [
  { op: 'rebase', probes: ['rebase-merge', 'rebase-apply'], text: 'Rebasing', abort: 'Abort Rebase', buttons: ['Continue Rebase', 'Skip Commit', 'Abort Rebase'] },
  { op: 'merge', probes: ['MERGE_HEAD'], text: 'Merging', abort: 'Abort Merge', buttons: ['Abort Merge'] },
  { op: 'cherry-pick', probes: ['CHERRY_PICK_HEAD'], text: 'Cherry-picking in', abort: 'Abort Cherry-Pick', buttons: ['Abort Cherry-Pick'] },
  { op: 'revert', probes: ['REVERT_HEAD'], text: 'Reverting in', abort: 'Abort Revert', buttons: ['Abort Revert'] },
];
