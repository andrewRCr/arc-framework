## Description

### `[ ]` **Have session start name a planning unit's pending inbound entries below the re-triage thresholds**
- _Created:_ `2026-12-03`
- _Id:_ `a906ca7f`

- _Observation:_ Session start counts a work unit's pending inbound entries but raises an action only past
  `inbound.retriage_after_entries` (10) or `inbound.retriage_after_days` (30), in `handlers/status/store-session.ts`.
  The planning workflows now settle inbound entries at each stage's start and before it finalizes, so a session
  planning its own unit meets new entries at the next check; naming them at session start would show them sooner,
  before the session reaches that check.

- _Approach:_ while the session's own unit is in planning, name each pending inbound entry in session start's report
  regardless of the re-triage thresholds; leave the thresholds for other units' re-triage offers.

- _Captured during:_ the `planning-inbound-checks` Errand (from capture `7b6f03ba`, whose approach suggested it);
  left out of that change with the Owner's agreement, 2026-12-03.
