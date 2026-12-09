# Draft: Test-Suite Contention Hardening

- **Origin:** [internal]. First drafted 2026-08-10 from repeated full-suite failures; re-planned on 2026-12-09 from the
  timeout residue left after `git-read-reuse` (#1487), as the Owner directed on 2026-12-08 at 3:47 pm CT.
- **Purpose:** Make `main`'s whole suite run on hosted Windows and macOS without timeouts, by deriving each case's time
  limit per platform from measured hosted durations. The timeouts come mostly from limits sized for Linux and macOS,
  not from contention between concurrent runs (§ Problem / Motivation).
- **Readiness:** rough. The boundary, the role of a limit and the order with neighbors are decided; the derivation
  itself is open (§ Hosted time limits).

---

## Problem / Motivation

The goal (Owner, 2026-12-03): "we need this reliable". Hosted Windows fails many of `main`'s whole-suite cases each
night, and timeouts are most of the night-to-night flakiness, so sessions work around red runs instead of trusting
them.

### The residue after `git-read-reuse`

- **Handed over** by `ci-cross-platform-hardening` from nightly run `48270535003` (`326ec46d5b`, 2026-12-09, the first
  with #1487): 187 Windows cases in 51 files and 10 macOS cases in 5 files that end at a time limit. A time limit here
  is a case limit (Vitest reports it as `STACK_TRACE_ERROR`, not "timed out"), a hook limit, or a helper's own process
  limit. That unit keeps 27 Windows cases that failed a non-timeout assertion the night before; they come here only if
  they still time out after its fix.
- **Five nights, counted one way** (Windows; the import suites `cutover-tracked-state-removal` deleted are left out;
  runs `47503573614`, `47632426717`, `47789551373`, `48028489830`, `48270535003`):

| Class                             | 12-05 | 12-06 | 12-07 | 12-08 | 12-09, after #1487 |
| --------------------------------- | ----: | ----: | ----: | ----: | -----------------: |
| Store suites                      |   109 |   135 |   130 |   129 |                114 |
| Review, candidate and lifecycle   |    52 |    48 |    47 |    63 |                 59 |
| Others                            |    60 |    66 |    52 |    49 |                 48 |
| `markdown-fix` (integration)      |    16 |    16 |    16 |     0 |                  0 |
| Total                             |   237 |   265 |   245 |   241 |                221 |

- **What #1487 moved.** One night cannot separate its effect from the nightly spread: the store class fell, but inside
  its earlier range. In #1487's two fixture files, `store-ref-follow-copy-handoff` and `store-ref-copy-journal-exits`,
  about 34 cases that timed out on 12-08 now fail a non-timeout assertion instead; in the first, that is a Windows
  path-escaping defect the timeouts had hidden, which `ci-cross-platform-hardening` keeps. So #1487 likely sped those
  cases up, and the store count understates its effect by up to about 34 cases. `markdown-fix`'s timeouts had cleared
  before #1487. The review and candidate class did not move: `git-read-reuse` left those paths to
  `review-orchestration-right-sizing`.

### What the measurements say about the cause

- Of 435 cases that timed out on at least one of the five nights, 90 time out every night and 336 on some nights.
- A case that times out on some nights uses a median 67% of its limit on its fastest passing night and 85% on its
  slowest.
- The same passing case varies across nights by a median 1.55× (1.93× at the 90th percentile).
- In the same run, hosted Windows takes a median 2.6× as long as macOS per case (4.0× at the 90th percentile; the store
  suites 2.8×).
- A case's duration over its own five-night median correlates 0.36 with the test time its shard carried that night,
  so shard load explains part of the spread, not most of it.

The limits were sized where cases run about 2.6× faster than on hosted Windows, and the nightly spread tips the cases
that sit near them. Contention between concurrent runs is not the main cause. The 90 cases that time out every night
end at their limit, so their Windows durations are unknown: deriving their limits needs a measurement with the limits
lifted.

## Boundary decision

`assess-boundary-fit` returned a cut-map, which `project-manager.ARC` checked on merit and the Owner approved at
7:20 am CT on 2026-12-09. The 26 inbound entries held four independent problems in separate code:

- hosted per-case limits: the test files, `CALL_LIMIT` and `nestedRunLimit` in `__tests__/helpers/call-limit.ts`, the
  Vitest projects' `testTimeout`, and CI's measurement; this unit;
- local gate admission and execution: `withLocalHeavyTestAdmission`, which CI bypasses; `local-gate-admission`;
- test selection by what a change reaches: the reach check; `test-selection-by-reach`;
- test-cost budgets and shard balance: `src/lib/test-cost/`, CI's report steps and the shard sequencer;
  `test-cost-budgets`.

One unit with phases would serve worse. Delivery is paused, so one unit is one pull request, and the timeout work
would wait on three surfaces that do nothing for it; landing them as separate deliverables of one unit needs the paused
delivery machinery. Each new unit holds its entries in scope, so nothing is dropped. What the project gives up is the
three running on this unit's clock: they arrive when `project-manager.ARC` ranks them active, `test-cost-budgets` right
behind this unit, `test-selection-by-reach` after `e61f3900` lands, and `local-gate-admission` with no wait. The four
sit in the cohort `test-suite-health`.

## Hosted time limits

This unit's own design.

### Decided

- **A limit is a hang detector** (Owner, 7:20 am CT 2026-12-09). Each case's limit is derived per platform from its
  measured hosted durations with a stated margin wide enough for the nightly spread, so a slow night changes a margin
  and not a verdict. A case whose passing time nears its limit is flagged to be split or sped up. A stage getting slower
  surfaces through `test-cost-budgets`, not through case limits.
- **Limits move only by derivation.** None is raised by hand or case by case (`6bd28353`; working-memory rule
  `2789f9f4` holds until this lands), and no over-budget run is cleared by re-baselining (`3ccc36b7`, in
  `test-cost-budgets`).
- **The review and candidate suites are derived now** with the rest (Owner, 7:20 am CT), rather than waiting for
  `review-orchestration-right-sizing`'s build; their limits are re-derived when that build rewrites those suites.
- **Store-suite order with `store-cross-call-sharing`.** This unit derives the store suites' limits now; that unit's
  read session then makes those cases cheaper, and the next derivation lowers their limits. Neither waits.
- **Assertions stay strict.** No loosened stderr or behavioral assertion stands in for a limit.
- **Free GitHub-hosted runners only** (Owner, 2026-11-16).

### Open

- Where the durations come from: the nightly reports, plus a measurement run with limits lifted so the cases that
  always time out get a real duration; how many nights one derivation reads.
- The margin and the derivation's form: per case or per file, per platform or a platform factor as `nestedRunLimit`
  applies to nested runs, and how the declared per-case literals (about 1,000 sites) give way to derived values.
- When limits are re-derived and what runs the derivation; how a limit near a fixed product deadline is handled
  (`cc741dc1`).
- The near-limit signal: what share of a limit flags a case, and where the flag surfaces.
- Shard composition: whether the store suites should stay off a runner while the lifecycle cases run (`bde1c40b`).
- Helper process limits beside case limits: `CALL_LIMIT`, `runScript`'s 10 s in the integrity script's tests, and the
  store writer's 60 s.

### Folded inbound entries

#### `6bd28353` Set test time limits from measured hosted durations, not case by case

- _Shapes:_ `§ Direction (timeout sizing from measured headroom with a documented margin)`
- _Created:_ `2026-12-03`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ time limits on subprocess-heavy integration and E2E cases are raised one case at a time after a
  hosted failure, and the next slow runner finds the next case. Of 31 CI runs from 2026-11-24 to 11-29, 15 failed
  their first attempt, 12 of them with a time-limit failure and 7 with nothing else: 19 cases, 27 hits, 16 of them in
  `review-fan-out-lifecycle.test.ts` and `candidate-lineage-settlement.e2e.test.ts`. One passing run took 27.5 s of
  a 30 s limit. On 2026-11-30, run 46448857992 failed four attempts in a row on one case in
  `session-init.e2e.test.ts` ("reopens substantial integration work to an exact task and recovers without stale
  Candidate authority") at 30.13 to 30.22 s of its 30 s limit, then passed on the fifth at 23.8 s; the same case took
  16.8, 19.6 and 22.6 s in three earlier passing runs. That shard's test time was about 1,810 to 1,830 s on the failing
  attempts against 1,440 to 1,500 s on passing ones.

- _Approach:_ read each case's duration from hosted runs over a period, set each limit from the observed spread with
  a stated margin, and record how the limits are re-derived, so a slow runner changes a margin and not a verdict.
  Decide whether a case whose passing time sits near its limit is split or sped up instead.

- _Further evidence:_ on 2026-12-08, on `cutover-notes-removal`'s branch, `save-relock.test.ts` › "takes in saves
  between acceptance and replacement or retains an unsettled guard (ongoing=true)" timed out on hosted Windows shard 7
  three times, at 31.6 to 32.1 s of its 30 s limit (run 48094205842's two attempts and run 48127661782). `main`'s
  nightly run 48028489830 passed it in 16.5 s, but `main`'s weekly targeted pair 47780256833, with the same
  seven-shard layout, passed it in 29.7 s, and the desktop's Windows side passed the whole suite at the branch's
  `6004ab6cc3`. The branch's only change on the case's path does less work. The Owner treated it as a case at its
  limit, not a regression. The same day, `candidate-lineage-settlement.e2e.test.ts` › "repeats the settlement pass
  without appending a second response" timed out at 30.1 s in run 48135430759 and passed on its rerun.

- _Captured during:_ `cutover-flip`'s integration and cutover window (Owner, 2026-11-29 and 2026-11-30).

#### `13ac8a2e` Hosted Windows whole-suite timeouts: about 390 cases a night, nearly all the night-to-night flakiness

- _Folded 2026-12-09:_ § Problem / Motivation's five-night count supersedes these counts.
- _Created:_ `2026-12-07`

- _Observation:_ `main`'s first three whole-suite nightlies on hosted Windows (CI runs `47503573614`,
  `47632426717`, `47789551373`) time out 193 cases in 43 files every night and 199 more in 74 files on some nights:
  199 of the 235 cases that change between nights, 129 of which flipped between two nights at the same head. Vitest's
  JSON report records each as `Error: STACK_TRACE_ERROR`, not "timed out"; the durations sit at the case limits (30,
  60, 90, 120 and 180 s). macOS times out 7 cases in 5 files, flaky only.
- _Approach:_ set limits from these measured hosted durations with `6bd28353`; the cause is Git process cost
  (`git-read-reuse`, inbound `190c857a` and `49384a59`, planned before this unit's turn), so re-measure after it lands
  before raising any limit. Count `STACK_TRACE_ERROR` as a timeout in any tooling that reads these reports.

- _Captured during:_ `project-manager.ARC`'s triage of the first nightlies, 2026-12-07 (Owner, 7:30 am CT: "ok,
  agreed"). `git-read-reuse`'s PM brief cites this entry.

#### `d662b4df` Corrected timeout accounting for `13ac8a2e`: about 280 a night, 187 Git-cost candidates after CTSR

- _Folded 2026-12-09:_ § Problem / Motivation's five-night count supersedes these counts.
- _Created:_ `2026-12-07`

- _Observation:_ read with `13ac8a2e`, whose title overstates the rate: 392 is the three-night union (193 steady +
  199 flaky), and one nightly times out about 280 Windows cases (283 in CI run `47789551373`). By caller, that
  night's 283 split into 177 in store suites (43 files), 52 in handler-heavy review, candidate and lifecycle files
  (14) and 54 in others (13; verify-integrity, markdown-fix, local-vitest-related and similar). 42 of the 177 are in
  the `store-ref-import-*` suites, which `cutover-tracked-state-removal` deletes with `lib/store/ref/import/`, so
  after it lands the Git-cost candidates are 187: 52 handler-file and 135 store-suite.
- _Where each goes:_ `git-read-reuse` (now "Git process cost", Heavy, P1; the Owner approved its direction at
  10:33 am and its revisions at 10:50 am CT 2026-12-07) takes the 187 through six phases, including test-side fixture
  reuse with `3bf958d7`, and predicts each phase's effect once Windows baselines are taken. The 54 others go to
  `ci-cross-platform-hardening`'s cause triage first. Store cases whose subject is a heavy migration may still exceed
  their limits after those phases; set those per file from measured hosted durations at the re-measure, and raise
  nothing before it.

- _Captured during:_ `project-manager.ARC`, from `draft-design.GRR`'s per-call traces, 2026-12-07.

#### `822f293f` Use `git-read-reuse`'s draft for the timeout split; `d662b4df`'s counts are superseded

- _Folded 2026-12-09:_ the pre-#1487 baseline; § Problem / Motivation measures against it.
- _Created:_ `2026-12-07`

- _Observation:_ read with `13ac8a2e` and `d662b4df`. `git-read-reuse`'s per-case traces corrected the split of CI
  run `47789551373`'s 283 Windows timeouts: 177 in store suites, of which 48 (not 42) leave with
  `cutover-tracked-state-removal`'s deletion of the import suites; 52 in handler-heavy files; 5 large-corpus
  `markdown-fix` cases, whose repeated Git directory resolution joins `git-read-reuse`'s phase 2; and 49 others,
  12 of them `markdown-fix`'s small cases, which go to `ci-cross-platform-hardening`'s cause triage. The Owner
  approved that draft's cut-back at about 1:25 pm CT 2026-12-07; its draft is the source for these counts from here.

- _Captured during:_ `project-manager.ARC`, from `draft-design.GRR`'s correction, 2026-12-07.

#### `bde1c40b` Hosted Windows runs the store setup chain at 6–8 times its desktop time beside the lifecycle cases

- _Created:_ `2026-12-04`

- _Observation:_ in `store-ref-init-designation.test.ts`, "names join when a clone lacks the published project
  identity, then reads it after joining" (60 s limit) timed out twice on hosted Windows on
  `adopter-install-authority`'s branch, at the limit plus teardown. In run `47239291548` its join step took 7.1 s, as
  on the desktop; the excess sat in the setup chain (publisher init with 72 `git` starts, store push with 44, commit
  and clone, CLI reload), which ran beside `review-status-base-movement`'s lifecycle cases (53–65 s each) on the same
  runner. Hosted ran init-only cases at about twice the desktop's time and the clone-and-join remainder at about 6–8
  times. `main`'s one hosted Windows sample passed at 59.9 s with teardown; hosted Windows has no other `main` data,
  since its schedule leaves the store suites out. The sibling "joins without minting a project ID" uses 74–89% of its
  60 s limit there; four other cases in the file run the same init, push and clone chain under 90 s limits.
- _Approach:_ evidence for `6bd28353`'s limits from measured hosted durations, and for keeping the store suites off a
  runner while the lifecycle cases run. Inbound `190c857a` and the join entry in `git-read-reuse` hold the per-start
  cost.

- _Captured during:_ `adopter-install-authority`, 2026-12-04; routed by `project-manager.ARC` (Owner, 8:25 am CT, in
  `process-task-loop.AIA`: "ask the PM - they already have a plan for this root issue, but see how this factors in").

#### `523d93ea` Re-derive the two join cases raised to 90 s by a one-time exception

- _Created:_ `2026-12-04`

- _Observation:_ `store-ref-init-designation.test.ts`'s "names join when a clone lacks the published project
  identity, then reads it after joining" and "joins without minting a project ID" went from 60 s to 90 s in
  `177436e815` on `adopter-install-authority`'s branch, matching the file's four other cases on the same init, push
  and clone chain. The Owner approved it at 8:30 am CT 2026-12-04 ("yes, as recommended - go ahead") as a one-time
  exception to working-memory rule `2789f9f4`, which still holds for every other case. The evidence is `bde1c40b`.
- _Approach:_ when `6bd28353` sets limits from measured hosted durations, re-derive these two with the rest rather
  than keeping 90 s as given.

- _Captured during:_ `adopter-install-authority`, 2026-12-04; routed by `project-manager.ARC` at that session's
  request.

#### `cc741dc1` Record a per-platform margin for a test near a fixed product deadline

- _Shapes:_ `§ Direction, timeout sizing with a documented safety margin.`
- _Created:_ `2026-10-28`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-28).

- _Observation:_ `storage-ref-backend`'s twenty-clone burst case ran 30 s on Linux and 350-383 s on hosted Windows,
  where one settle pull hit the 120 s sync deadline. The suite runs only in scheduled or dispatched portability, so
  the margin shows only when a dispatch is paid for, and Linux never shows it.

- _Approach:_ give a case near a fixed product deadline a recorded per-platform margin, or scale its concurrency to the
  runner.

- _Evidence:_ `fix-check-1/verification.md` § Windows discriminators, under
  `storage-ref-backend`'s review and measurement evidence (kept outside the repository), `verification/prepublication/`.

- _Captured during:_ triage of `storage-ref-backend`'s process lessons, 2026-10-24 (Owner-approved).

#### `c51313bb` Measure test headroom inside reused unit workers, not only in isolation

- _Shapes:_ `Direction — "Measure duration-to-timeout headroom across the suite" and the timeout-sizing`
- _Created:_ `2026-10-28`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-28).

  decision.

- _Observation:_ The repository inventory suite's 30-second setup hook timed out on intel-mbp in full `test:unit`
  run `0f7adf45ca124f81bc0f9dc93142e937` (one of two failed `test:unit` runs among eight there on 2026-10-27), while
  the same scan takes 6.8 seconds standalone on that runner. The run showed no host contention: CPU busy at most 39%
  of eight threads, CPU, memory and I/O pressure under 1%, 10.6 GB available. The unit project runs `isolate: false`,
  so the hook runs in a worker carrying earlier files' heap; garbage-collection pressure on this allocation-heavy scan
  is the suspected inflation, not a shown one. A budget sized from an isolated run misses it.

- _Approach:_ When measuring headroom, take in-suite durations from reused workers on the slowest eligible runner,
  then decide whether allocation-heavy suites belong in the isolated project, need worker recycling, or take a sized
  timeout. The scan itself was halved in parse work by `perf(command-input): parse each scanned module once`
  (standalone 6.8 to 4.8 seconds on intel-mbp); whether that keeps this hook under budget in a reused worker is
  unproven.

- _Second runner, 2026-10-28:_ A forced merge gate at head `8cad4cecf` ran `test:unit` (plan `c4aefc03`) on m4-mini
  beside that gate's `lint:ts` and `typecheck:test` plans, with no other work on the runner. Five cases exceeded the
  5,000 ms per-test timeout: `line-merge-api` (declaration transpile), `entry-merge`, `source-presentation`,
  `source-verify` and `local-example-inputs`. The plan's backend took 131.5 seconds, against 84 seconds for the same
  three-plan shape that morning. Per-plan worker counts against the runner's cores are unexamined; how much of the
  timeout pressure is three plans sharing one runner, rather than worker reuse, is unshown.

- _Third instance, 2026-10-28:_ a routed full `test:unit` run from `distributed-check-shards` failed one case of
  19,404: `local-example-inputs.test.ts` "keeps a probe's leading byte order mark in known runtime
  qualification", the first `qualifyNodeRuntime` call in its file, passed the 5,000 ms timeout while its five
  sibling cases took 0.7–1.7 s each. The whole file passes in 1.9 s locally. A cold first call (the first dynamic
  import of the check-runner example's runtime module) under full-suite load is the suspected cost, not a shown
  one. The log is `test%3Aunit.5b6708d1-d2b8-4fd8-a8b5-245b535fb08e.log` under that work unit's private Git
  directory, in `arc-checks/` (checkout-local).

- _Captured during:_ Errand `inventory-scan-setup-timeout`, 2026-10-27; the residual after its scan fix.

#### `be0aa18d` Make the end-to-end subprocess budget tolerant of a loaded machine

- _Checked 2026-12-09:_ the helpers' fixed subprocess budget is now `CALL_LIMIT`, 30,000 ms in
  `__tests__/helpers/call-limit.ts`, not 10,000 ms. What remains is the per-test limits on a loaded machine.
- _Created:_ `2026-09-30`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: test-suite-contention-hardening`), housekeep drain (2026-09-30);
  captured during `local-ci-capacity-qualification` Task 3.3, 2026-09-08.
- _Observation:_ `__tests__/e2e/helpers.ts` kills a spawned CLI after a fixed 10 000 ms and the tests assert it did
  not time out; `command-input-no-input.e2e.test.ts` alone passes that budget at twelve call sites. The subprocesses
  finish in roughly 5.6 s at rest, so the margin is about 2x. Measured on the Mac mini guest: two of 36 jobs failed
  the assertion when three anchors ran concurrently (1.90x slowdown, implying ~10.6 s), while 13 solo, 8 two-slot,
  and 16 four-slot jobs passed. The CLI behaved correctly in every failure — right stderr, right exit code — only
  slowly.
- _Observation:_ not currently reached in CI. Every failed job across the last 120 workflow runs was checked on both
  routes and none carries the signature; hosted gives each job a dedicated machine. It becomes reachable the moment
  several jobs share one host, which is exactly what a local runner does.
- _Approach:_ settle a load-relative or environment-scaled budget that keeps the prompt-termination guard while
  removing machine-load fragility, including whether other suite wall-clock assumptions share the exposure. A
  simple unconditional increase would weaken the guard it is meant to preserve.
- _Observation:_ blocks nothing today, but it is what caps the Mac mini at two runner slots rather than three — a
  9.4 percent throughput difference — so it has a concrete payoff if the local runner ships.
- _Follow-up evidence:_ PR #588's first E2E shard-3 run timed out after 30 seconds in
  `errand.e2e.test.ts`'s foreign-generation promotion test while the self-hosted runner was loaded. The complete
  file passed locally (47 tests in 77.38 seconds), and the unchanged shard passed on its one-job rerun (5m05s).
  This exposes the same load-relative fragility at Vitest's per-test budget, not only the helper's 10-second
  subprocess budget, and should be included when auditing other fixed wall-clock assumptions.
- _Additional evidence captured during:_ `recover-integration-context-across-staged-archive-sweep` Errand,
  PR #588, 2026-09-10.

#### `edd3e5b5` Windows test cleanup fails with EBUSY or EPERM after timeouts and on random cases

- _Split 2026-12-09:_ the cleanup failures went to `ci-cross-platform-hardening` as its inbound `3ebac08b`; the
  timeouts stay here, in the measured residue.
- _Shapes:_ `Direction, the audit of non-timeout failures for temp-tree cleanup ownership.`
- _Created:_ `2026-12-07`

- _Observation:_
    - `e2e/session-init` lines 575, 727 and 809 time out at 30 s on Windows, then EBUSY removing their
      `arc-prepared-copy-*` temporary directories (`main` at `4d3241edb1`, CI runs `47216705968`, `47221578003`); the
      2026-12-07 nightlies still time out three of its cases. macOS timed out line 575 once at 30.2 s, passing on rerun.
    - `decompose-v3-repository-plan`: EPERM removing a `decompose-worktrees` temporary directory, 17 cases on a branch
      and 18 on `main`, 7 of the branch's not among `main`'s, so the lock lands on cases at random.
    - Unattributed timeouts: `user.test.ts:330` ("prevents a save from reading a torn identity-global load
      materialization"), twice on one branch; and `notes-export-state-coherence`'s "projects mixed-uncontested
      compaction divergence", which once read `git note out of date` instead of the divergence headline.

- _Approach:_ the timeouts join `13ac8a2e`'s set and its re-measure after `git-read-reuse`; the cleanup failures look
  like a timed-out case removing a tree its child processes still hold, so give each temporary tree one owner that
  stops those processes before removing it.

- _Captured during:_ split from the `platform-path-defects` Errand (inbox `f5265bd8`), 2026-12-07.

#### `913378b3` Reassess contention hardening after the storage and runner work, and assess decomposition

- _Split 2026-12-09:_ the reassessment and the decomposition assessment it asks for are done (§ Boundary
  decision); the store investigation below stays here.
- _Shapes:_ `` § Commitment Boundary. Its waits are met: `storage-ref-backend`, `machine-check-runner` and ``
- _Created:_ `2026-11-10`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

  `distributed-check-shards` have shipped, and the store-suite cost was partly measured on 2026-10-29
  (`analysis-test-suite-cost-baseline.md` § Store-suite process cost).

- _Observation:_ The existing draft now covers several outcomes, while the shared runner pool and
  `distributed-check-shards` / `machine-check-runner` work change its execution and admission assumptions. The store
  backend and eventual cutover also change fixture costs and dependencies. Earlier evidence should be remeasured
  against that resulting setup before choosing remedies.

- _Approach:_ Keep the work unstarted for now. Reassess the remaining concerns after the storage/backend and runner
  work settles; explicitly decide whether to wait through `storage-cutover`. At that planning pass, assess a
  decomposition into cohesive work units before launching the broad existing scope. No child cut-map or new
  `Depends On` edge has been approved by this sequencing discussion.

- _Store-suite follow-up (Owner, 2026-10-27):_ Evaluate performance after `storage-ref-backend` lands, when
  capacity allows. This focused evaluation is an exception to the broader hold above: it need not wait for
  `storage-cutover` or launch the whole contention-hardening WU. It is outside SRB and nonblocking for its landing,
  the storage program, and release. At drain, size any resulting work as independent Errand(s) or a dedicated
  performance WU, checking overlap with this candidate home before choosing placement.

- _Store baseline:_ Remote run `7a9be2c4a58241209103890f148f3bfc`, head `8412e79235b25b8435479e401307cfe0ead51600`, on
  `air-battery` with two Vitest workers: 1,264.97 seconds total (21m05s), 1,258.69 seconds execution (20m59s), 1.40
  seconds preparation, and 0.00061 seconds runner admission wait. Vitest reported 277 passing files and 5,018 passing
  cases; transform took 8.69 seconds. The slowest 20 files contributed about 42% of aggregate test duration. Aggregate
  durations overlap across workers and are not serial wall time; this one run establishes neither a performance floor
  nor a promised speedup.

- _Store investigation:_ Profile fixture setup versus behavior, subprocess counts, and the slowest families.
  Source-confirmed candidates are repeated real `peerStore.pull()` before individual remote observations, full
  root/origin/peer fixture copies per case, repeated Git configuration and migration setup, and repeated CLI
  syntax discovery. Immutable fixture templates are already cached, and file parallelism and duration-balanced
  shard assignment already exist. Measure before changing them; preserve fresh mutable repositories, assertions,
  and real Git, hook, sync, and recovery coverage. Do not turn a speed improvement into a coverage reduction.

- _Store coordination and validation:_ `machine-check-runner` and `distributed-check-shards` own pool execution
  and shard dispatch. Coordinate with them rather than duplicating that work. Rebaseline as they land; compare
  fixed test populations on the same runner and worker settings, recording wall time and aggregate work separately.
  Distinguish elapsed-time savings from more parallel capacity from savings due to doing less repeated work.
  Check the cutover suite inventory before investing in fixtures that will retire.

- _Store source loci:_ Under `packages/arc-framework/__tests__/helpers/`: `store/ref-remote.ts`,
  `store/ref-fixture.ts`, `prepared-repository.ts`, `store/suite-tools.ts`, and `store/import-fixture.ts`.
  Timing evidence: `remote-check history 7a9be2c4a58241209103890f148f3bfc --json` and the primary checkout's
  `.git/worktrees/arc-framework.storage-ref-backend/arc-checks/` log
  `test%3Astore.382dbb63-487a-4797-b714-6ac174e5d808.log`.

- _Captured during:_ `machine-check-runner` launch and distributed-shard co-design discussion, 2026-10-26.

## Shared premise for the cohort

Measured on hosted runners over five nights, 2026-12-05 to 12-09: `main`'s whole-suite timeouts come mostly from
limits sized for Linux and macOS, which hosted Windows runs at a median 2.6× and spreads by up to about 2× between
nights. Contention between concurrent runs is not the main cause, so no member plans on that assumption. Case limits
are hang detectors that `test-suite-contention-hardening` derives from measured hosted durations; a stage getting
slower surfaces through `test-cost-budgets`. Free GitHub-hosted runners only.

## Local gate admission and execution

- **Purpose:** Make ARC's local gate admission weigh what each check uses, and let editing overlap a gate's checks.
  Today `withLocalHeavyTestAdmission` holds one lock slot that integration, E2E and contract runs take while lint, type
  checks and unit runs take none, and CI bypasses it.
- **From:** `test-suite-contention-hardening`'s split, 2026-12-09. It designs against ARC's own check-runner protocol
  only: how machines place checks (`f13db13e`, `db4fbb2c`, and the placement halves of `c724324a` and `e089c239`) is
  arc-homelab's, held in its backlog for its 12-15 review.
- **Order:** no wait.

### Folded inbound entries

#### `835bd70b` Harden resource-heavy local gates against concurrent exhaustion

- _Created:_ `2026-09-16`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).

- _Observation:_ Three concurrent full-project ESLint runs in detached delivery-gate worktrees each exited nonzero
  without diagnostics; serial reruns of all three passed. Concurrency correlation is established, but the exhausted
  resource or failure mechanism is not.

- _Approach:_ Reproduce concurrent versus serialized full-project ESLint with process exit, stderr, and host-resource
  evidence; then decide whether the existing heavy-test admission guard should generalize to resource-heavy gates or
  gate guidance and dispatch should serialize affected commands. Coordinate any gate-dispatch change with
  `quality-gate-hooks`.

- _Captured during:_ `test-suite-right-sizing` pre-verification discussion, from `evidence-applicability`
  dogfooding, 2026-09-12.

#### `839d3fbd` Right-size CPU admission for artifact-only ARC contracts

- _Shapes:_ `§ Direction, the coordination layer — which lanes take heavy-test admission; this entry is its`
- _Created:_ `2026-10-11`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-10-11).

  artifact-only case.

- _Observation:_ Artifact-only contracts wait minutes for heavy-test admission: the 101-case ARC contract check ran
  in 1.39 seconds after waiting over three minutes; the focused 10-case framework-sync check ran in 0.752 seconds
  after waiting over five minutes behind unrelated runtime lanes.

- _Approach:_ Give the existing artifact-only ARC contract set proportional CPU admission, retaining eligibility,
  artifact ownership, and completed-case safeguards. Keep this bounded to the existing contract set and its subsets.

- _Scope:_ Preserve admission for runtime-heavy lanes and quality outcomes; avoid generic test-tier machinery.

- _Captured during:_ `inbound-routing-method` implementation.

#### `0d3d83cc` Weigh memory in check admission, from the 2026-10-20 suite-timeout diagnosis

- _Shapes:_ `§ Direction, the coordination layer — which lanes take admission, and against what resource; it joins the`
- _Created:_ `2026-10-30`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-30).

  inbound entry "Harden resource-heavy local gates against concurrent exhaustion".

- _Observation:_ seam-decomposition's merge-gate timeouts on 2026-10-20 (five unit, eight integration) were memory
  starvation, not thin budgets. The arc-gates VM (12 GB, 10 cores) swapped over 2,000 pages/s each way while one
  checkout's gate ran its integration tier, unit tests, both typechecks, and `lint:ts` at once; one gate alone was
  enough by 2026-10-19, after the integration tier grew from 3,915 to about 4,900 cases in a week. The failing
  operations were temp-directory deletes, `git init`, and a lock wait over 10 s, so raising budgets would only hide
  the starvation.

- _Observation:_ ARC's admission is a CPU slot taken by the integration, E2E, and contract tiers; unit selections,
  typechecks, and lint take none. A free slot therefore does not mean a free machine: the related feedback that also
  failed had run locally on that signal, beside a game.

- _Observation:_ At idle, 1.7 GB of the VM's memory-backed `/tmp` and `/dev/shm` held tsx's cache, per-run Vitest
  `ssr` directories, and files test runs left behind; the integration tier writes its fixtures to `/dev/shm`. This
  is Direction's temp-tree cleanup ownership audit.

- _Interim:_ host-local, outside the repository. `remote-check` now gives each checkout's turn on the VM three memory
  tokens (integration two; unit tests, typechecks, and lint one each), keeps temp files and tsx's cache on disk and
  clears hour-old leftovers, stops VM commands whose client is gone and a first attempt before its retry, runs each
  check over its own SSH connection, and keeps a log for each run that returned no result. The token weights are
  estimates, not measured peaks, and nothing changes for local runs or CI.

- _Approach:_ once the hold lifts, measure each tier's solo memory peak, then decide whether admission should weigh
  memory per lane and which lanes take it, so the repository rather than one machine's runner carries the budget.
  The runner seam belongs to `machine-check-runner`.

- _Observed, 2026-10-28:_ the interim tokens did not hold. A `storage-ref-backend` push gate placed `typecheck:test`,
  `test:unit` and `lint:ts` on m4-mini at once, one token each and so all three of its tokens, beside another
  session's `test:changed`. The VM thrashed: 294 MB free at the low point, 4 GB swap full (5.8 GB in, 7.4 GB out),
  memory pressure some 89.8% and full 88.9%, I/O pressure 95.6%. Four unrelated unit tests hit their 5 s timeout;
  they passed at the merge gate and in hosted CI, and an immediate retry passed. Run
  `ecb7036640d64fe4aca6f8a5304fd12a` (`arc-offload history <run> --json` holds the resource summary).

- _Interim, 2026-10-28:_ arc-offload `2dc4ef1` charges measured peaks on a runner that declares a memory budget:
  each `command_classes` rule in the machine-local registry records its peak (`memory_mb`), and m4-mini has a
  10,240 MB budget over 20 tokens, so `test:unit` takes 15 and `typecheck:test` 10. The peaks are the 30-hour
  maxima from m4-mini's per-session journal lines; `test:store`, `test:e2e` and non-store reach checks have none
  yet and run alone there. Admission still lives in one machine's registry rather than the repository. That
  machine's local runs have been weighed against its memory since arc-offload `7874f17` and record their own
  peaks since `c525d40`; neither changes ARC's own admission for a project without that runner.

- _Evidence:_ the `suite-timeouts-vm-memory-2026-10-20` investigation (findings, VM journal and sar extracts, runner
  snapshots and SSH configuration) and `seam-decomposition-suite-timeouts-2026-10-20` (the failed gate, focused passes,
  serial retry, and source coordinates), both kept outside the repository.

- _Captured during:_ seam-decomposition pass-5 convergence, 2026-10-20; reduced to its remaining scope after the
  runner investigation.

#### `14d1a14a` Let fix work continue while a gate's checks run

- _Shapes:_ `Purpose, which widens at this work unit's first planning pass from reliability under contention to suite`
- _Created:_ `2026-10-24`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24).

  cost as well (Owner, 2026-10-24): gate throughput, so editing can overlap a gate's checks.

- _Observation:_ in `storage-ref-backend`'s fix round, each `arc release commit` hook ran about 6.5 minutes on the
  remote, and the edit freeze while it ran blocked the next fix; the final merge gate's store run waited 462 s for VM
  memory, then ran 964 s. The freeze comes from `arc check` running a gate's checks in sequence against the live
  worktree, so an edit made during an early check reaches the later ones, locally or remotely. remote-check itself
  commits its snapshot before any VM wait (`remote-check` in `arc-offload`), so a VM queue wait does not leak edits.

- _Approach:_ run a gate's checks against a snapshot of the tree taken when the gate starts, so editing can overlap
  verification.

- _Evidence:_ `fix-round-1/*-commit.log` and `fix-round-1/final-merge-gate.json` under
  `storage-ref-backend`'s review and measurement evidence (kept outside the repository), `verification/prepublication/`.

- _Captured during:_ triage of `storage-ref-backend`'s process lessons, 2026-10-24.

#### `c724324a` Match check admission to runner heap requirements

- _Split 2026-12-09:_ how machines place a check (routes, per-runner charges, learning from failed fits) went to
  arc-homelab's backlog through `project-manager.HL`; ARC keeps how a check declares what it needs.
- _Shapes:_ `§ Direction, the coordination layer — which lanes take admission, and against what resource. It pairs`
- _Created:_ `2026-10-28`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-28).

  with the `USER-INBOX` capture "Weigh memory in check admission", which the Owner holds there until the interim
  runner changes have been watched across real merge gates.

- _Observation:_ The fourth storage review's preceding full gate ran lint:ts on air-battery (arc-air-runner).
  V8 exhausted its approximately 2 GB heap and exited 134 after 64.969 seconds; the other 19 selected checks passed.
  The same source passed standalone lint on primary-mini (arc-gates) in 68.003 seconds. A private command-specific
  routing adapter then allowed all 20 checks to pass; lint took 136.529 seconds including waiting. Air also completed
  test:store successfully, so this is a command/heap fit problem rather than evidence that Air is generally unusable.

- _Additional evidence:_ During `machine-check-runner` Tasks 1.1–1.2 on 2026-10-26, repeated increment requests placed
  `typecheck:test` on a runner with `heap_mb: 2048`; V8 exhausted that heap and exited 134 after approximately 26
  seconds. Each reported `arc check run typecheck:test --changed` retry passed when the unchanged pool selected a
  larger-heap runner, and a subsequent unchanged increment reused that pass. No registry, mode or heap limit was
  changed. The failure recurred on later source/test edits, showing that a successful retry does not repair command
  eligibility. The logs (`arc-checks/typecheck%3Atest.*.log` in that work unit's private Git directory) went with its
  checkout.

- _Interim response:_ The Owner's runner-pool session installed arc-offload revision `a70242d` with repository
  `command_routes` for `lint:ts` and `typecheck:test`, preserving the chosen mode, local permission and existing heap
  caps while excluding unqualified remote placements. Its provider API is `Repository.route_for(argv)`. The public
  adapter must preserve these literal-argv routes before preparation/runtime qualification and through execution,
  including grouped-plan intersection and refusal of incompatible pins; no ARC protocol resource fields are needed.

- _Approach:_ Determine how command memory requirements should participate in measured pool selection and admission.
  Preserve the Owner's global mode and shared capacity policy. The implementation may belong in arc-offload, with
  project check declarations supplying requirements; the existing runner work is related but its ownership of this
  decision has not been established.

- _Files:_ arc-offload selection/admission and registry profiles; the check declarations. Evidence:
  `standard-pass-3-fix-check-5/full-gate-run-context-air-lint-failed.json`, `lint-capable-runner.json` and
  `full-gate-run-context.json` under `storage-ref-backend`'s private verification directory (checkout-local).

- _Scope:_ Cross-repository runner admission; deferred design work.

- _Captured during:_ storage-ref-backend review cycle, 2026-10-26; Owner requested capture.

- _Interim mitigation (2026-10-26):_ The approved arc-offload safeguard is installed locally at
  a70242d06ead384607b6e8534ea8bde243023792. Machine-local command_routes restrict whole-project lint:ts and
  typecheck:test to primary-mini plus WSL when the active mode permits local execution. Both passed on frozen current
  sources under WSL's unchanged 3072 MiB heap cap (80.66 and 46.42 seconds). Air and M2 retain other checks. All runner
  limits and the global speed mode remain unchanged; all 121 arc-offload tests passed. General command resource modeling
  remains unresolved. Evidence and the live-adapter coordination message are in `arc-offload-command-routes-20261026`,
  kept outside the repository. The external adapter must preserve these routes before runtime/cache qualification as
  well as execution; its accepted spec already requires preserving host policy.

- _Additional evidence (2026-10-27):_ The storage repair's final full gate at `07e738664` placed `test:unit` on M2
  with a 2048 MiB heap and two workers. Run `e8e0623c2b384d6a9cc45ffe29035bbc` recorded two interrupted attempts
  (`SIGTERM`, SSH status 143) after about 22 and 20 seconds of execution, then automatically selected Intel MBP. The
  M2 VM's user journal proves both were out-of-memory kills inside the attempt's own cgroup: each scope "Failed with
  result 'oom-kill'" at a 3G memory peak under `memory_max_mb: 3072`. The `SIGTERM` is systemd's
  `DefaultOOMPolicy=stop` stopping the scope after the kernel kill, so history records the reaction, not the cause;
  the Air's journal shows the same. From 2026-10-26 19:14, the start of the retained history, `test:unit` was killed
  this way in 29 attempts on M2 and both Air profiles, from four worktrees including main-based Errands, and never
  completed there; `test:changed` was killed twice on the Air. Each placement cost about 45–50 seconds before
  fallback. The profiles admit this by construction: two workers each allowed a 2048 MiB heap exceed the 3072 MiB
  cgroup before V8's own limit can fail gracefully. The same VMs complete `typecheck`, `test:file` and a 24-minute
  run peaking at 2.3G, so the misfit is per command. Exact history is
  `standard-pass-7-fix-check-3/final-unit-m2-interruption-history.json` under storage-ref-backend's private
  verification directory, and `remote-check history e8e0623c2b384d6a9cc45ffe29035bbc --json` holds the full record.

- _Interim mitigation (2026-10-27):_ Machine-local `command_routes` now restrict `test:unit` to m4-mini and
  intel-mbp, with local execution where the active mode permits it, in the same five argv spellings as the lint:ts
  routes. Mode, heaps, workers and cgroup caps are unchanged. The route matches by argv prefix, so it would also keep
  any future `test:unit` shard off M2 and the Air; revisit it once shards run, since a shard may fit there. Backup:
  `~/.config/arc-offload/registry.before-test-unit-route-20261027.json`.

- _Approach additions (2026-10-27):_ arc-offload reports a kernel out-of-memory kill as `oom_kills` on the attempt's
  result and moves that attempt to the next runner without retrying it there. A runner that refuses at admission
  because another check occupies its checkout is held for at most the estimated gap to the next candidate. One gap
  remains. Timing history learns only from successes, so a runner that never completes a command keeps an optimistic
  estimate (M2's for `test:unit` was 49 seconds) and selection keeps choosing it; `oom_kills` is the signal a
  failed-fit rule could learn from, and this is the core of the admission question above. Keep the `test:unit` route
  until selection learns from failed fits.

## Test selection by reach

- **Purpose:** Select integration and E2E tests by what a change reaches, including the files they read at run time,
  so increment feedback reaches the tests a change affects and gates stop paying for the whole tier.
- **From:** `test-suite-contention-hardening`'s split, 2026-12-09.
- **Order:** plans after `guidance.ARC`'s Errand `e61f3900` ("Have `arc check increment` run the increment's related
  tests") lands, and reads it. Whether a whole-suite backstop on `main` may stand in for the complete suite that
  `strategy-quality-gates` places at the merge gate is the Owner's call.

### Folded inbound entries

#### `0a5cd175` Make the suites cheaper to run at every gate, and select them by what a change reaches

- _Shapes:_ `Purpose, which widens at this work unit's first planning pass from reliability under contention to suite`
- _Created:_ `2026-10-24`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24); split from "Promote
  `test-suite-contention-hardening` from provisional to planned", whose promotion ran at the same drain, ahead of the
  Commitment Boundary's reproduction condition (Owner, 2026-10-21).

  cost as well (Owner, 2026-10-24): the cost half's evidence and options.

- _Evidence (storage-ref-backend):_ the work unit roughly tripled the integration tier. Local, same host and 12 workers
  (`notes-storage-ref-backend.md` § Final tier and job measurements): integration 207 s → 747 s (+260%), unit 20 s →
  29 s. Hosted integration shards summed about 1,120 s → 3,015 s. On the check VM the merge gate's integration tier took
  1,194 s at `50a2f12f1`, about 20 minutes, against 2.5 minutes for every other check; its summed file work was 4,777 s
  over 583 files, of which the 161 `store-ref-*` files hold 2,684 s (56%). The two native conformance files hold 695 s
  of that (`store-ref-conformance` 388 s, `store-ref-separate-conformance` 307 s, 1,128 cases each); the other 159
  `store-ref-*` files average about 12 s each, mostly spent on real repositories and remotes. Base merges added some
  growth, so not every second is the backend's. Per-file ranking: `integration-file-times-50a2f12f1.txt` under
  `storage-ref-backend`'s review and measurement evidence (kept outside the repository), `verification/`.

- _Owner concern (2026-10-21):_ whether all of this is worth running at every gate. Upcoming `state-storage` members
  change `lib/store/` and `lib/git/`, so change-based selection alone would not spare them; making the suites cheaper
  would.

- _Options to evaluate:_ run one layout's full conformance per change and the other on dispatched or scheduled runs, or
  a layout-sensitive subset per change; reuse prepared repositories across the `store-ref-*` files; select the store
  suites by changed paths for work outside `lib/store/` and `lib/git/`, under `strategy-quality-gates`' rule against
  inferring coverage from imports alone; split the slowest files so shards finish closer together.

- _Taken in storage-ref-backend (A29, 2026-10-21):_ the store-ref share of those options. Prepared multi-clone
  snapshots, a declared separate-layout conformance subset with the full separate suite in one hosted dispatch before
  landing, verified value cuts, identity resolved once per ref-store operation, a split default conformance file, and
  selection of the `store-ref-*` suites by what a change reaches, at the merge gate and in pull-request CI, with full
  runs on every push to `main` and weekly.

- _Generalize (Owner, 2026-10-21):_ extend A29's selection rule to the whole suite, the `store-ref-*` selection being
  its forcing and worked instance. Audit each integration and E2E file for inputs no import graph shows (Markdown read
  from disk, spawned scripts, configuration) before it joins. `strategy-quality-gates` places the complete suite at the
  merge gate; weigh a whole-suite backstop on `main` and on schedule against that doctrine.

- _Selection precision:_ treat it as a measured goal — per-file static import closures replayed against recent merges to
  `main`. At `212f6432e` all 164 `store-ref-*` files share an 845-file closure core, and 60 of the last 80 merges would
  have reached none of them. Barrel modules such as `lib/git/index.ts` widen closures suite-wide. Scripts and findings:
  `selection/` beside the per-file ranking above.

- _Located content counted as every suite's reach (2026-10-22):_ `lib/paths.ts` sits in every store suite's closure and
  locates the packaged `arc/`, `templates/`, and `init-recipe.json`, so the store reach declaration
  (`__tests__/reach/store-suites.json`) counts them for every suite. Only the `init`, `start`, `decompose`, `user`, and
  `join` handlers call those locators; no `lib/store/` module or store test helper does. Replayed at `bfdc9cc05` through
  the store check's own selection, the last 80 merges to `main` (2026-10-15 to 2026-10-22) split 41 selecting no suite,
  38 nearly all, and 1 some; 10 of those that selected changed only packaged ARC content. Declare the finds per consumer
  rather than per locating module, or trace what each suite reads at run time, keeping any suite that drives those
  handlers on the content it reads. Replay: `replay-80.txt` under `storage-ref-backend`'s review and measurement
  evidence (kept outside the repository), `verification/measure/`.

- _Store coupling, after `storage-cutover`'s deletion pass:_ the shared core enters through the meta kind's registration
  into `lib/store/create.ts` and the in-repo backend, through the in-repo sync's import of `commands/user/save-load.ts`
  and the `lib/git/index.ts` barrel, and through the kinds' write checks (the cut map into `lib/decompose/`). The first
  two leave with the cutover's deletions. Re-measure after them; the remainder — the default ports' static
  production-registry import and the write-check imports — then reads as an Errand or a work unit.

- _Captured during:_ storage-ref-backend verification preparation, 2026-10-21.

#### `b7d0d092` Select the integration content tier by the Markdown a change reaches

- _Shapes:_ `"Make the suites cheaper to run at every gate, and select them by what a change reaches", its "Generalize"`
- _Created:_ `2026-11-10`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

  bullet — already recorded there; this adds the content tier as the first case.

- _Observation:_ `test:integration:content` runs the whole integration tier (512 files, about 43 minutes of summed
  test time) whenever a change touches ARC Markdown, because integration tests read Markdown from disk and no import
  graph shows which. A one-file method edit pays the same as a sweep: on 2026-11-02 the `successor-pass-yield` Errand
  ran it twice, about 9½ minutes each on m4-mini. 387 of the 846 integration files name ARC paths somehow, so a
  reach-based selection narrows a single-file edit a lot and a broad change little.

- _Approach:_ select the integration files whose runtime reads reach the changed Markdown, plus those that read
  whole trees (init, manifest, update), in the shape of the store suites' data-driven reach check
  (`scripts/run-reach-check.mjs` with a reach file), failing closed on an unresolvable read. Weigh it against the
  routed shards the tier gains first, which cut its wall time without narrowing it.

- _Captured during:_ primary.ARC content-tier review after PR #1238, 2026-11-02.

#### `fe725742` Reach the integration and E2E tests a change affects in increment feedback

- _Shapes:_ `the buffered "Make the suites cheaper to run at every gate, and select them by what a change reaches".`
- _Created:_ `2026-11-16`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).

- _Observation:_ increment feedback (`test:changed`) selects unit tests only, so a change whose effect shows only in an
  integration test goes unseen until someone runs that tier. On `cutover-flip`, a first-phase commit added a setup
  step to `.github/workflows/ci.yml` (`07dc8ef778`, 2026-11-13). `integration/classify-change.test.ts`, which parses
  that workflow's setup steps, then failed 10 cases for the next 27 commits, until a full integration-tier run two
  phases later. A new integration test from the first phase also failed on one runner only, because its output
  carried color codes, and went unseen the same way. `DEV-RULES.PROJECT` § Increment feedback asks for broader
  feedback as the affected surface grows, but nothing at a phase or segment boundary prompts it.

- _Observation:_ local E2E selection has the same gap. `test:e2e:local --changed` selects only E2E test files whose
  own inputs changed (`.arc/system/arc-checks.yml`: the E2E tree, its runner, the declaration), so a change to shipped
  Markdown never selects an E2E test that installs and reads it. On `cutover-flip`, Task 5.7 rewrote
  `decompose-work-unit.md` (`2429820e51`); `e2e/init.e2e.test.ts`, which reads the installed copy's stops, failed
  from then until a hand run two tasks later (fixed in `8f35ae9e14`), with every local check green in between.

- _Approach:_ either select integration and E2E tests by the files they read (the CI workflow, ARC Markdown and the
  installed `arc/` tree, fixtures), or have the task loop request the integration tier and the E2E files that read
  installed text at a phase or segment boundary.

- _Captured during:_ cutover-flip execution, Tasks 3.1 to 4.4, 2026-11-14 (approved capture); widened at Task 5.10,
  2026-11-14 (approved capture).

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

## Scope boundary (Won't Do)

- Non-timeout failures, including cleanup failures after a timeout: `ci-cross-platform-hardening`, which holds
  inbound `3ebac08b` and raises no time limit.
- Command speed, the latency gate, and the product reads that make store cases slow: `store-cross-call-sharing`.
- Git process cost: `git-read-reuse`, shipped.
- How machines place checks: arc-homelab.
- Local admission, selection by reach, and budgets: the three cohort members.
- Paid or larger runners.

## Inbound dispositions

Owner's planning pass, approved at 7:27 am CT 2026-12-09.

| Entry      | Outcome                                                           | Where                                                    | Reason                                                       |
| ---------- | ----------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------ |
| `6bd28353` | fold                                                              | § Hosted time limits                                     |                                                              |
| `13ac8a2e` | fold                                                              | § Hosted time limits                                     | counts superseded by § Problem / Motivation                  |
| `d662b4df` | fold                                                              | § Hosted time limits                                     | counts superseded by § Problem / Motivation                  |
| `822f293f` | fold                                                              | § Hosted time limits                                     | the pre-#1487 baseline                                       |
| `bde1c40b` | fold                                                              | § Hosted time limits                                     |                                                              |
| `523d93ea` | fold                                                              | § Hosted time limits                                     |                                                              |
| `cc741dc1` | fold                                                              | § Hosted time limits                                     |                                                              |
| `c51313bb` | fold                                                              | § Hosted time limits                                     |                                                              |
| `be0aa18d` | fold the residual                                                 | § Hosted time limits                                     | the helper's fixed budget is now `CALL_LIMIT`                |
| `edd3e5b5` | fold the timeouts; route the cleanup half                         | § Hosted time limits; `ci-cross-platform-hardening`      | cleanup is a non-timeout failure; new entry `3ebac08b`       |
| `913378b3` | dismiss the reassessment; fold the store investigation            | § Hosted time limits                                     | this pass re-measured and assessed the cut                   |
| `835bd70b` | fold                                                              | § Local gate admission and execution                     |                                                              |
| `839d3fbd` | fold                                                              | § Local gate admission and execution                     |                                                              |
| `0d3d83cc` | fold                                                              | § Local gate admission and execution                     |                                                              |
| `14d1a14a` | fold                                                              | § Local gate admission and execution                     |                                                              |
| `c724324a` | fold the declared requirement; reject the placement half          | § Local gate admission and execution; arc-homelab        | placement is local tooling, outside ARC                      |
| `0a5cd175` | fold                                                              | § Test selection by reach                                |                                                              |
| `b7d0d092` | fold                                                              | § Test selection by reach                                |                                                              |
| `fe725742` | fold                                                              | § Test selection by reach                                |                                                              |
| `3ccc36b7` | fold                                                              | § Test-cost budgets and shard balance                    |                                                              |
| `525f76af` | fold                                                              | § Test-cost budgets and shard balance                    |                                                              |
| `54b6b816` | fold                                                              | § Test-cost budgets and shard balance                    |                                                              |
| `b29e4eca` | fold                                                              | § Test-cost budgets and shard balance                    |                                                              |
| `e089c239` | fold the local duration source; reject the placement half         | § Test-cost budgets and shard balance; arc-homelab       | placement is local tooling, outside ARC                      |
| `f13db13e` | reject                                                            | arc-homelab                                              | placement is local tooling, outside ARC                      |
| `db4fbb2c` | reject                                                            | arc-homelab                                              | placement is local tooling, outside ARC                      |

The arc-homelab rows reached its backlog through `project-manager.HL` at 7:22 am CT, held for its 12-15 review (Owner,
7:20 am CT).

## Continuity

- **Readiness:** rough.
- **Resolved:** the boundary (§ Boundary decision); a limit is a hang detector; the review and candidate suites are
  derived now; the store-suite order with `store-cross-call-sharing`; the dividing line with
  `ci-cross-platform-hardening`.
- **Dropped from the 2026-08-10 draft, on purpose:** contention as the cause, which § Problem / Motivation replaces;
  reproducing contention with concurrent suites, whose local half `local-gate-admission` holds; the choice among
  serializing suites, contention-aware scheduling and sized limits, settled as derived limits; the audit of non-timeout
  failures, which `ci-cross-platform-hardening` owns. Its rule against loosened assertions stays in § Decided.
- **Open:** § Hosted time limits § Open.
- **Next:** carry out the split, then shape the derivation from the measured residue.

---
