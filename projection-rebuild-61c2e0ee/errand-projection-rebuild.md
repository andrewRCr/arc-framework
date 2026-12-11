## Description

### `[ ]` **Make projection catch-up linear for a long-idle checkout, and add a rebuild**
- _Created:_ `2026-12-04`
- _Id:_ `7f8cad9b`

- _Observation:_ A checkout whose projection lags far behind the store cannot catch up. On 2026-12-03,
  `cutover-decompose-removal`'s worktree was still at the 2026-11-30 migration state (`05bb860a`). Its first command
  replayed every store change since then, the personal ref alone holding 441 commits over 635 records. The replay
  builds each record's state at every commit in the window and parses that commit's ref metadata again for each record
  (`changeWindowEvents` → `recordWindowStates` → `historicalState` → `readRefMetadata`, and `changeWindowReferences`),
  so its cost is records × commits. One capped run held a core for 436 s and peaked near 2.0 GB.

- _Stuck, not slow:_ the replay never yields to the event loop, so the projection lease (120 s, renewed by a timer in
  `withRenewableLease`) lapses during it. The run reported "Projection lease lost", ran its command with projection
  disabled, and left the index at `05bb860a`. Every later command in that checkout repeats the whole replay and fails
  the same way. The global `--skip-projection` flag lets a single command run meanwhile, leaving edits pending.

- _Also affected:_ six other idle worktrees sit at the same 2026-11-30 state and will stall on their first command:
  `delivery-rebuild-continuity`, whose design session runs Tue 2026-12-08, so it matters most;
  `candidate-reroot-recovery-frame`, `cli-output-contract`, `decomposition-doctrine`, `review-checkout-lifecycle`, and
  `stub-mint-to-launch`. Fan-out left them at that state; why is not established.

- _Approach:_ three parts (Owner, 2026-12-03, via project-manager.ARC):

    - **Linear replay:** parse each commit's ref metadata once, not once per record, so the cost is not records ×
      commits.

    - **Automatic rebuild:** past a threshold of commits or records behind, rebuild the projection from the current
      state instead of replaying, as the format-bump rebuild already does (`refresh-rebuild.ts`, `reprojection.ts`).

    - **Opt-in rebuild:** a supported command or flag that rebuilds a checkout's projection from scratch, the
      recovery-complete route missing today.

    In both rebuild paths, a checkout's unsaved edits and conflict marks survive the rebuild, or the rebuild refuses
    and names them.

- _Note:_ a replay that still runs past one lease would fail the same way, so keep the lease alive through it or
  bound the work done under one lease; the drain weighs whether this belongs in the same fix.

- _Files:_ under `packages/arc-framework/src/lib/`: `store/ref/changes-records.ts`, `store/ref/changes.ts`,
  `store/ref/history-snapshots.ts`, `store/ref/metadata.ts`, `store/projection/refresh.ts`,
  `store/projection/refresh-rebuild.ts`, `store/projection/reprojection.ts`, `store/projection/fan-out.ts`,
  `store/projection/lock.ts`, and `renewable-lease.ts`.

- _Captured during:_ `cutover-decompose-removal`'s session init, 2026-12-03.
