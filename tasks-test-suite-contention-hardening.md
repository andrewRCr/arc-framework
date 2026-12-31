# Task List: test-suite-contention-hardening

- **Design:** `spec-test-suite-contention-hardening.md`

---

## **Phase 1:** The nightly's Linux leg and task locations

_Purpose:_ Give the derivation Linux durations and give each report row the call that registered it, before any limit
changes, so the branch-head dispatches can measure on separate evenings while the conversion runs.

_Mode:_ `layer` — closes on the nightly workflow and its shard action carrying the Linux leg and task locations.

_Exit criterion:_ The workflow contract tests pin the Linux leg, its job-level `continue-on-error`, its report names and
`--includeTaskLocation` on every shard and timing job, and the two documents state the leg.

_Design decisions:_ The branch-head dispatches (4.1) begin the evening this phase is pushed and run one an evening
alongside Phases 2 and 3, five in all (A1: four). The first is the leg's first real run, so a defect it shows reopens
this phase. See `notes-test-suite-contention-hardening.md` § Build sequencing.

### `[x]` **1.1 Add the Linux leg to the nightly's shard matrix — § 5**

- _Goal:_ Every `full-portability.yml` run runs the whole suite on Linux at the same head as Windows and macOS, the
  timing suites' own job aside, and no Linux job, setup and upload included, sets the run's conclusion.

- _Outcome:_ `ubuntu-latest` joins the `full-portability` matrix at six shards, three holding the burst files and three
  the rest, with job-level `continue-on-error` for Linux only; the basis is in
  `notes-test-suite-contention-hardening.md` § The Linux leg's shard count. The shard action, the timing job and
  `reportArtifact` are unchanged, and `measure-full-portability` keeps the pair, which its contract test now pins
  literally.

### `[x]` **1.2 Record task locations in every nightly shard and timing job — § 5**

- _Goal:_ Every JSON report row a nightly shard or timing job writes carries its case's `meta` and, where Vitest finds
  one, the line and column of the call in the test file that registered the case.

- _Outcome:_ `--includeTaskLocation` sits on the shard action's `test:full` command and the nightly timing job's
  `test:file` command; `ci.yml`'s diagnostic timing job is unchanged. A focused run with the flag and the JSON
  reporter wrote `location` and the whole `meta` on every row.

### `[x]` **1.3 State the Linux leg in the technical overview and the project's test rules — § 5**

- _Goal:_ The runner and test-execution documents say the nightly also runs Linux, as a duration source that sets no
  conclusion.

- _Outcome:_ Both documents now name the Linux leg as a duration source that sets no conclusion. The test rules'
  sentence on what a nightly's conclusion records now names Windows and macOS.

## **Phase 2:** The class function, the table and the lint rule

_Purpose:_ Settle the substrate every declaration will name: the class function and its interim table, every project's
defaults through it, and the lint rule, with no effective limit changed.

_Mode:_ `layer` — closes on the class function, the interim table, the project defaults and the lint rule settled.

_Exit criterion:_ The class function's and the lint rule's unit tests pass, `vitest.config.ts` declares every project's
case and hook limits through the class function under its unit test, and the interim table holds a class for each value
in use today.

### `[x]` **2.1 Write the class function, `TimeLimit`, the unscaled constructor and the interim table — § 1, § 2**

- _Goal:_ Any limit can name a class and receive that class's value times the running platform's factor as a
  whole-millisecond `TimeLimit`, and under the interim table every class returns the value it stands for on every
  platform.

    - `[x]` **2.1.a List today's distinct limit values**
        - Twenty-two values, 250 ms to 900 s, each an interim class in `notes-test-suite-contention-hardening.md`
          § Interim classes, with the checked limits and the product inputs unit tests pass left to 3.1.

    - `[x]` **2.1.b Write the module and the interim table**
        - `__tests__/helpers/time-limit.ts` exports `timeLimit` (the class function), `unscaledTimeLimit`, the
          `TimeLimit` brand and the `TimeLimitClass` union over `time-limits.json`'s classes; `effectiveTimeLimit` in
          `src/lib/test-cost/time-limit.ts` holds the arithmetic and takes the lift as an optional argument, which
          `timeLimit` never passes.

- _Outcome:_ The table carries every section § 2 names, the interim classes filled and the rest empty until the
  derivation writes them. The effective limit guards the round-up against floating-point noise (100 × 1.1 stays 110).

### `[x]` **2.2 Declare every project's limits through the class function — § 1.4, § 2**

- _Goal:_ Every Vitest project's case and hook limits come from named classes at today's values, held by a unit test,
  since lint does not reach `vitest.config.ts`.

- _Outcome:_ `vitest.config.ts` names every project's case and hook classes, the unit projects' and the integration
  projects' inherited limits included. `vitest-project-time-limits.test.ts` loads the config with its temp-root probe
  mocked, so it sits in the `unit-mocks` tier; it and the metadata test failed against the literal config under a
  shifted table and passed through the class function.

### `[x]` **2.3 Write the lint rule and register it — § 4**

- _Goal:_ Once a file joins the rule's scope, a declared limit in it that is a bare number fails lint, a class-function
  call or a name passes, and a limit a test checks passes only under the rule's disable comment with its reason.

    - `[x]` **2.3.a Write the rule**
        - `eslint/time-limit-class.ts` exports `timeLimitClassRule` (`arc/time-limit-class`) and
          `timeLimitDisableReasonRule` (`arc/time-limit-disable-reason`). A limit is bare when it holds a numeric
          literal outside a `timeLimit(...)` call, followed through calls, branches and in-file names by scope analysis
          but never into a function body. A registration's limit is taken by position, the hook's second argument or
          the case's or suite's third unless its options come second, through member, call and tagged-template chains;
          a review before the gate found named, wrapped and tagged-template registrations unchecked, fixed in a
          follow-up commit. The reason rule reads ESLint's parsed directives.
          ESLint 10 reads `--` as a separator only when whitespace follows it, so an empty reason is ` -- `.

    - `[x]` **2.3.b Register the rules and describe them**
        - Both rules sit in the `arc` plugin in `eslint.config.js`, enabled nowhere until 3.2.a opens their `error`
          block; `eslint/README.md` describes them, the type check's part and what neither catches.

## **Phase 3:** Converting every declared limit

_Purpose:_ Route every declared limit under `__tests__/` through the class function, batch by batch, each batch keeping
today's effective values and joining the lint rule's scope as it lands.

_Mode:_ `replication` — closes when the inventory is exhausted and the rule and the type check hold all of it.

_Exit criterion:_ The lint rule runs at `error` over `__tests__/**` and the lint run is clean; every helper's limit
parameter is `TimeLimit` and `typecheck:test` passes; a Linux listing of every collected case's limit at the phase's
base and at its head compares equal, apart from the cases the phase adds.

_Design decisions:_ Each batch converts every declared limit in its files: each case's, suite's and hook's own limit,
positional or a `timeout` option, every `timeout` or `timeoutMs` property and parameter default, every
`AbortSignal.timeout` argument, and limits passed positionally to helpers, which only the type check will see. It marks
its limits a test checks (3.1) and adds its files to the rule's scope in the same commit. A name that serves as both a
case's or suite's limit and a helper's splits into two names with their own classes (§ 3): `BURST_TIMEOUT_MS`
(`store-ref-bursts.test.ts`), `PROJECTION_BURST_TIMEOUT_MS` (`store/projection-burst-fixture.ts`),
`SEQUENCE_TIMEOUT_MS` (`store-checkout-removal.e2e.test.ts`) and any other the batch finds. Helper parameters stay
`number` until 3.8, once every caller passes a `TimeLimit`.

### `[x]` **3.1 Inventory the limits a test checks — § 1.9, § 3**

- _Goal:_ Before any batch converts, every limit that is itself the behavior a test checks is known, so none passes
  through the class function to be scaled at the first derivation or lifted in the lifted run.

- _Outcome:_ `notes-test-suite-contention-hardening.md` § Limits a test checks holds the rule each batch applies and
  the known sites by owning batch: the timeouts unit tests hand the code under test or assert on (88 sites in 20
  files), the metadata test's two, `anchored-sequence.e2e.test.ts`'s step, two in 3.7.d and the harness hooks' five.

### `[x]` **3.2 Convert the helpers' limits — § 1.6, § 3**

- _Goal:_ Every limit a test helper applies — a constant, a parameter default, a limit in a worker process or in
  generated child code, or a watchdog timer — comes from the class function at today's effective value, and the wrapper
  list names each wrapper that registers cases under one limit.

    - _Amended in:_ 5.R3 (A10)

    - `[x]` **3.2.a Convert the shared helpers' constants, defaults and watchdogs**
        - Nineteen helper files name classes at today's values: the shared constants and defaults, `startRefWriter`'s
          default with its parameter still `number`, the rule's 26 reports, `hook-manager-tools.ts`'s 180 s lock wait,
          and the watchdogs (the Git daemon's 5 s, the compiler shutdown's 3 s, the native writer fixture's 10 s and
          20 s, the 10 s one computed in the parent for its child's code). `PROJECTION_BURST_TIMEOUT_MS` keeps the
          burst cases' limit and `PROJECTION_WRITER_TIMEOUT_MS` takes the writers'.
        - The store fixtures' 20 ms and 100 ms lock budgets stay literal (notes § Limits a test checks); a force-kill
          delay, a stale age, a shard-planning estimate and virtual clock steps are not limits.
        - The rules' `error` block opens with `__tests__/helpers/**`, pinned by a test that reads the package's lint
          configuration.

    - `[x]` **3.2.b Keep `nestedRunLimit` under the lift cap**
        - It keeps its Windows ×3 and takes the platform and the lift as parameters, defaulting to the running
          platform and `TIME_LIMIT_LIFT`, the one lift the class function also applies and only a lifted-limit run's
          own commit sets; under a lift its result never exceeds the cap.

    - `[x]` **3.2.c Convert the E2E and benchmark helpers**
        - `true-race.ts` holds the readiness limit and the barrier backstop as two classes in that order and passes
          the backstop to each `race-worker.ts` process in its argv; the benchmarks' two limits name classes. The
          other E2E helper modules and the probes declare no limit of their own (`probeBackend` and
          `probeReceiverLeaseRaces` run on their callers' Git executors), so they needed no change.
        - The non-test files in `__tests__/e2e/` and everything in `__tests__/benchmarks/` join the rules' scope.

    - `[x]` **3.2.d Record the wrapper list**
        - The table's wrapper list names `caseTest` → `CASE_TIMEOUT_MS` and `registerProjectionBurstSuite` →
          `PROJECTION_BURST_TIMEOUT_MS`, each with its module and the declaration's. `registerStoreConformanceSuite`,
          `registerDeliveryPositionSuite` and the Candidate lineage suite register cases under more than one limit and
          stay off it; no other module registers cases.

### `[x]` **3.3 Convert the unit tests — § 3**

- _Goal:_ Every limit declared under `__tests__/unit/` names a class at today's value, with the rule holding the tier.

    - _Amended in:_ 5.R3 (A10)

- _Outcome:_ Thirty-nine unit files name classes. The tier's 91 limits a test checks, mostly deadlines handed to the
  review gate's ports and awaits, and the class function's own tests, stay literal through the unscaled constructor
  with their reasons. The interim table gains `interim100ms` for two watchdogs, and `__tests__/unit/**` joins the
  rules' scope.

### `[x]` **3.4 Convert the E2E tests — § 3**

- _Goal:_ Every limit declared under `__tests__/e2e/` names a class at today's value, with the rule holding the tier.

- _Outcome:_ Eighty-five E2E files name classes; `runShell` takes `interim10s`. `anchored-sequence.e2e.test.ts`'s
  2 s step and `session-init.e2e.test.ts`'s 29 s seed-write bound, set against the session-start hook's deadline, stay
  literal; the hold and the 9 s bound were never in a limit position. `SEQUENCE_TIMEOUT_MS` and `ABANDON_TIMEOUT_MS`
  split into case and command names, the interim table gains `interim25s` for `check-gates.e2e.test.ts`'s child
  backstop, and `__tests__/e2e/**` joins the rules' scope.

### `[x]` **3.5 Convert the store suites — § 3**

- _Goal:_ Every limit declared in a `store-ref-*` integration file names a class at today's value, with the rule holding
  each range as it lands.

    - `[x]` **3.5.a `store-ref-a*` to `store-ref-c*`**
        - `store-ref-bursts.test.ts`'s `BURST_TIMEOUT_MS` splits into the cases' and the writers' names.

    - `[x]` 3.5.b `store-ref-d*` to `store-ref-f*`

    - `[x]` **3.5.c `store-ref-h*` to `store-ref-m*`**
        - `store-ref-host-lease-races.test.ts`'s 3 s `AbortSignal.timeout` takes `interim3s` at its call.

    - `[x]` **3.5.d `store-ref-n*` to `store-ref-q*`**
        - The interim table gains `interim1500ms` for `store-ref-push-backoff.test.ts`'s watchdog.

    - `[x]` 3.5.e `store-ref-r*`

    - `[x]` 3.5.f `store-ref-s*` to `store-ref-w*`

- _Outcome:_ Every store suite's limits name classes, and none is a limit a test checks. The lock budgets the suites
  hand the store's lock and the races whose timer firing is the expected result stay plain numbers (notes § Limits a
  test checks). The rules hold each range.

### `[x]` **3.6 Convert the other store tests — § 3**

- _Goal:_ Every limit declared in `__tests__/integration/store/` and in the root `store-*` integration files outside
  `store-ref-*` names a class at today's value, with the rule holding them.

    - `[x]` **3.6.a `__tests__/integration/store/**`**
        - `store/projection/removal-archive.test.ts`'s per-platform case limit keeps its conditional, each branch
          naming its class.

    - `[x]` 3.6.b The root `store-*` files outside `store-ref-*`

### `[x]` **3.7 Convert the remaining integration tests, benchmarks and fixtures — § 3**

- _Goal:_ Every limit declared anywhere else under `__tests__/` names a class at today's value, so the rule can hold
  the whole tree.

    - _Amended in:_ 5.R3 (A10)

    - `[x]` 3.7.a Root integration files `a*` to `c*`

    - `[x]` **3.7.b Root integration files `d*` to `g*`**
        - `dev-build-managed-run.test.ts`'s 10 s child limit is computed in the test and written into the generated
          code. `gate-qualification.test.ts`'s 10 s controller deadline, whose expiry the trial asserts, stays literal.
          The interim table gains `interim900ms`, `interim2500ms` and `interim8s` for the Git cancellation and
          gate-qualification watchdogs.

    - `[x]` 3.7.c Root integration files `h*` to `m*`

    - `[x]` **3.7.d Root integration files `n*` to `r*`**
        - `review-fan-out-lifecycle.test.ts`'s `describe` names `interim120s`, and its 100 ms hosted-await budget
          stays literal, as does `native-hook-commit.test.ts`'s 1 s; the probe calls' 5 s guards take `interim5s` at
          each call.

    - `[x]` **3.7.e The rest of the integration tier, the benchmarks and the fixtures**
        - The root files `s*` onward outside `store*`, every integration subdirectory but `store/`, and the fixtures.
          The harness hooks' `timeout: 30`, in seconds, keeps its literal under the disable comment;
          `test-cost-run.test.ts`'s Vitest metadata stays literal; `fixtures/checks/hook-manager.ts` names classes.
          The benchmarks converted with the E2E helpers (3.2.c).

### `[x]` **3.8 Type every helper's limit parameter as `TimeLimit` and apply the rule to all tests — § 4**

- _Goal:_ The test type check rejects a bare number passed as any helper's limit, positional ones included, and the
  rule holds every file under `__tests__/`.

- _Outcome:_ Every helper parameter or option that applies a limit takes `TimeLimit`: `runCli`'s and `runScript`'s
  `timeout`, the E2E CLI helpers' `timeout`, `startRefWriter`'s and `startProjectionWriter`'s limit,
  `nestedRunLimit` in and out, the delivery and Candidate suites' handler `timeout`, `commitThroughManager`'s and the
  gate-qualification trial's `timeoutMs`, `runRound`'s `readyTimeoutMs` and `runShell`'s limit. A probe passing bare
  numbers to each failed the type check. The only callers left to convert were `nestedRunLimit`'s own tests, whose
  inputs go through the unscaled constructor. The rules hold `__tests__/**/*.{ts,mjs}`, and `eslint/README.md`
  states it. The race worker's argv-parsed backstop and the test-cost recorder, which applies no limit, stay `number`.

### `[x]` **3.9 Show every effective limit unchanged** — validate exit criterion at segment scope

- _Goal:_ The conversion is shown to change no case's effective limit, by the limit each collected case carries on
  Linux at the phase's base and at its head.

- _Outcome:_ Against the phase's base `d6f05b1dd6`, a Linux listing at its head `7b2d5f9c23` with
  `ARC_STORE_BURSTS=1` collected 41,911 cases with no collection error, and no case's limit changed. The 19 cases
  found only at the head are the phase's own: 3.2.b's two `nestedRunLimit` tests and 17 cases pinning the rules' scope.
  The rule holds every test file and `typecheck:test` passes (3.8); `arc check segment` passed, the unit tier included.

## **Phase 4:** Reading the runs and the lifted-limit run

_Purpose:_ Collect the Linux durations, take in the known-failures change, read runs and classify their timeouts in one
reader, and measure the cases that never pass at today's limits.

_Mode:_ `slice` through Phase 5 — closes on derived limits at every declaration, exercised by a whole-suite dispatch.

_Design decisions:_ Before each measurement task starts, the task audit runs on it against the code as it then stands;
see `notes-test-suite-contention-hardening.md` § Measurement-task audits.

### `[x]` **4.1 Complete the branch-head dispatches — § 5**

- _Goal:_ Five whole-suite runs at the branch head, on separate evenings, give the first derivation Linux samples beside
  Windows and macOS from the same nights.

- _Outcome:_ Four runs at `7b2d5f9c23`, as A1 set: `50179838413`, `50407519430`, `50551771228` and `50921587025`, on
  12-17, 12-18, 12-19 and 12-21. Each gave all six Linux reports, about 41,900 Linux rows over 3,078 files, and `meta`
  on every row and `location` on all but the unlocated rows on all three platforms. The first two shared one shard plan
  through a duration cache this branch saved, deleted before the third. Results and comparisons are in
  `notes-test-suite-contention-hardening.md` § Branch-head dispatches.

### `[x]` **4.2 Take in the known-failures change — § 12, § 13**

- _Goal:_ The branch carries the known-failures change as it merged, and every later task binds to that change's merged
  contracts rather than to § 13's expectation of them.

    - `[x]` **4.2.a Merge `main` into the branch**
        - Merged `66c4003482` (#1603). 81 of the 82 conflicting files were tests in which the branch had only
          converted limits; each takes `main`'s file with its limits converted again. `DEV-RULES.PROJECT.md` keeps the
          Linux leg's sentence beside the list's account of a run's conclusion. `full-portability.yml` merged cleanly:
          `main`'s shard action already passes `--includeTaskLocation`, and `portability:check` reads only Windows and
          macOS jobs and records, so the Linux leg still sets no conclusion.
        - 42 more files the merge brings take classes, and three values take new interim classes (`interim360s`,
          `interim2760s`, `interim3000s`). `execa-with-time-limit.ts`, `exec-file-with-time-limit.ts`,
          `RunArcOptions`, `MeasureStoreCliOptions` and the removal sweep's budget take `TimeLimit`. With conversions
          erased, every merged test file reads as `main`'s, at the same values.

    - `[x]` **4.2.b Re-read its merged code against § 13**
        - Read at `254bb07f5b`, each matching § 13: the shard record (`src/lib/portability-record.ts`), which the shard
          action asks for on every platform, Linux included; `TestTimeLimitError`, now handed back also through
          `execaWithTimeLimit`, `execFileWithTimeLimit` and the Git daemon's watchdog; the check's time-limit rule, on
          the first error's message, name or causes; the list's schema (`per-file` or a capture's ID, `text` on every
          entry), its cleanup ratchet and `portability:check`; the routing stages and the raised-limit convention, in
          that change's spec § 2 and § 9. Nothing went to the amendment gate.

- _Outcome:_ The branch carries the known-failures change as merged (`66c4003482`), and every contract § 13 expected
  holds there, so the tasks after this one bind to it unchanged.

### `[x]` **4.3 Read runs, samples and timeouts in the derivation script — § 6, § 8.1**

- _Goal:_ The derivation script reads the window's nights and any named runs into per-case samples on all three
  platforms and classifies each recorded timeout by the timer that ended it: the one reader the lifted run's plan and
  the derivation share.

    - `[x]` **4.3.a Read nights, named runs and their reports**
        - `readRunReports` (`src/lib/time-limit-derivation/runs.ts`) reads the newest completed scheduled nights on
          `main` and any full-portability run named by ID, keeping attempt 1's report archives through a three-platform
          name check (`derivationArtifact`) and refusing an expired one; `githubDerivationPort` lists and downloads
          through `gh`, taking each report by its file name.

    - `[x]` **4.3.b Turn report rows into samples**
        - `collectCaseSamples` (`samples.ts`) groups passing durations and failed rows by platform, package-relative
          file, through `reports.ts`'s now exported `filePath`, and full name, keeping each row's location and limit.
          On run `50551771228` and nightly `50769072205` its counts match the reports' rows exactly.

    - `[x]` **4.3.c Classify timeouts from the shard record**
        - `classifyTimeLimits` (`timeouts.ts`) reads each archive's record beside its report and returns, by case, each
          stop's timer through `rule.ts`'s new `timeLimitTimer`, which `isTimeLimit` is now defined through; a suite's
          or file's stop with the cases it blocks; a cut following a cut, marked with it; whether the list holds it; and
          the failed rows no record holds, as unclassified. `time-limits:derive` prints a reading and writes nothing. On
          run `51431944110` every failed row joins its record (notes § The run reader).

- _Outcome:_ One reader now gives the lifted run's plan and the derivation the samples on all three platforms and each
  recorded stop by its timer, at the check's own rule; `notes-test-suite-contention-hardening.md` § The run reader holds
  what the build settled.

### `[x]` **4.4 Plan the lifted-limit run — § 7**

- _Goal:_ A plan names every case and suite-level hook to lift, each on the platform where it ended at a limit, packed
  into jobs that each fit the planned share of the 150-minute job.

- _Outcome:_ On the throwaway side, a planner (`src/scripts/lifted-run-plan.ts`) reads runs one at a time through 4.3's
  reader and plans 100 Windows cases in 27 files into 13 jobs under a 60-minute lift cap and a 120-minute share; macOS and
  Linux have none. The unit tier passes under the lift with one test adjusted. The plan, its budgets and what it
  leaves uncounted are in `notes-test-suite-contention-hardening.md` § Lifted-limit run.

### `[x]` **4.5 Run the lifted-limit run and reconcile it with its plan — § 7**

- _Goal:_ Every planned case ends with a recorded outcome — sized, failing an assertion, or unresolved at the cap — and
  every planned suite hook with each phase's result, with nothing left inconclusive.

    - `[x]` **4.5.a Dispatch the run**
        - The throwaway commit `20000fbbdf` on `throwaway/lifted-limit-run` switches the lift on and replaces
          `full-portability.yml`'s test jobs with the plan's 13 Windows jobs. Each job starts `test:full`'s tier
          script from the committed plan through no shell (`src/scripts/lifted-run-job.ts`) and uploads
          `full-portability-report-<os>-<job>-<attempt>` with a record naming shard 1 of 1.
        - The check job now needs the planned jobs and fails on their unknown shard names; the workflow contract tests
          and the unit test that pinned an unlifted value are adjusted on that branch alone.
        - Dispatched as `51599563685`, planned again first with the 12-24 nightly; the plan, its checks and the run
          are in `notes-test-suite-contention-hardening.md` § Lifted-limit run.

    - `[x]` **4.5.b Read and reconcile the outcomes**
        - Both runs reconcile with the plan, each planned case once and none unplanned. The first run's launcher lacked
          `npm run`'s PATH, so `8bada63965` gives each job that PATH and `51613506052`, the whole plan again, is the
          measurement; each case's and the hook's outcome are in `notes-test-suite-contention-hardening.md`
          § Lifted-limit run.

- _Outcome:_ On Windows, 73 of the 101 planned cases are sized; `session-envelope-compat.e2e.test.ts`'s case and
  `store-ref-processes.test.ts`'s four-writer case fail an assertion, for the known-failures process; and
  `markdown-file-lint.test.ts`'s file-level `beforeAll`, unresolved at its capped lifted limit in both runs, is a
  suspected hang hiding its 26 cases (A4). macOS and Linux had nothing to lift. The audit and the reasoning are in
  `notes-test-suite-contention-hardening.md` § Lifted-limit run and § Amendment A4.

### `[x]` **4.6 Route each unresolved case and suite hook as a suspected hang — § 10**

- _Goal:_ Every case and suite hook the lifted run left unresolved reaches whoever fixes hangs at the routing stage then
  in force, with a known-failures entry that names it.

    - _Amended in:_ 5.R7 (A15)

- _Outcome:_ The run's one suspected hang, `markdown-file-lint.test.ts`'s file-level `beforeAll`, enters
  `portability-known-failures.json` as a Windows `file` entry (`cause` `per-file`, `text` `Hook timed out in`); the
  per-file queue already holds it as `project:a105b969`, its cause confirmed there. No case ended unresolved at the cap,
  and neither assertion failure needed routing; `notes-test-suite-contention-hardening.md` § Lifted-limit run.

## **Phase 5:** The derivation script and the first derivation

_Purpose:_ Fit, raise and map in the derivation script, then run the first derivation as one reviewed diff that replaces
the interim table.

_Exit criterion:_ The first derivation's reviewed diff sets every class, factor, named setting, the hook class, the
helper classes, the project defaults and every declaration's class, leaving no interim class or `nestedRunLimit`; a
whole-suite dispatch at its head ends no case at a time limit on Windows or macOS beyond the listed suspected hangs.
Amended 2026-12-26 — a case listed as too slow to fit may also end at its time limit there under its known-failures
entry — the A8 review found A6 left the exit criterion and 5.6's goal allowing only listed suspected hangs (A6).

_Design decisions:_ Before each measurement task starts, the task audit runs on it against the code as it then stands;
see `notes-test-suite-contention-hardening.md` § Measurement-task audits.

### `[x]` **5.1 Fit classes and factors and raise them — § 1.1, § 1.7, § 8.2**

- _Goal:_ From the samples, the script finds each platform's factor and each declaration's class, only ever raises
  them, never breaks the ceiling, a floor or an ordered helper pair, and lists what it cannot make consistent; a timeout
  raises nothing and is flagged or listed by the timer that ended it.

    - _Amended in:_ 5.R4 (A12)

- **Additional Context:** `notes-test-suite-contention-hardening.md` § Fitting classes and factors, and § Amendments A5
  to A7

    - `[x]` **5.1.a Fit factors and classes**
        - `fitFactors` and `fitClasses`, pure functions in `src/lib/time-limit-derivation/` (`arithmetic.ts`,
          `slowest.ts`, `factors.ts`, `classes.ts`), take each platform's factor from per-case ratios above the Linux
          floor and each declaration's smallest class covering its cases' slowest passes on every sampled platform,
          through `effectiveTimeLimit`; above the top class they add the ladder's classes within the ceiling, and a
          declaration none covers comes back as too slow, naming the highest class the ceiling allows.

    - `[x]` **5.1.b Raise only, and fail closed**
        - `planRaises` (`raise.ts`, with `plan.ts`, `pairs.ts`, `limits.ts`) decides factors first, then every class
          under them, raising only; a helper, a hook and a project default never rise, a default's case that needs more
          is listed for a class at its call, and a factor or class raise that would break the ceiling, a whole
          millisecond or a declaration pair is withheld and listed. `checkRaisePlan` (`raise-check.ts`) refuses a plan
          that breaks a rule.

    - `[x]` **5.1.c Read timeouts without raising**
        - `readStops` (`stops.ts`) reads each Windows and macOS stop by its timer: a helper's or hook's limit is listed,
          a helper's with the time-limit error's own message; a case stop is flagged as a suspected hang when the case's
          passes fit the limit its message names, or it has none there, and a cut after a cut names the earlier case; a
          known-failures-listed stop is never flagged. Every stop and unclassified row, Linux included, holds its case
          off the come-down list, a hook stop its whole file's. The reader also returns run errors at a time limit
          (`runErrorLimits`).

    - `[x]` **5.1.R Build A5's arithmetic and reading rules (A5)**
        - The arithmetic landed with 5.1.a: the nearest-rank percentile over per-case ratios, each class the bottom one
          times the ratio to its power rounded up, the factor stored rounded up to two decimals, and the margin as a
          multiplier with equality counting. The fit refuses a setting given to more than four decimal places and a
          class ratio below 1.01, and reads each duration rounded up to a whole millisecond, so the ladder, the stored
          factor and each cover are exact. The reading landed with 5.1.c: a case stop read against its message's
          limit, and `setApart` explaining a failed row only by a failed test of its own with an error, one per row,
          every other row unclassified with its reason (`no-test`, `not-failed`, `no-error`, `outnumbered`), which
          replaces the `unjoined` list.

    - `[x]` **5.1.R2 Raise a declaration too slow for the ceiling to the highest class it allows (A6)**
        - Landed with 5.1.b and 5.1.c: no class above the ceiling is ever chosen, a too-slow declaration takes the
          highest class the ceiling allows and is listed, and each of its case stops is listed for the known-failures
          list under its capture, never flagged.

- _Outcome:_ The fit is pure library code under `src/lib/time-limit-derivation/`, `fitFactors` and `fitClasses` feeding
  `planRaises`, beside `readStops`; it reads no file and writes nothing, so the mapping supplies its declarations and
  pairs and the table write turns its plan into a reviewed diff.

### `[x]` **5.2 Map each row to its declaration — § 8.5**

- _Goal:_ Each row reaches the one declaration its registering source establishes at the head the script reads, or is
  listed for the session, and each declaration's class is rewritten to the highest any of its rows needs.

    - _Amended in:_ 5.4.R (A11)
    - _Amended in:_ 5.R4 (A12)

- **Additional Context:** `notes-test-suite-contention-hardening.md` § Mapping rows to declarations, and § Amendment A8

    - `[x]` **5.2.R Map rows through one locating run, and name declarations durably (A8)**
        - Rows map through one locating run, the one the session names or else the newest night read, whose head the
          output carries for the table to record; a name that run lacks, holds at more than one location or leaves
          unlocated outside a one-call wrapper file is listed, and every declaration its rows could reach takes no
          lowering. A reference names a declaration by its binding or by its cases' full names and resolves to one, none
          or several; a hook's, a helper's or a default's limit is refused as a reference.

- _Outcome:_ The mapping is library code under `src/lib/time-limit-derivation/`. `indexTestSources` finds every case,
  suite, hook and wrapper registration under the tests and resolves its limit through bindings, imports, the enclosing
  suite and the project default to the class call that sets it; `mapRows` maps each row to one declaration or lists it,
  with a check that every row has exactly one outcome; `planSourceEdits` turns a raise plan into edits at those calls,
  returning every class they add, and `writeSourceEdits` writes them only while the head, the tests and the Vitest
  config are those the index read. Fixtures the installed Vitest collects pin each registration form's location. The
  script does not call the mapping yet.

### `[x]` **5.3 Record the derivation in the table and replay it — § 2, § 8.6**

- _Goal:_ The table records the runs, settings, source revision and reviewed inputs it came from, and given them the
  script reproduces its raises while the runs' reports are kept.

- **Additional Context:** `notes-test-suite-contention-hardening.md` § The record and its replay, § Amendments A9 to
  A11, and § Replay and first-derivation rules, checked against the code

    - `[x]` **5.3.R Record what the derivation read, and replay from that record alone (A9)**
        - The record holds each run read by ID, attempt, head, platforms and kind (`night`, `dispatch` or `lifted`), the
          locating run, GitHub's digest of each report archive and the digest of the script's canonical output
          (`table-file.ts`, `record.ts`); a dispatch or lifted run with no attempt 1 report stops the read, and a night
          with none is read and recorded empty. A reviewed input or floor whose reference finds none or several is
          listed and the run writes nothing (`reviewed-limits.ts`). `--replay <table file>` (`replay.ts`) needs a clean
          checkout at the recorded revision, checks every recorded archive is listed, unexpired and at its digest before
          downloading only those, recomputes in memory with the result's settings and reviewed inputs and the checkout's
          classes and factors, and compares the output digest, writing nothing. The round trip in
          `time-limit-replay.test.ts` checks the written result against hand-stated values, replays it, and stops on
          each lost piece of evidence and on a later lowering below a floor or out of a pair's order.

- _Outcome:_ `time-limits:derive -- --write` now runs the whole derivation: it reads the table's nine settings (none
  defaulted in code) and the nights they name, maps, fits and plans, and writes the source edits and then the table with
  its record, only from a clean checkout of the files it reads, the known-failures list and its own modules included
  (`derive.ts`); a run that raises nothing leaves the table byte-identical. The ceiling is the share's ten-thousandths
  times 900 ms. Commits `f91cd15cdc`, `7eb0be8324` and `b711394cf3`.

### `[x]` **5.4 Apply the first derivation's rules — § 1.5, § 8.3**

- _Goal:_ In its first-derivation mode the script replaces the interim classes and factors with derived ones, may set a
  class below today's value, and protects each case the lifted run left unresolved with a floor.

    - _Amended in:_ 5.4.R (A11)

- **Additional Context:** `notes-test-suite-contention-hardening.md` § The first derivation's rules, § Amendments A9 to
  A11, and § Replay and first-derivation rules, checked against the code

    - `[x]` **5.4.R Lower nothing in the first derivation (A11)**
        - A fresh ladder from the smallest class in use replaces the interim one (`first-derivation.ts`): every mapped
          declaration and every class call a scan of the tests and config finds (`class-calls.ts`) takes the smallest
          class at or above today's limit on every platform, the Windows ×3 included, that also covers a case's or
          suite's samples, its floor and its pairs; a factor fitted below 1 is written as 1; and every project's hook
          default takes one hook class, at least each project's hook limit and the capped lifted limit of every suite
          setup the lifted run shows finished (`finished-setups.ts`). A need past the ceiling stops the write with every
          cause; a pair no class keeps in order stays on its interim class and is listed. The edits rename every call,
          an equal value included, replace each `nestedRunLimit` call whole, and list a lower class in either mode.

- _Outcome:_ `time-limits:derive -- --first --write`, with `--lifted <run-id> --lift-cap <ms>`, writes the first
  derivation: the mode applies only to a table never derived, the record keeps the lift cap, and a replay reproduces the
  result from the table it wrote (`time-limit-first-replay.test.ts`). The config's case defaults take named bindings
  beside its hook defaults, so the tests that state each project's limits follow the derived classes. 5.R2.b's
  first-derivation pair test landed here. Commits `2a9f77347b`, `a8c75ce150` and `342c25b801`.

### `[x]` **5.R Keep a cut case's state out of later cases — § 15 (A3)**

- _Goal:_ The files § 15 names keep each case's state in the case under its three mechanisms at every place they apply,
  each mechanism has a controlled-overlap test, and the work lands before the dispatch that locates every case (A3).

- **Additional Context:** inbound `9c741a69`; `notes-test-suite-contention-hardening.md` § Amendment A3

    - `[x]` **5.R.a List every place the mechanisms apply**
        - The twelve files § 15 names were read at `11e4a6760d`, the merge that brought `main` in, and every place is in
          `notes-test-suite-contention-hardening.md` § Amendment A3, "The places, at `11e4a6760d`", with its mechanism
          and whether the rule holds there. `candidate-lineage-suite.ts` already keeps its signal per case and builds
          its template for its store; the hooks that write a block's variable after an await are listed under the third
          mechanism.

    - `[x]` **5.R.b Keep shared process settings in one turn**
        - `runInProcessAt` takes `{ signal, env }` and sets and restores its turn's environment as handler calls do.
          `candidate-lineage-suite.ts` and `delivery-position-suite.ts` keep each case's signal, store and fake-program
          `PATH` in a per-case state that their handler turns, built-CLI launches and in-process store compositions
          read, and build their templates outside any case. The six integration and E2E files pass their case's store,
          `PATH` and temporary-directory variable in a turn or in each launch's environment, fixed when the file loads;
          outside the queue itself, no listed file calls `useInRepoStore`, `vi.stubEnv` or `process.chdir` any more, and
          the helper's own rows stay with the files § 15 does not name. `handler.test.ts` holds a cut case's running
          turn and another's waiting turn while the next case's setup, its turn and a worker its turn starts see only
          its own value; a worker stands in for a child process, which the unit tier refuses. Commit `b05e574286`.

    - `[x]` **5.R.c Build each shared template for its keyed store**
        - `initializedRepository` in `initialized-repository.ts` takes an optional `store`, and its build gives
          `arc init` and its committing `git` the store the template is keyed on, as `delivery-position-suite.ts`'s
          template and the review-response block's in `errand.e2e.test.ts` now do; a caller that names no store still
          selects from the process's override at the call. `candidate-lineage-suite.ts`'s build already held.
          `initialized-repository.e2e.test.ts` switches the override while both stores' templates build, then has a
          later case reuse both cached templates. Commit `25802b7e05`.

    - `[x]` **5.R.d Keep per-case values and cleanup in the case**
        - `trackTestDirs` in `temp-repo.ts` registers one cleanup on a case's own test context before its first await
          and records each directory the case or its hook creates; it replaces the shared `roots` and `dirs` lists in
          `candidate-lineage-suite.ts`, `delivery-position-suite.ts`, `review-status-errand-fallback.test.ts` and
          `errand.e2e.test.ts`. The values hooks build in `init.test.ts`, `start-dispatch.test.ts`,
          `wu-reconcile.e2e.test.ts`, `errand.e2e.test.ts` and `delivery-plan.e2e.test.ts` reach their case on its typed
          test context, and `integration-landing-link-native.test.ts` registers its cleanups on its case's context. In
          `per-case-cleanup.test.ts` a finished case's late value and directory arrive during the next case, which
          neither reads nor removes them. The 34 cleanups in a case's own `finally` are unchanged. Commit `dc5414848e`.

- _Outcome:_ At each of 5.R's commits, the files it changed passed their tests in the integration and E2E tiers that run
  them. 5.R.c landed before 5.R.b, since the in-repo blocks 5.R.b moved off the process's override need a template that
  names its store, and a suite that passes each case's signal needs its shared template built outside any case. Commits
  `25802b7e05`, `b05e574286` and `dc5414848e`.

### `[x]` **5.R2 Keep the limits that must outlast a helper's — § 1.6, § 8.3, § 8.4 (A7)**

- _Goal:_ Every ordered pair, each side a classed limit or a limit a test checks, is a reviewed input in the table and
  keeps its order on every platform its test runs, in the first derivation and under every raise and lowering (A7).

    - `[x]` **5.R2.a Keep every ordered pair in the fit**
        - A pair side is a classed declaration or a fixed limit, a binding to one unscaled literal compared at the value
          the source gives it (`PairSide`, from `resolveReview`). The planner withholds and lists a class or factor
          raise that would put a pair out of order on a platform the pair names, a fixed side included, and the
          derivation stops on a prior table that breaks one. The live `CONTROLLER_DEADLINE` over
          `PREPARATION_POLL_LIMIT` resolves on Linux with its outer fixed at 10,000 ms. Commit `9461e38638`.

    - `[x]` **5.R2.b Find the pairs and set their first classes**
        - The search ran with 5.R3.a and found five pairs (`notes-test-suite-contention-hardening.md` § Amendments A9 to
          A11, "What takes a name or a class"), now the table's reviewed inputs, recorded against `342c25b801`: the
          readiness case in `race-process-time-limits.test.ts` over `GIT_DAEMON_READY_LIMIT`, `SWEEP_FINISH_LIMIT` over
          `SWEEP_BUDGET_MS`, `CONTROLLER_DEADLINE` (fixed at 10,000 ms) over `PREPARATION_POLL_LIMIT` on Linux alone,
          the helper pair `BARRIER_WAIT_TIMEOUT_MS` over `DEFAULT_READY_TIMEOUT_MS`, and `REF_WRITER_LIMIT` over
          `MALFORMED_REPORT_BOUND`. The live index resolves all five, none unresolved
          (`time-limit-source-index.test.ts`); the first-derivation pair test landed with 5.4 (`2a9f77347b`). Commit
          `a6dbdd37c4`.

### `[x]` **5.R3 Name reviewed inputs' limits and class default polls and watchdogs — § 1.6, § 4, § 8.6 (A10)**

- _Goal:_ Before the locating dispatch, one commit that changes no limit's value names every limit a reviewed input
  needs and gives every default poll and bare watchdog a class, so the revision a derivation records holds every name
  its table references (A10).

- **Additional Context:** inbound `6d42736d`; `notes-test-suite-contention-hardening.md` § Amendments A9 to A11

    - `[x]` **5.R3.a List what to name and class**
        - Listed at `b711394cf3` in `notes-test-suite-contention-hardening.md` § Amendments A9 to A11, "What takes a
          name or a class", with 5.R2.b's search for ordered pairs run first: five pairs, the six limits their sides
          need named, the config's three hook defaults, `NESTED_CALL_LIMIT`, 25 default polls in 10 files and one in
          generated code, four bare deadlines and watchdogs, and `batch-reader.test.ts`'s read after its platform
          switch.

    - `[x]` **5.R3.b Name and class them in one commit**
        - Each listed limit takes a module-level binding at today's class, the hook defaults through
          `__tests__/helpers/project-time-limits.ts`; `NESTED_CALL_LIMIT` takes a class call of its own; each default
          poll takes `interim1s`, the generated one and the generated deadlines interpolated from the parent; the two
          watchdogs take classes; and `batch-reader.test.ts` reads its limit first. A probe over every touched file
          found each effective value unchanged on Linux, Windows and macOS.
        - `arc/time-limit-class` rejects a `vi.waitFor`, `vi.waitUntil` or `expect.poll` call whose options give no
          `timeout`, and `resolveReference` resolves a binding to one unscaled literal to `fixed` with its source value,
          which every reviewed input still lists as unresolved. The live index resolves each new binding to one
          declaration and `CONTROLLER_DEADLINE` to 10,000 ms. Commit `dc94990d54`.

### `[x]` **5.R4 Credit the project defaults and list time limits outside tests — § 1.4, § 6, § 8.4, § 8.5 (A12)**

- _Goal:_ Before the dispatch that locates every case, the tests that check a limit's value no longer keep the project
  defaults from being sized by the cases that inherit them, and each Windows or macOS time limit that ended no test is
  listed for the session (A12).

- **Additional Context:** `notes-test-suite-contention-hardening.md` § The come-down list

    - `[x]` **5.R4.a Leave an asserted value out of a limit's uses**
        - `AssertionReads` (`assertion-reads.ts`), which `LimitUses.useAt` consults, leaves out a read whose value
          reaches only `toBe`'s or `toEqual`'s argument or `toHaveProperty`'s second on Vitest's own `expect`, found by
          its import: directly, through object literals and shorthand properties, or through a local every read of which
          does. Other matchers' arguments, the actual side and `expect.poll`'s timeout stay uses, as does a read into a
          local with any other read, so a binding with another use stays mixed (D1).
        - The live source index now shows the six named defaults with no use. A fixture over the real config and
          defaults, copying the four checks' reads and adding bare cases in the timing and burst projects, shows each
          inheriting row in all six projects crediting its default once, and both planners sizing it.

    - `[x]` **5.R4.b List time limits that ended no test**
        - `readStops` returns each Windows or macOS run error at a time limit as a `run-error-limit` item in
          `listedRunErrors`, with its run, archive, platform, source, timer, `firstLine` and any `outerLine`, attributed
          to no declaration, case or file. Both planners add the list to every output that carries the stop reading's
          lists, so the recorded output, its digest and the replay carry it; Linux ones are left out (G2).

### `[x]` **5.R5 Name what the base merge brought before the locating dispatch — § 1.6, § 8.6**

- _Goal:_ Before the locating dispatch, one commit that changes no limit's value names every limit a reviewed input
  needs in the code the base merge `add563b3c9` brought, records its ordered pairs, and gives the landing-review
  matrix's setup hook a limit of its own.

- **Additional Context:** `notes-test-suite-contention-hardening.md` § The first derivation

    - `[x]` **5.R5.a List what the merged code needs named**
        - Listed at `add563b3c9` in the notes' § The first derivation, "What the base merge brought": one ordered pair,
          the landing matrix's setup, and no helper, hook, poll or deadline that needs a name. Fixed deadlines inside
          the limits that wait through them, ordinary nesting and the held-pass case's product-side lock wait are left
          out by rule (O1).

    - `[x]` **5.R5.b Name them and record the pairs in one commit**
        - The competing-admission case limit and window take names, and `landing-review-matrix.ts`'s `beforeAll`
          takes `setupTimeout` at `caseTimeout`'s values (D1), each at its class today. The pair goes into the table in
          a second commit, recorded against the first, so both sides resolve at its revision. The source-index test
          pins the pair. Commits `b05ce5c514` and `c538e6679b`.

- _Outcome:_ 5.R5 is narrower than the audit's O1. A table entry needs names only for what it names, since the
  derivation writes every other helper and hook limit at its own call site. A pair is recorded only where a class or
  move could reverse it, which leaves out ordinary nesting and fixed deadlines that a scaled limit waits through. Five
  pairs a first build recorded on that pattern were dropped, as was its split of `hosted-admission-e2e.ts`'s CLI limit.

### `[x]` **5.5 Derive the table and every declaration's class at the branch head — § 8.3, § 12**

- _Goal:_ One reviewed diff sets the derived classes, factors, named settings, hook class, helper classes and project
  defaults and every declaration's class, removes the interim classes and `nestedRunLimit`, and every suspect it flags
  is routed.

    - _Amended in:_ 5.R6 (A14)
    - _Amended in:_ 5.R8 (A17)

- **Additional Context:** `notes-test-suite-contention-hardening.md` § The first derivation

    - `[x]` **5.5.a Locate every case at the head**
        - The locating run is `52632778017`, a whole-suite `full-portability.yml` dispatch at `c538e6679b`, after the
          base merge `add563b3c9` and 5.R5. Its 138,309 rows map to their declarations at that head, and the 5,897 it
          leaves listed are nearly all in the families 5.5.b reads as one each
          (`notes-test-suite-contention-hardening.md` § The first derivation).
        - § 15's count, by the notes' procedure (U2), is in the notes' § Amendment A3: 148 Windows and 4 macOS case
          cuts, none followed by a case that fails with another error, so no cause reaches § 15's remedies.
        - Every reviewed reference resolves to one declaration on the run's rows and at its head: all twelve sides of
          the six pairs. Test source stays as dispatched until 5.5.b's derivation; the settings commit changes none
          (O2).

    - `[x]` **5.5.b Run the first derivation**
        - The settings commit `ce28184e30` sets percentile 0.02, class ratio 1.5, margin 1.5, a 500 ms Linux floor,
          ceiling share 0.6, five nights, near-limit share 0.8, re-derivation at 14 days and a five-night success run,
          and the lifted run's hook bound as a 900,000 ms Windows floor on each project's hook default (A13). The
          diff's review settles them.
        - The derivation ran at `879fd79b4c` over `main`'s nights `52719776381` to `51927156129`, the four branch-head
          dispatches, 5.5.a's `52632778017` as the locating run, and the lifted run `51613506052` at a 3,600,000 ms cap.
          Its record names all 13 lifted Windows archives once and every run at attempt 1 (U1); the window read is in
          the notes' § The first derivation, "The derivation's write".
        - It writes 27 classes, factors 1, 1.33 and 1, the hook class `derived748183ms` and the project defaults, with
          no conflict, no interim class and every pair in order (A1). `879fd79b4c` also fixes the source editor, which
          gave an `it.for` case its class after the body.
        - Every listed group has its disposition in the notes (A8, I1, M1, D1). Five cases of the delivery-position and
          candidate-lineage families pass on Windows only in the lifted run and take the class that covers it at their
          calls; every other case the head registers holds its passes times the margin on every platform.
        - No interim class or `nestedRunLimit` remains. `call-limit.ts`'s callers name classes, the CI producer's limit
          takes a name `execa-time-limits.test.ts`'s 2,000 ms mock replaces, and the tests that move with the interim
          form are in the notes (A2, T1).

    - `[x]` **5.5.c Route the derivation's suspects and too-slow cases**
        - The 29 suspected hangs the head registers, in 15 files, go to the per-file queue (§ 10): 14 project-inbox
          captures, one a file, and `615ef867` for `candidate-lineage`'s, which already held that file's Windows limits.
          Each case's known-failures entry cites its capture, 27 on Windows and 2 on macOS; the notes' § The first
          derivation, "Routing the suspects", lists them with their stops and passes.
        - The two hangs and two stops in the deleted `candidate-lineage-settlement.e2e.test.ts`, and a stop on a
          `review-candidate-supersession` case the head no longer registers, are retired there with their runs (S1).
        - No case is too slow to fit, so none takes a too-slow capture and M2's check does not arise. The stops list
          takes no move: each helper's class covers its old limit times 1.33, and the runs time no call.
          `errand-review-fix-closure`'s CLI stop, with no Windows pass, is the one 5.6 most likely meets.

### `[x]` **5.7 Keep the live source index within hosted macOS's heap — § 8.1, § 8.5**

- _Goal:_ Indexing the package's whole test tree, and `time-limit-source-index.test.ts` with it, runs within a 1.5 GB
  heap, under the about 1.75 GB Node gives itself by default on hosted macOS. The index's output is unchanged, and no
  existing test file is edited, so the files 5.5.a's run located stay as dispatched.

- **Additional Context:** `notes-test-suite-contention-hardening.md` § The first derivation, "The source index's memory"

- _Outcome:_ The index kept every test file's syntax tree, 946 of the 1,094 MB it held. It now keeps each file's text
  and line starts, and each unregistered call's callee span (`source-index.ts`). It holds 187 MB, and
  `time-limit-source-index.test.ts` passes at a 1.5 GB heap. A dump of the index, its sites and class calls is
  byte-identical before and after, and indexing takes 1.09 times as long.

### `[x]` **5.8 Keep the derivation's own unit tests passing on hosted Windows — § 2, § 8.5**

- _Goal:_ On hosted Windows, `table-file.test.ts` reads `time-limits.json` as the bytes it writes, and
  `location-fixtures.test.ts` and `rewrite-path.test.ts`, which each start a nested Vitest, run in a tier that lets a
  test start a process. All three pass there, and each of their cases and hooks keeps the limit 5.5's derivation gave
  it.

- **Additional Context:** `notes-test-suite-contention-hardening.md` § The first derivation, "The locating run"

    - `.gitattributes` checks `packages/arc-framework/__tests__/helpers/time-limits.json` out with LF line endings
      (`text eol=lf`), so the table's byte-identical write meets the bytes a Windows checkout reads.
    - `location-fixtures.test.ts` and `rewrite-path.test.ts` are now `integration/time-limit-location-fixtures.test.ts`
      and `integration/time-limit-rewrite-path.test.ts`, where a test may start a process, as Vite's Windows `net use`
      probe does. Each case names its class, and both tiers' hook default is `derived748183ms`, so every case and hook
      keeps the limit 5.5 gave it.
    - The move follows 5.5.b's write, so the files 5.5.a's run located stayed as dispatched; the three files' hosted
      Windows evidence is 5.6's dispatch at this head.

### `[x]` **5.R6 List only the suspects that never pass before time limits count — § 10 (A14)**

- _Goal:_ Until the known-failures check counts time limits, the list holds an entry for each suspected hang with no
  pass on its platform among the runs read and none for an intermittent one, whose capture alone holds it (A14).

    - _Amended in:_ 5.R8 (A17)

- **Additional Context:** `notes-test-suite-contention-hardening.md` § Amendment A14

    - `portability-known-failures.json` keeps the nine suspects with no pass, all on Windows, and the 20 intermittent
      suspects' entries are off it; its difference from `main`'s list is those nine and the hook entry 4.6 added.
    - The ten intermittent captures' `_Known failures:_` and `_Approach:_` lines say the capture alone holds the case
      until the check counts time limits, whose change takes their entries.

### `[x]` **5.R7 Keep a fixture's linked dependencies out of what it stages — § Non-Goals (A15)**

- _Goal:_ The fixtures in `local-vitest-related.test.ts`, `local-vitest-entry.test.ts` and `markdown-file-lint.test.ts`
  keep their `node_modules` junction out of what they stage, so on Windows their cases time their own work, and the
  known-failures list holds no entry for what the staging caused (A15).

- **Additional Context:** `notes-test-suite-contention-hardening.md` § Amendments A15 to A17

    - `[x]` **5.R7.a Exclude `node_modules` before each fixture stages**
        - Each fixture writes `node_modules` to its temporary repository's `.git/info/exclude` right after `git init`,
          the line #1628 adds to `markdown-file-lint.test.ts`, and `markdown-file-lint`'s Windows hook entry, which 4.6
          added, leaves `portability-known-failures.json`.

    - `[x]` **5.R7.b Run the three files on hosted Windows and macOS**
        - Run `52892915736` at `a804538092` passes all 44 cases on Windows and macOS. On Windows the
          `local-vitest-related` cases take 23 to 65 s, against 201 to 293 s in 5.6's dispatches, "retains no evidence"
          among them at 39.8 s under its 196,561 ms limit, and `local-vitest-entry`'s staging case 65 s, against 242 and
          162 s.

### `[x]` **5.R8 Read 5.6's dispatches and move the writers' limit — § 1.8, § 6, § 10 (A17)**

- _Goal:_ The derivation reads 5.6's two dispatches and writes the raises their passing samples need, the
  `store-ref-processes` writers take an evidenced move, and the known-failures list holds neither an entry for a no-pass
  suspect that has since passed nor an entry whose text misses its case's error (A17).

- **Additional Context:** `notes-test-suite-contention-hardening.md` § Amendments A15 to A17

    - `[x]` **5.R8.a Edit the list and move the writers' limit**
        - The eight no-pass entries whose cases passed in both 5.6 dispatches leave `portability-known-failures.json`,
          and the two `store-ref-processes` one-surface entries' `text` shortens to `expected [ { status: 'refused',
          …(1) }`, which both runs' errors contain.
        - The many-processes case in `store-ref-processes.test.ts` takes `BURST_CASE_LIMIT` (`derived147790ms`, 196,561
          ms on Windows) and passes `BURST_WRITER_LIMIT` (`derived98527ms`, 131,041 ms) to its `startRefWriter` call,
          both named so the table can pair them, and the table's reviewed inputs record the pair, which
          `time-limit-source-index.test.ts` resolves; the helper's default stays.

    - `[x]` **5.R8.b Derive over 5.6's dispatches**
        - The derivation wrote at `6eaace1530` over the nights `52719776381` to `51927156129`, the runs 5.5.b named and
          both 5.6 dispatches, `52811966120` locating: 21 declarations in 20 test files and the table, the factors
          unchanged. It listed the rows of the four files 5.R7.a and 5.R8.a changed instead of editing them (§ 8.5).
        - Of those, the session edits one: `time-limit-source-index.test.ts`'s source-tree case takes the
          `derived98527ms` the script held back, for its 44.8 s Linux pass. The `local-vitest` cases keep their classes,
          since 5.R7 removed what slowed them.
        - Its suspects match 5.5.c's but for the two `local-vitest-related` cuts, which take no capture (notes §
          Amendments A15 to A17). The six captures of cases it no longer flags, the four whose entries came off and
          `init.e2e`'s and `store-errand-inbox.e2e`'s, each say why.

### `[x]` **5.R9 Take off the entries the derived limits leave passing — § 10 (A19)**

- _Goal:_ The known-failures list holds no entry for a Windows or macOS case that passed in each of 5.6's three
  dispatches, so no nightly after landing turns red to clear it (A19).

- **Additional Context:** `notes-test-suite-contention-hardening.md` § Amendments A18 and A19

    - The 17 Windows entries the three runs' `portability:check` summaries show as passed are off
      `portability-known-failures.json`: six in `store-ref-follow-copy-off`, four in `store-ref-follow-copy-answers`,
      two in `candidate-lineage`, and one each in `delivery-position.e2e`, `store-ref-leave-source`,
      `store-ref-remote-ended` and the two removal-sweep files. The list now holds 26, the no-pass suspect's entry
      citing `615ef867` among them.

### `[x]` **5.6 Run the derived limits on a whole-suite dispatch** — validate exit criterion at segment scope

- _Goal:_ The derived limits hold on a whole-suite run: on Windows and macOS no case ends at a time limit beyond the
  listed suspected hangs.

    - _Amended in:_ 5.1.R2 (A6)

- _Outcome:_ The third dispatch, `52896532257` at `54081b9159`, ends one case at a time limit on Windows and none on
  macOS: `candidate-lineage.test.ts`'s "keeps the checkpoint when the final plan requires base reconciliation", at
  58,241 ms, the suspect with no pass whose entry cites `615ef867`. Its known-failures check is green, each of the 22
  other Windows failures under a per-file entry. The first, `52811966120` at `e562439cf2`, cut 12 Windows cases, ten in
  `local-vitest-related.test.ts`, whose staging 5.R7 removes; § 15's count on it is in the notes' § Amendment A3, and
  5.R7 and 5.R8 carry the remedies it and its rerun `52834541244` called for (A15, A17).

## **Phase 6:** The near-limit list, the script's lists and the ADR

_Purpose:_ Have each nightly publish its near-limit cases and the script print what could come down, what looks hung
and what it could not settle, and record the limit model.

_Mode:_ `slice` — closes on a nightly that publishes its near-limit cases and a script run that prints every list.

_Exit criterion:_ A `full-portability.yml` dispatch at the head writes its near-limit list as a file and in its summary,
its Linux reports present without setting the conclusion and no unlisted time limit on Windows or macOS; the script,
run over it, prints each of its lists.

_Design decisions:_ Before each measurement task starts, the task audit runs on it against the code as it then stands;
see `notes-test-suite-contention-hardening.md` § Measurement-task audits.

### `[x]` **6.1 Record every project's limit on each case — § 9**

- _Goal:_ Every case that runs, in every project, carries its effective limit in its report row's `meta`.

- _Outcome:_ `__tests__/helpers/test-timeout-metadata.ts` records each case's `task.timeout` under
  `TEST_COST_VITEST_TIMEOUT_META` and loads first in all six projects; `unit-setup.ts` keeps only its guards, and the
  timing and burst projects load nothing else. A case in `unit`, `unit-mocks`, `integration` and `e2e` reads back its
  inherited and explicit limits, and `store-ref-timing-isolation.test.ts` checks the two measurement projects' resolved
  setup files, so their measured cases stay as they are. The copied-config fixtures, `store-suites.json` and the
  store-environment test follow; the store-override and removal-sweep fixtures keep their own setup files. Commit
  `d58c45fb5b`.

### `[x]` **6.2 List the near-limit cases in the nightly — § 9**

- _Goal:_ Each nightly publishes, per platform, the cases whose passing time used more than the near-limit share of
  their limit, as a machine-readable file uploaded with the run and in its summary, and Linux still sets no result.

    - _Amended in:_ 6.R2 (A20)

- _Outcome:_ `full-portability.yml`'s `report-near-limits` job runs after the shard and timing jobs unless the run is
  cancelled, downloads each of its attempt's report archives into a directory of its own, and runs
  `portability:near-limits` (`src/scripts/portability-near-limits.ts`). The script lists each passing row above the
  table's `nearLimitShare` of the limit it records, and writes `Windows.json`, `macOS.json` and `Linux.json`, uploaded
  as `full-portability-near-limits-<attempt>` for 90 days, with a summary. A missing or unreadable report and an unset
  share are recorded without failing; the share stays unset until the first derivation sets it. The Linux timing job
  keeps its own verdict, which the timing suites' owner sets. Commit `8919f91b26`.

### `[x]` **6.3 Print the derivation script's lists — § 8.4, § 8.7**

- _Goal:_ Each run of the script prints what could come down and every list a session acts on, so lowering stays a
  reviewed change and nothing the script could not settle goes unseen.

    - _Amended in:_ 6.R (A18)

- **Additional Context:** `notes-test-suite-contention-hardening.md` § The come-down list

    - `[x]` **6.3.R Build A13's come-down rules (A13)**
        - `come-down.ts` lists each declaration, project default and factor that the run's result would allow lower,
          each tested alone from the classes and factors the run leaves after its own raises and its placed defaults, a
          factor at its fitted value with a note on the limits no sample measures, and gives each withheld factor's
          reason. `hidden-cases.ts` holds a case under a file or suite failure in the checkout's known-failures list,
          cases no report shows included, until a night the nights-read setting selects passes it there. A run that
          changes nothing prints the runs and attempts it read.

- _Outcome:_ Every `--write`, `--write --first` and `--replay` prints one JSON line per category on stdout, in a fixed
  order: what could come down, suspected hangs, helper and hook limits a stop reached, time limits that ended no test,
  cases too slow and changes the script could not make consistent, rows it could not map, cases held off the come-down
  list, the project defaults' cases that need a class of their own, and other diagnostics; outcome sentences go to
  stderr. A category reads `listed` once the run has computed it and otherwise `unavailable` with the items it reached,
  so a stopped run offers no lowering, and the recorded digest hashes the printed lines. Each case over the ceiling is
  listed with its platforms, slow samples' runs, the effective top and the margin (`output-lists.ts`,
  `derivation-lists.ts`, `ceiling-cases.ts`). Commits `28dbe4c1bd` and `1065f6a909`.

### `[x]` **6.4 Write the limit-model ADR — § 14**

- _Goal:_ The limit model stands recorded as an ADR a reader can follow without this change's planning: what it decides,
  the alternatives weighed, and how it differs from common practice.

- **Additional Context:** `strategy-adr-methodology.md`

- _Outcome:_ `adr-058-derive-test-time-limits-from-hosted-runs.md` records the limit model § 14 assigns to it, with the
  alternatives weighed and the prior art it departs from, and reads `Proposed` until the delivering change accepts it.
  It takes 058 since 046 to 057 are reserved or used by other branches. It states the near-limit list and the script's
  lists as the model's rules, and leaves out the interim classes and the first derivation's values. Commit `0c1d38c871`.

### `[x]` **6.5 Capture the success-run verification Errand — § Success Criteria**

- _Goal:_ The Errand that reads the success run after landing exists before landing, held until this change merges, so
  closeout cannot lose it.

- _Outcome:_ Captured as the personal Errand `715cac79`, waiting on this change's pull request merging: it carries the
  success run's reading rules, the table's success-run setting, which the first derivation sets, and the point at which
  the known-failures check starts counting time limits.

### `[x]` **6.R Print the lists from a run that writes nothing — § 8.1, § 8.7, § 10 (A18)**

- _Goal:_ The script has a run that prints every list § 8.4 names and writes no file, so the inbox drain reads new
  suspects without editing its checkout (A18).

- **Additional Context:** `notes-test-suite-contention-hardening.md` § Amendments A18 and A19

    - `time-limits:derive --lists` takes `--write`'s run options apart from `--first`, reads and computes through
      `computeDerivation` as `--write` does (`deriveLists` in `derive.ts`), and prints the same lists and the runs read,
      without `applyPrepared`'s writes or its clean-checkout check; stderr gives the count of files a write would
      change. The tests hold a run that would write, an unchanged one and a stopped one to `--write`'s lists, each
      leaving every file as it was.

### `[x]` **6.R2 Read each shard's newest report in a rerun's near-limit list — § 9 (A20)**

- _Goal:_ A rerun attempt's near-limit list reads every report the run's shard and timing jobs wrote, each at its newest
  attempt up to that one, so a rerun night's list is not left to the jobs it reran (A20).

- **Additional Context:** `notes-test-suite-contention-hardening.md` § Amendment A20

    - `full-portability.yml`'s `report-near-limits` job downloads every report archive up to its attempt, and
      `portability:near-limits` (`reportArchives`) reads each shard's and timing job's newest, recording one with no
      report at any of them as missing at the current attempt. The unit test holds a rerun attempt reading an earlier
      attempt's report for a job it did not rerun and a newer report over an older one, and the workflow contract test
      pins the download's attempt bound.

### `[x]` **6.6 Read a dispatch's near-limit list and the script's lists** — validate exit criterion at segment scope

- _Goal:_ A nightly-shaped run at the head publishes its near-limit cases, and the script run over it prints every list.

    - A `full-portability.yml` dispatch at the head: its near-limit file and summary present, its Linux reports present
      without setting the conclusion, and no unlisted time limit on Windows or macOS.
    - The script run over it prints each of its lists and leaves the working tree unchanged; a raise it writes goes into
      a revision parent of this phase, and the dispatch runs again.
        - Amended 2026-12-30 — when the script's only writes are raises from passing samples, they are committed and the
          task closes on this dispatch; any other write, an unlisted time limit or a failure the list does not hold runs
          it again — a raise only lengthens a limit, and the landing dispatch runs at the verified head (A16).

- _Outcome:_ Dispatch `52896532257` at `54081b9159` writes its three near-limit files at the 0.8 share with every report
  read, five Windows cases and one macOS case, and the step that appends them to its summary passes; its Linux reports
  are present and its Linux shards `continue-on-error`, and its one time limit is 5.6's listed suspect. The script over
  it, locating, with the runs 5.5.b read but not 5.6's first two (notes § The verifying dispatch), prints every list;
  its writes, 22 raises from passing samples, and the session's two at the `registerCandidateLineageSuite` calls it
  lists are committed here (A16).

## **Phase 7:** The store-suite profile

_Purpose:_ Locate the store suites' cost family by family, so each fix found leaves as its own Errand.

_Mode:_ `replication` — closes when every top family is profiled.

_Exit criterion:_ The top store-suite families by summed Windows time each have their setup timed apart from the
behavior under test and their Git process starts counted, and each fix found is captured as an Errand.

### `[x]` **7.1 Rank the store-suite families by summed Windows time — § 11**

- _Goal:_ The store-suite families are ranked by summed Windows time, and the top ones to profile are named.

- _Outcome:_ Ranked over the seven scheduled nightlies `50606616566` to `51927156129`, with the lifted run `51613506052`
  filling the 9 cases that never passed there: `follow` and `withdraw` lead at 11.2% each of 1,004.8 Windows minutes.
  The ranking, its method, what it leaves out and the cut, settled at review as the top seven families holding 49.6%,
  are in `notes-test-suite-contention-hardening.md` § Store-suite profile.

### `[x]` **7.2 Profile the top families and capture each fix — § 11**

- _Goal:_ For each top family, setup is timed apart from the behavior under test and Git process starts are counted,
  and each fix found leaves as its own Errand capture.

    - `[x]` **7.2.a Profile `follow`**
        - 62% of its Windows time is setup, 351 Git starts a case in setup and 209 in behavior: most cases rerun the
          move from a prepared source. The fix is captured as `a6342e3c`, and its acts' Git use, with `remote`'s, as
          `238b8663`.

    - `[x]` **7.2.b Profile `withdraw`**
        - 51% is setup, almost all arranged in the case body, at 210 Git starts a case in setup and 207 in behavior.
          The fix is captured as `48e73963`.

    - `[x]` **7.2.c Profile `projection`**
        - 63% is setup outside the burst suites, led by `projection-checkouts-fixture`'s per-case template builds at
          6,323 Git starts a case. The burst suites spend 65% in their per-case fixture, not the burst. The fixes are
          captured as `b045f914` and `202381fa`.

    - `[x]` **7.2.d Profile the conformance suite body for `separate` and `conformance`**
        - 66% is setup against both stores, nearly all of it records seeded in the case, at 33 Git starts a case in
          setup and 18 in behavior. The fix is captured as `1b0d3e04`.

    - `[x]` **7.2.e Profile `remote`**
        - 39% is setup, at 132 Git starts a case, and its acts start 214 a case, 476 in `remote-ended`. The fixes are
          captured as `6e01dc4d` and `238b8663`.

    - `[x]` **7.2.f Profile `cohort`**
        - At least 43% is setup in its fixture builders alone, at 48 Git starts a case and 168 in `cohort-missing-cli`.
          The fix is captured as `5fb4bad7`.

- _Outcome:_ Profiled through `throwaway/store-suite-profile`, which never merges (commits `57449dcf2d` and
  `f84ef590c0`), over four hosted named-file dispatches, the last `52410693944`. Counting what cases arrange in their
  bodies, setup takes 39 to 66% of each top family's Windows time, about 280 of their 499 nightly minutes. The profile
  and how to read it are in `notes-test-suite-contention-hardening.md` § Store-suite profile; eight personal Errand
  captures carry the fixes.

### `[x]` **7.3 Read every top family's profile** — validate exit criterion at segment scope

- _Goal:_ Every top family has a recorded profile, setup apart from behavior with Git starts counted, and every fix it
  found has its capture.

- _Outcome:_ Each of the seven top families has a profile row in `notes-test-suite-contention-hardening.md`
  § Store-suite profile, with `separate` and `conformance` read as their one suite body. Each row times setup apart
  from behavior and counts both parts' Git starts, and the eight fixes found are the personal Errand captures it names.
  `cohort`'s and the non-burst `projection` files' setup shares are lower bounds, since what their cases arrange in
  their bodies was not timed.

## **Phase 8:** Verification

### `[ ]` **8.1 Complete verification** — load and follow `verify-design-unit.md`

- _Captures:_ Dismissed `b378eaaf`: `main`'s `8953c0ba9a` builds the lineage template outside any case and gives its
  `arc init` its store, which 5.R.c found held. Dismissed `e47cb7fa`: none of 5.6's three dispatches has a file-level
  removal failure on Windows or macOS, and both entries it names passed in each, which 5.R9 takes off. Dismissed
  `6d42736d`'s first four items, closed by A7, A11 and A10; its fifth folds in as A18.

---

## Success Criteria

- `[ ]` The landing dispatch, a `full-portability.yml` dispatch at the verified head at attempt 1, is green under the
  known-failures check; the Windows and macOS timing jobs pass; the Linux leg's reports are present without setting the
  conclusion; and no Windows or macOS case ends at a time limit unless the list at that head holds a valid entry whose
  `text` its error's message, or one along its cause chain, contains.

- `[ ]` Every declared limit under `__tests__/` and in `vitest.config.ts` names a class, apart from a limit a test
  checks, which carries the lint rule's disable comment and its reason; the rule's tests pass and the lint run is clean;
  `typecheck:test` holds every helper's limit parameter to `TimeLimit`; the project-defaults unit test and the metadata
  test pass.

- `[ ]` The table holds the derived classes, factors, hook class, named settings, wrapper list, floors, reviewed inputs
  with their revisions and the derivation record, and no interim class or `nestedRunLimit` remains.

- `[ ]` Given the prior table and the reviewed inputs, source revision and runs the table records, the derivation script
  reproduces the checked-in table and the class named at each declaration, apart from session edits that their
  reviewed diffs name.

- `[ ]` The landing dispatch lists its near-limit cases as a file and in its summary.

- `[ ]` The workflow contract tests pin the Linux leg, its `continue-on-error`, `--includeTaskLocation` and the
  near-limit step.

- `[ ]` The lifted run's plan, run IDs and each case's outcome are recorded in
  `notes-test-suite-contention-hardening.md`, and every unresolved case and suite hook is routed as a suspected hang.

- `[ ]` The top store-suite families are profiled, and each fix found is captured as an Errand.

- `[ ]` The technical overview's Runners line, the project's test rules, the ESLint rules README and the limit-model ADR
  state the change.

- `[ ]` The files § 15 names follow its three mechanisms at every place 5.R.a lists, each mechanism's
  controlled-overlap test passes, and the count on 5.5.a's and the derived limits' first dispatch is recorded for
  Windows and macOS in `notes-test-suite-contention-hardening.md`, each failure it traces to a cut case fixed at its
  mechanism or brought to the amendment gate, each unresolved one recorded as unresolved, and a platform whose records
  do not show its cases ran recorded as not counted (A3).

- `[ ]` Each case a selected suite hook hid in both lifted runs, that hook ending at its capped lifted limit each time,
  is recorded by name as hidden behind it, and the hook is routed as a suspected hang (A4).

- `[ ]` The derivation script's tests hold each factor to the nearest-rank percentile of its platform's per-case ratios,
  stored rounded up to two decimal places; each class's value to a whole millisecond; each class, apart from a
  declaration too slow for the ceiling, to an effective limit at least its slowest sample times the margin; and each
  case stop to the limit its message names (A5).

- `[ ]` The derived table writes a declaration too slow for the ceiling at the highest class it allows on every platform
  and lists it as too slow to fit, and no effective limit exceeds the ceiling (A6).

- `[ ]` The table records every ordered pair, and in the derived table each pair's effective values keep their order on
  every platform its test runs (A7).

- `[ ]` A row maps through its locating run's row of the same file and full name, a row that run lacks or cannot place
  is listed, a one-limit wrapper maps its unlocated rows, and a table reference that resolves to no declaration or to
  more than one stops the change it guards (A8).

- `[ ]` From a clean checkout of the recorded source revision, the derivation script given the record's reports, each
  matched to its digest, and its settings and reviewed inputs produces output, the table, each class it writes and its
  lists, that matches the output digest the record holds, and a missing, expired or changed report stops it before it
  writes (A9).

- `[ ]` Each reference the table records resolves to exactly one declaration at the source revision it records; no
  `vi.waitFor`, `vi.waitUntil` or `expect.poll` call under `__tests__/` waits on a deadline no class sets, and the lint
  rule rejects one given no timeout; and no watchdog timer uses a bare value (A10).

- `[ ]` In the first derivation's diff no effective limit on any platform is below the one it replaces, and no factor is
  below 1 (A11).

- `[ ]` The script's tests cover each condition of § 8.4's first item for a declaration, a default and a factor, among
  them a case the known-failures list hides, each lowering tested alone from the value the run leaves, and the floors
  and ordered pairs (A13).

- `[ ]` Until the known-failures check counts time limits, the list holds an entry for each suspected hang with no pass
  on its platform among the runs read, and none for one that passed there, which its capture alone holds (A14).

- `[ ]` `local-vitest-related.test.ts`, `local-vitest-entry.test.ts` and `markdown-file-lint.test.ts` write
  `node_modules` to the temporary repository's `.git/info/exclude` before they stage, and their cases pass on hosted
  Windows with no known-failures entry for what the staging caused (A15).

- `[ ]` `time-limits:derive` has a run that prints every list § 8.4 names and writes no file, and § 10's drain reads its
  suspects from it (A18).

- `[ ]` The known-failures list holds no entry for a Windows or macOS case that passed in each of 5.6's three dispatches
  (A19).

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
