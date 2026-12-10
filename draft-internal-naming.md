# Draft: Internal Naming

- **Origin:** [internal]. Split from `naming-conventions` at its verification (2026-12-10), which renamed what people
  read and left these names for one later change.
- **Purpose:** Rename the code identifiers and the stored and machine-read names that still say "work unit", together
  with the records that hold them, so ARC's code, stored data and visible text use one vocabulary.

---

## Problem / Motivation

`naming-conventions` renamed the CLI's text, the shipped files and the shipped prose: "work unit" became "design unit",
`USER-INBOX` became `INBOX.USER` and `ATOMIC-INBOX` became `INBOX.PROJECT`. Underneath, the old names remain. A
developer reads `design unit` in a message and `workUnit` in the code that prints it, and a person still meets the old
term where a stored name is visible: the `## Work Unit` section of the personal inbox, the `WU_Target` field, the
`Current Workflow` values and `arc review status --work-unit`.

They were left for two reasons. No command rewrites the open records that hold the stored names. And every checkout
shares one personal inbox, so a checkout on an older build would keep filing captures under the old section, where the
renamed parsers would not list them.

## What still carries the old names

`spec-naming-conventions.md` § Non-Goals is the full list. At `5603e39bea`:

- **Code identifiers and module paths:** 288 distinct identifiers on about 3,600 source lines, `lib/work-unit/` (135
  files) and the test folders named for it, with their comments, TSDoc and test titles.
- **Stored names:** the `Current Workflow` values `prepare-work-unit` and `integrate-work-unit`, the derived
  `verify-work-unit`, the personal inbox's `## Work Unit` section, the `WU_Target` field, the personal layout key
  `scratch/work-unit/<slug>/`, the ref paths `<person>/USER-INBOX.md.<person>` and `ATOMIC-INBOX.md`, and the verb label
  `wu-reconcile` in store history.
- **Machine-read names:** schema IDs, kind discriminants, refusal and error codes, command-input keys, JSON values and
  keys, and the `--work-unit` flag, whose exact command text stored integration boundaries validate.

## Alternatives

- **One change for all of it:** the old and new names never mix, but it is the largest diff and the record rewrite rides
  with it.
- **Code identifiers first, stored names second:** the first half is mechanical and needs no data change. The second
  carries all the risk. Comparisons against stored values need care in between.
- **Leave the stored names for good:** no migration, at the cost of a permanent second vocabulary that people can see.

## Unknowns and Assumptions

- How open records are rewritten, and what a checkout on an older build does with a rewritten record. Before the first
  public release, the project's compatibility posture allows development state to be regenerated rather than migrated;
  after it, this needs a real migration. That makes the release the natural deadline for the stored names.
- Whether store history that carries the old labels is left as it is.
- Whether the leftover-term check in `notes-naming-conventions.md` can be reused with its allow-list cut back. Most of
  its allowed senses are the names this unit renames.

## Scope boundary (Won't Do)

- Archived records, dated ADR statements and dated analyses keep their text.
- Casing, emphasis and other prose style belong to `prose-conventions`.
- Re-laying checkouts when a laid path changes is captured separately (personal inbox entry `849c6482`).

Depends on `naming-conventions`.
