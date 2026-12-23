# Metadata: ci-cross-platform-hardening

| **State**     | **Owner** | **Branch**                        | **Class** | **Priority** |
| ------------- | --------- | --------------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `fix/ci-cross-platform-hardening` | `Heavy`   | `P3`         |

- **Cohort:** `architecture-remediation`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-ci-cross-platform-hardening.md`
- **Task List:** `tasks-ci-cross-platform-hardening.md`

- **Current Workflow:** `integrate-work-unit`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

- **State at Handoff:** `a9ece0c52fa7c58c0fb7f380bc7e5566502d0ff9`
- **Commit at Handoff:** `a0b00e0cd52fcc6d8db31fc16a96d522c9eb2b0c`

- **PR URL:** [none]
- **Completed:** [none]

## Completion Notes

**Delivered.** The nightly whole-suite run on Windows and macOS now reads a reviewed list of known platform failures,
`packages/arc-framework/portability-known-failures.json`, through a new check, `npm run -s portability:check`. Each
shard writes a record of every failed test, suite and file error, the errors after a time limit included. The check is
red on a non-timeout failure the list does not hold, a listed case that passed three scheduled nightlies in a row, a
failing timing suite, a missing shard or a run it cannot read, and its summary opens with the verdict and what the list
excused, by cause. `full-portability.yml` and `ci.yml`'s measurement path run it. The shared causes behind most Windows
failures are fixed in the helpers their tests use: native fixture paths and roots, one fake-program writer with a
Windows launcher, read denial through access-control entries, prepared-copy removal through a retrying remover with a
per-file sweep, and `TestTimeLimitError` from every helper's process limit. The list holds 149 entries, against 1,080
Windows tests in 200 files when planned: 143 Windows tests, one Windows file and five macOS tests, 140 of them
`per-file` and nine under captures. ADR-050 records what the nightly's result means, and `DEV-RULES.PROJECT` § Test
execution says what its conclusion records. About 9,500 added and 2,400 removed lines across 338 files.

**Deviations.** Six amendments. A1 added the three-night rule, the first line's counts and `text` on every `per-file`
entry. A2 set what a commit after the landing run needs, superseding Criterion 1's run after every commit. A3 makes a
failing exit status with no recorded failure a run error. A4 states that a case cut at its time limit is not isolated
from later cases. A5 lets a platform skip cover a case whose helper needs something Windows lacks. A6, from code review,
cut two statements back to what the helpers do and added Criterion 15. Verification met its criteria with deviations on
3, 7, 12 and 13. The landing departs from spec § 1 in the two ways the fifth landing run did: the red whole-suite run at
the pull request's opening head is counted, and its new entry is covered by a replay of the check and a named-file run
in place of another whole-suite run, so `main`'s first whole-suite run after the merge gives back the green one. Goal 1,
three green nightlies, belongs to the per-file queue that follows (spec § 8).

**Evidence.** Landing run `50818514287` at `b1c5d5355a` was green under the check: 238 failures excused, 289 time-limit
cases, nothing red, and both timing jobs passed. Verification at `585eef0d8b` passed the merge gate (22 checks), and
hosted CI `51081740396` passed there on its one allowed rerun after a 30-second limit. The independent criteria pass
returned 11 findings, all disposed with approval. Standard review ran on the local source: three complete passes, the
third past the ceiling with a second reader, then one fix check, with material causes counted 11, 7 and 5, then 3.
Deferred findings went to their owners' records, among them test-suite-contention-hardening's inbound `2b7f645d` and
`b378eaaf`. The review ended at an Owner-accepted stop after the fix check's three fixes (2026-12-23, 9:49 am CT), and
convergence verification at `d3b8cf0dc2` passed the merge gate (23 checks). `main` merged in at `601b34fdf4` with no
conflicts, and the new-head check passed (18 checks). Whole-suite pair run `51382071539` at `9cc68b69f6` was red only on
`integrate-base-movement.e2e`'s file-level sweep failure after 13 of its 15 Windows tests were cut: 349 errors, 106
covered, 241 in 218 time-limit cases, and all three timing jobs passed. `f12aefbd5d` lists it `per-file`, and it is
covered by a replay of the check on that run's records with the new list, green with no red item, beside named-file run
`51407438376`: macOS passed, Windows only time limits.

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- The task-list review stopped at its cap (Owner, 2026-12-15, 1:37 pm CT) on the author's answer that the build can
  meet what remains, with one safeguard: run `arc-task-audit` at `full` depth at the start of Phase 3 and of Phase 5,
  against the code and ARC's verify and integrate workflows as they are then (`notes-ci-cross-platform-hardening.md`
  § Task-list review). A sequencing defect in the Phase 3 wiring or the Phase 5–6 landing chain would cost most.
- The Owner's rules for planning reviews in this repository (cuts, how findings are answered, the grading bar, and the
  per-file Errand routing D8 names) are in the agents directory's `arc-framework/IN-FORCE.md`; Task 3.4.a also names
  its rule-file owner there. No file the workflows load carries them.

---
