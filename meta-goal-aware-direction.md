# Metadata: Goal-Aware Direction

| **State** | **Owner** | **Branch**                  | **Class** | **Priority** |
| --------- | --------- | --------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `feat/goal-aware-direction` | `Heavy`   | `P2`         |

- **Cohort:** [none]
- **Depends On:** `shared-inbox-model`

- **Origin:** [internal]
- **Design:** `spec-goal-aware-direction.md`
- **Task List:** `tasks-goal-aware-direction.md`

- **Current Workflow:** `process-task-loop`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Task 1.1 - `tasks-goal-aware-direction.md` — Read a direction document as items in order

- **State at Handoff:** `083182bff21f2d1e3cd001c2bea11d2fba2ddf46`
- **Commit at Handoff:** `49137131f9bd3b41955603de71fb3f0ef9e039de`

## Session Context

_Written 2026-12-29._

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- An Owner direction on this unit's `Depends On` edge, given at the draft's capture gate: `shared-inbox-model` was added
  there, though no step of the workflow writes that field. If activation refuses because of the edge, remove it and
  report that.
- The reports of the draft's four review looks, which the draft's § Continuity hands to the spec's review, are the look
  files that the unit's two `draft-readiness` pass records name. They are stored with the personal records, in the
  unit's `adversarial-review/` scratch folder.

---

## Release Notes Entry

A project can now keep its order of work in ARC: what it wants next, in order, with the reason for each place. ARC
shows where each piece of work stands, and each person can keep an order of their own beside it.

### Added

- `arc status --project` opens with the project's order. Each entry shows its reason, where the design units it names
  stand, and whether it is running now, next or later.
- `arc direction` prints the whole order, with the ID and version that each change takes. `--personal` prints your
  own.
- The project's order is a file people can edit, `.arc/backlog/DIRECTION.PROJECT.md`. Your own is `DIRECTION.USER.md`
  in your folder under `.arc/user/`. Neither exists until its first entry is written.
- `arc route`, `arc entry edit` and `arc entry remove` also add, change, move and remove entries of an order and the
  outcomes that group them. A place can be given beside another entry or under an outcome.
- `arc direction check` says what a name in the order is or was, and gives the edit that repairs it when the records
  allow only one answer.
- `arc direction tidy` removes each entry whose named design units have all shipped.
- `arc direction confirm` records the day someone last stood behind the order, at the version they were shown.
- `arc direction history` shows what changed in the order or in one entry, when and by whom.
- A session on a design unit opens with the entry that the unit serves, or says that no entry names it. A session with
  nothing in hand lists up to three design units that stand first and can start.

### Changed

- When a design unit ships, ARC removes each entry that names it once every design unit on that entry has shipped. An
  entry whose other text names a design unit that has not shipped stays, and ARC says why. A rename or a split updates
  the names.
- Housekeeping has a third step. It repairs names and clears shipped work in the order without asking, then asks once
  about the rest.
- Choosing the next work starts from the project's order, where one is written.
- Two people can change the order at once. ARC keeps both changes, and marks the order as unconfirmed when nobody has
  chosen the result.

### Fixed

- A file with a missing or repeated entry ID no longer stops every command. ARC holds that file back, says why, and
  saves the rest.
- Giving an entry an ID no longer cuts short a field that runs over several lines.

---

## Completion Notes

**Delivered.** ARC stores a project's order of work and each person's own, as documents that people edit in a file or
by command. It works out where each entry stands from the design units the entry names. It shows the order in the
project view, in `arc direction` and at session start, and it updates the order itself when a design unit ships, is
renamed or is split. Two changed copies merge without losing an item that neither removed, and an order that nobody
chose is marked. Housekeeping keeps the documents in shape. This repository's own order moved into the project document,
and ADR-059 records why an order is kept by position.

**Deviations.** Ten amendments, none of which cut a capability:

- A1 changed which entries hold still when a merge works out what moved, since the first rules could lose one of two
  moves.
- A2 replaced criterion 6 with criterion 18: a removal alone does not make an order differ from a copy. Criterion 6 is
  marked as superseded, and its other promises stand in criterion 18.
- A3 gave the last list's own text a merge rule.
- A4 says what an older build does with an entry it does not know, which depends on a check that later builds have.
- A5 says that only the clone that moves the project's state to another address asks before the copy.
- A6 lets ARC's own change land only while the records it was decided from still stand, since another session could change
  a unit between ARC's decision and its write.
- A7 keeps an entry that ARC would remove while its other text names an open design unit, since a second `Work` line
  written in a form that ARC does not read was passed over.
- A8 lets ARC's second look read shipped units too, which is a named exception to criterion 17. It happens only when
  another save lands while ARC follows up a landing, a rename or a split.
- A9 names two limits: a unit's name written with a Markdown escape is not found in an entry's text, and history does
  not report a change of blank lines beyond one.
- A10 names three more. A rename or a split doesn't look for a name that another open unit gave up. History leaves out a
  first blank line between two lines written as fields. A rename of a shipped unit that is run again reads more while
  the records of claims are damaged, which criterion 17 counts.

**What it does not do.** ARC ranks nothing and suggests no work. That belongs to `next-work-recommender`, which will
read this document. Work that waits on something nobody recorded still reads as ready, until `work-item-relations`
records it.

---
