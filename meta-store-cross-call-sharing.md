# Metadata: store-cross-call-sharing

| **State**     | **Owner** | **Branch**                       | **Class** | **Priority** |
| ------------- | --------- | -------------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `chore/store-cross-call-sharing` | `Heavy`   | `P2`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-store-cross-call-sharing.md`
- **Task List:** `tasks-store-cross-call-sharing.md`
- **Review Rubric:** [none]

- **Current Workflow:** `integrate-work-unit`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

- **State at Handoff:** `465cd581e51fec81f5e36d983120d6a48a24c472`
- **Commit at Handoff:** `588d90f482824b802e223d2f04323f13d937c282`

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

- **No new CI run is due for the Candidate.** The attesting run is `50156853918` at `b9993e8144` (7.1's record); the
  only later commit, `588d90f482`, adds the spec's review copy, which is planning-only.
- **Standard review's scope can start from 7.1's chunk cut.** The changeset at `b9993e8144` resolved
  `consider-chunks / select-review-scope` (12,739 lines, 196 files). At 7.1 the Owner doubted a whole-target pass at
  this size, and the independent companion ran as five chunks plus a seam; each chunk's scope file (`c1` to `c5`,
  `*.scope.md`) is in the evidence folder's `7.1-companion/`.
- **Evidence for the build** is in this unit's `runs/store-cross-call-sharing/` folder beside the PM files: the planning
  measurements, the prototype patches and reports, each review look's prompt, report and probes, and the CI job logs.

---

## Release Notes Entry

ARC's status, session-start, locus and inbox commands are faster, and stay faster as a project's history grows. Each now
reads the project's stored records once and shares the result across the whole command.

### Changed

- `arc status`, `arc agenda session-init`, `arc locus` and `arc inbox` start far fewer Git processes, and the number no
  longer grows with finished work.
- Session start reports stale personal references only in the primary checkout. A linked checkout reports on the work it
  holds.
- A command stops with a message to run it again when a pull changes the records it had already read, or when their
  location changes while it runs. Before, it could report a mix of old and new state.

### Fixed

- An interrupted rename resumes from the name it started with, including for a design unit promoted from an Errand.
- `arc agenda` prints a pull's one-time notices, such as a retained conflict, when the agenda itself won't show them.
- `arc locus` resolves the review of a finished sibling whose history is not in the local clone, without fetching.

## Completion Notes

**Delivered.** Each bound read command (`arc agenda session-init`, the four `arc status` forms, `arc locus` and the three
`arc inbox` selectors) reads the store through one command-lived session that shares its capture, decodes and parses
across store calls, and ends at a write or pull. Listings choose by placement before decoding, reports take former names
from the project registry instead of walking histories, and a pull skips refs whose tips are equal. One store call reuses
one `git update-ref --stdin` process across its transactions. The end-to-end tier holds each bound command to exact
counts of Git starts, decodes and parses at 200 and 2,000 units, and the portability jobs hold its median time to a bound
for each platform. ADR-048 records the sharing and supersedes ADR-043; ADR-049 records the latency bar and its check.
About 13,400 added and 800 removed lines across 198 files.

**Deviations.** Thirteen amendments, A1 to A13. The larger ones: the ten-file fan-out is held to hosted bounds, Linux's
above its 750 ms bar (A1); at 2,000 units the state pull misses 2 s by itself and goes to `state-pull-scaling` (A3); on
macOS the command medians are reported without failing (A4); a command compares only its store directory for a move, not
the common Git directory (A8); and a resumed rename reads the renamed unit's own history, archived or not (A12, A13). SC6
is superseded by SC15, and SC8 by SC17 and SC18. Three criteria are met with a deviation note.

**Evidence.** Verification at `b9993e8144` met 18 of 19 criteria, SC6 superseded: the forced merge gate passed 24 checks
and CI run `50156853918` passed on its second attempt. Hosted Linux's 200-unit medians were 1.56 s and 1.48 s for the two
session starts, 0.80 s for handoff and 0.37 to 0.67 s for the rest. Pre-publication standard review ran on the delegated
local source, chunked. Complete pass 1 had 14 findings (7 fixed, 7 rejected), and its two fix checks had 7 (5 fixed, 2
rejected) and 3 (rejected). Complete pass 2 had 12 (5 fixed, 7 rejected), and its fix check had 3 (2 fixed, 1 rejected).
The Owner then accepted the stop, so no independent reviewer read those last two fixes. At the converged head
`44217fc831` the forced merge gate passed 24 checks and CI run `50408296972` passed on its fourth attempt. The first three
missed command timing bounds only, on Linux twice and Windows three times, and no bound changed. The misses are not
attributed to this work: seven of the nine timed commands run none of the code changed since `b9993e8144`, among them
every large-store case that missed twice, the exact counts passed, and a same-machine Linux comparison of two of those
commands stayed within 2.5%. A same-machine Windows comparison was inconclusive, since other work overlapped it. Timing
bounds that follow the runner's speed are `test-cost-budgets`' `090d802c`.

---
