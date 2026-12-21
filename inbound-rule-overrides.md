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
