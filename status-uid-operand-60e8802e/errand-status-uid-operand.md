## Description

### `[ ]` **Let a resumed archive retry select the archived unit by UID**

- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `4abd6f03`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ After a failed archive publication the printed retry names the archived unit's UID, but a session
  resuming the archive workflow checks the unit with `arc status {name} --json` and reruns `arc archive {name}`. Once
  a renamed live unit that formerly held the slug outranks the completed one, the slug-only `arc status` reports that
  live unit, so the workflow halts safely with no way forward. The integration workflow's re-entry (Step 1, which
  resolves the state with `arc status {name} --json` before a `shipped` unit's tail) reaches the same gate.

- _Approach:_ accept a UID in `arc status <slug>` as `arc archive` now does, and have the archive and integration
  workflows' recovery entry name the unit by UID; or resume from the identity the unit's own checkout records.

- _Files:_ `src/handlers/status/input.ts`, `archive-work-unit.md` Step 1, `integrate-work-unit.md` Step 1 and its resume
  table.

- _Captured during:_ Errand `archive-generation-operands`.
