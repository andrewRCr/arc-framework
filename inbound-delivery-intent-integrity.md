# Inbound

## Inbound

### `[ ]` **Guard the wired-but-never-exercised operation**
- _Created:_ `2026-07-30`
- _Id:_ `eed20042`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: delivery-intent-integrity`), housekeep drain
  (2026-07-30); captured during the first real `decompose-work-unit` cut.
- _Concern:_ reachability proves a production caller exists but not that an operation succeeds on a real instance
  of its domain. The decomposition command was fully wired and algorithmically correct, yet first contact with
  a real cut produced seven refusals in recovery, diagnostics, scope boundaries, and cross-surface interaction
  that its synthetic fixture could not represent.
- _Fold-in:_ require one recorded pre-ship execution of a delivered operation against a real domain instance,
  distinct from both reachability and a blanket integration-test mandate. Permit a recorded rehearsal against a
  copy when direct execution would be destructive. Use decomposition as the third failure-family instance and
  treat self-hosting as an amplifier, not the cause.

### `[ ]` **Check at draft readiness that every route-out lands in its receiving unit's scope**
- _Shapes:_ `§ Sanctioned rich follow-up route`
- _Created:_ `2026-12-15`
- _Id:_ `3e54ee3d`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ on 2026-12-08 design reviews in the `review-right-sizing` cohort ended mostly in splits and route-outs,
  and some routed items landed nowhere. `160d770a` was "open in `review-orchestration-right-sizing`" by
  `local-review-default`'s draft and a non-goal in that unit's own. Launching an evaluator is out of scope in both
  `review-evaluator-isolation` and `review-root-placement`. Deferrals reading "reopen when X is measured" named nobody
  to measure X. The Owner, 3:42 pm CT: "we keep cutting back units to where they're not realy doing what they were
  intende to to begin with, which serves... no one".

- _Interim rule:_ a line in `project-manager.ARC`'s in-force list (Owner, 3:47 pm CT, "yes, agreed"). At a draft's
  readiness, each item it routes out names the receiving unit, which holds it in scope; one that lands nowhere returns
  to the Owner as a scope call; a "reopen when X" names who measures X.

- _Approach:_ make it product behavior. `assess-draft-readiness` (or the CLI behind it) lists every entry ID and unit
  slug a draft's Non-goals and Boundary name, and checks each against the named unit's inbound list and draft scope.
  It reports any item held nowhere, or held only as another unit's non-goal, so the session settles it before
  readiness. A deferral with a trigger names who watches it.

- _Captured during:_ `project-manager.ARC`, the scope claw-back read, 2026-12-08.

