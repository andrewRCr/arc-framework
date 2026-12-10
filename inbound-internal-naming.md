## Inbound

### `[ ]` **Plan the stored names under the rule that older records stay readable**
- _Shapes:_ `§ Unknowns and Assumptions, § Alternatives`
- _Created:_ `2026-12-10`
- _Id:_ `aef7cef5`

- _Observation:_ The draft's first unknown says that before the first public release development state may be regenerated
  rather than migrated, which makes that release the deadline for the stored names. On 2026-12-10 (8:13, 10:37 and
  11:34 am CT) the Owner narrowed that: a record that holds work in progress or history stays readable, and every format
  an authored record has used stays readable. Only what a build can regenerate is cleared. The `state-storage` register's
  row on record formats across CLI builds holds the rule. So the old `Current Workflow` values, the `## Work Unit`
  section, `WU_Target` and a stored `--work-unit` command text need readers whenever this lands, and the release is not a
  cutoff for them. What does get harder after the release is a name a user's scripts may rely on: flags, JSON keys and
  values, and refusal codes.
- _Placement:_ after the February deadline, as a Gate A must-have (the Owner, 2026-10-30 and 10-31: visible renames
  first, internal identifiers after the deadline).
- _Approach:_ restate the unknown and the alternatives against that rule. For each stored name, say what reads the old
  spelling and how a checkout on an older build meets the new one; the shared personal inbox is the hard case. Weigh
  leaving some stored names alone against keeping two spellings readable. Price the code identifiers and the stored
  names separately, since only the second needs readers.
- _Captured during:_ project-manager.ARC's placement of this unit, 2026-12-10
