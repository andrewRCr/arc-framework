# Metadata: Cutover Documentation

| **State**     | **Owner** | **Branch**                    | **Class** | **Priority** |
| ------------- | --------- | ----------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `chore/cutover-documentation` | `Heavy`   | `P1`         |

- **Cohort:** `state-storage/storage-cutover`
- **Depends On:** [none]

- **Origin:** [internal] — the `storage-cutover` cut (2026-11-03)
- **Design:** `spec-cutover-documentation.md`
- **Task List:** `tasks-cutover-documentation.md`
- **Review Rubric:** [none]

- **Current Workflow:** `integrate-work-unit`
- **Blockers:** [none]

- **Next Action:** Candidate review pending — resume integration review

- **State at Handoff:** `8540d90763db965e4b1e88bf68aa8273e3464280`
- **Commit at Handoff:** `9989320de8d4a813637afcfe5af977ef5e1cbbd0`

- **PR URL:** [none]
- **Completed:** [none]

## Release Notes Entry

ARC's shipped strategies and setup text now describe its ref store: where planning and operational state live, how a
checkout projects that state, and how it is saved and synchronized.

### Added

- `strategy-state-storage.md`, installed with the framework, describes what ARC stores and where, how a checkout
  projects it, how `arc save` and `arc sync` persist and exchange it, and what happens on a conflict. The strategies
  that described the earlier model link to it.

### Changed

- The work-organization, concurrent-work, session-operations, planning-module, and team-coordination strategies
  describe the store, including per-worktree isolation under `active/current/` and `active/in-flight/<slug>/`, in place
  of committing state, pushing notes, reading state from another branch, or rendering a status file by hand.
- The draft-state merge lock's guidance moves to the integration strategy, and the setup workflows and merge-gate
  recipe link there.
- `arc join` says that personal context lives in `.arc/user/<identity>/` and is stored rather than committed, and that
  `arc sync` publishes and fetches it only when a state remote is designated.
- The `arc-config.yml` comments for the base branch, branch protection, the backing repository, and team mode describe
  how each works with the store.

## Completion Notes

Delivered the documentation rewrite onto the ref store. A new shipped strategy, `strategy-state-storage.md`, holds the
store model, and the five strategies that carried the old one link to it. Those five, several smaller strategies, the
README, the project PRD, and the technical overview no longer describe committed state, notes publication, branch
reads, or a hand-rendered ROADMAP. ADR-042 decides the Errand as a stored work item under full protection, with the base
commit, when the Errand makes one, as its record under partial protection. Each Accepted ADR the store contradicts names
the record that now decides in its Status line and carries one dated amendment citing the source that implements it.
The storage check-doc keeps only its Self-Check and Principles 5 to 14, the draft-state merge lock's doctrine moved to
the integration strategy, and the join message and two configuration comments describe the store. The join message's
text is the one source change.

The design was amended forward 23 times, mostly to narrow claims the build's adversarial passes found false in source.
A8 replaced the re-pointing of historical citations with naming a commit in tracked records, which superseded one
criterion, and A22 accepted one major finding as a residual when the fix-check rounds were stopped after round 6. At
`c94f52cf1d` the forced merge gate passed 21 checks, and hosted run `46948732051` passed on its second attempt, after
two end-to-end cases failed only at their 30-second limit and passed on rerun under the time-limit rule. The criterion
for the saves after the merge stays deferred to the landing, held by the cohort line and the reminder capture.

Integration review found no critical or major finding at any pass. The frontline pass found six minor findings, three
fixed; the standard lane's first pass, on CodeRabbit, found eight, two fixed and six rejected; and CodeRabbit's later
seven comments brought three fixes, two rejections, and two deferrals to captures, with a movement check of those fixes
adding one more. The standard lane's second pass, a local Codex review, found five minor findings: four fixed and one
deferred to an Errand capture, with the layered-design export gap it exposed captured for a work unit. The lane closed
by Owner acceptance at `859d051308`, where the focused push gate passed for convergence.

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- **Landing markers are placed.** Verification's two markers from `notes-cutover-documentation.md` § At landing were
  placed after task 6.1 closed: the reminder capture `880610e5` in the Owner's personal inbox and the line in
  `cohort-storage-cutover.md` § Coordination, published by this handoff's `arc sync`, with the PM told. Do not place
  them again; integration follows that section from its start.
- **Owner rejections to carry:** ADR-035 item 7 stays a dated amendment, the brief's work-unit definition stays, and
  G7's remainder is not taken. Reject a review finding that asks for any of them again unless it brings new evidence.

---
