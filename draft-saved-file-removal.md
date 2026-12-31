# Draft: Saved-File Removal

- **Origin:** [internal]. From capture `500576ea`, first seen in a rehearsal of the move to stored state (2026-11-25).
- **Purpose:** Let a person remove a file they saved to ARC's store by mistake, and tell them when deleting it from disk
  was not enough.

---

## Problem

A file saved into a work item's folder becomes a stored record. Checked on 2026-12-31 with a unit's notes file:

- Deleting the file and running `arc save` gives no warning. The record stays, and the file returns when the projection is
  rebuilt. This is by design, since a missing projected file reads as unedited, but nothing says so.
- No command removes the record. The nearest way is to blank the file and save, which leaves an empty record behind.
- `arc save` already refuses a file whose name it does not recognize, so only files with an accepted name get in.

Known cases: a stray file beside `workflow-eval-harness`'s spec that was approved for deletion and cannot be deleted, and
the kept review prompts that `f251ab68` in `planning-review-records` counts.

## Scope

- **A command that removes one saved file.** It follows `arc entry remove`: it needs the version that was read, and a
  reason. It says that the text stays in the store's history, and that an exposed secret must be replaced.
- **A message from `arc save`** when a deleted file is still stored and will come back, naming that command.
- **`strategy-state-storage.md`** says the same about history.

## Out of scope

- Erasing text from history: `state-history-erasure`.
- How long review prompts and reports are kept: `planning-review-records`, which can use the command.

## Open questions

- Which files does it take? The starting position leaves out every meta, and the spec and task list of a live unit.
- Who may remove a file from a unit that another person owns?
- What happens in another checkout that has the file open with unsaved edits?

---
