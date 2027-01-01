## Description

### `[ ]` **Clean the previous harness's generated skills when `arc join` changes tools**

- _Created:_ `2026-12-22`
- _Id:_ `95e9811f`

- _Kind:_ Fix
- _Area:_ Setup and config
- _In the personal inbox since:_ `2026-12-15`

- _Observation:_ `arc join`'s reconfigure reads the previous tools only from `git config arc.tools` and resolves their
  skill folders against today's filesystem, while `arc init` records the tools in the manifest. Switching a fresh
  install from Claude to Codex left all 14 `.claude/skills` copies behind, and once a native `.codex/skills` folder
  appeared, switching away from Codex missed the copies earlier written to `.agents/skills`; the command drops the old
  ignore rules either way. The prior-tools read predates `adopter-install-authority`.

- _Approach:_ recover where the previous generation actually wrote (the manifest's recorded tools, or the skill folders
  that hold claimed names) and remove the claimed skills there; a test should switch tools both ways and assert the old
  copies are gone.

- _Files:_ `packages/arc-framework/src/handlers/join.ts`, `packages/arc-framework/src/commands/join.ts`

- _Related:_ Errand `da669754` (a retired skill's harness copy left behind on `arc update`).

- _Captured during:_ `adopter-install-authority`'s verification review (2026-12-07, pass 1, finding 4).
