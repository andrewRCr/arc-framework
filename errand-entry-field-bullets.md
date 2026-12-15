## Description

### `[ ]` **Keep an entry's fields intact when `arc route` inserts or moves it**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `6914631c`

- _Hold rationale:_ deferred at the 2026-12-02 drain; its Created-date half went to `shared-inbox-model`.

- _Observation:_ seen 2026-12-01 carrying out `naming-conventions`' inbound dispositions. On insert from standard input,
  a Shapes value wrapped onto a second line was cut at the line end and backticked, and its continuation was left
  stranded below the stamped Created and Id fields. On a move (`arc route <id> --from <list> --to <work item>`), the
  verb replaced the entry's existing Routed-from provenance with the source list's raw UUID (`7aac8ba0-… § Inbound`)
  rather than its slug, stranding that field's continuation lines. The 15 moved entries were restored by hand from their
  pre-move text. Separately, an insert whose prose quoted a backticked field marker (the Id field's, mid-sentence) was
  refused as an invalid Id value: prose that names a field is parsed as the field.

- _Approach:_ read a parsed field's wrapped continuation as part of its value (or refuse it with a remedy), and parse
  fields only at a bullet's start; on a move, keep the existing Routed-from line, naming the source by slug if a move
  line is added at all. What the Created date means, and whether a move keeps it, went to `shared-inbox-model` at the
  2026-12-02 drain.

- _Files:_ `lib/inbox/route.ts`, `lib/inbox/carry.ts`, `lib/store/kinds/entry-fields.ts`.

- _Captured during:_ `naming-conventions` draft-design, at the owner's pass.

- _Folded in:_ at the 2026-12-15 drain, the rest of `d807b0de` (its local-calendar stamping landed in #1533): parse
  descriptor fields only from descriptor bullets, so prose that names a field is not read as the field.
