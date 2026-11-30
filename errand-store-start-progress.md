## Description

### `[ ]` **Show progress while the store's start spawns a worktree and runs its post-create script**
- _Created:_ `2026-11-20`
- _Id:_ `b3f4a350`

- _Observation:_ On the store, `arc start --new`, and a graduating `arc start` without `--here`, print nothing while
  they spawn the worktree and run `worktree.post_create`, which can be a minutes-long dependency install; the arms in
  `handlers/start-store.ts` (`create`, `graduate`) render only their closing note. The in-repo start wraps its spawn in
  `runWithInteractionProgress` ("Spawning worktree...", `handlers/start.ts`), one stable line under `--no-input` in a
  terminal. Every start takes the store path from the flip on.

- _Approach:_ Wrap both arms' spawning calls (`runCreateNew`, `runGraduate`) in `runWithInteractionProgress` with the
  in-repo arm's labels, and give the store start a terminal progress case beside the in-repo one in
  `e2e/command-input-no-input.e2e.test.ts`, which now runs under the in-repo override by subject.

- _Captured during:_ cutover-flip Task 3.6.b, moving the command-input matrix onto the store.
