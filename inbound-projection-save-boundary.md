## Inbound

### `[ ]` **Decide whether a draft edit may reach the store before the approval `draft-design` asks for**
- _Shapes:_ `§ Reconcile draft-design's "saving any draft" gate with automatic write-back`
- _Created:_ `2026-12-15`
- _Id:_ `9413a4f1`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ `draft-design.md` § Capture the draft stops at a workflow interlock that says to "await approval before
  persisting `Class` and saving any draft", and only then runs `arc save`. In `review-evaluator-isolation`'s drafting
  session the rewritten draft was in the store before that stop: the work unit's ref gained three `write-back` commits
  carrying `draft-review-evaluator-isolation.md` (2026-12-08, 1:28 pm, 1:29 pm and 1:34 pm CT). The session's commands
  at those times were `arc check increment` and `arc status --json`, each just after an edit to the draft; no
  `arc save` had run and nothing was synced. The interlock's wording describes a gate the projection pass does not
  keep, so a session cannot honour it as written, and the Owner's approval no longer decides whether the draft is
  stored.

- _Approach:_ two shapes, not yet chosen. Reword the interlock to what the approval does decide (the `Class` write, the
  Design pointer and the stage advance), since `DEV-RULES.ARC` already calls a save a persist and not a commit. Or keep
  an unapproved draft out of the store, which changes when the projection pass writes back. `arc sync` publishes what
  the store holds, so the second shape matters only if an unapproved draft must not be published.

- _Captured during:_ `review-evaluator-isolation`, draft-design, 2026-12-08.
