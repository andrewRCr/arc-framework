# Spec (`detailed` · `RFC`): test-suite-contention-hardening

- **Origin:** [internal]

- **Purpose:** Make `main`'s whole suite run on hosted Windows and macOS without timeouts by deriving every test time
  limit from measured hosted durations. Each limit is a named class times one factor per platform. A script a session
  runs re-derives them from the nightly reports, raising on evidence and listing what could come down for a reviewed
  change, and a lint rule keeps new tests on named classes. The measurements point to limits sized for Linux and macOS,
  rather than contention between concurrent runs, as the main cause of the timeouts.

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

The limits were sized where cases run about 2.6× faster than on hosted Windows, in that one run's comparison, and the
nightly spread tips the cases that sit near them. Shard load is associated with part of the spread, not most of it, so
the measurements point to the platform rather than contention between concurrent runs as the main cause, though none
of them varied concurrency. The cases that time out every night end at their limit, so their Windows durations are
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
6. **A case cut at its time limit does not change what a later case reads, in the files where that was found** (A3):
   they keep each case's state in the case by three mechanisms, each shown by a controlled overlap, and the runs before
   and after the first derivation count, on Windows and macOS, the failures of the case that runs next after each cut
   (§ 15).

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- **Fixing a failure that is not a time limit**, including a failed removal of a temporary tree after a timeout. Those
  are fixed against the known-failures list (§ 13), not here. This change loosens no assertion and adds none in place of
  a limit; a case the lifted run shows failing an assertion is handed on, not sized.
  Amended 2026-12-22 — a failure that a case cut at its time limit causes in a later case comes here while this change
  is open, wherever it shows, the lifted run included (§ 15) — the known-failures change's review deferred eight such
  findings here (A3).
- **Making tests or commands faster.** Derived limits make the store suites green, not cheaper. This change alters no
  product code, Git process use or fixture; the store-suite profile (§ 11) captures each fix as a separate Errand, and
  `store-cross-call-sharing` makes store calls cheaper. Loss: store cases keep their cost until those land.
  Amended 2026-12-22 — test helpers and fixtures change to keep a cut case's state in the case (§ 15), never to make
  them faster — the same deferral (A3).

  Amended 2026-12-30 — a fixture whose staged `node_modules` junction takes its cases or a hook to a limit on Windows
  writes `node_modules` to its repository's `.git/info/exclude` before it stages, since Git there stages every file
  behind a junction and the derived limits would otherwise fit that staging — 5.6's dispatches (A15).
- **Admitting or scheduling local checks.** A local runner takes its platform's factor; a local machine slowed by
  concurrent plans or runs keeps timing out at its platform's hosted values until `local-gate-admission` lands.
- **Changing shard composition, selecting tests by what a change reaches, or budgeting test stages.** The derived
  factor covers the part of the spread shard load explains. Loss: if mixing the store suites with the lifecycle cases
  still slows them, the factor sits higher and the nightly runs longer than it needs to, which stage budgets would show
  (`test-cost-budgets`). No layout comparison is made. Selection by reach comes with `test-selection-by-reach`, which
  plans once Errand `e61f3900` (`arc check increment` running an increment's related tests) lands; until then the gates
  select tests as they do today.
- **Carrying the near-limit list and flagged suspects to sessions.** Each nightly writes the list (§ 9); until
  `test-cost-budgets` carries it, only someone reading the run finds it, and the drain reader covers suspects (§ 10).
- **A mechanism for a case near a fixed product deadline**, such as the 120 s sync deadline `REF_SYNC_DEADLINE_MS` in
  `src/lib/store/ref/sync-deadline.ts`, which a test limit cannot move. The twenty-clone burst cases passed all five
  nights at 129 to 251 s on Windows. A failure whose cause is such a deadline under load, which the known-failures
  process hands back even when its message is not a time limit (§ 13), comes to this change while it is open, and that
  case then scales its concurrency to the runner on the platform where it nears the deadline; twenty simultaneous
  publishers stay covered on macOS and Linux, both run with the bursts on. After this change closes, such a failure
  goes to a personal capture that `project-manager.ARC` ranks, as a late suspected hang does.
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
  values. They sit a fixed ratio apart (the class ratio), the bottom class at the smallest limit in use today. The class
  k steps above the bottom one has the bottom class's value times the class ratio to the power k, rounded up to a whole
  millisecond, so rounding never accumulates (A5).
- Each platform has one **factor**. Linux's is 1. Windows' and macOS's are each a chosen percentile of that platform's
  per-case ratios. A case's ratio is its slowest passing duration on the platform over its slowest passing duration on
  Linux, across the runs read, counted only for a case that passed on both and whose Linux duration is above the Linux
  floor, since a tiny denominator makes a wild ratio. A platform with no factor takes Linux's. The percentile is the
  nearest rank: of the platform's n ratios in ascending order, the one at rank ⌈p × n⌉ for the percentile p, so a factor
  is always a measured ratio. A factor is stored rounded up to two decimal places, and every effective limit uses the
  stored value (A5).
- A declaration's **effective limit** on a platform is its class's value times that platform's factor, rounded up to a
  whole millisecond. That one value is used everywhere: at run time, in the fit, and against the ceiling, floors and
  helper order.
- A case's class is the smallest whose effective limit on every platform covers that platform's slowest passing sample
  with the margin. A limit covers a sample with the margin when it is at least the sample times the margin, a multiplier
  above 1 (A5). The tail of ratios the percentile leaves out so lands a case in a higher class instead of raising the
  factor for every case. A case with no Linux sample is sized on its other platforms alone.
- A sample is a passing row's reported duration rounded up to a whole millisecond as it is read, and every ratio, cover
  and stop comparison uses it. With the fit's settings given to at most four decimal places and a class ratio of at
  least 1.01, which the fit refuses otherwise, every product it rounds is then exact (A5).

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
  the hook class.
- A suite hook's duration is not measurable, so the lifted run shows only whether a lifted suite hook finishes under its
  lifted limit (§ 7). On each platform, the hook class's effective limit is at least the lifted limit under which every
  lifted suite hook finished there.
- After landing, a hook that ends at its class on Windows or macOS is routed as a suspected hang (§ 10). On Linux it
  only keeps its file's cases off the come-down list.

**1.6 Helper limits.** Every limit a test helper applies, whether a constant, a parameter default, a limit in a worker
process or a limit in code a test generates for its child, is a named class times the platform factor.

- A helper's class is a reviewed input. The first derivation's diff sets it from today's effective limit on every
  platform, rounded up to a class (A11), and only an evidenced move (1.8) changes it. The script never sizes it, and
  lists it for review when a stop at that limit appears (§ 8.4).
- A helper that stops at its own limit hands back `TestTimeLimitError` (§ 13). A limit inside a worker process or
  generated child code, or a watchdog that rejects with a plain error, never hands back `TestTimeLimitError`: the test
  sees only what that code reports (§ Stated limits).
- A watchdog built from a timer, which rejects or fails a wait when the timer fires, is a helper limit too, as in
  `__tests__/helpers/store/read-only-git-remote.ts`, which gives its Git daemon 5 s to become ready.
- A wait that gives up at a deadline, `vi.waitFor`, `vi.waitUntil` or `expect.poll`, takes that deadline from a class,
  and one called with no timeout takes an explicit class at today's 1 s default (A10).
- A helper in a separate worker process takes the class its parent passes. Two limits that must keep their order take
  named classes in that order, which a common factor preserves: `BARRIER_WAIT_TIMEOUT_MS` (30 s) in
  `__tests__/e2e/race-worker.ts` must outlast `DEFAULT_READY_TIMEOUT_MS` (20 s) in `__tests__/e2e/true-race.ts`.
- Two limits that a test's result or its cleanup needs in a set order form an ordered pair (A7), each side a classed
  limit or a limit a test checks (1.9). A case's, suite's or hook's limit can have to outlast a helper's: the readiness
  case in `__tests__/integration/helpers/race-process-time-limits.test.ts` over the 5 s readiness limit
  `readOnlyGitEndpoint` gives its Git daemon, and the `afterAll` in `__tests__/helpers/removal-sweep.ts` over
  `SWEEP_BUDGET_MS` in `__tests__/helpers/temp-repo.ts`. A classed limit can have to stay under a fixed one: the 8 s
  preparation poll in `__tests__/integration/gate-qualification.test.ts` under its unscaled 10 s controller deadline.
  Every ordered pair, the helper pair above included, is a reviewed input in the table (§ 2). On every platform its test
  runs, a pair's effective values keep their order, and the first derivation sets a classed outer declaration at least
  one class above a classed inner one (8.3).
- A limit inside code a test generates for its child process, such as the 10 s harness limit in
  `__tests__/integration/dev-build-managed-run.test.ts`, takes a class the test passes into the generated code.
- The evidence probes' four Git calls pass `AbortSignal.timeout` into `createExecaGitExec`: one in
  `ref-host-backend-evidence.test.ts` (5 s), two in `ref-host-race-evidence.test.ts` (5 s) and one in
  `store-ref-host-lease-races.test.ts` (3 s). Each takes a named class at its call. The probes (`probeBackend` in
  `__tests__/benchmarks/ref-host-backend.ts`, `probeReceiverLeaseRaces` in `__tests__/benchmarks/ref-host-lease-races.ts`)
  record a cancelled call as evidence, so these limits never reach the test as `TestTimeLimitError`, and in
  `ref-host-race-evidence.test.ts` a cancelled call can stand in for the rejection a negative probe expects (§ Stated
  limits).
- `nestedRunLimit`'s Windows ×3 folds into the derived factor at the first derivation, and `nestedRunLimit` goes.

**1.7 The ceiling.** No effective limit on any platform exceeds a set share of the nightly job's 150-minute limit
(`timeout-minutes: 150` in `/.github/workflows/full-portability.yml`), and the classes stop there. A case slower than
the top class adds a class in the reviewed diff, within the ceiling. A declaration whose samples need more than the
highest class the ladder allows, the last whose effective limit on every platform stays within the ceiling, takes that
class and is listed as too slow to fit, for a session to capture to be split or sped up (A6). A time limit such a
declaration still reaches is listed in the known-failures list under that capture (A6). The script never writes a table
that breaks the ceiling (8.2). A shard that still ends at the job limit writes no shard record (§ 13); the derivation
reads no samples from it.

**1.8 Movement.**

- The script raises a declaration's class or a platform's factor when one sample needs it, and never lowers one.
- It lists what could come down (§ 8.4). A session lowers from that list in a reviewed change, re-checking the effective
  limits that result, every class and factor it lowers taken together, against the samples of every case they reach and
  against every ordered pair (1.6, A7). The first derivation is such a change, but lowers nothing: no effective limit it
  writes is below today's on any platform (§ 8.3, A11).
- Outside the script, a declaration moves to a slower class only in an ordinary reviewed change that carries the case's
  measured durations (an evidenced move). A move up stands, since the script never lowers.
- A declaration the first derivation protects with a floor (8.3) carries it in the table: its effective limit on the
  platform where its case was left unresolved, or for a hook default the lifted limit under which every lifted suite
  hook finished there (1.5, A13). No lowering, whether of its class, of a shared declaration over it or of a factor,
  may take it below its floor there. The floor leaves only in a reviewed change, once the case passes with its fix on
  that platform and the nightlies give it samples there; a hook default's stays.
- A limit is never raised because a run went red.

**1.9 Limits a test checks.** A limit that is itself the behavior a test checks keeps its literal value. It passes
through the unscaled constructor (§ 2), never the class function, so it is never scaled or lifted, and the call carries
the lint rule's disable comment with its reason. `__tests__/e2e/anchored-sequence.e2e.test.ts` is one: it gives a step
2 s, holds the child for 12 s, and requires the timed-out result within 9 s.

### 2. The class function and the table

- **The module.** A module under `__tests__/helpers/` exports the class names as a closed union, a branded `TimeLimit`
  type (a number underneath), and the class function. Given a class name, the function returns that class's value times
  the running platform's factor (`process.platform`), rounded up to a whole millisecond, as a `TimeLimit`; Node's
  `AbortSignal.timeout` and child-process `timeout` options reject a fractional limit.
- **The unscaled constructor.** A second function brands a literal limit a test checks (1.9) as a `TimeLimit` without
  scaling or lifting it, so a helper typed to take `TimeLimit` still accepts it. The lint rule accepts it only under its
  disable comment (§ 4).
- **The table.** A checked-in data file beside the module holds each class's Linux value, each platform's factor, the
  hook class, the named settings (1.2), the wrapper list (§ 3), the floors (1.8), the ordered pairs (1.6, A7), the
  reviewed inputs each with the source revision its change was made against (8.6), each declaration they concern named
  by a reference that survives a line shift (8.6, A8), and the derivation record: each run read, by ID, attempt, head,
  platforms and kind (a night, a branch-head dispatch or the lifted run), with the name and digest of each report
  archive read; which of them located the rows (8.5, A8); a digest of the script's own output, the table, the class it
  wrote at each declaration and its lists; and the source revision the table was derived at (A9).
- **The lift.** The class function is the one place a lift applies: under a lift it returns ten times its value, capped
  by the lift cap. Only the lifted run's throwaway branch switches the lift on (§ 7); `main` carries no lift switch.
  Until the first derivation, `nestedRunLimit` applies the cap again after its Windows ×3, so no lifted limit exceeds
  the cap. A limit a test checks never passes through the function, so it stays.
- **The interim form.** Until the first derivation, the table reproduces today's effective value at every declaration
  on every platform: one interim class per value in use today, and every factor 1. `nestedRunLimit` keeps applying its
  Windows ×3 over the class function's value until the first derivation folds it into the factor.
- **The metadata test.** `__tests__/unit/test-timeout-metadata.test.ts`'s inherited-default case compares the recorded
  limit with the unit project's default class through the class function, not with 5,000 ms, so it holds at every
  table and under a lift.

### 3. Inventory and conversion

- **The inventory** covers every declared limit under `__tests__/` and in `vitest.config.ts`: the project defaults; each
  case's, suite's and hook's own limit, positional or as a `timeout` option; each helper's constants and parameter
  defaults; the limits of worker processes and of generated child code; every watchdog timer (1.6); and every
  `AbortSignal.timeout` argument. A rough pattern count, plain delays included: about 1,834 case and hook closings
  carrying a limit in 585 files, 245 `timeout:` options in 98 files, 65 limit constants in 61 files, and 170 uses of
  `CALL_LIMIT` or `nestedRunLimit`.
- **The conversion** routes each one through the class function, or a name bound to a call of it, keeping today's
  effective value (§ 2, the interim form). Each helper's limit parameter takes `TimeLimit`. A name that serves both as a
  case's or suite's limit and as a helper's, as `BURST_TIMEOUT_MS` in `__tests__/integration/store-ref-bursts.test.ts`
  does for its cases and for `startRefWriter`, is split into two names, each with its own class, since one is fitted to
  samples and the other is a reviewed input.
- **The wrapper list**, recorded in the table, names each wrapper or shared helper that registers cases under one limit,
  and the declaration that holds that limit: `caseTest` → `CASE_TIMEOUT_MS` in `__tests__/helpers/store/suite-tools.ts`,
  for one. Vitest records a case's location only when its test file is on the registering call's stack, so cases a
  helper module registers, such as the store conformance cases (`registerStoreConformanceSuite` in
  `__tests__/helpers/store/conformance-suite.ts`), carry none; such rows map only as 8.5 allows.
- **Limits a test checks** are marked as 1.9 states.
- The conversion changes no effective limit on any platform.

### 4. The lint rule and the type check

A custom ESLint rule beside the others in `eslint/`, applied to `__tests__/**`, with tests beside the other custom
rules' tests.

- **Where it applies:** the limit argument of a Vitest case, suite or hook registration (`it`, `test`, `describe` and
  their modifiers, and the hooks in 1.5), and a `timeout` property in their options object; any `timeout` or `timeoutMs`
  property or parameter default anywhere under `__tests__/`; and the argument of `AbortSignal.timeout`.
- **What it accepts:** a call to the class function, or a name.
- **What it rejects:** a numeric literal, arithmetic on one, a name declared in the same file as either or assigned
  either there before it is read, and a `vi.waitFor`, `vi.waitUntil` or `expect.poll` call given no timeout, which
  would wait Vitest's unscaled 1 s (A10): one with no options, options given as `undefined`, or options in an object
  literal, or in a local constant bound to one and used only as the poll's options, that set no timeout and hold no
  spread (A21).
- **The exception:** a limit a test checks passes through the unscaled constructor (§ 2) and carries the rule's disable
  comment with its reason (ESLint's `--` description); the rule rejects the constructor anywhere else.
- **Helpers, through the type check.** Tests are linted without type information (`tseslint.configs.disableTypeChecked`
  applies to `__tests__/**/*.{ts,mjs}` in `eslint.config.js`), so the rule cannot see a helper's parameter types.
  Instead, every helper's limit parameter is typed `TimeLimit`, and the test type check rejects a bare number passed to
  a helper, a positional one such as `startRefWriter`'s third argument included.
- **The loss:** a bare number exported from one test module and used as a limit in another, and a new inline watchdog
  timer, which the rule cannot tell from an ordinary delay, pass both checks. Lint also passes a name assigned a number
  after a read that runs later, such as a case body's, which the type check rejects only where the name is typed
  `TimeLimit`, as one a class call initializes is, and a poll whose options lint cannot see whole, such as options
  built by a call, holding a spread or kept in a constant the test also uses otherwise, whether or not they set a
  timeout (A21). The conversion (§ 3) removes every such site there is, so only a new one could slip through, for
  review to catch.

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
- **Task locations.** Every nightly shard and every timing job, on each platform that runs one, run Vitest with
  `--includeTaskLocation`, so each JSON report row carries `location`: the line and column of the call in the test file
  that registered the case, when Vitest finds one (§ 3). Each row also carries the case's `meta`, which Vitest's JSON
  reporter writes whole when no `filterMeta` is set.
- **Contract tests and documents.** `duration-layout-workflow.test.ts` and `review-gate-workflows.test.ts` pin the leg,
  its `continue-on-error` and `--includeTaskLocation`. `/.arc/reference/TECHNICAL-OVERVIEW.md` § 3 Infrastructure's
  Runners line and `/.arc/system/rules/DEV-RULES.PROJECT.md` § Test execution, which say the nightly runs Windows and
  macOS, state the Linux leg and that it sets no conclusion.
- **The first Linux durations.** Once the leg is on the branch, a session dispatches `full-portability.yml` at the
  branch head (`gh workflow run full-portability.yml --ref <branch>`) four times (A1), on separate days, any time after
  about 5 pm CT once `gh run list` shows no other run in progress or queued. The count does not follow the nights-read
  setting: once the leg is on `main`, every nightly adds Linux samples, and a later derivation raises any class or
  factor they need (§ 8.2). The interim form keeps today's values, so these runs measure what `main`'s nightlies
  measure. They are not nights (§ 6): the derivation reads them by run ID, and the nightly reads of
  `portability-verdict.ts` (`nightlies` in `src/scripts/portability-verdict.ts`) list only `main`'s runs.

### 6. What the derivation reads

- **Nights.** A night is one `schedule` run of `full-portability.yml` on `main`; a dispatch on `main` is never one. The
  derivation reads only completed runs, and attempt 1 of each night, whose report artifacts keep their attempt in their
  names, so a rerun night still gives samples. A dispatch on any branch is read only when its run ID is named. A
  derivation that writes records every run ID and attempt it read in the table; one that changes nothing prints them
  (§ 8.6).
- **The window** is the last nights, as many as the nights-read setting, plus any runs named.
- **Samples.** Every passing case row in a JSON report (`status` `passed`, with its `duration`), on any of the three
  platforms and every timing job's report included, is a sample of that case, and only samples size a class or a
  factor. A failure of any other kind, a skip, or a file that did not load contributes nothing, so another case's
  failure never discards a measurement.
- **Timeouts** are classified only from a run that carries the shard record (§ 13), by the timer its first recorded
  error names: a case limit (`Test timed out in <n>ms.`), a hook limit (`Hook timed out in <n>ms.` or the around-hook
  message), or a helper's limit (`TestTimeLimitError` anywhere along its cause chain). A timeout never raises a class:
    - a stop at a helper's or a hook's own limit lists that limit for an evidenced move;
    - a stop at the case's limit, while the case's passing runs on that platform fit the limit it stopped at, which its
      message names, with the margin, flags the case as a suspected intermittent hang (§ 10); when they do not fit, the
      samples enter the fit (§ 8.2), which raises a factor or the class or, at the highest class the ceiling allows,
      lists the case as too slow (1.7, A5, A6);
    - a stop at the case's limit with no passing sample on that platform among the runs read flags the case as a
      suspected hang, and raises nothing;
    - a case the known-failures list holds with an entry its time-limit error matches (§ 13) is never flagged;
    - a case with a timeout among the runs read is never listed to come down;
    - flags and listings come from Windows and macOS only, since the known-failures list has no Linux entries; a Linux
      timeout only keeps its case off the come-down list.
- **Reports without the record.** A failed row in a report without a shard record, from a run before the record lands or
  from the timing jobs, which write none (§ 13), cannot be classified. It only keeps its case off the come-down list
  and, in the first derivation, at today's effective limit or above; it flags no hang and lists no helper or hook limit.
  A case that times out only in such runs is flagged by a later derivation if it recurs. Reading those runs' error text
  as a second classifier is set aside. In a report with a record, a failed row counts as explained only by a failed test
  of its file and full name in the same archive's record with an error of its own, one such test for each failed row;
  any other failed row is read the same way and listed for a session to reread the report and the record (A5).
- **Grouping.** Rows group by file and full name. Rows one `it.each` registers under one title share its declaration,
  whose class covers the slowest of them; task location cannot tell them apart, since each reports the `it.each` call. A
  renamed case starts a new history.
- **Each row's limit** comes from the `task.timeout` metadata (`TEST_COST_VITEST_TIMEOUT_META` in
  `src/lib/test-cost/metrics.ts`), which `__tests__/helpers/unit-setup.ts` records today for the unit projects only and
  § 9 extends to every project. The first derivation needs no row's limit: it takes today's values from the inventory.

### 7. The lifted-limit run

Its purpose is a real duration for each case that never passes at its current limit.

- **When.** After the known-failures change (§ 13) merges into `main` and `main` into this branch, and after at least
  one completed `full-portability.yml` run on `main` carries the shard record: a nightly, or, while no nightly carries
  one, a run started by hand on `main` after that merge and read by its run ID (A2).
- **What it lifts.** From the window's nights that carry the shard record, or from that run started by hand (A2): each
  case that ended at a time limit and never passed in any report read, on the platform where it ended, selected by
  name; and each suite-level hook that ended at its limit, selected by its file with the cases it blocks. It leaves out
  a case the known-failures list holds with an entry its time-limit error matches (§ 13), and a case that was skipped,
  failed an assertion or already passes, such as the burst cases and the timing suites at their 900 s limits. The run
  started by hand only chooses cases: it is not a night (§ 6), and the first derivation does not read it (§ 8.3).
- **The vehicle.** A throwaway branch, cut from this branch, carries one commit. The commit switches the lift on in the
  class function, ten times every limit routed through it, capped so each case fits one job with room for setup and
  upload; the cap applies to each final limit, after `nestedRunLimit`'s ×3 (§ 2). It replaces every test job in
  `full-portability.yml`, the shard matrix and the timing jobs alike, with the planned jobs, each naming its platform,
  its files and the case names it runs, with the shard record on. A session dispatches it with
  `gh workflow run full-portability.yml --ref <throwaway-branch>`, which runs that branch's copy of the workflow. Nothing
  from the branch lands: the plan, the run IDs and each case's outcome go into `notes-test-suite-contention-hardening.md`,
  and the first derivation reads the run by its ID. Tenfold is the factor the known-failures process's own raised-limit
  runs use (§ 13), so a case either calls hung was hung under the same test.
- **The job plan.** Each job's capped case limits, plus each suite-level hook's capped lifted limit as the interim values
  set it, for every such hook its files run, plus its setup, fit the planned share of the 150-minute job. The rest is
  left for per-test hooks and upload: every per-test hook callback has its own timer, and fixtures register them at run
  time, so no count from source bounds them. A file that would not fit one job is split by case.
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
      routed: a deadline in code a test generates for its child, as in `dev-build-managed-run.test.ts`, can turn a
      hang into an ordinary-looking failure.
    - A selected suite hook's outcome is read from the shard record phase by phase. Setup and teardown each finished,
      or one ended at its capped lifted limit, which makes the hook a suspected hang, routed (§ 10); a phase the record
      does not show is inconclusive. Samples from children that passed count whatever teardown did, and children a
      failed setup hid have none (8.3). A hook that finished bounds the hook class (1.5).
    - The run's rows are reconciled against the plan by platform, file, full name, number of occurrences and whether
      each ran. A case whose result is unclear, whose job ended without its report, or that the plan named but did not
      run, whether no report holds it or its row shows it skipped by a filter or a failed hook, is inconclusive. It
      runs once more, in a job of its own. A second inconclusive result stops for the session, which reads the job's
      log. A case its file's selected suite hook hid in both runs, that hook ending at its capped lifted limit each
      time, is hidden behind the hook (A4). It is not sized from the lifted run; its declaration follows 8.3 on its
      samples elsewhere, and, like a case hidden on every counted night, it is proven once the hook's fix lands. The
      hook itself is routed (§ 10).
    - Whatever its outcome above, a failure traced to a cut case before it in its file comes here (§ 15, A3).

### 8. The derivation script

**8.1 Form.** A script beside `src/scripts/portability-verdict.ts`, run through its own npm script by a session, never
in CI and never at test time. It reads the table, the window's nights and any named run IDs (their report artifacts
fetched through `gh`), and the source; it writes raises into the table and at declarations in the working tree, for an
ordinary reviewed diff, and prints its lists (8.4). Given `--lists` in place of `--write`, it reads and computes the
same way and prints the lists, writing no file (A18).

**8.2 Raising.** For each declaration, it takes the slowest passing sample per platform across every row mapped to it
(8.5) and the class those samples need (1.1); it raises the declaration's class when that is above the current one.
It recomputes each factor and raises it when the percentile rises. It leaves helper classes and the hook class alone.

**Fail closed.** The script writes a change only when it can establish it exactly: each row's declaration, uniquely,
from the registering source as it stands (8.5); and one set of factors under which every class it writes covers its
samples with the margin, apart from a declaration too slow for the ceiling, which takes the highest class the ceiling
allows (1.7, A6), and every floor, the ceiling and every ordered pair (1.6, A7) hold, in whole milliseconds (1.1).
Whatever it cannot make consistent it leaves unwritten and lists for the session. Rows that carry no location and that
no wrapper maps (8.5, A8), the store conformance cases' and those `registerDeliveryPositionSuite` and
`registerCandidateLineageSuite` register, are expected on that list at every run, at one session read for each family's
shared declarations; other listed items are expected rarely, each costing a read.

**8.3 The first derivation** reads `main`'s nightlies in the window, the branch-head dispatches (§ 5), a whole-suite
dispatch at the head it edits (8.5) and the lifted run, the last three by run ID. It replaces the interim classes and
factors with derived ones, folds in `nestedRunLimit`'s ×3, and proposes every named setting's default. It lowers nothing
(A11): each declaration, helper, project default and other class call takes the smallest class that meets the rules
below and whose effective limit on every platform is at least today's there, `nestedRunLimit`'s ×3 included, and a
factor the fit would set below today's 1 stays 1, to come down only from the list (8.4). Where keeping a limit at
today's would break the ceiling, the script writes nothing and lists it. It finds every class call under the tests, not
only those a row reaches, and writes each that no row reaches by the rule for a declaration with no sample. Its rules:

- a declaration with samples takes the smallest class that covers them on every platform with the margin, or, when no
  class within the ceiling does, the highest the ceiling allows (1.7, A6);
- where the lifted run left a case unresolved on a platform, its declaration takes the smallest class that covers every
  passing sample on every platform with the margin and, times that platform's factor, is at least today's effective
  limit there, `nestedRunLimit`'s ×3 included; the table records that limit as the declaration's floor on that
  platform (1.8);
- a declaration whose case failed in a report without the shard record is held at today's effective limit or above
  (§ 6);
- a declaration with no sample on any platform, skipped or failing for another reason everywhere, keeps today's
  effective limit on every platform, rounded up to a class;
- a declaration that registers several cases takes the highest class any of them needs;
- a classed declaration in an ordered pair takes a class that keeps the pair in order on every platform its test runs, a
  classed outer at least one class above a classed inner, and one that no class keeps in order is listed (1.6, A7);
- each helper class takes today's effective limit on every platform, rounded up to a class, each project default as 1.4
  states, and every project's `hookTimeout` the hook class, at least the lifted limits its suite hooks finished under
  (1.5), which a reviewed floor on each hook default then keeps (1.8, A13).

**8.4 Lists.** Each run prints:

- what could come down (A13): declarations, project defaults and factors whose samples over the runs read would fit
  something lower with the margin, leaving out any case with a timeout among the runs read or with a failure in a report
  without the shard record, any case on a platform where the checkout's known-failures list holds a failure of its file
  or an enclosing suite and none of the nights the nights-read setting selects gives it a passing sample there, and any
  lowering that would take a declaration below its floor (1.8) or break an ordered pair (1.6, A7). A declaration or
  default is listed only when every case it reaches has a passing sample among the runs read and none is left out, so a
  case skipped on every platform keeps it off the list. Each lowering starts from the value the run leaves, after its
  own raises, and is tested alone, with every other class and factor as the run leaves them; the session rechecks those
  it takes together (1.8). A factor's lower value is its fitted one (1.1), listed only when a ratio was measured for it
  and it is below the current factor, no case is left out on that platform for the known-failures list, and every case
  that ran on that platform among the runs read, apart from one at a limit a test checks (1.9), maps to its declaration,
  has a passing sample there, is left out for none of the reasons above and would still fit there; its item notes that
  it also shortens every classed limit there that no sample measures, such as a helper's. Otherwise the list gives the
  reason it is withheld;
- suspected hangs (§ 6);
- helper and hook limits a stop reached, for an evidenced move;
- cases too slow to fit the ceiling, and changes it could not make consistent (1.7, 8.2);
- rows it could not map (8.5).

**8.5 Mapping a case to its declaration.** A row maps only to a declaration the registering source, as it stands at the
head the script reads, establishes uniquely (8.2). Each row maps through one locating run (A8), whose row of the same
file and full name gives the location the mapping reads: a run the session names as the locating run, as the first
derivation names the whole-suite dispatch of `full-portability.yml` at the head it edits, after the branch's last base
merge, and as a derivation before this change lands on `main` names a dispatch at its head, since `main`'s nightlies
carry locations only once it lands; otherwise the newest night read. A row's own location from any other run is never
read, so a sample from an older run reaches the call its case is registered at now. Through that location a row maps to
the class argument at that call; for a call to a wrapper on the wrapper list, to the wrapper's declaration; for a call
that declares no limit, to the nearest enclosing suite's limit, which applies to every case inside it, as the 120 s
`describe` limit in `__tests__/integration/review-fan-out-lifecycle.test.ts` does, and only without one to its project's
default, adding an explicit class at the call when the case needs more. A suite limit is a declaration that registers
many cases (1.3). A row the locating run holds with no location maps through a wrapper on the wrapper list only when its
file's one registration is a single call to that wrapper and the wrapper registers every case under its one declaration,
as `registerProjectionBurstSuite` does in the two projection-burst files (A8). A helper that registers cases under more
than one limit, as `registerStoreConformanceSuite`, `registerDeliveryPositionSuite` and `registerCandidateLineageSuite`
do, is not on the wrapper list, and a call to it is not recognized. Listed for the session instead of edited, every
declaration its rows could reach kept from lowering: a row whose file and full name the locating run lacks, holds in
rows that do not all share one location, a located and an unlocated row of one name included, or holds only with no
location that a wrapper maps; a row whose file, wrapper source or binding file changed between the locating run's head
and the source the script reads; and a row whose call the script does not recognize. A renamed case starts a new history
(§ 6). Before it writes, the script checks that the head is still the one it read and that no file under the package's
tests or its Vitest config differs from that head, a new file included; any difference withholds every write, which is
listed for the session to run it again. The script rewrites the class at each declaration, upward only, the first
derivation included (A11), to the highest any of its rows needs.

**8.6 Reproducibility.** Helper classes, the hook class, the floors, the ordered pairs (A7) and evidenced moves are
reviewed inputs: the script never derives them. The table names the declaration each concerns by a reference that
survives a line shift: a named constant by its file and binding, an unnamed call by its file and the full names of the
cases it registers (A8); a limit with neither, a hook's, a helper's, one inside a test body or a project's hook default,
takes a named binding in a commit that changes no limit's value and lands before the derivation that records it reads
the source, so every reference resolves at the source revision the table records (A10). A reference that does not
resolve to exactly one declaration in the source the script reads stops the change it guards, which is listed. The table
records each with the source revision the change that set it was made against, since a change cannot name its own
commit, beside the runs read, the settings and the source revision. A replay takes the reviewed inputs as given, the
first derivation's from the table it wrote, and recomputes only case classes and factors: given the prior table, the
reviewed inputs, that revision and those runs, the script reproduces its raises and its lists while the runs' report
artifacts are kept (`retention-days: 90` in `/.github/actions/full-portability-shard/action.yml`). Edits a session made
for rows the script listed (8.5) and its lowerings from the list are not the script's, and their reviewed diffs name
them. A run that changes nothing writes no record and leaves the prior one in place, so its lists are outside the
replay; it prints the runs and attempts it read beside them, and a lowering taken from them names those runs in its
reviewed diff, which rechecks it (1.8, A13).

The script reads every report its record will name, or stops: a run named to it with no report at its attempt, or a
report archive a record names that is missing or whose digest differs from the record's, stops it before it writes, so a
missing run never reads as an empty one, and a run recorded with no archive replays with none (A9). A replay checks out
the recorded source revision clean and runs that revision's own script on the record alone: the recorded reports, each
matched to its digest; the settings, all nine, the ceiling as its share of the job, and the reviewed inputs that the
result's table records; and the known-failures list as that revision holds it. It compares its whole output, the table,
the class it writes at each declaration and its lists, with the output digest the record holds, and a missing, expired
or changed report stops it before it writes. The result differs from that output only by the session's edits, which its
reviewed diff names (A9).

**8.7 When it runs.** When the near-limit list (§ 9) asks for it, at the re-derivation cadence, and at each inbox drain
(§ 10), whose run takes `--lists` and writes nothing (A18). A scheduled workflow opening pull requests is set aside: the
table changes rarely and is a reviewed record.

### 9. The near-limit list

- The `task.timeout` metadata is recorded for every project's cases, not only the unit projects', so each row of a case
  that runs carries its effective limit.
- A nightly step after the shards and timing jobs, reading every report they wrote, lists each case whose passing time
  used more than the near-limit share of its limit, per platform, as a machine-readable file uploaded with the run and
  in the run's summary. The list prompts a re-derivation. `test-cost-budgets` carries it to sessions.

### 10. Suspected hangs

- **Sources:** the lifted run's cases and suite hooks unresolved at the cap (§ 7); the nightly cases the derivation
  flags (§ 6); and, after landing, a hook that ends at its class on Windows or macOS (1.5).
- **Routing** follows the known-failures process (§ 13): to that process's open intake while it is open, to its per-file
  Errand queue once it lands, and, once its verification Errand closes, to a personal § Errand capture that
  `project-manager.ARC` ranks and whose fix runs as an Errand. The capture carries the case, its runs and logs, and its
  passing durations against its limit. Until the check counts time limits and marks hangs (§ 13), a time limit leaves
  the nightly green unlisted, and an entry whose case passes at a single attempt in three scheduled nightlies running
  turns the nightly red as cleanup until the entry leaves. So until then a known-failures entry cites the capture only
  for a suspect with no passing sample on its platform among the runs read, which stops every night; an intermittent
  suspect's capture alone keeps it visible, and its entry goes on with the change that makes the check count time limits
  (A14). An entry whose case passed in each of the derived limits' three whole-suite dispatches leaves the list with
  this change, so no nightly after landing turns red to clear it (A19).
- **The reader** of the nightly suspects, once that verification Errand has closed, is the session running the inbox
  drain (`primary.ARC` by default). At each drain it runs the derivation script with `--lists`, which writes nothing
  (A18), and reads the nightly check for new suspects, then writes their captures and list entries; naming the drain
  rather than a session keeps the duty through a rename or retirement. `project-manager.ARC` writes the binding line
  into the project's `IN-FORCE.md` when the known-failures change closes. The duty ends when `test-cost-budgets` lands
  its carry of flagged suspects to sessions.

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
   class, and removing the interim classes and `nestedRunLimit`. The cut-case sites (§ 15) and the names and classes
   8.6 and 1.6 ask for (A10) land first, before the dispatch that locates every case (A3).
4. **The near-limit list and re-derivation:** the metadata for every project and the nightly step (§ 9), and the
   script's lists (8.4).
5. **The store-suite profile** (§ 11).

The new ADR (§ 14) is written with the build and delivered in this change.

- **One pull request.** This change and the known-failures change (§ 13) both edit `full-portability.yml` and its
  contract tests; whichever lands second merges the other.
- **`store-cross-call-sharing`** raises no existing limit. The cases it adds carry their own named limits, which join
  the inventory if it lands first and take a class under the lint rule if it lands after. Once its retained
  `update-ref --stdin` process per store call makes store cases cheaper, their limits can come down from the come-down
  list (§ 8.4), for a session to lower.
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
  `runVitestControllerFixture` among them. This change changes those sites' limit values, never what they hand back. A
  stop inside a worker process or generated child code, or at a watchdog that rejects with a plain error, is not
  covered.
- **The time-limit rule.** A case is a time-limit case when its first error is `Test timed out in <n>ms.`,
  `Hook timed out in <n>ms.` or the around-hook message, or when `TestTimeLimitError` appears anywhere along its cause
  chain.
- **The known-failures list and its check.** `portability-known-failures.json` holds an array `entries`, each with
  `platform` (`windows` or `macos`), `file`, `kind` (`test`, `suite` or `file`), `name` (the JSON report's `fullName`),
  `cause` (`per-file`, a capture's ID or, before that change lands, a shared fix's name) and `text`, a part of the
  message that stays the same from run to run, which every entry carries once that change lands. An error matches an
  entry whose platform, file, kind and name are its own and whose `text` its message or a message along its cause chain
  contains. The check (`npm run -s portability:check -- <run-id>`) reads every attempt of a nightly against the list; a
  missing shard or record is red. A scheduled nightly also reads its two predecessors, and a listed case that passed at
  a single attempt in all three is red as cleanup, each such night until its entries leave. The check reports time
  limits without counting them until its verification Errand's last change, which follows this change's landing; from
  then on an unlisted time limit is red. That same change sets how the list marks a hang and matches a time limit to it;
  until then a suspected hang that takes an entry (§ 10, A14) takes an ordinary one, whose cause is its capture's ID,
  or `per-file` while a queued Errand holds it.
- **The timing jobs** run `test:file`, write no shard record and have no list; a nightly is green only when both pass.
- **Routing stages.** A hang goes to that change's intake while it is open, to its per-file Errand queue once it lands,
  and to a personal capture once its verification Errand closes (§ 10).
- **Deadlines under load go back.** A failure whose cause is a product deadline under load is handed to this change even
  when its message is not a time limit (Non-Goals).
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
| The near-limit list's carry to sessions by `test-cost-budgets` (§ 9)                         | `none`: temporary, until that change lands  |
| The store-suite profile; review and candidate suites now; store-suite order (§ 11, § 12)     | `none`: temporary                           |
| No shard-composition change; no mechanism near a product deadline (Non-Goals)                | `none`: temporary                           |
| The boundary (§ 12); the landing check and the success run (§ Success Criteria)              | `none`: temporary, this change's criteria   |
| Mapping by task location (8.5); nights and attempts (§ 6); the lint rule's forms (§ 4)       | `none`: tactical                            |
| The evidence probes' four Git calls (1.6)                                                    | `none`: tactical, the stated loss accepted  |
| Keeping a cut case's state out of later cases (§ 15)                                         | `none`: tactical                            |
| Assertions stay strict; free hosted runners only                                             | `none`: meets none of the five criteria     |

The new ADR records: a limit is a hang detector; every limit is a named class times a derived factor per platform, Linux
the reference at factor 1, measured in the nightly's Linux leg; a factor is a percentile of per-case ratios above a
Linux floor, a case's class covers its slowest sample on every platform with the margin, or, too slow for that, takes
the highest class the ceiling allows (A6), classes stop at a share of the job, a project default is the floor for the
cases that inherit it, and a declaration registering many cases takes the highest class any of them needs; a session
re-derives with a script, never at run time, from each case's passing runs in the nightly reports, raising a class or
factor on one sample that needs it and never lowering one, while a session lowers from the script's list in a reviewed
change, with the fit's settings named and changed only in a reviewed diff, and the table records its runs, settings,
source revision and reviewed inputs so the script reproduces it while the reports are kept; a case moves to a slower
class only with measured evidence in a reviewed change, never to clear a red run; every helper limit is a named class
times the factor, hooks take one hook class, and a limit a test checks keeps its literal value; a timeout never raises a
class: one at a helper's or hook's limit puts that limit up for review, and a case that ends at its case limit while its
passing runs fit the limit it ended at (A5), or does not finish under a lifted limit, is investigated as a hang; each
nightly publishes its near-limit cases, which prompts re-derivation; the lint rule and the type check enforce named
classes. It names the alternatives weighed and how this differs from common practice: deriving each first class, and
requiring evidence to move one.

### 15. Cut cases

Vitest stops waiting for a case or a per-case hook at its time limit but cannot stop its body, which runs on in the
same worker beside the cases after it in its file; hosted Windows cuts about 150 to 270 cases a night. A cut body that
changes process-wide state, a fixture its file's cases share, or a variable or cleanup list they share can change what
a later case reads: that case most often fails with an error of its own, and it can run against the wrong state (A3).

- **The rule.** Each case's state stays in the case, by three mechanisms:
    - **Shared process settings,** `PATH` and other `process.env` keys, the working directory, a `vi.stubEnv` stub and
      the in-repo store override: a case's change, and every read and program launch in its setup or body that depends
      on one, a child's inherited environment and working directory included, take it from one turn of one queue,
      `runWithPath` in `__tests__/helpers/process-path.ts` or `runHandlerAt` or `runInProcessAt` in
      `__tests__/helpers/handler.ts`, passing the case's abort signal, so a queued turn whose case was cut never
      starts; or from a copy taken when its file loads. The two queues do not order against each other, so a case keeps
      a change and what depends on it in one of them;
    - **Shared templates:** a template several cases copy is built for the store it is keyed on, which its `arc init`
      is given when it starts, as a spawned CLI's environment is; the build neither reads nor restores the process's
      store override;
    - **Per-case values and cleanup:** a case or hook keeps what it builds in variables of its own or on its test
      context, and registers its cleanup on its own test context before its first await, since Vitest attaches a
      cleanup registered with the imported `onTestFinished` to whichever case is running when it is called; no list of
      cleanups is shared across a file's cases.
- **The sites** are the files under `__tests__/` where the rule was found broken:
  `integration/integration-landing-link-native.test.ts`, `integration/review-status-errand-fallback.test.ts`,
  `integration/init.test.ts`, `integration/start-dispatch.test.ts`, `e2e/wu-reconcile.e2e.test.ts`,
  `e2e/errand.e2e.test.ts`, `e2e/delivery-plan.e2e.test.ts`, `helpers/candidate-lineage-suite.ts`,
  `helpers/delivery-position-suite.ts`, `helpers/initialized-repository.ts`, `helpers/in-repo-store-override.ts` and
  `helpers/handler.ts`. Each is read against the three mechanisms where it stands when the work starts, and every place
  one applies is listed before any changes.

- **The tests.** Each mechanism has a controlled-overlap test: it holds case A past its end, lets case B set up and
  read, resumes A, and checks B's state again. The first covers a turn waiting and a turn running when A is cut, and a
  program B's setup launches; the second covers both stores and a later case reusing the cached template; the third
  covers a value and a resource that arrive after A's teardown, which B neither reads nor removes.

- **What stays.** The queues drop a waiting turn whose case was cut only when its caller passes that case's signal, and
  about 174 calls in 40 files pass none; their reads and writes stay outside the rule. Making the running case's signal
  the default would also cancel the shared template builds the queues run, which outlive the case that starts them, so
  that default is a design of its own, made only on the count's evidence. A turn already running when its case is cut
  runs to its end: nothing here stops a cut body (§ Stated limits).

- **The count.** It reads two runs on Windows and macOS: the dispatch that locates every case before the first
  derivation, still under the interim limits, and the first whole-suite dispatch of the derived limits, before any
  remedy or rerun. A cut is a case or per-case hook that Vitest stopped at its limit, as the run's shard record marks
  it; a helper's limit is not a cut. For each run and platform, from the shard records in the order each file ran, the
  count records the cuts, the case that ran next after each in its file, which of those failed with an error other than
  a time limit, and each such failure's cause, read against the cut case: one of the mechanisms above, another
  mechanism, unrelated, or unresolved. A platform whose records do not show its cases ran, in every shard, is recorded
  as not counted there, never as zero. The same counts on `main`'s nightlies in the window that carry the shard record,
  which run without these fixes, stand beside them; the timing job writes no shard record and is not counted. A failure
  traced to a waiting turn whose caller passed no signal brings the default above to the amendment gate; one traced to
  another mechanism is fixed at its site before the derived limits' dispatch runs again; an unresolved one is recorded
  as unresolved, never as none.

- **Not isolated:** a cut body's processor time. The cases after it run about 10% slower on Windows; § 6 keeps their
  samples, and § 10's rules apply to them as to any case.

## Alternatives & Rationale

- **Raising limits case by case after a red run** (today's practice). Each slow runner finds the next case, and a slow
  night changes a verdict. Replaced by derived classes and evidenced moves.
- **Treating contention as the cause:** serializing suites, contention-aware scheduling, or changing shard composition.
  The measurements point to the platform (a median 2.6× Windows over macOS in one run) and associate only part of the
  spread with shard load (correlation 0.36), so a factor per platform addresses it and no layout change is made.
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
  Each cut-case mechanism has its controlled-overlap test, and the count records the failures of the case that runs
  next after each cut (§ 15, A3).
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
- A hosted stop at an evidence probe's Git call fails as an ordinary failure, listable only by its message text. In
  `ref-host-race-evidence.test.ts` a cancelled call can also stand in for the rejection a negative probe expects, so the
  test passes on it. That is the probes' behavior today at their 5 s literals. How often it happens is unknown, since a
  passing test records nothing that shows it; the loss is a false passing sample and an unverified rejection. Personal
  Errand `a4a47d03` closes it by making the probes tell a cancellation from the rejection.
- A stop inside a worker process or generated child code, or at a watchdog that rejects with a plain error, is never
  flagged as a hang. The test fails only if that code reports an error to it, and the known-failures check counts that
  failure like any other.
- `holdLock`'s watchdog in `git-ref-transaction.test.ts` releases its lock and exits 0 when it fires, and the test does
  not check which release came first, so a lowering that brings that timer under the test's own release leaves the test
  passing whether or not Git met the lock.
- A bare number exported from one test module and used as a limit in another, and a new inline watchdog timer, pass
  lint and the type check.
- A name assigned a number after a read that runs later passes lint, and the type check too unless it is typed
  `TimeLimit`; a poll whose options lint cannot see whole passes lint with no timeout and waits Vitest's unscaled 1 s
  (A21).
- A case that times out only in runs without the shard record is not flagged until it recurs.
- The planning script for the lifted run is not reviewed code on `main`.
- The success run proves only the cases that ran. A case hidden behind a listed file or suite failure on every counted
  night is not proven; it is proven once that failure's fix lands and the nightlies run it, and until then its time
  limit stays as derived.
- The come-down list holds a hidden case only while the known-failures list holds its file or suite failure and the
  nights the nights-read setting selects give it no passing sample there (§ 8.4). A pass from a night before the failure
  began, or the entry's removal with its fix before a nightly runs the case, releases it, so a lowering can shorten its
  limit on evidence from before the fix. That needs a listed file or suite failure and a lowering that reaches its case
  meanwhile.
- The success run reads each night once. A rerun of a night it already counted, started after the read, goes unseen. A
  green night is rarely rerun, so this is expected seldom; the loss is one night counted on an attempt that a later one
  replaced, and the next derivation still reads attempt 1 alone (§ 6).
- Until `test-cost-budgets` carries it, the near-limit list reaches only someone reading the nightly.
- A case cut at its time limit runs on beside the cases after it in its file, and a turn of `runWithPath`,
  `runHandlerAt` or `runInProcessAt` already running when its case is cut runs to its end. Outside the files § 15
  names, and in the calls that pass no signal, what it changes can still reach a later case, and § 15's count sees only
  a failure in the case that runs next after a cut; a resource the cut case creates after its cleanup has run can be
  left on disk (A3).
- A report archive lost before the first read of its run reads as fewer samples: the record's digests cover only what
  was read. Under A11 such a loss leaves a limit unraised and lowers none (A9).

## Success Criteria

This change lands when:

1. **The landing dispatch passes.** A `full-portability.yml` dispatch at the verified head, at attempt 1, is green
   under the known-failures check (§ 13), which turns a missing shard or record red and holds the list to its own entry
   rules; the Windows and macOS timing jobs pass; and the Linux leg's reports are present without setting the
   conclusion. On Windows and macOS no case ends at a time limit unless the list at that head holds an entry valid under
   those rules whose `text` the error's message, or a message along its cause chain, contains, as a suspected hang
   (§ 10) or another known failure of that case. A case whose full name its file repeats cannot be listed, so its time
   limit is never excused. A time limit in the dispatch is met by an evidenced move or a suspected-hang listing, and the
   dispatch runs again.
2. **Every declared limit names a class** apart from a limit a test checks, which carries the lint rule's disable
   comment and its reason. The lint rule's tests pass, and the lint run is clean; the test type check holds every
   helper's limit parameter to `TimeLimit`; the unit test holds each project's defaults to their classes; the metadata
   test passes.
3. **The table is derived:** it holds the derived classes, factors, hook class, named settings, wrapper list, floors,
   reviewed inputs with their revisions and derivation record, and no interim class or `nestedRunLimit` remains.
4. **The script reproduces the table:** given the prior table and the reviewed inputs, source revision and runs the
   table records, while the runs' artifacts are kept, it reproduces the checked-in table and the class named at each
   declaration, apart from the session edits 8.6 names, which their reviewed diffs name.
5. **The landing dispatch lists its near-limit cases**, as a file and in its summary.
6. **The workflow contract tests** pin the Linux leg, its `continue-on-error`, `--includeTaskLocation` and the
   near-limit step.
7. **The lifted run is recorded:** its plan, run IDs and each case's outcome, with every unresolved case and suite hook
   routed as a suspected hang.
8. **The store-suite families are profiled**, and each fix found is captured as an Errand.
9. **The documents are updated** (§ Cross-cutting Considerations) and the new ADR is written.
10. **Cut cases are kept apart** (A3): the files § 15 names follow its three mechanisms at every place they apply, each
    mechanism's controlled-overlap test passes, and the count on the dispatch before the first derivation and on the
    derived limits' first dispatch is recorded for Windows and macOS, with each failure it traces to a cut case fixed
    at its mechanism or brought to the amendment gate, each unresolved one recorded as unresolved, and a platform whose
    records do not show its cases ran recorded as not counted.
11. **A case the lifted run could not reach is recorded as hidden** (A4): each case a selected suite hook hid in both
    runs, that hook ending at its capped lifted limit each time, is recorded by name as hidden behind it, and the hook
    is routed as a suspected hang.
12. **The fit's arithmetic is the stated one** (A5): the script's tests hold each factor to the nearest-rank percentile
    of its platform's per-case ratios, stored rounded up to two decimal places; each class's value to a whole
    millisecond; each class, apart from a declaration too slow for the ceiling (A6), to an effective limit at least its
    slowest sample times the margin; and each case stop to the limit its message names.
13. **A declaration too slow for the ceiling takes the top class** (A6): the derived table writes it at the highest
    class within the ceiling on every platform and lists it as too slow to fit, and no effective limit exceeds the
    ceiling.
14. **Ordered limits stay in order** (A7): the table records every ordered pair, and in the derived table each pair's
    effective values keep their order on every platform its test runs.
15. **Each row maps through one locating run** (A8): the mapping's tests map a row through its locating run's rows of
    the same file and full name, list a row that run lacks, holds in rows that do not share one location, or holds only
    with no location no wrapper maps, and map a one-limit wrapper's unlocated rows; and a table reference resolves to
    exactly one declaration or stops the change it guards.
16. **A replay reproduces the derivation from its record** (A9): from a clean checkout of the recorded source revision,
    given the reports the record names, each matched to its digest, and the recorded settings and reviewed inputs, the
    script's output, the table, the class it writes at each declaration and its lists, matches the output digest the
    record holds; a missing, expired or changed report stops it before it writes, as one stops the first read.
17. **Every limit is named and classed before a derivation reads it** (A10): each reference the table records resolves
    to exactly one declaration at the source revision it records; no `vi.waitFor`, `vi.waitUntil` or `expect.poll` call
    under `__tests__/` waits on a deadline no class sets, and the lint rule rejects one given no timeout; and no
    watchdog timer uses a bare value.
18. **The first derivation lowers nothing** (A11): in its diff no effective limit on any platform is below the one it
    replaces, and no factor is below 1.
19. **The come-down list offers only what § 8.4 allows** (A13): the script's tests cover each condition of § 8.4's first
    item for a declaration, a default and a factor, among them a case the known-failures list hides, each lowering
    tested alone from the value the run leaves after its own raises, and the floors and ordered pairs.
20. **Only a suspect that never passes is listed before time limits count** (A14): until the known-failures check counts
    time limits, the list holds an entry citing its capture for each suspected hang with no passing sample on its
    platform among the runs read, and none for a suspect that passed there, which its capture alone holds.
21. **The fixtures that staged a linked `node_modules` exclude it** (A15): `local-vitest-related.test.ts`,
     `local-vitest-entry.test.ts` and `markdown-file-lint.test.ts` write `node_modules` to the temporary repository's
     `.git/info/exclude` before they stage, and their cases pass on hosted Windows with no known-failures entry for what
     the staging caused.
22. **A run prints the lists and writes nothing** (A18): `time-limits:derive` has a run that prints every list § 8.4
    names and writes no file, and § 10's drain reads its suspects from it.
23. **The entries the derived limits leave passing are off the list** (A19): the known-failures list holds no entry for
    a Windows or macOS case that passed in each of 5.6's three dispatches.

**After landing, the success run.** A verification Errand, captured when this change lands, reads `main`'s nightlies
under the known-failures check (§ 13), from the first nightly after that check starts counting time limits. It passes
when, over a run of consecutive counted nights as long as the success-run setting, every counted night is green.
The check already turns a missing shard or record red and holds the list to its own entry rules, and a run is green only
when the check and its timing jobs pass (§ 13). Its reading rules:

- The Errand reads only completed runs, each at attempt 1.
- A green night counts.
- A night red for an unlisted time limit on Windows or macOS, in the check or in a Windows or macOS timing job's log,
  breaks the run. It is met by an evidenced move or a suspected-hang listing, and the count restarts from the next
  night.
- A night red only for other failures, or whose run has more than one attempt, is passed over, and the next night
  continues the run; each night passed over costs the run one night.
- A Linux job, timing jobs included, never affects the count.

## Open Questions

None blocks the build. The numbers come from the measurement, each under a rule fixed above: the class values and
factors; the defaults of the named settings (the Linux floor, the percentile, the class ratio, the margin, the nights
read, the near-limit share, the ceiling's share of the job, the re-derivation cadence and the success run's length),
proposed with the first derivation; the lifted run's planned share of a job and its lift cap, set in its commit; and
the Linux leg's shard count.

## Amendments

- **A1** — 2026-12-21 — design: four branch-head runs give the first Linux samples, whatever the nights-read setting.
  _Supersedes:_ § 5 ¶6. _Trigger:_ 4.1 door. _Work:_ none. _Revalidated:_ 5.6.
- **A2** — 2026-12-21 — design: with no recorded nightly yet, a run started on `main` picks the lifted run's cases.
  _Supersedes:_ § 7 ¶2, ¶3. _Trigger:_ 4.4 door. _Work:_ none. _Revalidated:_ 5.6.
- **A3** — 2026-12-22 — design: in the files found, a cut case no longer changes what later cases read.
  _Supersedes:_ § Non-Goals ¶1, ¶2. _Trigger:_ 4.2 door. _Work:_ 5.R. _Revalidated:_ 5.6.
- **A4** — 2026-12-24 — spec-depth: a case hidden in both lifted runs by a suite hook at its cap closes as hidden.
  _Supersedes:_ none. _Trigger:_ 4.5.b must-stop. _Work:_ none. _Revalidated:_ 5.6.
- **A5** — 2026-12-24 — spec-depth: the fit states its arithmetic, reads a stop by its limit and an unmatched failure
  as unclassified. _Supersedes:_ none. _Trigger:_ 5.1 door. _Work:_ 5.1.R. _Revalidated:_ 5.6.
- **A6** — 2026-12-24 — design: a declaration too slow for the ceiling takes the top class and is listed.
  _Supersedes:_ § 8.2 ¶2. _Trigger:_ 5.1 door. _Work:_ 5.1.R2. _Revalidated:_ 5.6.
- **A7** — 2026-12-24 — spec-depth: two limits a test needs in a set order form an ordered pair the fit keeps.
  _Supersedes:_ none. _Trigger:_ 5.1 door. _Work:_ 5.R2. _Revalidated:_ 5.6.
- **A8** — 2026-12-24 — design: one run locates every row, a one-limit wrapper maps unlocated rows, and the table
  names declarations durably. _Supersedes:_ § 8.5 ¶1. _Trigger:_ 5.2 door. _Work:_ 5.2.R. _Revalidated:_ 5.6.
- **A9** — 2026-12-26 — spec-depth: the table records each report it read, and a replay runs the recorded revision's
  script on that record alone. _Supersedes:_ none. _Trigger:_ 5.3 door. _Work:_ 5.3.R. _Revalidated:_ 5.6.
- **A10** — 2026-12-26 — design: reviewed inputs' names, and classes for default polls and watchdogs, land before
  the derivation. _Supersedes:_ § 8.6 ¶1. _Trigger:_ 5.3 door. _Work:_ 5.R3. _Revalidated:_ 5.6.
- **A11** — 2026-12-26 — design: the first derivation lowers no effective limit below today's on any platform.
  _Supersedes:_ § 1.8 ¶2, § 8.3 ¶1, § 8.5 ¶1. _Trigger:_ 5.4 door. _Work:_ 5.4.R. _Revalidated:_ 5.6.
- **A12** — 2026-12-28 — task: an asserted limit value is no use of it, and a time limit that ended no test is listed.
  _Supersedes:_ none. _Trigger:_ 6.3 door. _Work:_ 5.R4. _Revalidated:_ 5.6.
- **A13** — 2026-12-28 — design: what could come down. _Supersedes:_ § 1.6 ¶3, § 1.8 ¶4, § 6 ¶1, ¶4, § 8.3 ¶8, § 8.4 ¶2,
  § 8.6 ¶1, § 12 ¶8, § 13 ¶3, § Stated limits ¶4. _Trigger:_ 6.3 door. _Work:_ 6.3.R. _Revalidated:_ 6.6.
- **A14** — 2026-12-30 — design: until the check counts time limits, only a suspected hang with no pass takes an
  entry. _Supersedes:_ § 10 ¶2. _Trigger:_ 5.5.c door. _Work:_ 5.R6. _Revalidated:_ 5.6.
- **A15** — 2026-12-30 — design: a fixture whose staged node_modules junction takes cases or a hook to a limit on
  Windows excludes it. _Supersedes:_ § Non-Goals ¶2. _Trigger:_ 5.6 segment. _Work:_ 5.R7. _Revalidated:_ 5.6.
- **A16** — 2026-12-30 — design: raises the script writes from passing samples need no further dispatch. _Supersedes:_
  6.6 ¶2. _Trigger:_ 5.6 segment. _Work:_ none. _Revalidated:_ 6.6.
- **A17** — 2026-12-30 — task: the derivation reads 5.6's two dispatches, and one writer limit takes an evidenced move.
  _Supersedes:_ none. _Trigger:_ 5.6 segment. _Work:_ 5.R8. _Revalidated:_ 5.6.
- **A18** — 2026-12-31 — spec-depth: a run that prints the script's lists and writes nothing, which the drain uses.
  _Supersedes:_ none. _Trigger:_ 8.1 terminal. _Work:_ 6.R. _Revalidated:_ verify-design-unit.
- **A19** — 2026-12-31 — spec-depth: known-failures entries that passed in 5.6's three dispatches come off the list.
  _Supersedes:_ none. _Trigger:_ 8.1 terminal. _Work:_ 5.R9. _Revalidated:_ verify-design-unit.
- **A20** — 2026-12-31 — task: a rerun's near-limit list reads each shard's newest report up to its own attempt.
  _Supersedes:_ none. _Trigger:_ 8.1 terminal. _Work:_ 6.R2. _Revalidated:_ verify-design-unit.
- **A21** — 2027-01-01 — design: lint's stated reach leaves out a name written after a later read and unseen poll
  options. _Supersedes:_ § 4 ¶4. _Trigger:_ FC2-2/3 review. _Work:_ none. _Revalidated:_ pending → 8.1.
