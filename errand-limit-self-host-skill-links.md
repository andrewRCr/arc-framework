## Description

### `[ ]` **Limit the self-hosting `link-skills.mjs` to `arc-*` skills**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `da9ae65c`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ `scripts/link-skills.mjs`, run by the root `npm run setup`, links every folder holding a `SKILL.md`
  under `.arc/system/.internal/skills/` into the harness skill directories, replacing a harness folder that holds only
  generated names (`SKILL.md`, `agents/openai.yaml`). An unprefixed project skill whose harness folder holds only
  `SKILL.md` would be replaced if a folder of the same name appeared in the installed tree. Nothing in this repository
  reaches it today; once `adopter-install-authority` makes `arc-` the framework skills' namespace, the script should
  follow it.

- _Approach:_ link only `arc-*` names; test an unprefixed harness skill holding only `SKILL.md`.

- _Captured during:_ `adopter-install-authority` task-list review, pass 2.
