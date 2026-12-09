# Draft: Test-Cost Budgets

- **Origin:** [internal]. Split from `test-suite-contention-hardening` at its draft-design on 2026-12-09, approved by
  the Owner at 7:20 am CT; its inbound entries were folded below at that unit's planning pass.
- **Purpose:** Make test-cost budgets measure what they claim, hold against re-baselining, and reach a session that
  acts on a breach.
- **Cohort:** `test-suite-health`. Read the cohort's shared premise: the hosted timeouts come mostly from limits sized
  for Linux and macOS, not from contention.
- **Readiness:** rough. The concern and its evidence are here; nothing is designed yet.

---

## Test-cost budgets and shard balance

- **Purpose:** Make test-cost budgets measure a sharded job as a whole, hold against re-baselining, and send a breach
  to a session that acts on it, and even out when shards finish. Because case limits are hang detectors, this is where
  a stage getting slower surfaces.
- **From:** `test-suite-contention-hardening`'s split, 2026-12-09.
- **Order:** ranks right behind `test-suite-contention-hardening`. `guidance.ARC`'s queue item 6 (`7a8c7956` with
  `33f18746`) shards a `portability_files` dispatch by measured duration and gives the job a time limit; whichever
  lands second re-reads `525f76af` and `b29e4eca`.

### Folded inbound entries

#### `3ccc36b7` Keep an over-budget test-cost run from clearing by re-baselining

- _Shapes:_ `Purpose, which widens at this work unit's first planning pass from reliability under contention to suite`
- _Created:_ `2026-10-24`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24); split from "Promote
  `test-suite-contention-hardening` from provisional to planned", whose promotion ran at the same drain, ahead of the
  Commitment Boundary's reproduction condition (Owner, 2026-10-21).

  cost as well (Owner, 2026-10-24): how the budget record holds, beside this buffer's "Budget a sharded CI job as a
  whole, not each shard index".

- _Process gap (`storage-ref-backend` lessons, 2026-10-22):_ the spec's cost bound was exceeded and then retired rather
  than escalated. Three mechanics let it pass unseen. `arc check` never compares a run against `test-cost-budgets.json`.
  The CI "Report test budget" step compares, but it is advisory — it exits successfully on an overage — and runs only on
  pull requests, `main`, dispatch, and schedule. And re-baselining is an ordinary commit: two `chore(test-cost):`
  commits moved the local integration row from 167,261 ms to 697,900 ms and cleared the signal. The design-arm stop that
  retired the bound is a separate Errand (`amend-design`, 2026-10-22).

- _Idioms to weigh:_ a ratchet over the budget record, as `eslint-suppressions.json` already is — never re-baseline to
  clear an overage, and a raise is an Owner decision stated in consequence terms, such as gate minutes for later work; a
  comparison wherever a whole tier already runs (the merge gate, the integration run before first push), alerting on a
  per-change delta; a per-file ceiling flagged in every run's output, the cheap form of test size classes; and an agreed
  exhaustion policy (pay down before adding cost, or raise explicitly) so the call is not made fresh under pressure.

- _Captured during:_ storage-ref-backend verification preparation, 2026-10-21; the process gap from triage of its
  process lessons, 2026-10-22.

#### `525f76af` Budget a sharded CI job as a whole, not each shard index

- _Shapes:_ `Purpose, which widens at this work unit's first planning pass from reliability under contention to suite`
- _Created:_ `2026-10-24`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24).

  cost as well (Owner, 2026-10-24): CI shard-wall spread and the test-cost budget report; this adds how a CI-job row
  identifies what it measures.

- _Observation:_ each CI-job row in `packages/arc-framework/test-cost-budgets.json` is keyed to a shard index (`unit-N`,
  `integration-N`, `store-N`, `e2e-N`), while the heavy-first assignment rebalances from the durations each full run
  saves, so a row compares a different set of files on every run. A baseline taken from its run's lightest shard then
  warns on most later runs without any growth, which defeats the report's purpose of flagging growth.

- _Evidence:_ in `storage-ref-backend`'s full dispatches `39888971367`, `39891553294`, and `39892668498` (2026-10-22),
  integration-2 ran 9, 48, and 52 s over its budget and e2e-3 22, 42, and 11 s; both baselines were the lightest shard
  of dispatch `39871608329`. Integration-2 held 150 different files across the two runs at `916ee8d11`, and at
  `7b5b5fac6` ran the same 106 files in 242.5 s and in 335.5 s. The new `store-1` to `store-4` rows inherit it, store-2
  at a 311,997 ms baseline. `notes-storage-ref-backend.md` § A33, Rows keyed to a shard, records it.

- _Approach:_ budget each sharded job by its slowest shard, or by its summed time, rather than each index; weigh hosted
  runner variance, 1.38–1.67× on identical work, against the 35% allowance either way.

- _Captured during:_ `storage-ref-backend` Task 18.R3.b, 2026-10-22.

#### `54b6b816` Make a check stage's time-budget breach reach a session that acts on it

- _Shapes:_ `the buffered "Keep an over-budget test-cost run from clearing by re-baselining" and "Budget a sharded CI job`
- _Created:_ `2026-11-16`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).

  as a whole, not each shard index".

- _Observation:_ `packages/arc-framework/test-cost-budgets.json` budgets each CI test tier (a baseline plus a 35%
  allowance), and `ci-budget.ts` reports a breach only as a `::warning` in the run summary, which no session reads.
  Nothing budgets the Windows/macOS pair or the local gates. In `projection-worktrees`' checkout from 2026-11-12 to
  11-16, Windows shard 2 ran 32–42 minutes against 11–24 for the others (43611475356, 43879215265), and a local
  `test:integration` run took a median 16 minutes; both surfaced only in a manual review. The Owner endorsed a fixed
  budget per stage, where a breach sends an agent to bring the stage back under it (2026-11-16).

- _Approach:_ give each stage a budget (commit, push and merge gates, a pull request's run, each pair shard), read
  against durations already recorded (CI's duration artifacts, arc-offload's run records), and surface a breach where
  a session acts on it, such as session-init's status or the inbox drain, as a ready Errand with its run IDs. The
  budget values are the Owner's. Neighbor: this unit's capture on budgeting a sharded job by its slowest shard.

- _Captured during:_ `project-manager.ARC`, from a quote on validation tiers the Owner shared, 2026-11-16.

#### `b29e4eca` Even out CI shard walls that spread 150–170 s within one run

- _Shapes:_ `§ Direction, contention-aware CI scheduling: how shards finish together within one CI run.`
- _Created:_ `2026-10-24`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24); the residual of "Measure where a heavy check
  run's wall clock goes, and pick which machine runs it first", whose machine-placement question closed with no change.

- _Result (2026-10-20):_ measured at one head, `b83a37f45`. Through the gate commands the quiet VM (5 workers) took 34 s
  for unit and 415 s for integration, and this host (8 workers, the local ceiling) 35 s and 391 s; per test this host is
  about 1.5x slower than the VM. VM-first placement stands, and the 7.4 and 9.6 min remote times were contention. At 12
  workers the integration tier takes 292 s against 167 s on 2026-10-07, at 0.98 parallel efficiency. It is mostly
  growth: 136 new files carry 1,245 s, while the 165 files Git left unchanged rose 9% in summed time (875 s to 956 s,
  median ratio 1.15), and no slowest file gates the tier any longer. The E2E slowdown on unchanged files is `arc init`'s
  editor-document provisioning, a separate concern from placement. Left for this target: no placement change, and CI
  shard walls that spread 150-170 s within one run.

- _Result evidence:_ the `wallclock-vm-vs-local-2026-10-20` investigation, kept outside the repository (`findings.md`,
  `summary.txt`, per-file JSON, the CI duration input of run 39526154546).

- _Captured during:_ the `candidate-applicability-merge-base` Errand, 2026-10-20, after two concurrent remote runs took
  about ten minutes each.

#### `e089c239` Size local store shards to the machines they run on

- _Split 2026-12-09:_ shard sizes by each machine's speed and start time, and a queue shared across placements, went
  to arc-homelab's backlog through `project-manager.HL`; ARC keeps where a local gate's shard durations come from.
- _Shapes:_ `§ Direction, contention-aware scheduling — where a local gate's shard durations come from, and whether`
- _Created:_ `2026-10-30`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-30).

  shards size to each placement or placements pull from a shared queue.

- _Observation:_ A local gate holds no duration file, so the store partitioner splits by its fallback estimates into
  near-equal file counts. On the idle-pool distributed merge gates in `distributed-check-shards`' Phase 6 study, the
  four shards executed in 305–309 s (local), 323–324 s (m5-air), 391–396 s (m4-mini) and 444–449 s (m2-mini), and
  m2-mini started about 135 s late after its upload. Its 595–599 s placement set the gate's critical path while local
  finished almost five minutes earlier.

- _Approach:_ Decide where a local gate's durations come from (CI's duration artifact, or per-file times recorded
  locally) and whether shard sizes should account for each placement's speed and start time, or placements should
  instead pull files from a shared queue. Either of the last two changes native partitioning, which
  `distributed-check-shards` excludes.

- _Captured during:_ reading `distributed-check-shards`' Phase 6 measurements, 2026-10-30.

---
