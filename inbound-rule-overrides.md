## Inbound

### `[ ]` **Offer a pass-through for a whole lifecycle stage, so a person can drop ARC's process there without breaking it**

- _Shapes:_ `the unit's purpose: from overriding one element to setting a stage aside`
- _Created:_ `2026-12-21`
- _Id:_ `2bb2d0c0`

- _Observation:_ beyond skipping one rule, a person may want to drop ARC's process for a whole part of the lifecycle
  (a task list, review, the integration ceremony) when it doesn't fit the work, and pick it up again afterward. Today
  that breaks things: later stages, `arc status` and recovery expect the records each stage writes. It is the far end
  of the same ratchet as `autonomy-levels`: a level sets how often ARC stops, and a pass-through sets whether ARC's
  process runs at all for that stage.
- _Approach:_ a per-stage pass-through the person turns on and off, which records that the stage was passed through
  and by whom, so the stages after it, status and recovery still work, and a reader sees what was skipped. It needs
  limits, or ARC's structure means nothing: name what never passes through (the merge authority, the person's own
  approvals, checks the project marks required) and what a later stage must redo. Design it with `autonomy-levels`'
  setting, so it is one more value on the same lever, not a second mechanism.
- _Captured during:_ the review of the release plan's scope, 2026-12-21.

### `[ ]` **Record a waiver on the grant beside the level, not as a rung of the ladder**

- _Shapes:_ `how a waiver is recorded, and whether it extends the grant in autonomy-levels`
- _Created:_ `2026-12-22`
- _Id:_ `38ef89c2`

- _Observation:_ `autonomy-levels` settles its side of the seam. Its grant is one record of what a person has decided in advance for one subject, with verbs, a status line, a ratchet that tightens freely and mechanical invalidation. An approved override is not a level: the ladder orders stops by which contains which, and a waived rule or a passed-through stage is neither above nor below `phase`, so making it a rung would turn one ordinal control into a matrix.
- _Approach:_ add named waivers to the same record, verbs and status line ("autonomy: phase · review: passed through") instead of a second mechanism. This answers the entry on a per-stage pass-through (`2bb2d0c0`): one more field on the same record, not one more value on the level. This unit still decides which rules can be waived, for what scope, and the floors. `autonomy-levels` has an open question that touches a floor named here: whether a grant may release the merge for a named class of routine Errands.
- _Captured during:_ `autonomy-levels` draft design, folding its inbound entry `852bd4fb`.
