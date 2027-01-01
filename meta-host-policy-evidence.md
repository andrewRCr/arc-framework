# Metadata: host-policy-evidence

| **State**     | **Owner** | **Branch**                  | **Class** | **Priority** |
| ------------- | --------- | --------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `feat/host-policy-evidence` | `Heavy`   | `P1`         |

- **Cohort:** `review-protocol-alignment`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-host-policy-evidence.md`
- **Task List:** `tasks-host-policy-evidence.md`
- **Review Rubric:** [none]

- **Current Workflow:** `integrate-work-unit`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Check the reviews against the base again, then push the published head and open or resume its change request.

- **State at Handoff:** `e3c998376bc4d9d327de697e48124f60ce0d51ae`
- **Commit at Handoff:** `a072d7b51f23f0b1c1939c504eff38c0633885e9`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

1. Once `review-orchestration-right-sizing` is on `main`, compare its final code with `ccbbeab67c`, the commit that the
   design and the task list were written against. Look at the files the tasks name and at the six things in the
   specification's Prerequisite paragraph.
2. Where something the plan relies on changed, correct the task list. If a prerequisite no longer holds, tell the
   project-manager session what that changes before proposing a cut to the Owner.
3. Activate the unit, then Task 1.1 — Pin what a delivery reads and returns.

### Blockers

- Waits on `review-orchestration-right-sizing` to land. Its last full review was still to finish, and fixes from it may
  move code this plan relies on. This unit is not built or merged before it.

### Additional Context

- The project-manager session makes the same comparison after that review and reports what changed. Read its message
  first; it may already answer step 1.

## Release Notes Entry

ARC now asks for a merge approval only when the host would accept the merge, and keeps that approval until something it
covers changes. When something holds a merge, the result says what it is and what to run next. This applies to Errands
and to design units that land as one pull request. Delivery stacks work as before.

### Added

- `arc review checks await --for-merge` waits while an unfinished check is all that holds a merge, and returns anything
  else at once.
- `arc review merge-method resolve --base <branch>` applies the target branch's rules as well as the repository's
  settings.
- A held merge names each cause ARC finds: an unfinished or failed check, a missing review, requested changes, or an open
  review thread. Where it finds none, it names the branch's other rules.
- Where a required review is missing on an Errand's draft-locked pull request, the result offers the command that lifts
  the lock, so a reviewer can be asked.

### Changed

- The host's merge verdict decides whether ARC may ask for a merge and send it. ARC no longer merges past a rule that the
  merging account may bypass. A project where one person bypasses a required review merges on the host, or drops the
  rule.
- A required check that the host counts as met no longer holds a merge because ARC reads it as pending or failed.
- A merge approval outlives a failed check, read or merge call. Once the cause clears, the same command goes through
  without another approval. A new commit, target branch or merge method still needs one, and so does a changed
  design-unit record or Errand claim.
- An Errand merges in a base it needs and waits for its checks before the merge question, so it is asked once. A clean
  base merge at that point needs no approval of its own.
- `arc review status` reports a finished review as settled while a required check still runs, and reports the check beside
  it.

### Fixed

- A merge method that the target branch forbids is refused before the merge question. On a branch with a merge queue, the
  result says how to add the pull request to it.
- When the draft lock cannot be put back after a merge attempt, the result says that the pull request may still be
  unlocked, and prints the command that locks it.

## Completion Notes

**Delivered.** Outside a delivery stack, the checkpoint, an Errand's merge act and both merge commands decide in one
order: the base, then review, then the host's own merge verdict. The wait reads that verdict too. ARC's readings of
checks, reviews and branch rules explain a hold and never permit a merge. They decide only where the branch requires no
check. An approval ends only when something it covers changes, and the same handle or request goes through once any other
cause clears. ADR-054 records the four decisions, and ADR-051 carries a dated amendment on what an approval binds.

**Deviations.** Three criteria are met with a deviation:

- The integration and end-to-end tests that script GitHub's answers name its merge states too, since they run the GitHub
  adapter itself. The steps' own tests use a fake of the port.
- A stop's text names the first five failed checks, unfinished checks, threads and reviewers, and counts the rest of
  each, so a long list leaves room for what to do next. Its JSON names every one.
- While a check is still running, the wait does not end early for a merge queue or a forbidden method. It ends when the
  check does, and the next command names the queue or the method.

**Amendments.** A1 to A3 are in the spec's log and are delivered: an open review is named before an Errand's clean base
merge, a merge result counts a new approval only where one ended, and an undone change keeps its approval.

**Left open.** The design's Non-Goals and Limits name what this does not cover. The main ones are a delivery stack's last
merge on an account that may bypass the rules, and a change made in the moment between the last read and the merge. One
Non-Goal no longer holds as written: a design unit that a person merged on the host without a checkpoint can now be
finished, since its integration confirms that merge and says what is left to do. Reading reviews in a repository whose
name looks like a number still fails, as it did before, and is captured as an Errand. Keeping an approval across a clean
base merge belongs to `merge-approval-carry`.

---
