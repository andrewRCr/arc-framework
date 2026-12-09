# Metadata: Cutover Notes Removal

| **State**     | **Owner** | **Branch**                    | **Class** | **Priority** |
| ------------- | --------- | ----------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `chore/cutover-notes-removal` | `Heavy`   | `P1`         |

- **Cohort:** `state-storage/storage-cutover`
- **Depends On:** [none]

- **Origin:** [internal] — the `storage-cutover` cut (2026-11-03)
- **Design:** `spec-cutover-notes-removal.md`
- **Task List:** `tasks-cutover-notes-removal.md`
- **Review Rubric:** [none]

- **Current Workflow:** `integrate-work-unit`
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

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

## Release Notes Entry

Git-notes sync of personal state is removed. Personal state moves with the store's own pull and push, so the notes
commands, `arc sync`'s notes leg, and the notes configuration keys had nothing left to carry.

### Changed

- The store and the projection take the machine ID from the common Git directory and no longer adopt one from a
  checkout-local `.machine-id` or from `.sync-state.json`. A clone holding only such an ID mints a new one, and its
  later writes carry a new actor.

### Removed

- Commands: `arc user save`, `load`, `push`, `fetch`, `pull`, `compact`, `status`, `sync`, and `inbox-list` (use
  `arc inbox personal --target <slug>` in place of `inbox-list`).
- `arc status`'s user section, in text and in `--json`.
- `arc sync -y` (use `--no-input`), and `notesPush` from the interlock state `arc sync --json` reports.
- From `arc status --session-init --json`: `partialPushMarker`, `compactionAdvisory`, `retiredSubdirs`, and
  `recommendedCombinedPrompt`.
- The `user.notes_push`, `session.init_pull.notes`, and `session.init_load.notes` configuration keys, from the schema,
  the shipped template, `arc config status`, the session envelopes' `config` slot, and `arc agenda session-init`'s
  `residual.config`. `arc update` no longer migrates them, and the `arc.notesPush` Git setting is no longer read.
- The sync-state ref and the local `.sync-state.json` file.

### Breaking Changes

- Delete `user.notes_push`, `session.init_pull.notes`, and `session.init_load.notes` from `arc-config.yml`, where
  `arc config validate` now reports them as unknown, and run `git config --unset arc.notesPush` if you set that
  override.
- Scripts that read `arc status`'s user section, `notesPush` from `arc sync --json`, or the removed session-init fields
  drop those reads.

## Completion Notes

**Delivered.** Notes-specific sync is gone wherever it ran, on the live path and in the arms that run only under the
in-repo store: the nine notes-era `arc user` subcommands, `arc status`'s user section, `arc sync`'s `-y` and
`notesPush`, the session-init envelope's four notes slots and the `user` slot's notes variant, the three notes
configuration keys with their update migrator and the `arc.notesPush` setting, the sync-state ref, file, and schemas,
the machine-ID wrappers that adopted a legacy ID, and the notes save/load core the tracked-state removal's suites had
kept alive. The survivors keep their behavior: inbox state and reminders, `arc inbox`, the Errand execution offers, the
reference reconcile, the inbox writer, and `arc rename`'s in-repo workspace move under the unchanged notes lock.
`strategy-user-notes-concurrency.md` and its index row are cut to the lock (A1). A one-time hand step removed the
notes-era refs, machine-local files, and `arc.notesPush` settings from the owner's clones; `origin` held none. About
41,800 lines left across 332 files.

**Deviations.** Phases 3 to 6 waited for the tracked-state removal to land on `main`, by the Owner's choice of the
project manager's plan over a narrower edit. The census and readiness criteria were judged at the merge base
`3803f2b580` while `main` moved on; the importers into the deletion set are identical at both heads, and the text
conflicts with the moved `main` (two recovery-audit goldens and `command-surface-documentation.test.ts`, and the
manifest's `system/arc-config.yml` hash if `main`'s template moved) are reconciled at integration. The reference search
also finds terms in classes its list leaves out: surviving surfaces that share a term, the test-cost classifier's names
for deleted suites that retained measurements still need, the agenda's `notes:pull` answer keys, and `arc join`'s notes
message, which stays with the documentation rewrite. In review, the audit-schema fix requires a state result only on
cells that name the state leg, rather than also forbidding one on other cells as approved, because the ref store records
it under the fetch-failure cells both backends share.

**Evidence.** Verification passed at `a4a0afcfe1` with `main` merged through `3803f2b580`, on hosted CI run
48195329429; the independent criteria review converged at its third pass. Pre-publication review: the author check
settled with no findings, then two complete chunked passes on a delegated Codex reviewer, each with seven minor findings
and none critical or major. The first pass's five fixes landed in `6304c04705` (two rejected) and the second's four in
`382b84f1b8` (three rejected); at the pass ceiling the Owner accepted the review stop. Convergence verification at
`382b84f1b8`: the forced merge gate (22 checks, store suites reaching 435 of 451) and hosted CI run 48211920534.

---
