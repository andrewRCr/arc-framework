# Inbound

## Inbound

### `[ ]` **Share one push-URL answer between the comparison witness's two transport lookups**
- _Shapes:_ `` its Approach — how the operation scope keys remembered answers; `spec-store-operation-git-access.md` ``
- _Created:_ `2026-10-31`
- _Id:_ `fcd78bcf`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-31).

  § 7.2 (the remembered-lookup key).

- _Observation:_ under one comparison hold, `readComparisonSource` (through `readRemoteTransports`) and
  `publicationTargetMatches` (through `readNamedTransport`) each run `git remote get-url --push --all`. Remembered
  answers are keyed by lookup function, so the second read starts a process on every push: 281 starts in
  `store-ref-conformance-sync.test.ts`, enough to move that file from 13.4% to 14.4% fewer processes. The second
  prototype shared the answer.

- _Approach:_ derive the named push transport from the shared transport read, or key both by their physical
  invocation, keeping push admission's re-read of transport under the comparison lock.

- _Captured during:_ `store-operation-git-access` verification, 2026-10-31.

### `[ ]` **Reuse a sync-ref capture within a store call where nothing could have moved the refs**
- _Shapes:_ `its Approach — what the operation scope shares, within and across calls, and the lock rule it serves`
- _Created:_ `2026-10-31`
- _Id:_ `6fc9f9d9`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-31).

  answers under.

- _Observation:_ a 2026-10-31 measurement over the four sync-heavy store files counted 29,713 `readSyncRefs` captures
  (`analysis-test-suite-cost-baseline.md` § Repeated sync-ref captures). 3,718 (13%) repeat an earlier capture in the
  same public call: same patterns and rows, no ref-moving Git command between them, and no ARC lock taken since that is
  still held. Another 4,150 return the same rows after a lock that is still held, so they stay as the locked read. A
  push takes 16.2 captures, 5.2 of them reusable; a pull takes 11.5, 0.8 reusable. The reusable ones repeat at the pull
  lifecycle's `captureMergeRefs` (1,562), push re-listing right after the lifecycle (632) and after the fetch's
  tracking capture (544), and push's listing and layout observation re-reading each other (834). Cross-call reuse adds
  little here: only 163 captures repeat an earlier public call's rows with no ref-moving Git command between. 13,709
  (46%) run outside any public call (migration, follow, cleanup), and 2,696 of those repeat an earlier capture there
  with no ref-moving Git command between; no operation scope covers those flows, and no lock was logged in them.
  Within-call reuse would save about 19 s of those files' 655 s of case time (~3%), estimated from counts at the
  measured per-process cost, not timed.

- _Approach:_ hold the call's sync-ref capture in the operation scope under the same lock rule, and confirm in source
  at each reuse site that the later decision needs no freshness the earlier capture lacks. A single test process
  cannot show a concurrent writer; the compare-and-swap on later writes is what makes a stale capture restart instead
  of writing wrongly. `storage-ref-hardening`'s spec excludes dropping a `readSyncRefs` capture inside a sync call.

- _Captured during:_ the `readSyncRefs` capture-count Errand, 2026-10-31.

### `[ ]` **Measure what sharing saves on hosted Windows, where the store files run 4–12× their Linux time**
- _Shapes:_ `its Problem / Motivation evidence — where cross-call sharing pays most, and how its saving is measured.`
- _Created:_ `2026-10-31`
- _Id:_ `7086b310`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-31).


- _Observation:_ the separate-layout conformance files run far slower on hosted Windows than on Linux. Against the
  Linux duration input of run 41226101032, three Windows runs (41168089588, 41226101032, 41230108485) took: sync
  1,280–1,898 s against 155 s (8–12×), records 1,238–1,492 s against 155 s (8–10×), reads 985–1,688 s against 266 s
  (4–6×). macOS ran them in 175–339 s (1–2×). The cause is not measured. These suites spawn Git for most store
  operations, and process creation costs more on Windows, so the per-process count this work unit reduces may weigh
  most there. One conformance file bounds the hosted Windows pair's wall time: about 31–33 min on six shards.

- _Approach:_ when measuring the saving, time a sync-heavy file on hosted Windows (a named-files pair dispatch,
  `portability_files`) or on `desktop-windows` beside Linux, and record a Windows per-process cost beside the Linux
  figure (a 3.2 ms spawn plus about 2 ms of Git at `f663af671`).

- _Captured during:_ the portability split Errand's six-shard measurement (2026-10-31).

