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

### `[ ]` **Run a store operation's ref transactions through one `update-ref --stdin` process**
- _Shapes:_ `its Approach and its decision point — a ref-update session per store operation, decided with the cross-call scope at git-read-reuse's landing re-measure`
- _Created:_ `2026-12-07`
- _Id:_ `56c3c8fa`

- _Observation:_ each ref transaction (`updateRefTransaction`) starts its own `update-ref --stdin` process. Measured
  2026-12-07 at `main` `00c64171` and counted by that caller (arguments cut at 160 characters hide some), transactions
  are 13.8% of `store-ref-follow-copy-handoff`'s starts, 14.0% of `store-ref-copy-journal-exits`', and 8.8% of
  `store-ref-withdraw-entry-inverse`'s; one session per store operation would remove all but one process per
  operation. Git 2.53, ARC's floor, documents repeated transactions: `start` "may create a new empty transaction
  when the current one has been committed or aborted already".

- _Conditions:_ from `git-read-reuse`'s design reviews and `project-manager.ARC`.
  1. Transaction boundaries do not change: each step's transaction commits before its effect, and no lock is held
     between transactions.
  2. Nothing else runs while a transaction is prepared: after `prepare`, only `commit` or `abort`, so lock hold time
     stays as it is today.
  3. A failed transaction ends its session: Git exits 128 and keeps the transactions already committed; the caller
     maps the failure to today's refusal, and the next transaction opens a new process.
  4. The operation scope ends the session and waits for its process on success, refusal, a thrown error, and an
     interrupt, before anything removes the repository's directories; on Windows a live process keeps its handles open.
  5. At the scope's directory events (`directoryEvent`, such as the migration's layout switch), the session is closed
     and its process awaited.
  6. Each transaction is admitted on the same deadline condition `updateRefTransaction` meets today.

- _Unresolved:_
    - A retained process keeps the configuration it started with. On Git 2.55, after a `core.hooksPath` change between
      transactions, the retained process committed through the old hook where a fresh process refused, on files and
      reftable. A transaction hook is write admission, so read-staleness rules do not cover it.
    - The sync deadline has two boundaries: `refSyncDeadlineExpired` checks the signal or the clock end, while
      `bindDeadline` admits an uninterruptible transaction while the signal is live, which
      `store-ref-transaction-deadline.test.ts` ("admits a transaction after the clock end while the deadline signal
      remains live") requires.

- _Probes:_ kept with `git-read-reuse`'s run evidence. A session probe on Git 2.55 found that a later transaction in
  one session saw another process's ref write and a `pack-refs` and checked its expected value against them, on files
  and reftable. `ref-writer-hook-config.py` shows the hook binding above. Both still need a run on Git for Windows,
  including line-by-line replies over its pipes.

- _Captured during:_ `git-read-reuse` draft design, 2026-12-07; moved here by the Owner at 12:33 pm CT, with
  `project-manager.ARC`'s view.

### `[ ]` **Draft once `git-read-reuse`'s task list is finalized; build right after it lands, if its re-measure says so**
- _Created:_ `2026-12-07`
- _Id:_ `6f21615c`

- _Decision:_ the Owner, 2:33 pm CT 2026-12-07 ("yes, agreed on both"), on `project-manager.ARC`'s proposal. This
  unit's draft starts once `git-read-reuse`'s task list is finalized, designed on that unit's spec, not after it lands.
  Its build follows `git-read-reuse`'s landing. That unit's landing re-measure now decides whether this build goes
  ahead, no longer when design starts. The goal is a green `main` without raised timeouts: after
  `cutover-tracked-state-removal` deletes the import suites, about 129 store-suite timeouts a night remain on Windows
  (CI run `47789551373`), which `git-read-reuse`'s per-item reads and shared fixtures reduce first.

- _Inputs:_ `56c3c8fa` (the persistent ref-update session, its six conditions and two probes) with the entries
  already here. The design stays clear of `git-read-reuse`'s build in the store's read loops and `RefOperationScope`.

- _Captured during:_ `project-manager.ARC`, 2026-12-07.

### `[ ]` **Measure `arc.identity` and store-listing repeats in this unit's build decision**
- _Created:_ `2026-12-07`
- _Id:_ `83957ea2`

- _Observation:_ `git-read-reuse`'s create-spec counter (baseline at `main` `00c64171`) found repeats its design
  leaves alone. Its memo trigger counts only repeats a command-scoped memo could serve: object reads by full ID, and
  common-dir, git-dir, toplevel and version. In `review-status-base-movement`, `arc.identity` repeats are 5.7% of
  starts and store listings 6.4%, both outside that class. The `arc.identity` memo was declined there, leaving it to
  this unit's decision.

- _Approach:_ at `git-read-reuse`'s landing re-measure, which decides whether this unit is built, count both shares
  per command with that unit's counter, beside the ref-transaction shares in `56c3c8fa`. Then design sharing for
  them, or decline it with the figures.

- _Captured during:_ `project-manager.ARC`, from `create-spec.GRR`'s report, 2026-12-07.

### `[ ]` **Consider a per-repository write epoch for sharing review listings across calls**
- _Created:_ `2026-12-07`
- _Id:_ `65f7ae1d`

- _Observation:_ `git-read-reuse`'s spec review (pass 1, 2026-12-07) dropped its review-port held outcomes listing.
  Invalidating on writes through the ports misses review records committed straight to the store:
  `native-review-successor` and `native-terminus-persistence` commit through `store.batch` and `store.write`. The
  response port is 5.6% of `review-status-base-movement`'s starts (582 listings plus 1,164 identity `config` reads),
  with about 4.9% saveable, and 0% of `pre-publication-delta`'s. The alternative it named is a per-repository write
  epoch: a counter that every mutating store operation and every review-lock acquisition advances. That needs a sweep
  of every writer of `refs/arc`.

- _Approach:_ weigh the epoch in this unit's build decision, with `83957ea2` (the `arc.identity` and store-listing
  shares) and `56c3c8fa` (the ref-update session). All three are sharing across calls, bounded by writes and locks.
  Measure the shares with `git-read-reuse`'s counter at its landing re-measure.

- _Captured during:_ `project-manager.ARC`, from `create-spec.GRR`'s report, 2026-12-07.

### `[ ]` **Own command speed: fold in `session-init-performance` and a command-latency gate, against the Owner's bar**
- _Created:_ `2026-12-08`
- _Id:_ `6721746c`

- _Decision:_ the Owner, 7:16 am CT 2026-12-08 ("1 2 and 3) yes, agreed"), on `project-manager.ARC`'s proposal of
  7:07 am. Fold `session-init-performance` (P1, planned since 2026-08: one invocation-scoped repository snapshot for
  session-init) into this unit's draft, together with a command-latency gate, so that one design owns keeping ARC's
  commands fast. The bar: session-init at most 2 s; other read commands at most 1 s; a write's projection fan-out
  within its existing 750 ms budget (`tenFileFanOut` in `lib/store/projection/timings.ts`). This unit's draft still
  starts once `git-read-reuse`'s task list is finalized (Owner, 2026-12-07).

- _Observation:_ measured 2026-12-08 in the primary checkout (13 checkouts, no current unit): `arc --version`
  0.2 s; `arc inbox personal` 0.6 s, 19 Git processes; `arc status` 1.0 s, 30; `arc status --project` 2.2 s, 88;
  `arc status --session-init` 7.6–8.7 s, 448. Each write's fan-out median is 1.48 s. Session-init grows with the
  store: its alias loop looks up every hyphenated word in the unit's records, and revalidation reads each lifecycle
  record (`git-read-reuse`'s phase 1 batches both). Nothing fails when a command gets slower, so each landing can add
  cost unnoticed.

- _Approach:_ take `session-init-performance`'s draft and inbound (`83ab318b`) as inputs. Base the gate on
  `git-read-reuse`'s spawn counter: Git starts and wall time per command on a fixture with several checkouts and a
  realistic store, failing past the bar. Weigh `56c3c8fa`, `83957ea2` and `65f7ae1d` against what remains after
  `git-read-reuse` lands. The write fan-out's attribution (`199f0f58`, `c4d866c7`) runs first as an Errand on
  `primary.ARC`'s queue; take its findings as given.

- _Captured during:_ `project-manager.ARC`, 2026-12-08.

### `[ ]` **Share one store snapshot capture between listings at the same version**
- _Created:_ `2026-12-08`
- _Id:_ `915f593c`

- _Observation:_ projection view selection runs two listings in parallel at one anchor version (`work-item/meta` and
  `work-item/record`), and each captures the same 177-ref snapshot separately, about 130 ms apiece, serialized on the
  batch reader, before 115–190 ms of listing each. Any caller listing twice at one version pays the capture twice.

- _Approach:_ reuse a captured snapshot view, or the enumerated trees keyed by their object IDs, across listings at the
  same version within a process.

- _Files:_ `lib/store/ref/snapshot-read.ts`, `lib/store/ref/batch-read.ts`.

- _Captured during:_ the `write-fan-out-attribution` Errand (`199f0f58`), whose fan-out fix stops view selection from
  reading the whole inventory on owner re-plans; probe evidence in `runs/write-fan-out-attribution/FINDINGS.md`,
  cause 2.

### `[ ]` **Decide a command-scoped memo for repeated immutable Git reads**
- _Shapes:_ `` § Decision point — the call made at `git-read-reuse`'s landing re-measure. ``
- _Created:_ `2026-12-08`
- _Id:_ `ebece4b5`

- _Observation:_ `git-read-reuse` dropped its seam-memo trigger with the Candidate readers it was measured on (Owner,
  2026-12-08, 9:03 am CT). The trigger read: after the reader fixes, if servable repeats (identical successful reads a
  command-scoped memo could serve) exceed 10% of starts in `pre-publication-delta.test.ts` or
  `review-status-base-movement.test.ts`, design a memo scoped to one invocation that admits calls only through an
  allowlist of execution options. At `00c64171`, before any fix, they were 24.8% and 26.7%; repeats no memo could
  serve were 19.7% and 28.4%, and concurrent duplicates 1.1% and 0.2%. `review-orchestration-right-sizing` deletes the
  Candidate code those suites exercise, so a measure belongs on what replaces them.

- _Approach:_ A constraint any memo must meet, reproduced in `git-read-reuse`'s task-list review: exact object IDs
  alone do not make an answer stable within a command. A configured refspec that maps a fetched ref into
  `refs/replace/` lets the command's own fetch change the same commit ID's `^{tree}`, so a memo drops object answers
  at the command's own fetches, reads with replace refs disabled, or accepts that staleness explicitly. While a review
  lock is held, no answer read before it is served and none read under it is kept. A read fed on standard input was
  never counted as a repeat.


- _Captured during:_ `git-read-reuse`'s task-list review.

