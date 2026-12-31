# Metadata: Shared-Inbox Model

| **State** | **Owner** | **Branch** | **Class** | **Priority** |
| --------- | --------- | ---------- | --------- | ------------ |
| `Shipped` | `andrew`  | [none]     | `Heavy`   | `P3`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-shared-inbox-model.md`
- **Task List:** `tasks-shared-inbox-model.md`

- **Current Workflow:** [none]
- **Last Completed:** Grooming pass (2026-07-02) — reframed the WU from rot-fix sweep to shared-inbox model
  (renamed `shared-inbox-housekeep` → `shared-inbox-model`); settled the scope + tenure semantics, the
  promote-by-default drain fork, the consumption wiring, dual-mode `drain-inbox`, and the concurrency shape
  (consuming shipped `concurrent-work-doctrine`); recorded arc-backend compose notes and the coordination seams.
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** [none]

- **PR URL:** <https://github.com/andrewRCr/arc-framework/pull/1691>
- **Completed:** 2026-12-31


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
