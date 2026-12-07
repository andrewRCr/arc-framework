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

- **Current Workflow:** `prepare-work-unit`
- **Blockers:** [none]

- **Next Action:** prepare-work-unit Step 1 — resolve the Candidate preparation locus, then Step 2's pre-publication review

- **State at Handoff:** `fa53fad07536b5fb8f4276ded0bfa1e395fa1451`
- **Commit at Handoff:** `2987aa91d3398ba5529824dd56a8021d6e765590`

- **PR URL:** [none]
- **Completed:** [none]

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
  `production-schema-ids.ts` 1.2 against 5.1. Its inbound `0e6799e7` asks the second to land to commit the
  hand-migration test's install with the installed hooks.
- Each preparation and integration step goes on the runs folder's `integration-timings-log.md` as it happens;
  `notes-cutover-tracked-state-removal.md` § At landing and release says where the table goes at merge.

---
