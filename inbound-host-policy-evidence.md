## Inbound

### `[ ]` **Settle three gaps in what ends a merge approval and what the merge then reports**

- _Created:_ `2026-12-23`
- _Id:_ `f690fb39`

- _Observation, an ended approval can come back:_ after `invalidated` or `blocked`, the same checkpoint handle can be
  run again (`mergeIntegration`). The record has no used, ended or expiry mark (`checkpoint-store.ts`). Each run
  compares the head, pull request, meta version, base and required checks again, so a real change still refuses. But a
  change that is undone, such as a meta edit reverted or a pull request closed and reopened, lets the old handle merge
  with no new ask. D7 keeps a handle on purpose for what can be retried, so what is left to settle is the cases that
  ask again: mark the record ended, or state that a restored state restores the approval. Cover both with a test.

- _Observation, the draft lock can stay off unreported:_ putting the lock back starts by reading the pull request
  again (`invalidated` in `merge.ts`, which `review-orchestration-right-sizing` moves to
  `restoreIntegrationMergeLock`). If that read fails after a release, the hold is never tried and the result is
  `operation-failed`, with no word about the lock. D7's row for a lock that could not be put back should cover this
  case too: the result says the pull request may still be unlocked, and gives the command. No test makes that read
  fail, and the re-lock cases start with the lock held, so they pass without the re-lock.

- _Observation, two smaller ones:_ a changed meta version is reported as `head-mismatch`, and
  `integrate-design-unit.md` has no branch for the merge's `blocked` or `retry` results, only a general instruction to
  show the remedy. D7 adds `retry` results, so the workflow edit in D8 needs one.

- _Captured during:_ a read-through of the merge path on 2026-12-23. Read in the code, not reproduced.
