## Description

### `[ ]` **Kill the PreCompact seed writer's process tree when its deadline expires**
- _Created:_ `2026-12-08`
- _Id:_ `125d3a83`

- _Observation:_ `pre-compact-seed.mjs` runs the seed command through a shell with a `spawnSync` timeout, which kills only the shell; an ARC process below it can keep running and write the seed after the hook returned. The post-compaction hook had the same defect and now starts the command as its own process group and kills the group (or the tree via `taskkill` on Windows) on timeout.

- _Approach:_ Apply the same tree kill to the PreCompact seed and stale-build commands. Keep the hook's Codex fallback pending marker and `buildRecoveryInstructions`' seed-issue instruction as they are (constraint agreed with `draft-design.REI`), and never make a missing seed a hard stop in the hook.

- _Captured during:_ hosted review of the recovery cursor-advance Errand (#1481).
