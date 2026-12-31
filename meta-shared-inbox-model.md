# Metadata: Shared-Inbox Model

| **State**     | **Owner** | **Branch**                | **Class** | **Priority** |
| ------------- | --------- | ------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `feat/shared-inbox-model` | `Heavy`   | `P3`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-shared-inbox-model.md`
- **Task List:** `tasks-shared-inbox-model.md`

- **Current Workflow:** `integrate-work-unit`
- **Last Completed:** Grooming pass (2026-07-02) — reframed the WU from rot-fix sweep to shared-inbox model
  (renamed `shared-inbox-housekeep` → `shared-inbox-model`); settled the scope + tenure semantics, the
  promote-by-default drain fork, the consumption wiring, dual-mode `drain-inbox`, and the concurrency shape
  (consuming shipped `concurrent-work-doctrine`); recorded arc-backend compose notes and the coordination seams.
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Check the reviews against the base again, then push the published head and open or resume its
  change request.

- **State at Handoff:** `13f1a2a46886edadc9578ecabd6406548aad871c`
- **Commit at Handoff:** `bebb3f489fdc0f19810b038e5cda876351a58f13`

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- Nothing blocks the build. 2026-12-28 was a target, not a dependency, and the Owner chose on 2026-12-23 to activate now.
- `review-orchestration-right-sizing` is still being built, with no landing date, and its branch changes files this unit
  changes too. The overlap is small in Phase 1: `commit-provenance.ts` (task 1.4), and `create.ts`, `selection.ts` and
  `ref/operation-scope.ts` (task 1.6). It is large in tasks 3.2 to 3.5, in the Errand open, close and abandon code. Its
  last phase also rewrites workflows and rules that Phases 5 and 6 here edit.
- Before task 3.2, run `arc status review-orchestration-right-sizing`. If it has landed, merge `main` first. If not,
  message project-manager.ARC that the build has reached 3.2, and bring the Owner the choice. Do not ask right-sizing to
  stop and merge this unit's changes to `open.ts` and `errand.ts`: four units and several Errands wait on it. On
  2026-12-23 it had Phase 7, verification and its own review left, so it is likely to be open still.
- Recommended order in that case, from project-manager.ARC and checked here against the task text, the spec and
  right-sizing's branch: 3.1, 3.6, 4.1, 4.2, 4.3, 4.4.a, 5.1, 5.2. Then, once it lands: 3.2 to 3.5, 3.7, the rest of
  4.4, and 4.5. None of the early tasks needs 3.2 to 3.5, with these limits:
    - 3.6 comes before 4.2, 4.3 and 5.1. It adds `inbox.review_after_days`, which 4.2.b copies the wiring of and 4.3 and
      5.1 read, and the search for past removals that 5.1 returns.
    - 4.4.a comes before 5.1, which leaves out a queued entry only when the offer would not pass over it. Right-sizing
      changes nothing in `lib/inbox/`, where that rule lives. 4.4.b is in the close code, so it waits.
    - In 5.2.b, the warning after an abandon waits for 3.4.b, which rewrites that path. 5.2 stays open until then.
- Message project-manager.ARC if this unit's size changes.
- The decision record in task 6.2 is ADR-053, reserved for this unit in `~/dev/agents/arc-framework/IN-FORCE.md`
  (right-sizing has 051). Use 053 whatever is on `main` by then. This replaces 6.2's line about taking the next free
  number. Carry this note through every handoff until 6.2 is done.
- Project inbox entries `706437a4`, `1fe44ee2` and `6948e252` stay off every queue until this unit lands, since it
  changes the code they fix. `a035ee87`, in the personal inbox, can move at a later drain.
- `500576ea` (removing files saved by mistake) needs a written design. Proposing it to the Owner as a small design unit
  is still to do.

---

## Release Notes Entry

The project inbox is now a pool that people can read and choose work from. Housekeeping asks a person only for
decisions, and commands change inbox entries only while they are as the reader last saw them.

### Added

- `arc inbox project` shows the pool by area and kind, with what each entry is about, how old it is, and whether it is
  ready, waiting or needs a decision. `--area` and `--kind` narrow it.
- `arc entry edit` and `arc entry split` change an entry where it is. `arc entry remove` takes a kind and a reason, and
  `arc entry removals` finds why an entry went.
- `arc route --file`, `arc entry edit --file` and `arc entry remove --file` handle several entries in one request. An
  entry that changed is left with a reason while the others go ahead.
- Entries can carry a kind, an area, an opening sentence, what they wait on, who captured them and when someone last
  answered about them. They keep these when they move.
- `arc inbox personal --triage` and `arc inbox project --review` read what housekeeping plans from in one command.
- `inbox.review_after_days` sets when a project entry comes up for review, 90 days by default. `inbox.areas` lists the
  project's own areas.
- `arc errand open --from-offer` starts the queue's offer only while it still stands.

### Changed

- Housekeeping places entries whose home is clear, asks once about the rest, and then reviews the project inbox ten
  entries at a time.
- Starting an Errand from an inbox entry refuses when the entry changed, moved or is already being worked on, and says
  what to do next.
- Starting or linking an Errand refuses when its entry is back in an inbox, and gives the command that returns it.
- The Errand queue passes over an entry that still waits for something, and says so.
- Setting the Errand queue refuses when it changed since it was read, and settles a conflict only when it is named.
- The project inbox works in every planning mode except `external`.
- The Errand picker lists every readable personal Errand entry, and can choose from the project inbox.
- `arc errand merge` says which queued entries finished with the Errand.
- A write that leaves a list nearly full says so.
- A command leaves an entry as it is, and says why, when changing it could lose the entries that its unclosed comment
  hides.

### Removed

- `arc user inbox-remove`. Use `arc entry remove`, which also takes the kind and the reason.
- Holding an entry in the personal inbox. An entry that nobody has decided about stays there with no mark.

### Fixed

- Two sessions working in the same clone no longer lose or duplicate an entry when both change it.
- An abandoned Errand returns its entry with the edits made while it was open.
- An Errand start that fails says where its entry is, even when the start cannot be undone.

### Breaking Changes

- `arc user inbox-remove` is gone. Remove an entry with `arc entry remove`, which needs the version you read, a kind and
  a reason.
- `arc errand queue set` needs the version of each entry that joins the queue, as that member's `expectedVersion`.

---

## Completion Notes

**Delivered.** Every command that changes an inbox entry or the Errand queue now writes only while what it decided on is
as the reader last saw it, and otherwise says what changed. The project inbox is a pool that people choose work from,
through `arc inbox project` or a short list. Entries carry a kind, an area, an opening sentence and what they wait for,
and keep their dates and capturer as they move. Triage places what is clear and asks once about the rest, housekeeping
reviews project entries by age, and removals record a reason that can be searched. This repository's own project inbox
was converted, and ADR-053 records what each place means.

**Deviations.** One amendment, A1: a removal from a shared list cannot name a personal entry as the one that stays.
All 17 criteria are met, three with a deviation:

- Criterion 1: one order of events outside the race table stays open. If another session starts an entry and abandons
  it unchanged during this start's own write, a later start says the entry is gone without naming its Errand, and an
  old edit can then start it a second time.
- Criterion 8: a move that names a design unit still does more reads as more units finish. It did before this change,
  which adds none.
- Criterion 9: a receipt can outlast 30 days while an Errand that its entry passed through is still open. One over 30
  days old can also go just as another session brings its entry back. The entry itself is safe.

**Review.** Three complete local reviews read the change in chunks, each followed by reads of its fixes. The third found
about as many major problems as the second, most of them needing hand-edited or damaged entries, or two sessions acting
at one moment. Three of its findings were fixed, all in workflow text. The rest were left by decision, since none loses
an entry. The last read, which covered the final fixes and the merge with `main`, was clean, and the reviews ended there
without a fourth complete one.

---
