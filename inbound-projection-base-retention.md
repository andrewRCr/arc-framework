## Inbound

### `[ ]` **Carry pending record edits through a projection rebuild instead of withholding them**
- _Created:_ `2026-12-01`
- _Id:_ `7836ba4a`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ after a hook wrote back an agent's mid-edit records, the agent's next `npx arc` call, whose stale dev
  build rebuilt first, marked the two records it had edited since "withheld: The projection has no trustworthy basis
  for this file". During a rebuild, `rebuildBasis` (`lib/store/projection/materialization-file.ts`) counts a file
  safe only when its content hashes to its own `arc-base` stamp, so every pending edit is withheld behind the
  copy-out, delete, and reapply remedy. The trigger, an index rebuild after the stale dev build rebuilt, is suspected,
  not verified. Seen 2026-12-01 in `cutover-tracked-state-removal`; recovered by hand with nothing lost.

- _Approach:_ reproduce first. Then carry pending edits through a rebuild rather than withholding each one;
  `rebuildBasis` is the seam. If the fix turns out design-sized, route it to a work unit rather than growing the
  Errand.

- _Sequencing:_ after the hook `--skip-projection` Errand, and before `naming-conventions`' sweep: the layout identity
  it adds to `projectionSettings` reprojects every checkout once after the sweep (project-manager.ARC, 2026-12-01).

- _Captured during:_ `cutover-tracked-state-removal` generate-tasks, post-compaction recovery, 2026-12-01 (Owner
  approved the capture).
