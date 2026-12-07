# Metadata: Cutover Notes Removal

| **State** | **Owner** | **Branch**                    | **Class** | **Priority** |
| --------- | --------- | ----------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `chore/cutover-notes-removal` | `Heavy`   | `P1`         |

- **Cohort:** `state-storage/storage-cutover`
- **Depends On:** `cutover-tracked-state-removal`

- **Origin:** [internal] — the `storage-cutover` cut (2026-11-03)
- **Design:** `spec-cutover-notes-removal.md`
- **Task List:** `tasks-cutover-notes-removal.md`
- **Review Rubric:** [none]

- **Current Workflow:** `process-task-loop`
- **Blockers:** [none]

- **Next Action:** Start Task 3.1 (the notes-era `arc user` subcommands) once `cutover-tracked-state-removal` lands

- **State at Handoff:** `89fcc1e9aed773f5dafa2183e4637f12636bd1a1`
- **Commit at Handoff:** `873bfb3e3ebe4a3b4f96109e0e20fd756d541586`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

- **Phase 3 is held until `cutover-tracked-state-removal` lands on `main`** (the Owner, 2026-12-03, at the Phases 1–2
  batch gate, choosing the project manager's plan over Task 3.1's narrow-edit option). That unit was active at its Task
  4.1. Phases 4–5 follow Phase 3, and Phase 6 is held for the same landing, so no task starts before it lands. Check
  with `arc status cutover-tracked-state-removal`; once it has landed, follow Task 3.1's note: `arc save`, merge
  `main`, and re-run the census before editing.

### Additional Context

- **Phases 1–2's Windows/macOS run (`47207033442`, at `873bfb3e3e`) was compared against `main` (`47216705968` and
  `47221578003`, at `4d3241edb1`) under `IN-FORCE.md`'s interim portability rule.** 40 of the 42 Windows failures are
  pre-existing. Two stay unattributed: `user.test.ts:330` timed out twice on the branch, while `main` cannot run that
  file on Windows (its `beforeAll` times out); and `notes-export-state-coherence`'s mixed-uncontested case failed once
  in two branch attempts and passed on `main`. No source on either path changed here; Task 3.2 removes the
  `arc user status` path the second reads, and Task 6.2 the save/load core the first reads. macOS passed on rerun.
- **At verification, attribute pre-existing Windows failures against two captures:** `ci-cross-platform-hardening`'s
  inbound `c42fc517` holds the fixture cases, `main`'s `user.test.ts` `beforeAll` timeout among them, and
  `test-suite-contention-hardening`'s `edd3e5b5` the cleanup EBUSY/EPERM failures after timeouts. Inbox `f5265bd8`,
  which held them, closed with #1462.
- **One full-tier E2E case fails on the desktop WSL runner for a reason outside this unit:** `teardown.e2e.test.ts` ›
  "reports marked self-teardown as a live husk", where the long temp path wraps the boxed note's `Husk:` line. It
  passes on linux-box-host; captured as inbox Errand `899a8b55`.
- **The Owner chose this unit as the first stacked delivery since the storage work** (2026-12-03, 7:21 pm CT, by way
  of the project manager). Where the remaining phases split cleanly, keep them separable as possible stack members:
  the notes-only deletions, then the edits shared with the tracked-state removal. Tell project-manager.ARC before
  starting integration; it brings the Owner two decisions first (how stack members treat the exported spec copy, and
  lifting the single-branch landing rule), and until both are answered the landing stays single-branch. The stack
  lands with the Owner present, as delivery's first run on the store.

---
