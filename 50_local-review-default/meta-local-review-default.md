# Metadata: local-review-default

| **State** | **Owner** | **Branch** | **Class** | **Priority** |
| --------- | --------- | ---------- | --------- | ------------ |
| `Shipped` | `andrew`  | [none]     | `Heavy`   | `P2`         |

- **Cohort:** `review-right-sizing`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-local-review-default.md`
- **Task List:** `tasks-local-review-default.md`
- **Review Rubric:** [none]

- **Current Workflow:** [none]
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** [none]


- **PR URL:** <https://github.com/andrewRCr/arc-framework/pull/1577>
- **Completed:** 2026-12-21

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
local source, in two complete passes. The first, at `2b5510c995`, had two findings, one deferred to
`review-source-authority`'s `a5a53f8e` and one rejected. Its brief had named three of the repository's rule files,
which the disclosure check reads as a separation failure, and the result was accepted. The pull request's CI run
`50963416847` passed at that head on its second attempt: the first missed one 30-second limit, in a test this work did
not change. Removing the spec's review copy then moved the head, and the checkpoint asked for hosted review again
(`2b342927`), so a second pass ran at `add95a9f3e`, after `main` was merged in. It had one minor finding, there before
this work and deferred to the Errand capture `2df40b5e`. The merged head passed the new-head check, 19 checks.

---
