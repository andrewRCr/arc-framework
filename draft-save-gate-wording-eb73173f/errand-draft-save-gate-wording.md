## Description

### `[ ]` **Reconcile draft-design's hold-the-save interlock with automatic write-back**

- _Created:_ `2026-12-22`
- _Id:_ `5913557d`

- _Kind:_ Fix
- _Area:_ Guidance and skills
- _In the personal inbox since:_ `2026-12-15`
- _Decided:_ the workflow rule gives way. Word the interlock so it gates readiness and the stage move, not the save.

- _Observation:_ friction (factual). `draft-design.md`'s workflow-interlock says to await approval "before persisting
  `Class` and saving any draft", but an ordinary read command's automatic projection work stores a pending draft edit.
  On 2026-12-08 at 8:10 am CT, in `review-orchestration-right-sizing`'s planning checkout, a read (`arc view cohort
  --for <slug> --path` or `arc status --json`) produced the store commit "write-back
  review-orchestration-right-sizing" on the work unit's ref and rebased the draft's `arc-base` marker with no
  `arc save` run; `arc status --json` then read a ready projection with no `files` entries. The session had told the
  Owner the draft was local and unsaved.

- _Approach:_ decide which side is stale. If storing a draft in progress is ordinary, reword the interlock so its gate
  is readiness, the `Class` write and the stage advance, and check the same wording in the other planning workflows
  that hold a save for approval. If a workflow-gated save should hold, write-back needs a way to leave that record
  pending.

- _Files:_ `draft-design.md` (§ Capture the draft); `create-spec.md` and `generate-tasks.md` for the same wording.

- _Captured during:_ `review-orchestration-right-sizing` draft-design, 2026-12-08 (Owner-approved capture, 8:14 am CT).
