# Metadata: review-orchestration-right-sizing

| **State**     | **Owner** | **Branch**                               | **Class** | **Priority** |
| ------------- | --------- | ---------------------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `feat/review-orchestration-right-sizing` | `Heavy`   | `P2`         |

- **Cohort:** `review-right-sizing`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-review-orchestration-right-sizing.md`
- **Task List:** `tasks-review-orchestration-right-sizing.md`
- **Review Rubric:** [none]

- **Current Workflow:** `integrate-work-unit`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Check the reviews against the base again, then push the published head and open or resume its change request.

- **State at Handoff:** `c93da1e9aa71ac923556d39cca275ae9da7bd920`
- **Commit at Handoff:** `611b8d61faa0bf431527d1d37a0340de598e00f5`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

- Implementation waits for `frontline-lane-removal` to land (the Owner, 2026-12-15, 1:14 pm CT, at this unit's
  activation: "wait for FLR to land to begin"). Start Task 1.1 only once its pull request, #1548, is merged into
  `main` (`gh pr view 1548 --json state,mergedAt`). `arc status frontline-lane-removal` is not that test: it has
  reported the unit shipped since its archive was written, while #1548 was still an open draft (2026-12-16; inbox
  entry `b8250f07`). The plan would let Phase 1 start before the removal lands; the Owner chose to wait, so this
  answers this unit's start only.

### Additional Context

- The spec rebuilds exactly from one-paragraph-per-line sources kept in this unit's run folder under the host's agents
  directory (`spec-src`, with `build.py`), matching the spec as saved at activation. A rebuild must keep the spec's live
  first `arc-base` line. A hand edit to the spec leaves those sources stale: edit the sources and rebuild, or stop
  using them.

## Release Notes Entry

A clean change now lands on two review decisions, publication and merge. A review follows the change by its content
when the head or the base moves, and review and landing commands print the command to run next.

### Added

- `arc review launch` binds the reads of a design unit to one commit, its design text and its success criteria. A
  design unit's criteria are read by an independent evaluator by default, beside the code review.
- `arc review stop` records your decision to accept a change short of a clean review. It holds through the fixes and the
  base movement it accepted, can be given before any review has run, and always reads as accepted risk.
- `arc review change-request open` opens, reopens or reuses the pull request for one exact commit.
- Another complete review that you ask for is kept across later commits and sessions, and publication or merge waits
  until it finishes or you stop it.
- Review stops when one cause draws a finding in three consecutive reads, even with approved fixes in between.

### Changed

- One question covers everything a review found: what to do with each finding, how each fix is read, and any choice at
  the review limit. The fixes and their reads follow without another question.
- When a head or base moves, ARC compares what would land with what was reviewed. An unchanged result keeps the review,
  and only an unread difference is read. Nobody is asked whether the review still applies.
- Code review ends by itself once a complete pass has no critical or major finding and its fixes read clean.
- `verify-design-unit` now runs through publication, and `integrate-design-unit` from the open pull request to the
  merge.
- `arc integrate checkpoint` runs the base merge it plans, and a confirmed merge runs its closeout.
- A clean Errand with its own pull request asks twice, at its change and at its merge.
- `arc review local cancel` frees the commit for another review source or an accepted stop.
- A pull request with no required status check reaches the merge question with a note instead of waiting.
- Teardown and an Errand's close remove the finished work's in-progress review files.
- `storage.track_design_docs` now defaults to `none`. The design stays in ARC's store, which gives it to local
  reviewers. Set it to `specs` to commit a review copy to the branch.

### Fixed

- A resumed publication compares the reviews with the base the remote holds now, before anything is pushed.
- A release note at the end of its file passes the merge check.

### Breaking Changes

- `arc attest` and `arc candidate applicability resolve` refuse an Errand and a design unit landed as one pull request.
  They still serve a delivery stack.
- Review and landing commands print text by default. Pass `--json` for the JSON result.
- Finish or cancel a review already under way before updating. An approval or accepted stop recorded by an earlier
  version is kept as history and no longer lets a change land.

## Completion Notes

**Delivered.** A design unit landed as one pull request and an Errand now run one review sequence bound to a commit,
with no Candidate record. The launch records what each read was given. One comparison decides whether a read still
covers a head or base that moved. An accepted stop and an additional pass the Owner chose both survive later commits.
Each look ends in one ask that carries its fixes and their reads, and the lane ends on its bar. `verify-design-unit`
runs through publication and `integrate-design-unit` from the pull request to the merge, and results name their next
command wherever one command carries the step. ADR-051 records the sequence, with amendments to ADR-029, ADR-034 and
ADR-035.

**Deviations.** Fifteen amendments, A1 to A15, are in the spec's log. Two criteria are superseded. The landing asks
show no disclosure line, because attestation already refuses a run given the author's reasoning, and the findings ask
keeps what its report shows (A2). Some results leave their next step to the workflow text, since the session
supplies a judgment there, the result already hands over the whole request, or the step is the caller's own (A14).

Six criteria are met with a deviation. A stack member's behavior is unchanged, but some of its tests changed with the
shared commands they call: the `--json` flag, renamed count fields, an added field naming the next command, and text
that moved between workflows. Eight printed next steps are still refused, repeat or leave something out, all but one
after an unusual sequence, and are deferred. The one is a merge whose base removed reviewed content after approval,
where the workflow says what to do. The other four fall short only after a crash or an unusual sequence, and the notes
list each under Accepted limits: a stop overtaken by a late review, a failed retry behind a second cancelled pass,
files left by an interrupted request or an abandoned unit, and a recurring cause counted one look late.

**Deferred.** The second complete review left 20 findings to other work, each with an owner the notes name. Ten need
the base to take in some of a change's own content, which building on an unmerged branch makes ordinary.
`history-policy` takes those as an addition to its scope. One of them can let an Errand's hand-resolved conflict merge
with a file left out of its review.

**Review.** Two complete reviews and a fix check read the change locally, in chunks. The Owner then ended review with
an accepted stop. The last 20 fixes were tested and checked by a second model but not formally reviewed, and the
criteria marks are unconfirmed for them.

---
