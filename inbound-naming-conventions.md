# Inbound

## Inbound

### `[ ]` **The rename sweep must not grow the five workflow files the read-budget check holds at size**
- _Created:_ `2026-12-08`
- _Id:_ `25baa114`

- _Observation:_ `lint:arc:read-budget` landed as a commit-gate check (#1477, `5f84d50571`, 2:32 pm CT 2026-12-08,
  `guidance.ARC`'s queue item 3). It measures the session-start files read whole and all 73 tracked workflows and
  methods from the staged index, against a 39,000-byte budget in the unshipped `packages/arc-framework/read-budget.json`.
  Five files over the budget are held at their current size and may not grow: `integrate-work-unit` 51,601,
  `adversarial-review` 49,041, `deliver-stack` 45,499, `run-errand` 44,860 and `generate-tasks` 43,188.
  `DEV-RULES.ARC` is at 35,909, about 3 KB under the limit. This unit's task list was finalized on 2026-12-03, before
  the check existed.

- _Approach:_ at activation, check whether any rename makes one of the five held files or `DEV-RULES.ARC` larger. If a
  file grows, free the same bytes in that file within the sweep, or raise its record in `read-budget.json` with the
  Owner's yes. Say which in the activation ask. A commit that grows a held file fails the gate.

- _Captured during:_ `project-manager.ARC`, from `guidance.ARC`'s landing report, 2026-12-08.

