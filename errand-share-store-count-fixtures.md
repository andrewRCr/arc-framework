## Description

### `[ ]` **Share one settled fixture copy per size across the store count test's cases, so it stays on every pull request**

- _Created:_ `2026-12-21`
- _Id:_ `3a813894`

- _Observation:_ `store-cli-counts.e2e.test.ts` takes about 33 minutes on a hosted runner (1,967 s in run
  `50813474280`), against 6 to 13 for the other end-to-end shards, so a code pull request's CI goes from about 15
  minutes to about 45. Each of its ten cases prepares a fresh copy of both fixtures, about 178 s a case, nearly all of
  it settling 21 checkouts. The timing test shares one copy per size and resets it between cases
  (`resetPreparedCopy`), which took 3.2 s where a fresh copy took about 77.
- _Approach:_ give the nine caught-up cases one shared copy per size, reset between commands; the long-idle case keeps
  its own, since it is settled at an earlier state and must be the first command run on it. Estimated at about 12
  minutes. Every row in `storeLatencyBounds` stays as it is. If a reset copy changes a count, split the file instead.
- _Captured during:_ `project-manager.ARC`, the Owner's question on guarding speed at scale (approved 2026-12-21).
