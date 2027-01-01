# Metadata: errand-merge-release

| **State** | **Owner** | **Branch**                  | **Class** | **Priority** |
| --------- | --------- | --------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `feat/errand-merge-release` | `Heavy`   | `P1`         |

- **Cohort:** `approval-flow-refinement`
- **Depends On:** [none]

- **Origin:** [internal] — autonomy-levels design discussion (2026-10-13)
- **Design:** `spec-errand-merge-release.md`
- **Task List:** `tasks-errand-merge-release.md`
- **Review Rubric:** [none]

- **Current Workflow:** `process-task-loop`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Start Task 1.1 — Read and write the log's entries through one parser

- **State at Handoff:** `641f65377770141ac4fb1e57292b0a8b82bf835e`
- **Commit at Handoff:** `6e13bd474a3dade503af8d93d0c5682d49afc843`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

_Written 2027-01-01._

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- **Ask one question before the first build task.** The project manager's brief for this unit,
  `pm-briefs/errand-merge-release.md`, words it in its last section but one: whether to build up to verification under
  deferred review, with a commit for each task and clean merges of `main` where a task needs them. No answer has been
  given. Two things in the brief are out of date: `host-policy-evidence` landed first (#1704), and this branch holds
  #1692, so merges that change `manifest.json` no longer take turns.
- **`autonomy-levels` has already built the log's parser on its own branch,** in commits `35aa584f1a` and `fe1417258a`,
  which were not pushed at this handoff. Read `src/lib/store/kinds/autonomy-log/` in its checkout before Task 1.1.
  `parseAutonomyLog` and `addAutonomyEntry` are there, and the `act` entry of kind `merge` and the `close` entry with a
  landing have the fields of this unit's D10. It has no `merge-word` type, and its schemas import the grant's, which
  this branch does not have.
- **Recommended for Task 1.1:** use that path, those names and those shapes, so that one parser is left when the second
  unit lands. Task 1.1 names `lib/autonomy/` instead, and the specification leaves module names to the build. Agree it
  with that unit's session first, since it will have to take in `merge-word`.
- **That unit also has Task 1.1 of its own open,** the cost measurement and the repair of `createRefWriteViews`. Its
  branch already changes `write-views.ts` and `archive-read.ts`. See how far its fixture has come before building Task
  1.4's.
- **`goal-aware-direction` changes `run-errand.md` and `DEV-RULES.ARC.md` on its branch.** Both are near their size
  limits, so measure them again before Phase 5.
- **Evidence kept outside ARC:** the replay's raw output and each review look's report and probes are in this unit's run
  folder on this host.


---
