## Description

### `[ ]` **Save before the first increment check after a projection rebuild, so its change marks never redden the check**
- _Created:_ `2026-12-01`
- _Id:_ `8ad4f978`

- _Observation:_ A projection rebuild with no usable index (the index-format-3 upgrade was one) marks every file it
  finds on disk as changed until the next `arc save`, by design: `spec-projection-worktrees.md` § 11.7 ("cannot tell
  which of those the checkout changed"), pinned by `materialization.test.ts`. `arc check increment`'s Markdown checks
  select with `arc selection --changed`, so the first increment after such a rebuild lints every editable record and
  fails on other units' pre-existing findings. On a replica of this repository's store, a fresh projection had 0 marks,
  a forced rebuild 1370 marks with 459 editable records selected, and one `arc save` brought it to 0;
  `cutover-tracked-state-removal`'s checkout held 757 such marks on 2026-12-01. § 11.7 leaves the save anchor's cadence
  to the workflows: "until a workflow saves per increment, the set spans the work since the last save".
  `process-task-loop.md` saves after each increment's close, but not before its quality request. Supersedes Errand
  capture `9ef41e47`, whose approach (narrowing the selection) would drop real edits a checkout made to other units'
  records; the Owner returned it for placement (2026-12-01, 12:48 pm CT).

- _Approach:_ make the save anchor current before the quality request: either the task loop runs `arc save` before `arc
  check increment` and `arc check segment`, or session start offers a save when the projection reports rebuild marks.
  Pick the one that keeps any pre-save gate's order intact, and say which. Until it lands, run `arc save` before `arc
  check increment` after a rebuild.

- _Sequencing:_ after the post-canary batch; a rebuild with no usable index is rare, and the interim clears it.

- _Captured during:_ `primary.ARC`'s diagnosis of `cutover-tracked-state-removal`'s red increment checks, 2026-12-01;
  placed by `project-manager.ARC`. Drop `9ef41e47` at the next drain.
