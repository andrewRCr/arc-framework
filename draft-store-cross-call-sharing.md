# Draft: Store Cross-Call Sharing

- **Origin:** [internal] — split out of `store-operation-git-access` at its draft-design (2026-10-29), and minted at
  the 2026-10-30 housekeep drain from the `USER-INBOX § Work Unit` capture of that split. Re-chartered 2026-12-08: this
  unit owns ARC's command speed and folds in `session-init-performance` (inbound `6721746c`).
- **Purpose:** Keep ARC's commands inside a stated latency bar. Share what one command reads from the store across
  its store calls, and add a check that fails when a command gets slower. The sharing across ref-store calls this unit
  was minted for (Git configuration answers, object readers, a ref-update session) is its second part, decided at
  `git-read-reuse`'s landing re-measure.
- **Commitment:** planned, P2, Heavy: a command-wide read session with its freshness rules, and a latency check that
  holds on shared runners, are design to author, composed from shipped parts. Depends on `store-operation-git-access`
  (landed); designed on `spec-git-read-reuse.md`.
- **Readiness:** rough. The evidence is taken and the directions are leanings. Four decisions are open (§ Open
  decisions), and no mechanism is elaborated until they are answered.

---

## Problem / Motivation

### The bar and where commands stand

The bar (inbound `6721746c`): session start at most 2 s, other read commands at most 1 s, and a write's projection
fan-out within its 750 ms budget (`tenFileFanOut` in `projectionPerformanceBounds`, which is Linux's row: the same
function gives Windows 6,000 ms and macOS 2,800 ms). Nothing fails today when a command gets slower.

Measured 2026-12-08 at `a6cb1bece0` with the built CLI: wall time over two or three runs, and Git processes counted
from Git's own trace (`GIT_TRACE2_EVENT`, top-level processes). Linux, Git 2.55.0, 20 registered checkouts, 448 refs
under `refs/arc/` (202 outside `refs/arc/history/`). Load average was 0.6–2.4 for the first six rows of the first
column and 4.7–6.8 for the rest.

| Command                            | This unit's checkout (a current unit) | Primary checkout (no current unit) | Bar |
| ---------------------------------- | ------------------------------------- | ---------------------------------- | --- |
| `arc --version`                    | 0.20 s, 0 starts                      | —                                  | —   |
| `arc inbox personal`               | 0.47 s, 19                            | 0.49 s, 19                         | 1 s |
| `arc status --json`                | 1.16 s, 44                            | 0.83–0.92 s, 30                    | 1 s |
| `arc status --project`             | 2.1–2.2 s, 87                         | 2.0 s, 86                          | 1 s |
| `arc locus`                        | 2.9–4.1 s, 112                        | 2.7–2.8 s, 108                     | 1 s |
| `arc status --session-init --json` | 22.5–22.8 s, 1,995                    | 9.2–9.4 s, 521                     | 2 s |
| `arc agenda session-init --json`   | 26.0–27.2 s, 1,998                    | 9.3 s, 521                         | 2 s |

- Sessions start through `arc agenda session-init`, which runs the same probes. A checkout with a current work unit is
  the common case and costs more than twice the primary.
- These figures are not comparable with `spec-git-read-reuse.md`'s 2,564 starts at `00c64171` or `6721746c`'s 448 in
  the primary: head, checkout and the current unit's records differ. The work-unit column grows with this unit's own
  records, which were 22 KB when measured.

### Where session start spends its time

One CPU profile of `arc status --session-init --json` in this unit's checkout, 21.2 s:

- 6.0 s inside Node's `spawn`, which blocks while it starts a process: about 3 ms for each of 1,993 starts.
- 5.5 s idle, waiting for Git.
- 9.6 s of the CLI's own work, most of it decoding what Git returned: `decodeArchiveFolder` and `parseRefMetadata`
  2.3 s, `lookupCapturedRefTrees` matching 1.3 s, schema parsing 1.2 s.

So process starts are about half the cost and decoding the same captures again is the other half. A design that only
removes Git processes leaves the decoding.

A spawn record of the same command attributes its 1,993 starts by caller:

| Starts | Caller                                                                                                   |
| -----: | -------------------------------------------------------------------------------------------------------- |
|    819 | Tip listings under `artifactAliasTransitions`, one lookup per alias candidate.                           |
|    353 | `revalidateLifecycleRecords`: 177 tip listings and 176 batch readers, one read per acquired record.      |
|    222 | The store pull (`probeStoreUserPull`): one `fetch` and 206 `readSyncRefs` captures, 197 of them per ref. |
|     96 | `readTerminalReferenceAliases`' history walks: 32 listings and 64 `rev-list`.                            |
|   ~125 | Tip listings from about 90 other store operations, each its own `withRefOperation`.                      |
|   ~330 | `cat-file --batch` readers (`NativeBatchReader`) those operations open, one per operation.               |
|     23 | `git worktree list` under `scanRegisteredWorktrees`, 14 of them one per unit in `deriveStoreInFlight`.   |
|     28 | `findTrackedStateRoots`: 22 from the fan-out's visits to 11 checkouts, two starts a visit.               |

- **What `git-read-reuse` takes.** Its phase 1 batches the first two rows: about 1,170 of the 1,995 starts here, and
  about 9.7 of the 21 s by the spans those loops occupy. In the primary there is no alias loop, so it takes about 350
  of 521 starts.
- **What remains, estimated from this one traced run and to be re-measured at its landing:** about 820 starts and
  10 s or more in a work-unit checkout, and about 170 starts in the primary. Session start stays several times over
  2 s after `git-read-reuse` lands, whatever its Windows re-measure says.
- **Repeated whole-store reads.** `listLifecycleIndex` runs eight times in one session start, from
  `deriveStoreInFlight`, `findMarkerlessWorkUnitCheckouts`, `readPausedWork`, `runStaleWorktreeSweep` and the current
  unit's reconcile, and each run takes its own tip listing and decodes the listing again. Fourteen
  `readClaimedWorkUnit` lookups run, each with its own tip listing.
- **The pull is not a read.** `mergeRefSets` calls `mergeCapturedSyncRef` for every incoming ref, and each call takes
  `withRefLocks` and a `readSyncRefs` capture before it finds the ref unchanged. A pull that changes nothing takes one
  lock and one capture per ref, 197 here. Its two remote round trips (`ls-remote` 0.27 s, `fetch` 0.28 s) are a fixed
  0.55 s of a 2 s bar.

### Write fan-out

From the `write-fan-out-attribution` Errand's measurements (its fix is commit `5e1de017f7`, not on `main` at
`a6cb1bece0`):

- A one-record save's fan-out measured 649–696 ms, about 450 ms of it the claiming checkout re-planning from a
  whole-inventory read. With the fix it measured 254–309 ms.
- A meta write in an 18-checkout replica measured 661–717 ms with the fix. Each current sibling costs 20–33 ms, so
  fan-out grows with the number of current checkouts and passes 750 ms as they increase.
- View selection's two listings at one version each capture the same snapshot, about 130 ms apiece (inbound
  `915f593c`).
- `6721746c`'s "1.48 s median" is the advisory's recorded nine-sample median (`projectionTripwires`), not a measured
  write.

### Store-suite cost (this unit's first charter)

- _Observation:_ `store-operation-git-access` gives every public store call one operation scope: a shared object
  reader per bound repository, and the parsed answers of its configuration and remote-transport lookup functions
  remembered within the call (one operation is one public call). Its first prototype (2026-10-29, at `f0606e2db`),
  which shared within a call with no refresh rules, cut the four sync-heavy store files' processes by 22–27%; the
  second (at `10d222dd6`), which implements the spec's refresh rules, by 14–25%. What repeats across calls remains:
  in those four files under the first prototype, `config`, `remote` and `ls-remote --get-url` still made 14,652 of
  89,905 processes (16%) and `cat-file` 4,104 (5%), against roughly 15% of store file time. The store suites now run
  on six shards (`9c3616655`), so that is about 1–1.3 min per store job, where four shards made it 1.5–2 min.
  Evidence: `spec-store-operation-git-access.md` § Prototype evidence and § Alternatives & Rationale (operation
  boundary); raw logs (`proto-origins/`) kept outside the repository.
- _Measured 2026-12-07 by `git-read-reuse`:_ in the store suites, identical configuration and remote reads that the
  shipped per-call scope does not already share are 1.8% of `store-ref-follow-copy-handoff`'s starts, 1.5% of
  `store-ref-copy-journal-exits`', and 8.2% of `store-ref-withdraw-entry-inverse`'s without `arc.identity`. The trace
  recorded no public-call or lock boundary, so the figure includes reads a held lock requires fresh.
- _The goal there_ is a green `main` without raised time limits: about 129 store-suite timeouts a night remained on
  hosted Windows (CI run `47789551373`) once the import suites left, and hosted Windows runs the store files at 4–12
  times their Linux time (inbound `7086b310`).

## Alternatives

Leanings only. Each is elaborated after § Open decisions is answered.

### Reads within one command

- **A. One command-held read session (leaning).** The command composes its store once with a session that outlives
  a single call: one tip capture, one object reader, and decoded captures reused while the tips they were decoded from
  are unchanged. Probes that may see command-start state read through it; reads that exist to detect movement do not.
    - _It composes shipped parts._ `withRefOperation` already runs inside a supplied `operationScope` instead of
      opening its own. `storeAtVersion` pins `read` and `list` to one state version for the derived-locus probe.
      `readCapturedLookupTrees` reuses its decoded capture when the tip signature matches.
    - _It inherits `spec-git-read-reuse.md` § 1._ The holder is an explicit object whose lifetime is one command,
      never module state or an ambient context. Revalidation, movement checks, reads under a held lock and reads
      after the command's own writes stay fresh. The session is captured after the pull.
    - _It answers that spec's rejected alternative._ A command store that silently remembers its tip capture was
      declined there because every read would see command-start state. Here each probe opts in by name, and the
      design lists which probes take the session and which stay live.
    - _It must carry the batched reads._ Pinned views do not offer `readMany` or `lookupSlugs`, and that unit's
      counting tests fail a wrapper that falls back to per-item reads. The session view offers both, or the two loops
      route around it.
    - _It keeps typed degradation._ A failed shared capture surfaces in each probe that needed it, never as an empty
      or clean result (`draft-session-init-performance.md`'s direction).
    - _An object answer is not stable by its ID alone._ A configured refspec can map a fetched ref into
      `refs/replace/`, so the command's own fetch can change what an object ID reads as (inbound `ebece4b5`).
- **B. Fix each caller.** Batch or hoist each repeated read where it sits, as `git-read-reuse` does for its two
  loops. No new concept, but about 90 separate operations remain, each with its own listing, reader and decode, and
  nothing stops the next probe adding another.
- **C. A cache that outlives the command.** This is `query-cache`'s deferred design (its tripwire: "A read path
  exceeds its latency budget"), and `git-read-reuse`'s decision record says an answer is never reused across commands.
  Named here as what would meet the bar if A cannot; not designed here.

A's fixed floor is the CLI's own start (0.2 s) plus, at session start, the pull's two remote round trips (0.55 s).

### The pull at session start

- Skip the lock and capture for an incoming ref whose tip equals the captured local tip, keeping the locked re-check
  for every ref that differs (leaning, with inbound `6fc9f9d9`'s rule that each reuse site is confirmed in source).
- Leave the pull as it is and state the bar without it.

### The latency check

- **Compose the timing suites (leaning).** The `integration-timing` project (`store-ref-timing.test.ts`,
  `store-ref-projection-timing.test.ts`) already measures medians over repeated samples against per-platform bounds
  from `projectionPerformanceBounds`, on a calibrated runner. Add per-command cases on a fixture with several checkouts
  and a realistic store, one of them holding a current work unit.
- **Fail on starts, bound time by median.** A start count is exact on any runner, so it can fail a change that adds
  starts. Wall time needs repeated samples and a platform bound. The half of the cost that is decoding shows only in
  time, so the check needs both.
- **The counter.** `spec-git-read-reuse.md` § 5.1 keeps its counter as measurement tooling, not shipped code. A
  declared check needs a counter that ships; Git's trace alone gives the count without that unit's attribution.

### Sharing across store calls (the first charter)

- _Approach:_ Two shapes to weigh. A backend-instance-owned scope needs no caller change and so reaches the store
  suites; a caller-held scope through a contract handle reaches only callers that adopt it. Either supplies the scope
  through the spec's composition rule (§ 3.3: the coordinator opens a scope only when the context carries none) and
  inherits its maintenance rule (§ 5: a scope yields to maintenance on its instance and never blocks it). Objects and
  listed trees are addressed by object ID and need only the spec's lifetime rules: readers close before a `fetch`,
  `maintenance` or `gc`, at a rename or removal of a store directory, before a nested public call, and at a restart;
  objects keep each site's lock rule, a reader crossing a lock only where the locked work re-checks the tips it builds
  on; and a missing answer through a separate store checks the store directory without a process, repeating the read
  without the reader when the directory is gone (§ 4.8). Tips are already shareable across calls through `version()`
  and `asOf`. Configuration is the real design: notice another process's configuration write between calls (Git
  writes configuration by lockfile rename; includes, conditional includes and environment-supplied configuration
  complicate any check), and keep the spec's lock rule (under a lock, only answers read since the newest held lock
  was taken are served) and its invariant that push admission re-reads designation and transport under the
  comparison lock (§ 7.4). A long-lived reader must also never keep a finished command alive.
- _What changed:_ `spec-git-read-reuse.md` § 1 holds a reused answer in an object that lives one command or less. A
  backend-instance-owned scope can outlive a command, so under that rule the caller-held shape is the one left, and it
  is the command-held read session above. It reaches commands. It does not reach the store suites, whose tests call
  the store one public call at a time. The suites' remaining levers sit inside one operation: the ref-update session
  (inbound `56c3c8fa`) and sync-ref capture reuse (inbound `6fc9f9d9`).
- _Windows:_ A probe on Git 2.56.0.windows.2 (2026-10-30) found that an open `cat-file --batch` reader stopped neither a
  repack's removal of its pack nor a rename of its store directory, and that maintenance a fetch triggers runs in the
  foreground (spec § 4.2). Git's Windows behavior at ARC's floor (2.53.0, up from 2.47 by a 2026-10-31 decision) is
  untested. Maintenance outside the backend instance, in another process or another instance in the same one, gets no
  wait against a scope's reader (spec § Cross-cutting Considerations), and a reader kept across calls widens that
  window.
- _Decision point:_ at `git-read-reuse`'s landing re-measure, withdraw's cross-call configuration repeats are measured
  with public-call and lock boundaries, and this part is scheduled or closed on the numbers (decided 2026-12-07,
  12:11 pm CT). The same decision covers one `update-ref --stdin` process per store operation, moved here from
  `git-read-reuse` (2026-12-07, 12:33 pm CT); its conditions, unresolved behaviors and probes are inbound `56c3c8fa`.

## Unknowns and Assumptions

### Open decisions

1. **What the 2 s bar covers.** Whether session start's 2 s includes the remote pull; which platform it is stated for,
   and how the others scale; and at what checkout count and store size it must hold.
2. **Which commands the bar binds.** `arc agenda session-init` is what sessions run. `arc locus` (2.7–4.1 s) and
   `arc status --project` (2.0–2.2 s) are reads over the 1 s bar that `6721746c`'s table does not list.
3. **What the go/no-go gates.** The landing re-measure answers a Windows suite-timeout question. The latency part's
   case does not rest on it: session start is over the bar before and after `git-read-reuse`.
4. **The boundary.** The charter holds two concerns with separate evidence, risk and go/no-go: command latency (the
   read session, the pull, fan-out, the check) and store-suite cost (the ref-update session, capture reuse,
   configuration across calls, with `56c3c8fa`'s Windows probes unrun). Built together they forecast more than six
   task-list phases, which is this project's mark for returning the boundary decision.

### Unmeasured

- Every figure above is Linux. Hosted Windows and macOS are unmeasured for commands.
- What remains after `git-read-reuse` lands is an estimate from one traced run.
- How the costs grow with checkouts and with the store: `spec-git-read-reuse.md` § 5.5's fixture varies work units
  (20 and 200) and has no checkout-count dimension.
- Which review listings outlive `review-orchestration-right-sizing`'s cut (inbound `65f7ae1d`).

### Inbound entries, leaning dispositions

Decided at the planning pass over the inbound list, not here.

| Entry      | Leaning                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------- |
| `6721746c` | Fold: it is this draft's charter.                                                                 |
| `6f21615c` | Fold: timing and the go/no-go, restated per part under decision 3.                                |
| `915f593c` | Fold into the read session: one capture for listings at one version.                              |
| `ebece4b5` | Fold: the read session is the command-scoped memo, under its replace-ref and review-lock rules.   |
| `6fc9f9d9` | Fold: the pull's per-ref captures are a command-latency item; the rest stays with the first part. |
| `83957ea2` | Fold as a measurement: per-command `arc.identity` and listing repeats at the re-measure.          |
| `7086b310` | Fold as a measurement duty: a Windows figure beside each Linux saving.                            |
| `56c3c8fa` | Stays with the first charter's decision; follows decision 4.                                      |
| `65f7ae1d` | Open until right-sizing's design says what outlives its cut.                                      |
| `fcd78bcf` | Check against `spec-git-read-reuse.md` § 3.2, which takes the push URL; close if met.             |
| `83ab318b` | In `session-init-performance`'s list: the compaction seed reads through the same session.         |

## Scope boundary (Won't Do)

- Nothing `git-read-reuse` builds: the batched point reads and the two reconcile loops, the Markdown fix's directory
  resolution, the push-URL read, the follow and copy fixtures.
- No sharing on the review and Candidate paths: `arc review local prepare`, `attest`, the Candidate readers and
  movement checks. `review-orchestration-right-sizing` deletes the Candidate record and holds those measured repeats.
- No answer kept across commands and no persisted cache. That is `query-cache`.
- No raised test time limit. `test-suite-contention-hardening` holds the residue.
- `session-init-performance`'s notes items stay with `seam-locus`.
- No paid runner: the check runs on what CI already has, or locally.
- The latency bar is a default with an explicit override, not an invariant.

Dependencies: designed on `spec-git-read-reuse.md`; built after `git-read-reuse` lands.

## Continuity

- **Resolved:** the measured baseline and its attribution; that session start stays over the bar after
  `git-read-reuse`; that half its cost is in-process decoding; that the pull takes a lock and a capture per ref.
- **Open:** the four decisions above; the read session's membership (which probes read through it); the check's
  fixture, bounds and noise handling; the per-command table of expected savings.
- **Next:** take the answers to the four decisions, then shape the read session against the session-start probes and
  the check against the timing suites.

---
