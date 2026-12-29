## Description

### `[ ]` **Keep the merge lock when reopening a pull request is retried**

- _Created:_ `2026-12-28`
- _Id:_ `5b2f45db`

- _Kind:_ Fix
- _Area:_ Review
- _Waits on:_ `review-orchestration-right-sizing`, which adds this command

- _Observation:_ with `merge.lock: draft`, the command that opens a change request reopens a closed one and then turns
  it into a draft. When the second step fails, it reports that and says to run it again. The retry finds an open request
  and returns it as reused, without reading the lock (`settledByLookup`, `readyReusedDraft`), so the request stays ready
  to merge on the host. Shown by a probe with fixtures; no real case is known.
- _Approach:_ on a reused request that is not a draft, read the lock and convert it where the lock asks for a draft.
  Test the failed conversion and the retry.
- _Captured during:_ the review of `autonomy-levels`' amended spec.
