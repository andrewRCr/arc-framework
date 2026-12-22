# Metadata: local-review-default

| **State**     | **Owner** | **Branch**                  | **Class** | **Priority** |
| ------------- | --------- | --------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `feat/local-review-default` | `Heavy`   | `P2`         |

- **Cohort:** `review-right-sizing`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-local-review-default.md`
- **Task List:** `tasks-local-review-default.md`
- **Review Rubric:** [none]

- **Current Workflow:** `integrate-work-unit`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

- **State at Handoff:** `281dc7bf476782f0e4c8bad4884506a393e3795b`
- **Commit at Handoff:** `2afd699cfc11a4fe2d2cb66c983b4e2028b696f4`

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

- Phase 1–5's Windows and macOS run is hosted run `50933529788`, dispatched at `2afd699cfc` on 2026-12-21 at 6:17 pm
  CT with `portability_files` naming 244 files. Its result goes in Task 6.1's first approval report; read it with
  `npm run -s portability:verdict -- 50933529788`. A further dispatch of `ci.yml` on this branch cancels it, so start
  verification's CI only after it finishes. The changed config default reaches 2,173 of 3,140 test files, so the
  selection is the narrowed one: the changed test files, the tests that import a changed module, and the tests that
  read a changed fixture or helper.
- Until Wednesday night, 2026-12-23, start a Windows or macOS run that takes several shards after 5 pm CT; one- or
  two-file runs may start any time (the Owner, through project-manager.ARC, 2026-12-21, 2:00 pm CT).
- `check-runner-local.test.ts`, "executes captured files and exact explicit bindings with derived coordinates through
  the actual example", fails when placed on the `linux-box-host` runner, with the old default too, and passes on the
  remote runners. It is not this unit's.
- The Owner's choice of reviewer for this unit is Codex, not Claude. It was given for the walk's evaluator runs and used
  for every planning review since; the task-list review's launches were approved with it by name.
- `review-orchestration-right-sizing` had not landed on `main` as of 2026-12-21. Its session said that if this unit
  lands first, it changes the pending and unanswered Errand cases when it merges `main`, so nothing here waits on it.
- `arc` commands in this checkout print about 90 "withheld" projection warnings. They name other work items' files left
  from an older layout, none of them this unit's. The Owner was told, and they were left in place.

## Release Notes Entry

ARC now reviews code by default: a local evaluator that did not write the change reviews it before it is published.

### Changed

- `review.standard_sources` defaults to `[delegated-agent]`, a local review by an evaluator in a fresh context. Hosted
  reviewers are an opt-in: add `coderabbit-pr` or `codex-pr` to the list.
- `review.standard_sources: []` turns standard review off everywhere. `arc review local prepare` refuses and names the
  setting, and an Errand's review status reads `settled`. A review already under way can still stop the work until it is
  run, cancelled or answered.
- `arc review pre-publication` stops a private delivery plan before its first local review and names the two settings
  that work.
- `arc init`'s closing note says how code review runs, what it needs and how to change it.

### Fixed

- `arc review resolve` accepts an earlier review attempt when the source list is empty.
- When the pull-request lookup fails, `arc review local prepare` reports what the lookup returned and what to check.

### Breaking Changes

- A configuration without `review.standard_sources`, or one that kept the shipped `[]` and takes the updated file, now
  gets a local code review. Set `review.standard_sources: []` to keep review off.

## Completion Notes

**Delivered.** `[delegated-agent]` is the packaged and catalog default for `review.standard_sources`, so a new install
gets a non-author code review before publication with no hosted provider or pull request. `[]` means off for design units
and Errands: a fresh local pass is refused, the standard lane resolves before the list checks, Errand status settles,
and a findings response projects no successor. A review under way keeps the stops that observe it, and a stored hosted
reservation keeps its sources. Pre-publication refuses a private delivery member bound for local review, and the
change-request lookup refusal reports its result. The closing note, configuration comments, setup workflow, review
method and Errand workflow state the posture, and ADR-052 records it. About 2,800 added and 170 removed lines across 62
files.

**Deviations.** No amendment. One criterion, the quality gates, is met with a deviation: the local gate's store check
failed on two tests this work did not change, `ca6058c8` and `f04dbc1d`, and the full CI run at the same commit was
approved to stand for it. This repository's own list keeps `[codex-pr, delegated-agent]`, as the spec's scope boundary
says; its switch to `[delegated-agent]` is planned as an Errand right after this merges.

**Evidence.** Verification at `0506742325` met all 13 criteria. Full CI run `50949506907` passed there, and hosted run
`50954532248` passed the slowed review-off tests on Windows and macOS. The run of Phases 1 to 5 on those platforms,
`50933529788`, had 220 failing cases: one was this work's, a time limit since raised, and the rest also fail on
`main`. A recorded walk took a change on a new project through a local review with findings, a fix and a fix check
with no pull request. The independent criteria read ran one pass of two and found one gap, an override left from an
earlier commit that blocked an Errand's status with review off, fixed in `3bf730421f`. Standard review ran on the
local source, in one complete pass at `2b5510c995`: two findings, one deferred to `review-source-authority`'s
`a5a53f8e` and one rejected. Its brief had named three of the repository's rule files, which the disclosure check
reads as a separation failure, and the result was accepted. The pull request's CI run `50963416847` passed there on
its second attempt: the first missed one 30-second limit, in a test this work did not change.

---
