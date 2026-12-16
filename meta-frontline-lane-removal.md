# Metadata: frontline-lane-removal

| **State**     | **Owner** | **Branch**                     | **Class** | **Priority** |
| ------------- | --------- | ------------------------------ | --------- | ------------ |
| `Integrating` | `andrew`  | `chore/frontline-lane-removal` | `Heavy`   | `P2`         |

- **Cohort:** `review-right-sizing`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-frontline-lane-removal.md`
- **Task List:** `tasks-frontline-lane-removal.md`
- **Review Rubric:** [none]

- **Current Workflow:** `integrate-work-unit`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

- **State at Handoff:** `19d96fc2257d786415b15683333bdadd9b186054`
- **Commit at Handoff:** `984953f440aff979c4ac82703cecbcc78b6dc15a`

- **PR URL:** [none]
- **Completed:** [none]

## Release Notes Entry

Code review now has one lane, the standard lane; the optional frontline review lane is gone.

### Removed

- The `arc review frontline resolve` and `arc review frontline run` commands, the `coderabbit-cli` review source, the
  `review.frontline_sources` and `review.frontline_max_passes` settings with the Git config key
  `arc.frontlineSources`, and the `code-review-frontline` method. A configuration that names a removed setting gets a
  warning and is otherwise read as before, and `arc update` lists the old method file as removed from the framework.

### Changed

- Review records an earlier version wrote stay readable, so a standard review already in progress carries on. Frontline
  work an earlier version left unfinished stops with one error that says to finish it on a version that has the lane.

### Breaking Changes

- The frontline commands and settings are removed with no replacement. Finish any frontline review in progress on an
  earlier version before upgrading.

## Completion Notes

**Delivered.** The frontline review lane is removed: the `arc review frontline` commands, the `coderabbit-cli` source,
its three settings, the `code-review-frontline` method, the lane's admission, run, retry and settlement machinery, and
its 43 lane-named test files. The stored review kinds read what an older build wrote to the same values through tolerant
readers, while live requests take standard-lane values only; the new build still writes `frontlineActive`, so an older
build reads what it writes. Leftover frontline work (a Candidate's frontline response or fix, a saved frontline
checkpoint step, competing approved frontline roots, frontline input to respond or reduce) stops with one shared error
and remedy, rendered wherever errors reach output. The shipped methods, workflows and strategies describe one lane. Two
ADRs record the decisions: stored records stay readable across builds, and the lane goes. About 10,200 added and 23,700
removed lines across 515 files.

**Deviations.** No amendment. Two criteria are met with a deviation. A `--resume` token is read as stored, so at a
ready boundary a retired source inside it is not refused there; every path that composes from the token refuses it.
`main` moved past the merge base with 8 conflicting paths and its own ADR-045, which the base reconcile resolves,
renumbering this unit's ADR, before re-running the comparison and merge check. Pre-publication review deferred one
finding to `delivery-rebuild-continuity` as `7d9a4147`, recurrence evidence for its `7e76ab20`, and its author check
captured two defects that predate this change as Errands `ff0cbfed` and `c7c52f25`.

**Evidence.** Verification at `ef5fde14ba` met all 17 criteria, two with the deviations above; the forced merge gate
passed 23 checks and CI run `49631299230` passed. The independent criteria read ran two chunked passes, the cap: pass 1
had 13 findings (8 fixed, 5 rejected) and pass 2 had 7 (2 fixed, 2 deferred to the base reconcile, 3 rejected). The
whole-store read comparison at `de9cdc5180` found no difference (1,575 records, 14 refused by both), and the merge
base's build decoded every record the branch wrote in eight captured runs. Pre-publication standard review ran on the
delegated local source: complete pass 1, chunked, had 17 findings, none critical or major once verified (13 fixed, 1
deferred, 3 rejected); its fix check had 4 minor (3 fixed, 1 rejected), and the Owner accepted the stop in place of a
second complete pass. The author check had 6 minor (5 fixed, 2 captured). A Windows portability dispatch found two
test-setup defects in the whole-review tests, fixed and passing on a Windows runner. At the converged head `9d69a7cb2e`
the forced merge gate passed 23 checks and the integration tier passed.

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- No phase had its Windows and macOS dispatch: pushes were held through the deferred batch (Phases 1 to 7) and the
  branch first reaches `origin` with this handoff. Dispatch the branch's changed test files on the hosted pair during
  verification, under `DEV-RULES.PROJECT` § Platform feedback at phase close.
- Before disposing of a review's findings, read the project's `IN-FORCE.md`: it says which findings are settled now and
  which are left to the build, and that `project-manager.ARC` checks a proposed cut before it goes to the Owner.
- When routing an entry to a unit whose session is live, message that session too (`project-manager.ARC`, 2026-12-10).

---
