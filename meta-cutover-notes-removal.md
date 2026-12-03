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

- **State at Handoff:** `978a59f340152573e5e8d8a4d63b95e59134ff49`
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

- **Phases 1–2's Windows/macOS run (`47207033442`, at `873bfb3e3e`) is red on Windows only; no failure traces to this
  unit's changes, though none was compared against `main`.** The 41 Windows failures sit in four files with no passing
  Windows baseline (none is in `PORTABILITY_SUITES`): `session-envelope-compat` (session-init and recovery print paths
  with `\` separators), `store-in-repo-conformance` item 9 (its fixture cannot make a record unreadable on Windows), and
  timeouts and EBUSY cleanup in `session-init.e2e` and `user.test.ts`. macOS timed out once in `session-init.e2e` (30.2
  s) and passed on the job's rerun.
- **One full-tier E2E case fails on the desktop WSL runner for a reason outside this unit:** `teardown.e2e.test.ts` ›
  "reports marked self-teardown as a live husk", where the long temp path wraps the boxed note's `Husk:` line. It
  passes on linux-box-host; captured as inbox Errand `899a8b55`.

---
