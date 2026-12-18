## Description

### `[ ]` **Find why the projection briefly sets aside unchanged planning files when another session saves**

- _Created:_ `2026-12-15`
- _Id:_ `b9f57d78`

- _Observation:_ While other sessions saved and the store moved, `arc status --json` in a planning checkout reported
  aside copies under `.arc/system/.local/projection/aside/` for the unsaved spec, task list and notes (once one file,
  once all three), and a rerun seconds later showed `copies: []` with no aside file left, the live files holding the
  intended text and only their `arc-base` lines moved. Seen 2026-12-14 and twice on 2026-12-15 in
  `review-orchestration-right-sizing`. `generate-tasks`' finalize rule says to recover the intended edits from each
  aside copy before removing it, but the copy can vanish before it can be read, and each sighting costs a diff against
  backups to rule out lost work. Friction (factual): systemic while several sessions save against one store.
- _Approach:_ Reproduce with a concurrent save while a checkout holds unsaved projected records; decide whether the
  transient copy is a reconcile artifact that status should not report, or should persist until acknowledged.
- _Captured during:_ `review-orchestration-right-sizing` `generate-tasks` (task-list review).
