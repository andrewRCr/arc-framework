# Spec (`detailed` · `RFC`): test-suite-contention-hardening

- **Origin:** [internal]

- **Purpose:** Make `main`'s whole suite run on hosted Windows and macOS without timeouts by deriving every test time
  limit from measured hosted durations. Each limit is a named class times one factor per platform. A script a session
  runs re-derives them from the nightly reports, raising on evidence and listing what could come down for a reviewed
  change, and a lint rule keeps new tests on named classes. The timeouts come mostly from limits sized for Linux and
  macOS, not from contention between concurrent runs.

---

## Introduction / Context

Hosted Windows ends many of `main`'s whole-suite cases at a time limit each night, and those timeouts are most of the
night-to-night flakiness, so sessions work around red runs instead of trusting them. Paths below are under
`packages/arc-framework/` unless they start at the repository root.

**Where limits come from today.** Vitest fixes a case's limit when it collects the case, from the case's own argument
or its project's default (`options.timeout ?? runner.config.testTimeout` in `@vitest/runner`); Vitest 4.1.12 has no
global multiplier. `vitest.config.ts` gives the integration projects (`integration`, `integration-timing`,
`integration-bursts`) a 30 s case limit through `integrationTest`, and the `e2e` project 30 s per case and 60 s per hook.
The `unit` and `unit-mocks` projects declare neither and inherit Vitest's 5 s case and 10 s hook limits, as the
integration projects' hooks inherit 10 s. Cases and hooks declare their own values, and helpers carry theirs:
`CALL_LIMIT` (30 s) and `nestedRunLimit` (×3 on Windows) in `__tests__/helpers/call-limit.ts`, `DEFAULT_TIMEOUT_MS`
(10 s) in `__tests__/helpers/run-cli.ts` and `__tests__/helpers/run-script.ts`, `ERRAND_TIMEOUT_MS` (90 s) in
`__tests__/helpers/store-errand-fixture.ts`, `CASE_TIMEOUT_MS` (90 s), which `caseTest` in
`__tests__/helpers/store/suite-tools.ts` gives every store conformance case, and `startRefWriter`'s 60 s default in
`__tests__/helpers/store/ref-process.ts`. About 17 distinct hand-picked values are in use, and limits have been raised
one case at a time after a hosted failure, so the next slow runner finds the next case.

**The residue.** Nightly run `48270535003` (head `326ec46d5b`, 2026-12-09) ended 186 Windows cases and one hook in 51
files, and 10 macOS cases in 5 files, at a time limit. A time limit here is a case limit, which Vitest's JSON report
records as `Error: STACK_TRACE_ERROR` rather than "timed out", a hook limit, or a helper's own process limit. Windows
counts over five nights (runs `47503573614`, `47632426717`, `47789551373`, `48028489830`, `48270535003`), leaving out
the import suites since deleted:

| Class                           | 12-05 | 12-06 | 12-07 | 12-08 | 12-09 |
| ------------------------------- | ----: | ----: | ----: | ----: | ----: |
| Store suites                    |   109 |   135 |   130 |   129 |   114 |
| Review, candidate and lifecycle |    52 |    48 |    47 |    63 |    59 |
| Others                          |    76 |    82 |    68 |    49 |    48 |
| Total                           |   237 |   265 |   245 |   241 |   221 |

**The cause.** Over the same nights:

- the same passing case varies across nights by a median 1.55× (1.93× at the 90th percentile), among cases that passed
  every night at 3 s or more;
- in the same run, hosted Windows takes a median 2.6× as long as macOS per case (4.0× at the 90th percentile), among
  cases that passed on both at 2 s or more on macOS;
- a case's duration over its own five-night median correlates 0.36 with the test time its shard carried that night.

The limits were sized where cases run about 2.6× faster than on hosted Windows, and the nightly spread tips the cases
that sit near them. Shard load is associated with part of the spread, not most of it, so contention between concurrent
runs is not the main cause. The cases that time out every night end at their limit, so their Windows durations are
unknown: deriving their limits needs a run with the limits lifted.

## Goals

1. **No case ends at a time limit on hosted Windows or macOS** in `main`'s nightly whole-suite run over a run of
   consecutive nights, other than a suspected hang that is listed and routed (§ 10).
2. **Every declared limit is derived from measured hosted durations:** a named class times a per-platform factor, with
   a stated margin wide enough for the nightly spread, so a slow night changes a margin and not a verdict. A limit is a
   hang detector, not a performance bound.
3. **Limits stay derived.** They move up on measured evidence in a reviewed change and never to clear a red run; a
   session re-derives them with a script, never at run time; lowering is a reviewed change from the script's list; and
   a lint rule keeps new tests on named classes.
4. **A case drifting toward its limit, or stopping at it while its passing runs fit, reaches a session:** each nightly
   lists the cases near their limit, and the derivation flags suspected hangs for routing.
5. **The store suites' cost is located:** the most expensive store-suite families are profiled, and each fix found is
   captured as its own Errand.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- **Fixing a failure that is not a time limit**, including a failed removal of a temporary tree after a timeout. Those
  are fixed against the known-failures list (§ 13), not here. This change loosens no assertion and adds none in place of
  a limit; a case the lifted run shows failing an assertion is handed on, not sized.
- **Making tests or commands faster.** Derived limits make the store suites green, not cheaper. This change alters no
  product code, Git process use or fixture; the store-suite profile (§ 11) captures each fix as a separate Errand, and
  `store-cross-call-sharing` makes store calls cheaper. Loss: store cases keep their cost until those land.
- **Admitting or scheduling local checks.** A local runner takes its platform's factor; a local machine slowed by
  concurrent plans or runs keeps timing out at its platform's hosted values until `local-gate-admission` lands.
- **Changing shard composition, selecting tests by what a change reaches, or budgeting test stages.** The derived
  factor covers the part of the spread shard load explains. Loss: if mixing the store suites with the lifecycle cases
  still slows them, the factor sits higher and the nightly runs longer than it needs to, which stage budgets would show
  (`test-cost-budgets`). No layout comparison is made.
- **Carrying the near-limit list and flagged suspects to sessions.** Each nightly writes the list (§ 9); until
  `test-cost-budgets` carries it, only someone reading the run finds it, and the drain reader covers suspects (§ 10).
- **Protecting a case near a fixed product deadline**, such as the 120 s sync deadline `REF_SYNC_DEADLINE_MS` in
  `src/lib/store/ref/sync-deadline.ts`, which a test limit cannot move. The twenty-clone burst cases passed all five
  nights at 129 to 251 s on Windows. If a deadline failure surfaces, that case changes to scale its concurrency to the
  runner on the platform where it nears the deadline; twenty simultaneous publishers stay covered on macOS and Linux,
  both run with the bursts on.
- **Product timeouts in `src/`.** Classes and the lint rule cover test limits under `__tests__/` and the Vitest
  projects' defaults only.
- **The timing suites' Linux leg** (`store-ref-timing`, `store-ref-projection-timing`), which `store-cross-call-sharing`
  adds. Until it lands, their cases are sized on Windows and macOS alone, and the timing job keeps its separate verdict.
- **Lowering a limit automatically, or deriving limits at run time.** A run's verdict depends on code, not history.
- **Paid or larger runners.** Free GitHub-hosted runners only.

## Proposed Design

### 1. The limit model

**1.1 Classes and factors.**

- A **class** is a named base value in milliseconds, set for Linux. About four classes replace today's roughly 17
  values. They sit a fixed ratio apart (the class ratio), the bottom class at the smallest limit in use today.
- Each platform has one **factor**. Linux's is 1. Windows' and macOS's are each a chosen percentile of that platform's
  per-case ratios. A case's ratio is its slowest passing duration on the platform over its slowest passing duration on
  Linux, across the runs read, counted only for a case that passed on both and whose Linux duration is above the Linux
  floor, since a tiny denominator makes a wild ratio. A platform with no factor takes Linux's.
- A declaration's **effective limit** on a platform is its class's value times that platform's factor.
- A case's class is the smallest whose effective limit on every platform covers that platform's slowest passing sample
  with the margin. The tail of ratios the percentile leaves out so lands a case in a higher class instead of raising
  the factor for every case. A case with no Linux sample is sized on its other platforms alone.

**1.2 The fit's named settings.** The Linux floor, the percentile, the class ratio, the margin and the number of nights
read, beside the near-limit share (§ 9), the ceiling's share of the job (1.7), the re-derivation cadence (§ 8.7) and
the length of the success run (§ Success Criteria). Each is a named setting in the table (§ 2) with a default proposed
with the first derivation and approved in its reviewed diff; a later change to one is a reviewed diff too. The lifted
run's planned share of a job and its lift cap come before the first derivation, so they are set in that run's own
commit and recorded with its plan (§ 7). The fit is generous: a hang detector only has to catch a hang before
the job limit does, while a limit that trips on a healthy night costs a rerun and a person's attention, so each case's
slowest sample sits well inside its limit.

**1.3 Where a class is named.** Each limit names its class at the declaration that sets it:

- a case's, suite's or hook's own limit, at its call;
- a declaration that registers many cases, an `it.each` or a wrapper such as `caseTest`, which takes the highest class
  any of its cases needs and is listed to come down only when every one of them would fit lower;
- a project's default (1.4).

**1.4 Project defaults.** Every Vitest project declares its case limit (`testTimeout`) and hook limit (`hookTimeout`) in
`vitest.config.ts` through the class function, including the values the unit projects and the integration projects'
hooks inherit from Vitest today. A project's case default keeps today's value rounded up to a class and is the floor for
the cases that inherit it: a case that needs more takes an explicit class at its call, the default never rises for one
case, and it is listed to come down only when every case that inherits it would fit lower. Lint does not reach
`vitest.config.ts`, so a unit test holds each project's defaults to their named classes.

**1.5 Hooks.** Every hook has a timer of its own: the per-test hooks (`beforeEach`, `afterEach`, `aroundEach`,
`onTestFinished`, `onTestFailed`) and the suite-level ones (`beforeAll`, `afterAll`, `aroundAll`), each set from its
project's `hookTimeout` unless the hook declares a limit (`beforeEach` and its peers in `@vitest/runner`).

- Every project's `hookTimeout` takes one generous hook class, set in the first derivation's diff.
- Vitest cannot time a suite hook on its own: it reports one batched start and end per hook list, without timestamps,
  and no end when a hook throws. So the script never sizes the hook class.
- A per-test hook's time falls inside its case's duration (`runTest` in `@vitest/runner`), so the case's samples cover
  it.
- A hook whose setup is legitimately heavy may name a higher class at its declaration, by an evidenced move (1.8).
  `markdown-file-lint.test.ts`'s setup hook, which ends at its 10 s limit on Windows every night, gains headroom from
  the hook class, and the lifted run measures it (§ 7).
- After landing, a hook that ends at its class is routed as a suspected hang (§ 10).

**1.6 Helper limits.** Every limit a test helper applies, whether a constant, a parameter default, a limit in a worker
process or a limit in code a test generates for its child, is a named class times the platform factor.

- A helper's class is a reviewed input. The first derivation's diff sets it from today's value rounded up to a class,
  and only an evidenced move (1.8) changes it. The script never sizes it, and lists it for review when a stop at that
  limit appears (§ 8.4).
- A helper that stops at its own limit hands back `TestTimeLimitError` (§ 13).
- A helper in a separate worker process takes the class its parent passes. Two limits that must keep their order take
  named classes in that order, which a common factor preserves: `BARRIER_WAIT_TIMEOUT_MS` (30 s) in
  `__tests__/e2e/race-worker.ts` must outlast `DEFAULT_READY_TIMEOUT_MS` (20 s) in `__tests__/e2e/true-race.ts`.
- A limit inside code a test generates for its child process, such as the 10 s harness limit in
  `__tests__/integration/dev-build-managed-run.test.ts`, takes a class the test passes into the generated code.
- The evidence probes' four Git calls pass `AbortSignal.timeout` into `createExecaGitExec`: one in
  `ref-host-backend-evidence.test.ts` (5 s), two in `ref-host-race-evidence.test.ts` (5 s) and one in
  `store-ref-host-lease-races.test.ts` (3 s). Each takes a named class at its call. The probes (`probeBackend` in
  `__tests__/benchmarks/ref-host-backend.ts`, `probeReceiverLeaseRaces` in `__tests__/benchmarks/ref-host-lease-races.ts`)
  record a cancelled call as evidence, so these limits never reach the test as `TestTimeLimitError`.
- `nestedRunLimit`'s Windows ×3 folds into the derived factor at the first derivation, and `nestedRunLimit` goes.

**1.7 The ceiling.** No effective limit on any platform exceeds a set share of the nightly job's 150-minute limit
(`timeout-minutes: 150` in `/.github/workflows/full-portability.yml`), and the classes stop there. A case slower than
the top class adds a class in the reviewed diff, within the ceiling. A case whose samples need more than the ceiling
keeps the top class and is listed as too slow to fit, for a session to capture to be split or sped up. A shard that
still ends at the job limit writes no shard record (§ 13); the derivation reads no samples from it.

**1.8 Movement.**

- The script raises a declaration's class or a platform's factor when one sample needs it, and never lowers one.
- It lists what could come down (§ 8.4). A session lowers from that list in a reviewed change, re-checking the effective
  limits that result, every class and factor it lowers taken together, against the samples of every case they reach.
  The first derivation is such a change: it sets each declaration's class from its samples, below today's value where
  they allow (§ 8.3).
- Outside the script, a declaration moves to a slower class only in an ordinary reviewed change that carries the case's
  measured durations (an evidenced move). A move up stands, since the script never lowers.
- A limit is never raised because a run went red.

**1.9 Limits a test checks.** A limit that is itself the behavior a test checks keeps its literal value and never passes
through the class function, so it is never scaled or lifted. It carries the lint rule's disable comment with its reason.
`__tests__/e2e/anchored-sequence.e2e.test.ts` is one: it gives a step 2 s, holds the child for 12 s, and requires the
timed-out result within 9 s.

### 2. The class function and the table

- **The module.** A module under `__tests__/helpers/` exports the class names as a closed union, a branded `TimeLimit`
  type (a number underneath), and the class function. Given a class name, the function returns that class's value times
  the running platform's factor (`process.platform`), as a `TimeLimit`.
- **The table.** A checked-in data file beside the module holds each class's Linux value, each platform's factor, the
  hook class, the named settings (1.2), the wrapper list (§ 3), and the derivation record: each run ID and attempt read
  with its platform, and the source revision the table was derived at.
- **The lift.** The class function is the one place a lift applies: under a lift it returns ten times its value, capped
  by the lift cap. Only the lifted run's throwaway branch switches the lift on (§ 7); `main` carries no lift switch.
  A limit a test checks never passes through the function, so it stays.
- **The interim form.** Until the first derivation, the table reproduces today's effective value at every declaration
  on every platform: one interim class per value in use today, and every factor 1. `nestedRunLimit` keeps applying its
  Windows ×3 over the class function's value until the first derivation folds it into the factor.
- **The metadata test.** `__tests__/unit/test-timeout-metadata.test.ts`'s inherited-default case compares the recorded
  limit with the unit project's default class through the class function, not with 5,000 ms, so it holds at every
  table and under a lift.

### 3. Inventory and conversion

- **The inventory** covers every declared limit under `__tests__/` and in `vitest.config.ts`: the project defaults; each
  case's, suite's and hook's own limit, positional or as a `timeout` option; each helper's constants and parameter
  defaults; the limits of worker processes and of generated child code; and every `AbortSignal.timeout` argument. A
  rough pattern count, plain delays included: about 1,834 case and hook closings carrying a limit in 585 files, 245
  `timeout:` options in 98 files, 65 limit constants in 61 files, and 170 uses of `CALL_LIMIT` or `nestedRunLimit`.
- **The conversion** routes each one through the class function, or a name bound to a call of it, keeping today's
  effective value (§ 2, the interim form). Each helper's limit parameter takes `TimeLimit`.
- **The wrapper list**, recorded in the table, names each wrapper or shared helper that registers cases under one limit,
  and the declaration that holds that limit: `caseTest` → `CASE_TIMEOUT_MS` in `__tests__/helpers/store/suite-tools.ts`,
  for one.
- **Limits a test checks** are marked as 1.9 states.
- The conversion changes no effective limit on any platform.

### 4. The lint rule and the type check

A custom ESLint rule beside the others in `eslint/`, applied to `__tests__/**`, with tests beside the other custom
rules' tests.

- **Where it applies:** the limit argument of a Vitest case, suite or hook registration (`it`, `test`, `describe` and
  their modifiers, and the hooks in 1.5), and a `timeout` property in their options object; any `timeout` or `timeoutMs`
  property or parameter default anywhere under `__tests__/`; and the argument of `AbortSignal.timeout`.
- **What it accepts:** a call to the class function, or a name.
- **What it rejects:** a numeric literal, arithmetic on one, and a name that resolves within the same file to either.
- **The exception:** a limit a test checks carries the rule's disable comment with its reason (ESLint's `--`
  description).
- **Helpers, through the type check.** Tests are linted without type information (`tseslint.configs.disableTypeChecked`
  applies to `__tests__/**/*.{ts,mjs}` in `eslint.config.js`), so the rule cannot see a helper's parameter types.
  Instead, every helper's limit parameter is typed `TimeLimit`, and the test type check rejects a bare number passed to
  a helper, a positional one such as `startRefWriter`'s third argument included.
- **The loss:** a bare number exported from one test module and used as a limit in another passes both checks. The
  conversion (§ 3) removes every such site there is, so only a new one could slip through, for review to catch.

### 5. The nightly's Linux leg and task locations

- **The leg.** `full-portability.yml` gains Linux (`ubuntu-latest`) in its shard matrix: the whole suite except the
  timing suites' own job, with the bursts on (`ARC_STORE_BURSTS=1`), at the same head on the same night as Windows and
  macOS, on free hosted runners, in as many shards as its recorded durations need to fit the job.
- **A duration source only.** The Linux jobs run with job-level `continue-on-error`, so no Linux failure, setup and
  upload included, sets the run's conclusion; Linux pass and fail stay `ci.yml`'s. A workflow contract test holds this.
  A failed Linux job's report still counts its passing cases, like any platform's; a job that wrote no report
  contributes none. The known-failures check (§ 13) stays the nightly's red or green signal, and reads only Windows and
  macOS.
- **Its reports** are named like the other shards' (`full-portability-report-Linux-<shard>-<attempt>`). The report
  matcher `portability-verdict.ts` uses (`reportArtifact` in `src/lib/portability-verdict/reports.ts`) accepts only
  `Windows` and `macOS` names, so it ignores them.
- **Task locations.** Every nightly shard runs Vitest with `--includeTaskLocation`, so each JSON report row carries
  `location`: the line and column of the call in the test file that registered the case. Each row also carries the
  case's `meta`, which Vitest's JSON reporter writes whole when no `filterMeta` is set.
- **Contract tests and documents.** `duration-layout-workflow.test.ts` and `review-gate-workflows.test.ts` pin the leg,
  its `continue-on-error` and `--includeTaskLocation`. `/.arc/reference/TECHNICAL-OVERVIEW.md` § 3 Infrastructure's
  Runners line and `/.arc/system/rules/DEV-RULES.PROJECT.md` § Test execution, which say the nightly runs Windows and
  macOS, state the Linux leg and that it sets no conclusion.
- **The first Linux durations.** Once the leg is on the branch, a session dispatches `full-portability.yml` at the
  branch head (`gh workflow run full-portability.yml --ref <branch>`) on separate days, as many as the nights-read
  setting, any time after about 5 pm CT once `gh run list` shows no other run in progress or queued. The interim form
  keeps today's values, so these runs measure what `main`'s nightlies measure. They are not nights (§ 6): the derivation
  reads them by run ID, and the nightly reads of `portability-verdict.ts` (`nightlies` in
  `src/scripts/portability-verdict.ts`) list only `main`'s runs.

### 6. What the derivation reads

- **Nights.** A night is one `schedule` run of `full-portability.yml` on `main`; a dispatch on `main` is never one. The
  derivation reads attempt 1 of each night, whose report artifacts keep their attempt in their names, so a rerun night
  still gives samples. A dispatch on any branch is read only when its run ID is named. The table records every run ID
  and attempt read.
- **The window** is the last nights, as many as the nights-read setting, plus any runs named.
- **Samples.** Every passing case row in a JSON report (`status` `passed`, with its `duration`), on any of the three
  platforms and the timing job's report included, is a sample of that case, and only samples size a class or a
  factor. A failure of any other kind, a skip, or a file that did not load contributes nothing, so another case's
  failure never discards a measurement.
- **Timeouts** are classified only from a run that carries the shard record (§ 13), by the timer its first recorded
  error names: a case limit (`Test timed out in <n>ms.`), a hook limit (`Hook timed out in <n>ms.` or the around-hook
  message), or a helper's limit (`TestTimeLimitError` anywhere along its cause chain). A timeout never raises a class:
    - a stop at a helper's or a hook's own limit lists that limit for an evidenced move;
    - a stop at the case's limit, while the case's passing runs fit its class with the margin, flags the case as a
      suspected intermittent hang (§ 10); when they do not fit, the samples raise the class themselves;
    - a case the known-failures list holds is never flagged;
    - a case with a timeout among the runs read is never listed to come down.
- **Runs without the record.** A failed row in a run without the shard record cannot be classified. It only keeps its
  case off the come-down list and, in the first derivation, at today's effective limit or above; it flags no hang and
  lists no helper or hook limit. A case that times out only in such runs is flagged by a later derivation if it
  recurs. Reading those runs' error text as a second classifier is set aside.
- **Grouping.** Rows group by file and full name. Rows one `it.each` registers under one title share its declaration,
  whose class covers the slowest of them; task location cannot tell them apart, since each reports the `it.each` call. A
  renamed case starts a new history.
- **Each row's limit** comes from the `task.timeout` metadata (`TEST_COST_VITEST_TIMEOUT_META` in
  `src/lib/test-cost/metrics.ts`), which `__tests__/helpers/unit-setup.ts` records today for the unit projects only and
  § 9 extends to every project. The first derivation needs no row's limit: it takes today's values from the inventory.

### 7. The lifted-limit run

Its purpose is a real duration for each case that never passes at its current limit.

- **When.** After the known-failures change (§ 13) merges into `main` and `main` into this branch, and after at least
  one nightly on `main` carrying the shard record.
- **What it lifts.** From the window's nights that carry the shard record: each case that ended at a time limit and
  never passed in any report read, on the platform where it ended, selected by name; and each suite-level hook that ended
  at its limit, selected by its file with the cases it blocks. It leaves out a case the known-failures list holds, and a
  case that was skipped, failed an assertion or already passes, such as the burst cases and the timing suites at their
  900 s limits.
- **The vehicle.** A throwaway branch, cut from this branch, carries one commit. The commit switches the lift on in the
  class function, ten times every limit routed through it, capped so each case fits one job with room for setup and
  upload, and replaces `full-portability.yml`'s shard matrix with the planned jobs, each naming its platform, its files
  and the case names it runs, with the shard record on. A session dispatches it with
  `gh workflow run full-portability.yml --ref <throwaway-branch>`, which runs that branch's copy of the workflow. Nothing
  from the branch lands: the plan, the run IDs and each case's outcome go into `notes-test-suite-contention-hardening.md`,
  and the first derivation reads the run by its ID. Tenfold is the factor the known-failures process's own raised-limit
  runs use (§ 13), so a case either calls hung was hung under the same test.
- **The job plan.** Each job's capped case limits, plus the hook class for each suite-level hook its files run, plus its
  setup, fit the planned share of the 150-minute job. The rest is left for per-test hooks and upload: every per-test
  hook callback has its own timer, and fixtures register them at run time, so no count from source bounds them. A file
  that would not fit one job is split by case.
- **Outcomes.**
    - A case that passes is slow. Its duration is one sample, provisional like any other: later nightlies at its new limit
      add more.
    - A case that fails an assertion is an ordinary failure. It is not sized, and goes to the known-failures process.
    - A case whose first recorded error is Vitest's own limit or `TestTimeLimitError` along its cause chain ended at its
      capped lifted limit and is unresolved at the cap. It is a suspected hang, not a proven one, since nothing
      establishes that tenfold or one run settles it. It is not sized from that run (§ 8.3 sets its floor), and it is
      routed (§ 10). `local-vitest-related.test.ts`'s 13 cases, which end at exactly 90 s on Windows every night where
      macOS runs them in about 8 s, are the likely first.
    - A failure that ran past its case's original limit without either error is read by the session before it is
      routed: a helper that kills its child can turn a hang into an ordinary-looking failure, as
      `runVitestControllerFixture` in `__tests__/helpers/vitest-controller-fixture.ts` does with exit code 1.
    - A case whose result is unclear, or whose job ended without its report, is inconclusive. It runs once more, in a job
      of its own. A second inconclusive result stops for the session, which reads the job's log.

### 8. The derivation script

**8.1 Form.** A script beside `src/scripts/portability-verdict.ts`, run through its own npm script by a session, never
in CI and never at test time. It reads the table, the window's nights and any named run IDs (their report artifacts
fetched through `gh`), and the source; it writes raises into the table and at declarations in the working tree, for an
ordinary reviewed diff, and prints its lists (8.4).

**8.2 Raising.** For each declaration, it takes the slowest passing sample per platform across every row mapped to it
(8.5) and the class those samples need (1.1); it raises the declaration's class when that is above the current one.
It recomputes each factor and raises it when the percentile rises. It leaves helper classes and the hook class alone.

**8.3 The first derivation** reads `main`'s nightlies in the window, the branch-head dispatches (§ 5), a whole-suite
dispatch at the head it edits (8.5) and the lifted run, the last three by run ID. It replaces the interim classes and
factors with derived ones, folds in `nestedRunLimit`'s ×3, and proposes every named setting's default. It may set a
class below today's value, as a reviewed lowering (1.8). Its rules:

- a declaration with samples takes the smallest class that covers them on every platform with the margin;
- where the lifted run left a case unresolved on a platform, its declaration takes the smallest class that covers every
  passing sample on every platform with the margin and, times that platform's factor, is at least today's effective
  limit there, `nestedRunLimit`'s ×3 included; it comes down only from the list, once a fix lets the case pass and the
  nightlies give it samples;
- a declaration whose case failed in a run without the shard record is held at today's effective limit or above (§ 6);
- a declaration with no sample on any platform, skipped or failing for another reason everywhere, keeps today's value
  rounded up to a class;
- a declaration that registers several cases takes the highest class any of them needs;
- each helper class takes today's value rounded up to a class, each project default as 1.4 states, and every project's
  `hookTimeout` the hook class.

**8.4 Lists.** Each run prints:

- what could come down: declarations, project defaults and factors whose samples over the nights read would fit
  something lower with the margin, leaving out any case with a timeout among the runs read, or with a failure in a run
  without the shard record;
- suspected intermittent hangs (§ 6);
- helper and hook limits a stop reached, for an evidenced move;
- cases too slow to fit the ceiling (1.7);
- rows it could not map (8.5).

**8.5 Mapping a case to its declaration.** A row maps through its `location` (§ 5) to the class argument at that call;
for a call inside a wrapper on the wrapper list, to the wrapper's declaration; for a call that declares no limit, to its
project's default, adding an explicit class at the call when the case needs more. A row from a run without locations
matches a located row by file and full name. A row whose file changed since the run that located it, or whose call the
script does not recognize, is listed for the session instead of edited. The first derivation takes its locations from a
whole-suite dispatch of `full-portability.yml` at the head it edits, after the branch's last base merge, so the list
stays small; the script rewrites the class at each declaration, upward only outside the first derivation, to the highest
any of its rows needs.

**8.6 Reproducibility.** The table records the runs read, the settings and the source revision. Given the prior table,
that revision and those runs, the script reproduces its raises and its lists while the runs' report artifacts are kept
(`retention-days: 90` in `/.github/actions/full-portability-shard/action.yml`). Edits a session made for rows the
script listed (8.5) are not the script's, and the reviewed diff names them.

**8.7 When it runs.** When the near-limit list (§ 9) asks for it, at the re-derivation cadence, and at each inbox drain
(§ 10). A scheduled workflow opening pull requests is set aside: the table changes rarely and is a reviewed record.

### 9. The near-limit list

- The `task.timeout` metadata is recorded for every project's cases, not only the unit projects', so each report row
  carries its effective limit.
- A nightly step after the shards lists each case whose passing time used more than the near-limit share of its limit,
  per platform, as a machine-readable file uploaded with the run and in the run's summary. The list prompts a
  re-derivation. `test-cost-budgets` carries it to sessions.

### 10. Suspected hangs

- **Sources:** the lifted run's cases unresolved at the cap (§ 7); the nightly cases the derivation flags (§ 6); and,
  after landing, a hook that ends at its class (1.5).
- **Routing** follows the known-failures process (§ 13): to that process's open intake while it is open, to its per-file
  Errand queue once it lands, and, once its verification Errand closes, to a personal § Errand capture that
  `project-manager.ARC` ranks and whose fix runs as an Errand. The capture carries the case, its runs and logs, and its
  passing durations against its limit, and a known-failures entry cites it, so the nightly check stays green while the
  suspect stays visible.
- **The reader** of the nightly suspects, once that verification Errand has closed, is the session running the inbox
  drain (`primary.ARC` by default). At each drain it runs the derivation script and reads the nightly check for new
  suspects, then writes their captures and list entries; naming the drain rather than a session keeps the duty through
  a rename or retirement. `project-manager.ARC` writes the binding line into the project's `IN-FORCE.md` when the
  known-failures change closes. The duty ends when `test-cost-budgets` lands its carry of flagged suspects to sessions.

### 11. The store-suite profile

Derived limits make the store suites green, not cheaper, and each conformance case builds its fixture inside the case,
so one duration per case mixes setup with behavior. The build ranks the store-suite families by summed Windows time from
the nightlies' durations, with the lifted run's filling the cases that never passed, then profiles the top families on
their own, timing setup apart from the behavior under test and counting Git process starts. Each fix found is captured
as an Errand. Fixes keep fresh mutable repositories, real Git and every assertion.

### 12. Build order and delivery

1. **Inventory, class function and checks.** The module, the table in its interim form, `TimeLimit` and the conversion
   (§ 2, § 3); `vitest.config.ts` through the class function, with its unit test; the metadata test (§ 2); the lint rule
   (§ 4); the Linux leg, `--includeTaskLocation`, the contract tests and the two documents (§ 5). No effective limit
   changes. Then the branch-head dispatches (§ 5).
2. **The lifted run** (§ 7), once its conditions hold.
3. **The first derivation** (§ 8.3) with the derivation script's raising and mapping (8.1, 8.2, 8.5, 8.6): one reviewed
   diff setting the classes, factors, settings, hook class, helper classes, project defaults and every declaration's
   class, and removing the interim classes and `nestedRunLimit`.
4. **The near-limit list and re-derivation:** the metadata for every project and the nightly step (§ 9), and the
   script's lists (8.4).
5. **The store-suite profile** (§ 11).

The new ADR (§ 14) is written with the build and delivered in this change.

- **One pull request.** This change and the known-failures change (§ 13) both edit `full-portability.yml` and its
  contract tests; whichever lands second merges the other.
- **`store-cross-call-sharing`** raises no existing limit. The cases it adds carry their own named limits, which join
  the inventory if it lands first and take a class under the lint rule if it lands after. Once its retained
  `update-ref --stdin` process per store call makes store cases cheaper, the next re-derivation lists their limits to
  come down, for a session to lower.
- **The review and candidate suites** are derived now with the rest, and re-derived when a later change rewrites them.
- **Boundary:** one design unit (`assess-boundary-fit`: `stays one design unit`). It is one concern, hosted time limits,
  with one measurement. The forecast change set is about 6,000 to 7,000 lines across about 600 files, almost all
  mechanical conversion, under 10,000 lines; the spec is under 1,500 lines; the build is five steps. Local admission,
  selection by reach and test-cost budgets were cut to their own units on 2026-12-09, each touching separate code. The
  change set's review is chunked by its size.

### 13. Expected contracts from the known-failures change

`ci-cross-platform-hardening` is building these. They are available once its pull request merges into `main` and `main`
is merged into this branch. This spec and build step 1 do not wait for them; steps 2 to 4 do.

- **The shard record.** The top-level `test:full` runner writes it when `ARC_PORTABILITY_RECORD` names a path. It holds
  the platform and shard `i` of `n`; every collected test with its file, full name and state; each suite's and file's
  state; and every error from `TestCase.result().errors`, `TestSuite.errors()`, `TestModule.errors()` and the run
  itself, each with its `name`, `message` and `cause` chain. A shard ended by the job limit writes none.
- **`TestTimeLimitError`**, a class in `__tests__/helpers/`, which helpers hand back when they stop at their own limit:
  `runCli`, `runScript`, the ref and projection writers, the E2E helpers in `__tests__/e2e/helpers.ts`, `runShell` and
  `runVitestControllerFixture` among them. This change changes those sites' limit values, never what they hand back.
- **The time-limit rule.** A case is a time-limit case when its first error is `Test timed out in <n>ms.`,
  `Hook timed out in <n>ms.` or the around-hook message, or when `TestTimeLimitError` appears anywhere along its cause
  chain.
- **The known-failures list and its check.** `portability-known-failures.json` holds an array `entries`, each with
  `platform` (`windows` or `macos`), `file`, `kind` (`test`, `suite` or `file`), `name` (the JSON report's `fullName`),
  `cause` (`per-file`, a capture's ID or a shared fix's name) and optional `text`. The check
  (`npm run -s portability:check -- <run-id>`) reads every attempt of a nightly against the list; a missing shard or
  record is red. It reports time limits without counting them until its verification Errand's last change, which
  follows this change's landing; from then on an unlisted time limit is red.
- **Routing stages.** A hang goes to that change's intake while it is open, to its per-file Errand queue once it lands,
  and to a personal capture once its verification Errand closes (§ 10).
- **The raised-limit convention.** A listed case that times out in the run meant to prove its fix is rerun from a
  throwaway branch with its limits raised tenfold; the raised limits never reach `main`.

### 14. ADR dispositions

| Decision                                                                                     | ADR                                         |
| -------------------------------------------------------------------------------------------- | ------------------------------------------- |
| The limit model (§ 1, § 4, § 6's timeout rule, § 8's raise-only fit and lists, § 9's list)   | new, delivered by this change               |
| The ceiling on classes (1.7); project defaults as the floor (1.4)                            | covered by the new ADR                      |
| Build order (§ 12); the lifted run, its vehicle, scope and job plan (§ 7)                    | `none`: temporary                           |
| The branch-head dispatches; reading timeouts only from record runs (§ 5, § 6)                | `none`: temporary                           |
| The first derivation's floor for unresolved cases and its other rules (§ 8.3)                | `none`: temporary                           |
| Suspected-hang routing and the drain reader (§ 10)                                           | `none`: temporary, until a carry lands      |
| The store-suite profile; review and candidate suites now; store-suite order (§ 11, § 12)     | `none`: temporary                           |
| No shard-composition change; no mechanism near a product deadline (Non-Goals)                | `none`: temporary                           |
| The boundary (§ 12); the landing check and the success run (§ Success Criteria)              | `none`: temporary, this change's criteria   |
| Mapping by task location (8.5); nights and attempts (§ 6); the lint rule's forms (§ 4)       | `none`: tactical                            |
| The evidence probes' four Git calls (1.6)                                                    | `none`: tactical, the stated loss accepted  |
| Assertions stay strict; free hosted runners only                                             | `none`: meets none of the five criteria     |

The new ADR records: a limit is a hang detector; every limit is a named class times a derived factor per platform, Linux
the reference at factor 1, measured in the nightly's Linux leg; a factor is a percentile of per-case ratios above a Linux
floor, a case's class covers its slowest sample on every platform with the margin, classes stop at a share of the job,
a project default is the floor for the cases that inherit it, and a declaration registering many cases takes the highest
class any of them needs; a session re-derives with a script, never at run time, from each case's passing runs in the
nightly reports, raising a class or factor on one sample that needs it and never lowering one, while a session lowers
from the script's list in a reviewed change, with the fit's settings named and changed only in a reviewed diff; a case
moves to a slower class only with measured evidence in a reviewed change, never to clear a red run; every helper limit is
a named class times the factor, hooks take one hook class, and a limit a test checks keeps its literal value; a timeout
never raises a class: one at a helper's or hook's limit puts that limit up for review, and a case that ends at its case
limit while its passing runs fit its class, or does not finish under a lifted limit, is investigated as a hang; each
nightly publishes its near-limit cases, which prompts re-derivation; the lint rule and the type check enforce named
classes. It names the alternatives weighed and how this differs from common practice: deriving each first class, and
requiring evidence to move one.

## Alternatives & Rationale

- **Raising limits case by case after a red run** (today's practice). Each slow runner finds the next case, and a slow
  night changes a verdict. Replaced by derived classes and evidenced moves.
- **Treating contention as the cause:** serializing suites, contention-aware scheduling, or changing shard composition.
  The measurements put most of the excess on the platform (a median 2.6× Windows over macOS) and only part on shard load
  (correlation 0.36), so a factor per platform addresses it and no layout change is made.
- **Per-file factors or a derived limit per case.** They buy tighter hang detection, which no goal asks for, at the cost
  of a derived table per case and its churn. Classes keep the table small and each declaration readable.
- **Deriving limits at run time from recent durations.** A run's verdict would depend on history rather than code.
- **Lowering automatically.** Lowering buys only faster hang detection; a reviewed lowering from the list keeps every
  decrease visible. What is given up is limits that come down on their own, for example after store cases get cheaper,
  which waits for a session to act on the list.
- **Reading a timeout as a sample of at least its limit.** A case that hangs now and then would rise without end. A
  timeout instead never raises a class and is investigated by the timer that ended it.
- **Counting only whole nights.** No night would count while other failures remained; reading each case's passing runs
  keeps every measurement.
- **One shared bottom class for every project's default.** It would lower the 30 s defaults and add an explicit class to
  hundreds of integration and E2E cases, buying only faster hang detection.
- **A helper stop computed from the case's remaining time.** It could neither keep a timed-out body's later work
  attached to its case nor settle sibling child processes, so every helper limit is a named class instead.
- **A wrapper module the tests import in place of Vitest's own calls.** It would hide the mechanism; tests keep Vitest's
  calls with a named class at each.
- **Setting the classes on macOS instead of Linux.** Linux would run at values never measured there. Taking Linux
  durations from `ci.yml`'s jobs was also set aside: its integration and E2E jobs never run on a push to `main`, and no
  Linux job runs the bursts by default.
- **Landing the Linux leg on `main` ahead of this change.** It would be a second pull request and a third landing in the
  workflow contract tests.
- **Reading older reports' error text to classify timeouts.** A second classifier beside the shard record, for the few
  nights before it; the loss is a case that times out only on those nights going unflagged until it recurs.
- **A permanent dispatch input for the lifted run.** It would keep a one-off measurement's machinery in the nightly and
  its contract tests; the throwaway branch leaves nothing behind, and its output is reviewed through the first
  derivation's diff.
- **A type-aware lint rule.** Tests are linted without type information, so the rule stays syntactic and the type check
  holds helper parameters through `TimeLimit`.
- **Carrying a limit through the evidence probes** so it reaches the test as `TestTimeLimitError`. That would change
  what the probes record, for four rarely failing calls.
- **Proving the run of nights before the merge**, from branch-head dispatches on separate days. It would hold the merge
  for days and restart the count after any later code change.

**Prior art.** Classes and per-configuration multipliers are common practice: Chromium's and web-platform-tests'
timeout multipliers, Bazel's timeout classes and its warnings for over-generous limits, Playwright's `test.slow()`,
mochitest's `requestLongerTimeout`. None of the sources surveyed (also Mozilla, Go, Jest, Vitest and pytest-timeout)
publishes a percentile, margin, window or lowering rule, so those are named settings here. This design differs in
deriving each case's first class and in requiring evidence to move it.

## Cross-cutting Considerations

- **Testing.** Unit tests cover the class function and table (values, factors per platform, the lift and its cap, the
  interim form), the lint rule's accepted and rejected forms, the derivation script on fixture reports (the fit, raising
  only, each list, mapping by location and wrapper, the first derivation's rules, reproducibility), and the near-limit
  step. The workflow contract tests pin the Linux leg, its `continue-on-error`, `--includeTaskLocation` and the
  near-limit step. A unit test holds each project's defaults to their classes.
- **Cost.** The Linux leg adds Linux jobs to each nightly, and the lifted run and the branch-head dispatches each take a
  nightly's hosted time; all run on free hosted runners in this public repository. Collecting task locations adds a
  small cost at collection.
- **Rollout.** Step 1 changes no effective limit, so the branch-head dispatches measure today's behavior. The first
  derivation's diff, about 2,000 declarations, is generated by the script and reviewed as one change; rows the script
  lists are edited by the session. `main`'s merges into the branch are append-only, and a merge after the first
  derivation's mapping leaves new or changed cases to the next derivation.
- **Developer-facing impact.** A new test names a class for any limit it declares, and lint or the type check rejects a
  bare number. A local run uses its platform's factor. Raising a limit after a red run is no longer an option: a case
  moves only with its measured durations.
- **Documents.** `TECHNICAL-OVERVIEW.md` § 3's Runners line, `DEV-RULES.PROJECT.md` § Test execution, the new rule's
  entry in `eslint/README.md`, and the new ADR.
- **Security.** Test and CI configuration only; no workflow permission changes.

### Stated limits

- A helper class too small for a platform still stops a healthy call early until review raises it, as `runScript`'s 10 s
  does on the integrity script's Windows cases, where macOS takes about 3 s.
- A child process that outlives its timed-out case runs on, as today.
- A hosted stop at an evidence probe's Git call fails as an ordinary failure, listable only by its message text.
- A bare number exported from one test module and used as a limit in another passes lint and the type check.
- A case that times out only in runs without the shard record is not flagged until it recurs.
- The planning script for the lifted run is not reviewed code on `main`.
- Until `test-cost-budgets` carries it, the near-limit list reaches only someone reading the nightly.

## Success Criteria

This change lands when:

1. **The landing dispatch passes.** A `full-portability.yml` dispatch at the verified head, at attempt 1: on Windows and
   macOS no case ends at a time limit other than one listed as a suspected hang (§ 10); the timing jobs pass; and the
   Linux leg's reports are present without setting the conclusion. A time limit in it is met by an evidenced move or a
   suspected-hang listing, and the dispatch runs again.
2. **Every declared limit names a class** apart from a limit a test checks, which carries the lint rule's disable
   comment and its reason. The lint rule's tests pass, and the lint run is clean; the test type check holds every
   helper's limit parameter to `TimeLimit`; the unit test holds each project's defaults to their classes; the metadata
   test passes.
3. **The table is derived:** it holds the derived classes, factors, hook class, named settings, wrapper list and
   derivation record, and no interim class or `nestedRunLimit` remains.
4. **The script reproduces the table:** given the prior table and the source revision and runs the table records, while
   the runs' artifacts are kept, it reproduces the checked-in table and the class named at each declaration, apart from
   lowerings a session took from its list and edits for rows it listed, which the reviewed diff names.
5. **The landing dispatch lists its near-limit cases**, as a file and in its summary.
6. **The workflow contract tests** pin the Linux leg, its `continue-on-error`, `--includeTaskLocation` and the
   near-limit step.
7. **The lifted run is recorded:** its plan, run IDs and each case's outcome, with every unresolved case routed as a
   suspected hang.
8. **The store-suite families are profiled**, and each fix found is captured as an Errand.
9. **The documents are updated** (§ Cross-cutting Considerations) and the new ADR is written.

**After landing, the success run.** A verification Errand, captured when this change lands, reads `main`'s nightlies
from the first after the merge. It passes when, over a run of consecutive nights as long as the success-run setting, no
case ends at a time limit on hosted Windows or macOS other than a listed suspected hang. A timing-suite case has no such
exception, since the timing jobs keep their own result and have no list: one that ends at a time limit breaks the run.
Its reading rules:

- Every night counts, in order, at attempt 1. A night whose run has more than one attempt is passed over, and the next
  night continues the run. The Errand records each night's attempt and passes a night over if its attempt changes
  before the run closes.
- A night where a file failed to load or a hook failed, hiding a case that ended at a time limit on an earlier night,
  is passed over. The read uses the shard record, comparing each file and name's count of occurrences and their states,
  and passes over a night whose cases did not all run.
- A night whose shard ended at the job limit has no record for it. It is passed over, and the Errand reads the job's log.
- A night with an unlisted time limit is met by an evidenced move or a suspected-hang listing, and the count restarts
  from the next night.

## Open Questions

None blocks the build. The numbers come from the measurement, each under a rule fixed above: the class values and
factors; the defaults of the named settings (the Linux floor, the percentile, the class ratio, the margin, the nights
read, the near-limit share, the ceiling's share of the job, the re-derivation cadence and the success run's length),
proposed with the first derivation; the lifted run's planned share of a job and its lift cap, set in its commit; and
the Linux leg's shard count.

## Amendments

None.
