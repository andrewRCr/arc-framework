# Metadata: Cutover Documentation

| **State** | **Owner** | **Branch**                    | **Class** | **Priority** |
| --------- | --------- | ----------------------------- | --------- | ------------ |
| `Shipped` | `andrew`  | `chore/cutover-documentation` | `Heavy`   | `P1`         |

- **Cohort:** `state-storage/storage-cutover`
- **Depends On:** [none]

- **Origin:** [internal] — the `storage-cutover` cut (2026-11-03)
- **Design:** `spec-cutover-documentation.md`
- **Task List:** `tasks-cutover-documentation.md`
- **Review Rubric:** [none]

- **Current Workflow:** [none]
- **Blockers:** [none]

- **Next Action:** [none]


- **PR URL:** <https://github.com/andrewRCr/arc-framework/pull/1433>
- **Completed:** 2026-12-03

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
- The `arc-config.yml` comments for the base branch, branch protection, the backing repository, team mode, and session
  start describe how each works with the store, and the PM mode comment names the project inbox and the
  `arc status --project` roadmap.

## Completion Notes

Delivered the documentation rewrite onto the ref store. A new shipped strategy, `strategy-state-storage.md`, holds the
store model, and the five strategies that carried the old one link to it. Those five, several smaller strategies, the
README, the project PRD, and the technical overview no longer describe committed state, notes publication, branch
reads, or a hand-rendered ROADMAP. ADR-042 decides the Errand as a stored work item under full protection, with the base
commit, when the Errand makes one, as its record under partial protection. Each Accepted ADR the store contradicts names
the record that now decides in its Status line and carries one dated amendment citing the source that implements it.
The storage check-doc keeps only its Self-Check and Principles 5 to 14, the draft-state merge lock's doctrine moved to
the integration strategy, and the join message and the configuration comments describe the store. The join message's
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

Before the merge approval, the landing re-read of the changed documents at `0e3fdd2988` found five false passages, two
of them major: the spec invariant let a tracker entry stand in for the spec, and the notes configuration comments applied
to the ref store. All five were fixed in `05e8be1309`. A movement check of that fix found four more, one of them major
and introduced by the fix itself, in the project inbox's removal path; all four were fixed in `218a287354`, and the
Candidate's applicability was recorded as a targeted check on that report.

---
