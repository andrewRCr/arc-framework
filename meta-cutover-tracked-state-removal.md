# Metadata: Cutover Tracked-State Removal

| **State** | **Owner** | **Branch**                            | **Class** | **Priority** |
| --------- | --------- | ------------------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `chore/cutover-tracked-state-removal` | `Heavy`   | `P1`         |

- **Cohort:** `state-storage/storage-cutover`
- **Depends On:** [none]

- **Origin:** [internal] — the `storage-cutover` cut (2026-11-03)
- **Design:** `spec-cutover-tracked-state-removal.md`
- **Task List:** `tasks-cutover-tracked-state-removal.md`
- **Review Rubric:** [none]

- **Current Workflow:** `process-task-loop`
- **Blockers:** [none]

- **Next Action:** Once `cutover-documentation` (#1433) is on `main`, merge `main` in, then start Task 4.1.a — Remove the eight checks from the hook

- **State at Handoff:** `91caf292d88eeb084504e0e44720453e74ee3ec4`
- **Commit at Handoff:** `66ad23dbca3fd24355371b790772d9d84027fa22`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

1. Once `cutover-documentation` (#1433) is on `main`, merge `main` in with `arc base merge`. The merge also brings
   #1430, which edits `materialization.test.ts`, as this branch does. Merge a conflict the verb cannot settle by hand
   with `git merge --no-commit`, never a rebase, and commit it after an approval stop. Expect one in
   `strategy-work-organization.md`, where task 3.1.b removed the "Park / resume" bullet, and possibly one in
   `strategy-file-classification.md`, which task 3.2.b rewrapped; #1433 edits both files, in both copies.
2. Check the Phase 4 and 5 task text against the files #1433 changed, then return to Task 4.1.a — Remove the eight
   checks from the hook (`tasks-cutover-tracked-state-removal.md`, line ~255).

### Blockers

- Phases 4 and 5 wait on `cutover-documentation` (#1433), still open at `main` `3dd4e266b6` on 2026-12-03, because it
  shares most of the files of tasks 4.1–4.4, 5.2 and 5.3. Task 4.3 also waits on the Windows `join` fix `0d976dd5`
  (`join.ts`, `join.test.ts`), which is not on `main` either.

### Additional Context

- Owner direction for this unit's Phases 1–5, given at its first execution session: deferred review across those
  phases, an atomic commit per subtask, building delegated through `codex-run build`, and a push with a Windows and
  macOS dispatch at each phase close. Phases 1–3 were approved and closed on 2026-12-03; confirm with the Owner that the
  direction still covers Phases 4 and 5 before resuming under it.
- `adopter-install-authority` (project-manager.ARC, relayed during Phase 3) builds beside this unit with no hold and
  expects this unit to land first; whichever lands second re-derives against the other. Its task 2.4 rewrites
  `init-recipe.json` into a claims table and its task 2.1 drops `layer` from manifest entries, which reach tasks 5.2
  and 6.1 here. Shared files, its tasks against this unit's: `lib/template/files.ts` 4.1 against 4.3;
  `commands/init.ts` 2.4 against 4.3; `commands/update.ts` 5.3 against 4.3; `lib/setup.ts` 3.2 against 3.2, 4.3 and
  5.6; `init.test.ts` several against 4.3; `arc-config.yml` 3.2 against 4.2; `strategy-file-classification.md` 3.4
  against 3.2; `strategy-work-organization.md` 3.2 against 4.1 and 5.2; `DEV-RULES.PROJECT.md` 3.4 against 5.3; and
  `production-schema-ids.ts` 1.2 against 5.1.
- Phase-close platform runs: each phase's changed-test selection (3,128 and 2,283 files) was too large for
  `portability_files`, so the full pair went instead (`run_portability_pair=true`; capture `442b7ba4`). Runs
  `46981729632` at `794f86a716` (Phases 1–2) and `47010291591` at `afac1b642d` (Phase 3) passed every job, the
  integration, E2E and store suites included; neither attests.
- A fresh `arc init` install fails its own pre-commit link check on this build (personal-inbox capture `68a0714a`), so
  the install commit that task 2.2's hand-migration remedy names meets it until that capture is placed; the suite
  commits fixtures with hooks off, so the tests of tasks 2.1.b and 2.2 do not show it.

---
