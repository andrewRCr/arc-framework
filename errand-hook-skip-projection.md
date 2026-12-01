## Description

### `[ ]` **Make harness hooks pass `--skip-projection` to an `arc` call that has no reason to move projection state**
- _Created:_ `2026-12-01`
- _Id:_ `c42ab757`

- _Observation:_ the PreCompact hook (`harness-hooks/common/pre-compact-seed.mjs`) runs
  `arc status --session-init --write-compaction-seed --json` with automatic projection work, so at compaction it
  wrote an agent's half-finished record edits back to the store, before the agent's approval gate and without its
  knowledge. Seen 2026-12-01 at about 11:47 am CT in `cutover-tracked-state-removal`: two write-back commits on the
  work item's ref and two aside copies, mid-edit of its spec and task list.

- _Approach:_ the PreCompact hook, and any other harness hook whose `arc` call has no reason to move projection state,
  passes `--skip-projection`, so a hook never saves an agent's in-progress edits. At 2026-12-01 only
  `pre-compact-seed.mjs` spawns `arc`; the other hooks name it only in the recovery text they print. Verify the
  compaction seed still reads correctly with projection skipped: pending edits show as dirty, which is right. Fix both
  copies of each hook (`.arc/system/.internal/harness-hooks/` and
  `packages/arc-framework/arc/system/.internal/harness-hooks/`).

- _Sequencing:_ in primary.ARC's batch after the increment's Markdown selection, ahead of the remaining correction
  families (project-manager.ARC, 2026-12-01); every session compacts.

- _Captured during:_ `cutover-tracked-state-removal` generate-tasks, post-compaction recovery, 2026-12-01 (Owner
  approved the capture).
