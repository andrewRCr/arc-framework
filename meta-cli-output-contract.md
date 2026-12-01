# Metadata: cli-output-contract

| **State**  | **Owner** | **Branch**                 | **Class** | **Priority** |
| ---------- | --------- | -------------------------- | --------- | ------------ |
| `Planning` | `andrew`  | `plan/cli-output-contract` | `Heavy`   | `P2`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal] — minted at the 2026-09-30 housekeep drain from two `USER-INBOX` captures
- **Design:** `draft-cli-output-contract.md`
- **Task List:** [none]
- **Review Rubric:** [none]

- **Current Workflow:** `draft-design`
- **Blockers:** Held in place until `storage-cutover` lands (`RELEASE-GATES` § Holds); no `arc pause` before the flip

- **Next Action:** draft-design Step 1 — at the cutover, resume from the draft's § Planning Continuity Next; co-design
  the `report`/`offer` seam with `composable-workflows` and `loadset-composition`

- **Commit at Handoff:** `6ff13ddbb`

- **PR URL:** [none]
- **Completed:** [none]

## Pause

- **Paused By:** `andrew`
- **Since:** `2026-12-01T21:29:23.318Z`
- **Reason:** Released for after the Gate B deadline in the map's re-entry order
- **Waits On:** the prerelease (Gate B)

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none] — no task list yet; the work unit is held until the cutover (below).

### Additional Context

### The hold (Owner, 2026-10-20)

- Held in place until `storage-cutover` lands, then co-designed beside `composable-workflows` and
  `loadset-composition`. No lifecycle action was taken: `arc pause` refuses before the storage flip (`runPause`
  checks `usesOffBranchState`, and both current backends report `stateOffBranch: false`), so the verb's first live
  use is still ahead. The hold is a `RELEASE-GATES` § Holds row; § After the cutover records the Owner's tentative
  leading set — these three, beside the resuming review and delivery streams.
- Owed at the cutover: the Owner asked for a sequencing recommendation — the order among the three, and the set's
  order against the review and delivery streams. Bring one when this resumes.

### At resume

- The draft's § Planning Continuity `Next` items 1–3 are done: the capture (`87ed54c11`), the hold, and the
  `RELEASE-GATES` edits plus the seam capture in `USER-INBOX § Work Unit` ("Co-design D3's render and offer step
  arguments…"). Item 4 is the resume work; rewrite `Next` at the draft's next edit. If the seam capture has drained
  into `composable-workflows`' stub by then, read it there.
- Concern 1's clack-stdout defect went out as an Errand (`USER-INBOX § Errand`, "Keep clack log output off
  stdout…"), run by the primary session in its own worktree, with its fix commit unmerged at handoff. Once it
  merges, reconcile Concern 1's clack paragraph against what landed.
- planning-review's independent offer was deferred at the capture gate; offer it again at the ready-making pass.

### Blockers

Held in place until `storage-cutover` lands (`RELEASE-GATES` § Holds); no `arc pause` before the flip

---
