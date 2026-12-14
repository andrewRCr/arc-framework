## Description

### `[ ]` **Let the CLI print the stack behind a command's error result**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `5696d4b0`

- _Observation:_ a command's error result keeps only the error's message, as the Errand terminal verbs shape it
  (`failure` and `message` in `lib/errand/abandon-locus.ts`), and no debug switch prints the stack. Finding where
  `arc errand abandon` failed after removing its own checkout (`ENOENT ... lstat '<checkout>/.git'`, then `not a git
  repository` from `git mktree`) took a temporary patch to that message helper and a rebuild, twice, to reach the store's
  lock factory and its tree writer.

- _Approach:_ an environment switch, such as `ARC_DEBUG=stack`, under which error results and printed failures carry the
  error's stack, applied where the CLI shapes a failure rather than in each verb.

- _Captured during:_ `cutover-flip` Task 3.R7.

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).
