# Metadata: Cutover Tracked-State Removal

| **State**     | **Owner** | **Branch**                            | **Class** | **Priority** |
| ------------- | --------- | ------------------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `chore/cutover-tracked-state-removal` | `Heavy`   | `P1`         |

- **Cohort:** `state-storage/storage-cutover`
- **Depends On:** [none]

- **Origin:** [internal] — the `storage-cutover` cut (2026-11-03)
- **Design:** `spec-cutover-tracked-state-removal.md`
- **Task List:** `tasks-cutover-tracked-state-removal.md`
- **Review Rubric:** [none]

- **Current Workflow:** `integrate-work-unit`
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

- **State at Handoff:** `fa53fad07536b5fb8f4276ded0bfa1e395fa1451`
- **Commit at Handoff:** `2987aa91d3398ba5529824dd56a8021d6e765590`

- **PR URL:** [none]
- **Completed:** [none]

## Release Notes Entry

Commands, options, hook checks, and the merge-gate recipe that acted only on state tracked in the branch are removed.
ARC state lives in the store, so none of them had anything left to act on.

### Removed

- Commands: `arc park` (use `arc pause` and `arc resume`), `arc user open`, `arc user close`,
  `arc user inbox-mark-execute-bound` (use `arc errand queue set`), `arc plan check`, `arc housekeep check`,
  `arc review planning-grooming resolve`, `arc review planning-lane`, `arc hook-remedy-roadmap-conflict`, and
  `arc store migrate --import`.
- Options: `arc resume --here` (use `arc materialize <slug> --here`, then `arc resume <slug>`), `arc decompose
  --advance-base` and `--finish` with a map, `arc activate --task`, `arc publish --last-completed`,
  `arc teardown --force`, `--local` and `--no-fetch` on `arc active in-flight` and `arc errand check`,
  `arc base merge --regenerate-roadmap`, and `--staged` and `--write` on `arc status --project`.
- Inbox entries are named by ID only: `arc user inbox-remove` takes no title, and `arc user inbox-remove`,
  `arc errand open`, and `arc errand link` drop `--inbox-title-file` and `--inbox-entry-file` (use
  `--from-inbox personal:<id>` or `--from-inbox project:<id>`).
- The pre-commit hook's checks over tracked ARC state: meta, task list, task numbering, cohort, ROADMAP, foreign-write,
  and contributor paths. The task-list and cohort record kinds keep refusing a numeric third task segment and an orphan
  member section on a hand edit.
- The `hooks.task_numbering` and `hooks.contributor_protected_paths` configuration keys, the ROADMAP merge driver, and
  the staging and contributor-path advisories.
- The merge-gate recipe (`templates/arc/merge-gate/` and its setup workflow), the planning-lane CI classification, and
  the `arc-lane` status.

### Changed

- Where a branch still tracks ARC state, commands refuse with the hand migration in prose: move the personal files out,
  install with `arc init`, commit the install, carry the state the project still needs into the store, then publish the
  base and the store. Any other branch must hold the migrated base.
- A personal key with a `.internal` folder at any depth is refused rather than published; ARC reserves
  `.arc/user/<identity>/.internal/` for its own use.
- Successful `arc store migrate --json` and `arc store remote --json` reports omit `refused`, `brokenChains`,
  `reviewMapping`, and `differingNotes`.

### Breaking Changes

- Delete `hooks.task_numbering` and `hooks.contributor_protected_paths` from `arc-config.yml`, which now reports them
  as unknown.
- Delete the `.arc/backlog/ROADMAP.md merge=arc-roadmap` line from `.gitattributes` and run
  `git config --remove-section merge.arc-roadmap`.
- A project that copied the merge-gate recipe's `ci-ok` gate removes its `classify` job, each heavy job's
  `needs: classify` and lane condition, and `classify` from `ci-ok`'s needs, and drops the unowned planning-path block
  from CODEOWNERS. Review and CI consumers drop the `review-planning-grooming-resolve-request` schema, the
  `planning-grooming` surface authority, calls to `confirm-live-change-pair.sh`, and any producer or requirement of the
  `arc-lane` status; `ci-ok` stays the required check.
- Move personal files whose path has a `.internal` component at any depth to a path without one before upgrading; they
  become unreadable.

## Completion Notes

**Delivered.** Every surface the flip left refusing, inert, or vacuous to a user, CI, help, or the shipped recipe is
gone: the commands and options that refused on every input or acted on nothing, the title-keyed inbox operands, the
pre-commit hook's checks over tracked state and their two configuration keys, the ROADMAP conflict remedy and merge
driver together, the CI planning classifier with the lane-attestation workflow and CODEOWNERS block, the merge-gate
recipe whole, and the one-time cutover machinery: the import transform, `arc store migrate --import`, and the window's
tooling apart from the seal on `arc user load`. The machine-local rule now covers a `.internal` folder at any depth of
a personal key. The rules the removed hook checks carried survive in the task-list and cohort record kinds and in
`lint:md:descriptors`. About 44,600 lines left across 687 files.

**Deviations.** A1 (verification): the hand migration copies `.arc/` outside the repository, clears what Git does not
track there, and moves it with `git mv`, rather than moving `.arc/user/` aside. A2: five archived 2026-q3 Candidates
that `main`'s reader also refuses are excepted from the record-parse criterion; capture `ffd94f46` owns clearing them.
A3 (review): the tracked-state refusal states the hand migration in prose rather than printing scripts. A4 (review):
its base route names carrying the needed state from `.arc-legacy/` and the saved copy into the store. Until
`adopter-install-authority` lands, the hand migration's install is committed without its hooks; Errand `f1002422`
turns them on in the walkthrough once both units are on `main`.

**Evidence.** Verification passed at `5dbf293d44` with `main` merged through #1455: the forced merge gate (21 checks,
store suites in full) and hosted CI run 47850441019; the census at the flip's landing and again at that head found every
inventory member absent, and no personal ref holds a `.internal` segment. Review on PR #1461: one local whole-target
pass (62 findings: 48 fixed, 11 deferred, 3 rejected), two fix checks (6 fixed and 2 deferred; 2 fixed and 3 deferred),
then a clean hosted Codex complete pass at `5a26584cfb`. Hosted CI at the review heads then exposed a unit test that
linted the file on disk under `CI`; its fix (`5da0c0c2d5`) was shown to fail against a deliberate break, and the
hosted pass was recorded as still covering that head.

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- `main` gained #1456–#1457 (teardown replay reporting, 3 files) after the verified head `5dbf293d44`; a trial merge is
  clean and touches no census class. At verification's stop (2026-12-07) they were left for preparation's base merge
  rather than another gate and CI cycle.
- `adopter-install-authority` (Active) builds beside this unit and expects it to land first; whichever lands second
  re-derives against the other. Shared files, its tasks against this unit's: `lib/template/files.ts` 4.1 against 4.3;
  `commands/init.ts` 2.4 against 4.3; `commands/update.ts` 5.3 against 4.3; `lib/setup.ts` 3.2 against 3.2, 4.3 and 5.6;
  `init.test.ts` several against 4.3; `arc-config.yml` 3.2 against 4.2; `strategy-file-classification.md` 3.4 against
  3.2; `strategy-work-organization.md` 3.2 against 4.1 and 5.2; `DEV-RULES.PROJECT.md` 3.4 against 5.3; and
  `production-schema-ids.ts` 1.2 against 5.1. Errand `f1002422` (personal inbox) commits the
  hand-migration test's install with the installed hooks once both units are on main.
- Each preparation and integration step goes on the runs folder's `integration-timings-log.md` as it happens;
  `notes-cutover-tracked-state-removal.md` § At landing and release says where the table goes at merge.

---
