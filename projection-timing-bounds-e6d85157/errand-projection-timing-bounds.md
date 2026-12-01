## Description

### `[ ]` **Find why a fan-out takes 10.8 s against its 750 ms Linux bound in a primary with 25 checkouts**
- _Created:_ `2026-11-27`
- _Id:_ `0b78b84a`

- _Observation:_ in the flip's Stage 2 run 14 (2026-11-26 to 11-27, flip head `6ce9ca565c`), one complete fan-out in a
  primary with 25 checkouts read 10.8 s against the 750 ms Linux tripwire (`lib/store/projection/timings.ts`;
  `spec-projection-worktrees.md` § 15.4, whose reference measurement is the writer and twenty linked siblings). A
  fan-out carries a store write's changes into every registered worktree's projection, so a primary with many
  checkouts pays it on its state writes. The tripwire is advisory and blocks nothing.

- _Approach:_ measure where the time goes at this store's size and checkout count (the roster read, per-worktree
  locks and index reads, `changes` calls, layout), then remove the cost or recalibrate the bound. Take it with "Find why
  a projected checkout's command start exceeds its Linux notice bound on this repository's store".

- _Sequencing:_ after the window; proposed early among the post-window Errands, since every session's writes may pay
  it (`project-manager.ARC`, 2026-11-27).

- _Captured during:_ `cutover-flip`'s Stage 2 run 14, reported by `process-task-loop.CF` for the window day's notes;
  placed by `project-manager.ARC`.
