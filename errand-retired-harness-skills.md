## Description

### `[ ]` **Remove a retired framework skill's harness copy on `arc update`**

- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `da669754`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ when a framework skill is renamed or retired, `arc update` removes its `.arc/` source but leaves the
  generated harness copy (such as `.claude/skills/arc-retired/SKILL.md`), so the old instructions stay discoverable.
  `arc update` and `arc join` generate only the current claimed set and never remove an `arc-` directory outside it.
  The behavior predates `adopter-install-authority`, which only changed where the skill set comes from.

- _Approach:_ remove generated `arc-`-prefixed harness directories the prior install recorded and the current claimed
  set no longer holds, leaving unprefixed project skills alone.

- _Captured during:_ `adopter-install-authority`'s verification author check (2026-12-07, finding 7).
