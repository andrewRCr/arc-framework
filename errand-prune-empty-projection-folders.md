## Description

### `[ ]` **Remove a laid work item's folder when the projection retires its last file**
- _Created:_ `2026-12-01`
- _Id:_ `ac713620`

- _Observation:_ On 2026-12-01 the primary checkout's `.arc/active/in-flight/` held 26 folders, 11 of them empty: ten
  closed or abandoned Errands (`delivery-rename-store`, `errand-author-check`, `handoff-awaiting-merge`,
  `hook-skip-projection`, `lifecycle-gate-text`, `md-selection-scope`, `meta-branch-cell`, `rebuild-pending-edits`,
  `store-start-progress`, `task-loop-state-close`) and the archived `projection-team-scale`. The projection retires a
  work item's laid files when its records leave the in-flight placement, but leaves the emptied folder, so finished work
  accumulates as empty folders beside live work. The Owner (3:22 pm CT): "lots of these errand dirs have no content -
  they're just empty folders?"

- _Approach:_ when the projection removes a laid file, prune each folder it emptied up to the placement root, never a
  folder holding anything else (an aside copy, an unsaved file, a person's own file); a one-time pass at the next
  projection removes today's empties. A test with an Errand closing and a unit archiving.

- _Captured during:_ the Owner's look at the live store layout, 2026-12-01 3:22 pm CT; placed by `project-manager.ARC`.
