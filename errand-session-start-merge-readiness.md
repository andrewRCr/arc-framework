## Description

### `[ ]` **Base session-start merge readiness on the integration planner and the host's real requirements**
- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `f798186b`

- _Hold rationale:_ Codex queue 2026-12-15 item 8, after the local-calendar Errand merged (2026-12-15 drain).

- _Observation:_ checked on `main` at `2e79aaaa37` (2026-12-14, host-strictness audit): `withWorkUnitActions`
  (`lib/session-init/work-unit-state.ts`) tells an approved unit that is merely behind its base to merge the base first,
  although distance doesn't establish overlap and the host doesn't require currency; and `work-unit-pr-source.ts` marks
  a
  pull request approved only on `APPROVED` and blocked on any failing rollup entry, so with zero required reviews a unit
  reads as awaiting review and an optional job's failure reads as blocked. The integration adapters already use the
  required checks and treat a null review decision as clear (`hosts/github/host-review.ts`).
- _Approach:_ the Owner (2026-12-14, 11:44 am CT): follow the configuration. Send a behind unit into integration and let
  its planner decide on a base merge; use the required-check and native-review semantics integration uses, or report
  readiness as provisional when the cheaper probe can't establish them.
