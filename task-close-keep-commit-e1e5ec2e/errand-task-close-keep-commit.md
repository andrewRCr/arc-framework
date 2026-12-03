## Description

### `[ ]` **Offer a commit-keeping close when a task's commit is already on base**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `13ef528a`

- _Hold rationale:_ on the Codex Errand runner's queue of 2026-12-02, item 2; it opens as `--from-inbox
  personal:13ef528a`.

- _Observation:_ When a base refresh finds a task's uncaptured commit already on base, `arc task close` refuses
  `base-emptied-set` (`packages/arc-framework/src/lib/work-unit/verbs/task-close.ts`) with one remedy: rerun with
  `--state-only` "if the task produced no commit". A task that did produce that commit has no remedy that keeps its
  link, and the task loop tells the agent to apply the reported remedy, so following it closes the task with its commit
  unrecorded.

- _Approach:_ have the refusal also name `arc task close <ids> --commit <sha>` for each listed commit the task owns,
  which skips default capture, and test both the refusal and the successful close after it.

- _Captured during:_ the Errand `task-loop-state-close` (#1412), from a deferred CodeRabbit finding, 2026-11-30.
