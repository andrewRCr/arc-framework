# ADR-044: Name File Families by Type and Qualifier

## Status

Accepted (2026-12-10)

## Context

ARC gives its project-wide reference files ALL-CAPS names: rules, briefs, inboxes, an index, a quick reference. Some of
them come in families whose members do the same job for a different scope, audience or subject. Two families already
shared a form, `DEV-RULES.ARC` beside `DEV-RULES.PROJECT` and `AGENT-BRIEF.ARC` beside `AGENT-BRIEF.PROJECT` and
`AGENT-BRIEF.CONTRIBUTOR`, but no rule stated it. The two inboxes did not share it: the personal one was `USER-INBOX.md`
and the project's was `ATOMIC-INBOX.md`. One put its scope first, the other named a kind of work instead of a scope, and
the two sorted apart wherever files are listed by name.

The forces are:

- **Recognition.** A reader who knows one member of a family should recognize the others, and see what sets each apart.
- **Sorting.** People find these files in an explorer, a file search or a completion list, which sort by the start of
  the name.
- **Stability.** Renaming a file that documents, records and habits cite costs far more than the rename itself.

The alternatives considered:

- **Scope first (`USER-INBOX`, `PROJECT-INBOX`).** It reads as ordinary English, but it groups files by scope, so the
  members of a family sort apart, and it contradicts the two families that already put the type first.
- **A name that also carries how the file is updated.** `AGENT-BRIEF.ARC` is replaced on update and
  `AGENT-BRIEF.PROJECT` is the project's own. Putting that in the name would split one family in two, and would force a
  rename whenever a file changed hands.
- **A qualifier on every ALL-CAPS file.** A file with no sibling gains nothing from one, and the qualifier would suggest
  a counterpart that does not exist.
- **`MEMORY.USER.md` for the working-memory file.** There is no project-wide memory file for it to pair with. Matching
  `INBOX.USER`, or avoiding a reading of "working" as temporary, does not repay editing some 550 lines that cite the
  name. A bare `MEMORY.md` would also share its name with the memory index Claude Code keeps.
- **`NOTES.SESSION.md` and `STATUS.*.md`.** Session notes are now a section of each design unit's meta file, and the
  status views are command output. Neither is a file to name.

## Decision

We will name an ALL-CAPS project file that belongs to a family `{TYPE}.{QUALIFIER}`.

1. **The type is the shared role.** Members of a family share a type because they do the same job, such as rules, a
   brief or an inbox. The qualifier names what sets a member apart.
2. **The qualifier is one of three kinds:** a scope from the ladder `ARC` ⊃ `PROJECT` ⊃ `USER` ⊃ `SESSION`; an audience,
   as in `AGENT-BRIEF.CONTRIBUTOR`; or a subject, as in `DEV-RULES.FRONTEND`. The sibling shows which is meant:
   `PROJECT` contrasts with `ARC` in `DEV-RULES.PROJECT` and with `USER` in `INBOX.PROJECT`.
3. **A file with no sibling takes no qualifier,** such as `QUICK-REFERENCE.md`. Neither does a file whose folder names
   its subject, such as a `README.md` or a skill's `SKILL.md`.
4. **How a file is updated is not part of its name.**
5. **Sort position is a criterion for a new type.** A type is chosen so that its family sorts together where people look
   for it.
6. **The inboxes become `INBOX.USER.md` and `INBOX.PROJECT.md`.** They sort together, inbox first, though each lives in
   its own folder.
7. **`WORKING-MEMORY.md` keeps its name,** as a file with no sibling.

Lowercase files that repeat, such as `spec-{name}.md` and `tasks-{name}.md`, are outside this decision and keep their
prefixes.

## Consequences

### Positive

- One rule covers the rules, the briefs and the inboxes, and a project that adds its own domain rules or audience brief
  has a name to follow.
- The inboxes sort together and say which scope each serves.

### Negative

- `WORKING-MEMORY.md` sits beside `INBOX.USER.md` in each person's folder without a qualifier. A reader who expects
  symmetry has to learn that a qualifier marks a sibling.
- The stored records behind the inboxes keep their earlier keys, so the name a checkout shows and the name the store
  uses differ until the stored names change.
- Records written before the rename cite the old names.

### Risks

- A file that gains its first sibling later should gain a qualifier, which is a rename. Choosing the type with that in
  mind limits the cost to the qualifier.

---
