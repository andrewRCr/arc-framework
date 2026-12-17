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
alongside Phases 2 and 3, five in all. The first is the leg's first real run, so a defect it shows reopens this phase.
See `notes-test-suite-contention-hardening.md` § Task generation, 2026-12-17.

### `[ ]` **1.1 Add the Linux leg to the nightly's shard matrix — § 5**

- _Goal:_ Every `full-portability.yml` run runs the whole suite on Linux at the same head as Windows and macOS, the
  timing suites' own job aside, and no Linux job, setup and upload included, sets the run's conclusion.

    - Shard count: as many shards as the whole-suite duration input needs to fit the 150-minute job; the input is the
      Linux record the `duration-input` job snapshots and the shard action combines. Record the count and its basis in
      `notes-test-suite-contention-hardening.md`.
    - `ubuntu-latest` joins the `full-portability` matrix with its `total` and excluded shards, and job-level
      `continue-on-error` is true for Linux only.
    - The shard action already runs with `ARC_STORE_BURSTS` and `ARC_STORE_CHECK: full` and names its report
      `full-portability-report-${{ runner.os }}-<shard>-<attempt>`, so Linux takes it unchanged; the timing job keeps
      Windows and macOS.
    - `reportArtifact` (`src/lib/portability-verdict/reports.ts`) accepts only `Windows` and `macOS` names, so
      `portability-verdict.ts` passes over the Linux reports.
    - `duration-layout-workflow.test.ts` and `review-gate-workflows.test.ts` pin the Linux matrix entry, its
      `continue-on-error` and its report name.
    - `ci.yml`'s `measure-full-portability` job, which the duration contract test holds equal to this job's strategy,
      stays the Windows and macOS pair; that equality narrows to the pair.

### `[ ]` **1.2 Record task locations in every nightly shard and timing job — § 5**

- _Goal:_ Every JSON report row a nightly shard or timing job writes carries its case's `meta` and, where Vitest finds
  one, the line and column of the call in the test file that registered the case.

    - `--includeTaskLocation` on the shard action's `test:full` command and the timing job's `test:file` command; no
      reporter sets `filterMeta`, so the JSON reporter keeps writing `meta` whole.
    - The workflow contract tests pin the flag on both commands: `duration-layout-workflow.test.ts` holds the shard
      action's `test:full` line whole, and `review-gate-workflows.test.ts` the timing command's opening words.
      `measure-full-portability` runs the same action, so its reports carry locations too.

### `[ ]` **1.3 State the Linux leg in the technical overview and the project's test rules — § 5**

- _Goal:_ The runner and test-execution documents say the nightly also runs Linux, as a duration source that sets no
  conclusion.

    - `.arc/reference/TECHNICAL-OVERVIEW.md` § 3 Infrastructure's **Runners** line.
    - `.arc/system/rules/DEV-RULES.PROJECT.md` § Test execution, whose `Full portability` sentence names Windows and
      macOS only.

## **Phase 2:** The class function, the table and the lint rule

_Purpose:_ Settle the substrate every declaration will name: the class function and its interim table, every project's
defaults through it, and the lint rule, with no effective limit changed.

_Mode:_ `layer` — closes on the class function, the interim table, the project defaults and the lint rule settled.

_Exit criterion:_ The class function's and the lint rule's unit tests pass, `vitest.config.ts` declares every project's
case and hook limits through the class function under its unit test, and the interim table holds a class for each value
in use today.

### `[ ]` **2.1 Write the class function, `TimeLimit`, the unscaled constructor and the interim table — § 1, § 2**

- _Goal:_ Any limit can name a class and receive that class's value times the running platform's factor as a
  whole-millisecond `TimeLimit`, and under the interim table every class returns the value it stands for on every
  platform.

- _Shape:_ a module under `__tests__/helpers/` exporting the class names as a closed union, `TimeLimit`, the class
  function and the unscaled constructor, and a checked-in JSON table beside it with a section for each part § 2 names:
  classes, factors, hook class, named settings, wrapper list, floors, reviewed inputs and the derivation record. The
  union is the `keyof` of the table's classes (`resolveJsonModule` is on), so a class the script adds joins it. The
  effective-limit arithmetic sits in `src/lib/`, which test helpers already import, so the derivation script computes
  the same value.

    - `[ ]` **2.1.a List today's distinct limit values**
        - Every value § 3's inventory covers across `__tests__/` and `vitest.config.ts`, Vitest's inherited 5 s case
          and 10 s hook limits and `nestedRunLimit`'s base values included; one interim class per value, named for it,
          and every factor 1.
        - The list goes into `notes-test-suite-contention-hardening.md` § Interim classes; a batch that finds a value
          missing from it adds a class.

    - `[ ]` **2.1.b Write the module and the interim table**
        - The lift is a step the class function applies only when given lift settings. The exported function passes
          none, so `main` carries no switch; the lifted run's throwaway commit (4.5) supplies them.
        - Build `test-first` (one behavior at a time):
            - the class function returns the class's Linux value times the running platform's factor, rounded up to a
              whole millisecond, as a `TimeLimit`
            - a platform the table gives no factor takes Linux's
            - under lift settings it returns ten times its value, capped by the lift cap
            - the unscaled constructor brands its literal unchanged, under any table or lift
            - each interim class returns the value it is named for, on every platform

### `[ ]` **2.2 Declare every project's limits through the class function — § 1.4, § 2**

- _Goal:_ Every Vitest project's case and hook limits come from named classes at today's values, held by a unit test,
  since lint does not reach `vitest.config.ts`.

    - `integrationTest` (shared by `integration`, `integration-timing` and `integration-bursts`) and `e2e` keep their
      30 s case limits, and `e2e` its 60 s hook limit; `unit` and `unit-mocks` declare the 5 s and 10 s they inherit
      today, and the integration projects the 10 s hook limit they inherit.
    - Build `test-first` (one behavior at a time):
        - each project's `testTimeout` and `hookTimeout` equal its named class through the class function
        - `test-timeout-metadata.test.ts`'s inherited-default case compares the recorded limit with the unit project's
          default class through the class function, not with 5,000 ms

### `[ ]` **2.3 Write the lint rule and register it — § 4**

- _Goal:_ Once a file joins the rule's scope, a declared limit in it that is a bare number fails lint, a class-function
  call or a name passes, and a limit a test checks passes only under the rule's disable comment with its reason.

    - `[ ]` **2.3.a Write the rule**
        - In `eslint/` beside `comment-style.ts`, with its tests beside the other custom rules' tests in
          `__tests__/unit/eslint-*.test.ts`.
        - Build `test-first` (one behavior at a time):
            - it checks the limit argument of `it`, `test`, `describe` and their modifiers, and of every hook § 1.5
              names, positional or as a `timeout` in the options object
            - it checks any `timeout` or `timeoutMs` property or parameter default, and `AbortSignal.timeout`'s argument
            - it accepts a call to the class function, or a name
            - it rejects a numeric literal, arithmetic on one, and a name that resolves within the same file to either
            - it rejects the unscaled constructor wherever it appears, so only its disable comment admits it
        - A rule of its own beside it reports a disable comment naming the limit rule with no `--` reason, or an empty
          one, since a directive suppresses every report of the rules it names, its own comment's included. Tested
          through the configured lint in next-line, same-line and block form.

    - `[ ]` **2.3.b Register the rules and describe them**
        - In the `arc` plugin in `eslint.config.js`. Their `error`-level block and file list arrive with the first batch
          (3.2.a), since ESLint refuses an empty `files`; each later batch extends the list, as `installCommentStyle`
          does for the comment-style sweep.
        - Their entry in `eslint/README.md`.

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

### `[ ]` **3.1 Inventory the limits a test checks — § 1.9, § 3**

- _Goal:_ Before any batch converts, every limit that is itself the behavior a test checks is known, so none passes
  through the class function to be scaled at the first derivation or lifted in the lifted run.

    - Search `__tests__/` for limits a test asserts on, or hands to the code under test as what it checks.
      `anchored-sequence.e2e.test.ts` (a 2 s step, a 12 s hold, a 9 s bound) and `test-timeout-metadata.test.ts`
      (`7_319`, `8_413`) are known; unit tests of a helper's or a product function's own timeout handling are the
      likeliest rest.
    - Record each site with its value, its reason and the batch that owns it in
      `notes-test-suite-contention-hardening.md` § Limits a test checks. The owning batch passes it through the
      unscaled constructor under the rule's disable comment and its reason.

### `[ ]` **3.2 Convert the helpers' limits — § 1.6, § 3**

- _Goal:_ Every limit a test helper applies — a constant, a parameter default, a limit in a worker process or in
  generated child code, or a watchdog timer — comes from the class function at today's effective value, and the wrapper
  list names each wrapper that registers cases under one limit.

    - `[ ]` **3.2.a Convert the shared helpers' constants, defaults and watchdogs**
        - `CALL_LIMIT` (`call-limit.ts`), `DEFAULT_TIMEOUT_MS` (`run-cli.ts`, `run-script.ts`), `ERRAND_TIMEOUT_MS`
          (`store-errand-fixture.ts`), `CASE_TIMEOUT_MS` (`store/suite-tools.ts`) and `startRefWriter`'s 60 s default
          (`store/ref-process.ts`); `startProjectionWriter` has no default, so its callers' limits convert in their
          batches.
        - Every timer watchdog that rejects or fails a wait when it fires, such as the 5 s one in
          `store/read-only-git-remote.ts`.
        - The rules' `error`-level block opens with `__tests__/helpers/**` as its first files (2.3.b).

    - `[ ]` **3.2.b Keep `nestedRunLimit` under the lift cap**
        - It keeps its Windows ×3 over the class function's value until the first derivation folds it into the factor.
        - Build `test-first` (one behavior at a time):
            - without lift settings it returns three times its value on Windows and the value elsewhere
            - under lift settings its result never exceeds the lift cap

    - `[ ]` **3.2.c Convert the E2E and benchmark helpers**
        - The non-test files in `__tests__/e2e/`, `helpers.ts` among them; `DEFAULT_READY_TIMEOUT_MS` (`true-race.ts`)
          and `BARRIER_WAIT_TIMEOUT_MS` (`race-worker.ts`) as two classes in that order, the worker taking the class
          its parent passes.
        - The probes in `__tests__/benchmarks/` (`probeBackend`, `probeReceiverLeaseRaces`) take their limits from
          their callers.
        - These files join the rule's scope.

    - `[ ]` **3.2.d Record the wrapper list**
        - Each wrapper or shared helper that registers cases under one limit, with the declaration holding it, such as
          `caseTest` → `CASE_TIMEOUT_MS`, in the table's wrapper list. `registerStoreConformanceSuite` registers cases
          under more than one limit and stays off it.

### `[ ]` **3.3 Convert the unit tests — § 3**

- _Goal:_ Every limit declared under `__tests__/unit/` names a class at today's value, with the rule holding the tier.

    - `__tests__/unit/**` joins the rule's scope; most of the tier's limits a test checks (3.1) are expected here.

### `[ ]` **3.4 Convert the E2E tests — § 3**

- _Goal:_ Every limit declared under `__tests__/e2e/` names a class at today's value, with the rule holding the tier.

    - `anchored-sequence.e2e.test.ts`'s step, hold and bound stay literal as limits it checks; `runShell` in
      `release-commit.e2e.test.ts` takes a class.
    - `__tests__/e2e/**` joins the rule's scope.

### `[ ]` **3.5 Convert the store suites — § 3**

- _Goal:_ Every limit declared in a `store-ref-*` integration file names a class at today's value, with the rule holding
  each range as it lands.

    - `[ ]` 3.5.a `store-ref-a*` to `store-ref-c*`

    - `[ ]` 3.5.b `store-ref-d*` to `store-ref-f*`

    - `[ ]` **3.5.c `store-ref-h*` to `store-ref-m*`**
        - `store-ref-host-lease-races.test.ts`'s 3 s `AbortSignal.timeout` takes a class at its call.

    - `[ ]` 3.5.d `store-ref-n*` to `store-ref-q*`

    - `[ ]` 3.5.e `store-ref-r*`

    - `[ ]` 3.5.f `store-ref-s*` to `store-ref-w*`

### `[ ]` **3.6 Convert the other store tests — § 3**

- _Goal:_ Every limit declared in `__tests__/integration/store/` and in the root `store-*` integration files outside
  `store-ref-*` names a class at today's value, with the rule holding them.

    - `[ ]` 3.6.a `__tests__/integration/store/**`

    - `[ ]` 3.6.b The root `store-*` files outside `store-ref-*`

### `[ ]` **3.7 Convert the remaining integration tests, benchmarks and fixtures — § 3**

- _Goal:_ Every limit declared anywhere else under `__tests__/` names a class at today's value, so the rule can hold
  the whole tree.

    - `[ ]` 3.7.a Root integration files `a*` to `c*`

    - `[ ]` **3.7.b Root integration files `d*` to `g*`**
        - `dev-build-managed-run.test.ts`'s 10 s harness limit, in the code it generates for its child, takes a class
          the test passes in.

    - `[ ]` 3.7.c Root integration files `h*` to `m*`

    - `[ ]` **3.7.d Root integration files `n*` to `r*`**
        - `review-fan-out-lifecycle.test.ts`'s 120 s `describe` limit takes a class; the 5 s probe calls in
          `ref-host-backend-evidence.test.ts` and `ref-host-race-evidence.test.ts` take one each at their calls.

    - `[ ]` **3.7.e The rest of the integration tier, the benchmarks and the fixtures**
        - Root integration files `s*` to `w*` outside `store*`, `integration/harness-hooks/`, `integration/scripts/`,
          `__tests__/benchmarks/` and `__tests__/fixtures/`.

### `[ ]` **3.8 Type every helper's limit parameter as `TimeLimit` and apply the rule to all tests — § 4**

- _Goal:_ The test type check rejects a bare number passed as any helper's limit, positional ones included, and the
  rule holds every file under `__tests__/`.

    - Every helper parameter that takes a limit, `startRefWriter`'s third and the `timeout` options of `runCli` and
      `runScript` among them, takes `TimeLimit`; `typecheck:test` passes, with any caller it finds converted here.
    - The rule's scope becomes all of `__tests__/**`, replacing the batch list; the lint run is clean.
    - `eslint/README.md`'s entry states the scope and the type check's part.

### `[ ]` **3.9 Show every effective limit unchanged** — validate exit criterion at segment scope

- _Goal:_ The conversion is shown to change no case's effective limit, by the limit each collected case carries on
  Linux at the phase's base and at its head.

    - A throwaway script, kept off the branch, collects every case through Vitest's Node API without running it and
      reads each `TestCase`'s `options.timeout`, since `vitest list --json` carries no limit. It runs at both commits
      in the same environment, `ARC_STORE_BURSTS=1` included.
    - It compares by project, file and full name, counting each occurrence, since a file can repeat a name. A case
      only at the head must be one the phase added, such as 3.2.b's tests; any other difference, or a collection error,
      fails the check and is corrected in a revision parent of this phase.
    - Helper and hook limits rest on the interim table's value-for-value mapping and on each batch's review.
    - Request `arc check segment`.

## **Phase 4:** Reading the runs and the lifted-limit run

_Purpose:_ Collect the Linux durations, take in the known-failures change, read runs and classify their timeouts in one
reader, and measure the cases that never pass at today's limits.

_Mode:_ `slice` through Phase 5 — closes on derived limits at every declaration, exercised by a whole-suite dispatch.

_Design decisions:_ Before each measurement task starts, the task audit runs on it against the code as it then stands;
see `notes-test-suite-contention-hardening.md` § Measurement-task audits.

### `[ ]` **4.1 Complete the branch-head dispatches — § 5**

- _Goal:_ Five whole-suite runs at the branch head, on separate evenings, give the first derivation Linux samples beside
  Windows and macOS from the same nights.

- **Additional Context:** `notes-test-suite-contention-hardening.md` § Task generation, 2026-12-17

    - Begun the evening Phase 1 is pushed, then one an evening through Phases 2 and 3:
      `gh workflow run full-portability.yml --ref <branch>` after about 5 pm CT, once `gh run list` shows no run in
      progress or queued.
    - For each run, its ID, head and date go into `notes-test-suite-contention-hardening.md`. Its Linux reports are
      present as `full-portability-report-Linux-<shard>-<attempt>`, and only Windows and macOS set its conclusion.
    - A defect in the leg that a run shows is corrected in a revision parent of Phase 1.

### `[ ]` **4.2 Take in the known-failures change — § 12, § 13**

- _Goal:_ The branch carries the known-failures change as it merged, and every later task binds to that change's merged
  contracts rather than to § 13's expectation of them.

- _Note:_ The cursor stops here until that change's pull request shows merged into `main`; `arc status` can report it
  shipped before then.

- _Note:_ From here until this change lands, a failure the known-failures process hands back as a product deadline
  under load comes here (§ Non-Goals): that case scales its concurrency to the runner on the platform where it nears
  the deadline, in a revision parent, and twenty publishers stay covered on macOS and Linux.

    - `[ ]` **4.2.a Merge `main` into the branch**
        - Append-only, never a rebase. Both changes edit `full-portability.yml` and its contract tests, so the merge
          reconciles the Linux leg and task locations with that change's check job and shard record.
        - 3.1's inventory and 3.8's typing run again over everything the merge brings: the helpers that change adds,
          `execa-with-time-limit.ts` and `exec-file-with-time-limit.ts`, take `TimeLimit`, and any bare limit is
          converted, since the rule holds all of `__tests__/`.

    - `[ ]` **4.2.b Re-read its merged code against § 13**
        - The shard record and `ARC_PORTABILITY_RECORD`; `TestTimeLimitError` and the helpers that hand it back; the
          time-limit rule; the list's schema, its `text` and cleanup rules and `portability:check`; the routing stages.
        - A difference from § 13 goes through the amendment gate (`arc-amend-design`) before the task that binds to it.

### `[ ]` **4.3 Read runs, samples and timeouts in the derivation script — § 6, § 8.1**

- _Goal:_ The derivation script reads the window's nights and any named runs into per-case samples on all three
  platforms and classifies each recorded timeout by the timer that ended it: the one reader the lifted run's plan and
  the derivation share.

- _Shape:_ a script beside `src/scripts/portability-verdict.ts` with its own npm script and its logic under `src/lib/`,
  fetching report artifacts through `gh`. It reads shard records through the exported `parsePortabilityRecord`,
  matching archives itself by name for all three platforms and the lifted jobs, since the check's `parseRecord`
  (`src/lib/portability-check/records.ts`) takes only Windows and macOS shards. It exports the check's time-limit and
  entry matching (`isTimeLimit` and `matches`, private to `rule.ts`) without changing the check's verdict, and reads
  each report row's `duration`, `location` and `meta`, which `portability-verdict`'s report parser drops. These are at
  that change's head `65aafc463d`, unmerged; 2.1's effective-limit arithmetic is shared too.

    - `[ ]` **4.3.a Read nights, named runs and their reports**
        - Build `test-first` (one behavior at a time):
            - § 6 "Nights" and "The window", the window's count given by the caller until the nights-read setting
              exists
            - every run read, named runs included, only once completed and only at attempt 1
            - every report § 6 "Samples" names, Linux's and the timing jobs' included
            - every run ID and attempt read returned with its platform, for the derivation record

    - `[ ]` **4.3.b Turn report rows into samples**
        - Build `test-first` (one behavior at a time):
            - § 6 "Samples"
            - § 6 "Grouping"

    - `[ ]` **4.3.c Classify timeouts from the shard record**
        - Build `test-first` (one behavior at a time):
            - § 6 "Timeouts": each failed case classified by the timer its first recorded error names
            - § 6 "Reports without the record"
            - a case the known-failures list holds with an entry its time-limit error matches is marked listed

### `[ ]` **4.4 Plan the lifted-limit run — § 7**

- _Goal:_ A plan names every case and suite-level hook to lift, each on the platform where it ended at a limit, packed
  into jobs that each fit the planned share of the 150-minute job.

- _Note:_ The run needs at least one nightly on `main` carrying the shard record.

    - On a throwaway branch cut from this branch, a planner that imports 4.3's reader and never reaches `main`.
    - Selection follows § 7 "What it lifts" platform by platform: a case that never passed on the platform where it
      ended is selected there even when it passes on another, as `local-vitest-related.test.ts`'s cases pass on macOS.
    - The budget follows § 7 "The job plan": every suite hook a job's files run, at its capped lifted limit; every
      occurrence a selected name matches; and a split file's hooks once in each job it runs in.
    - The planned share and the lift cap are set in the throwaway commit, and the plan goes into
      `notes-test-suite-contention-hardening.md` § Lifted-limit run.

### `[ ]` **4.5 Run the lifted-limit run and reconcile it with its plan — § 7**

- _Goal:_ Every planned case ends with a recorded outcome — sized, failing an assertion, or unresolved at the cap — and
  every planned suite hook with each phase's result, with nothing left inconclusive.

    - `[ ]` **4.5.a Dispatch the run**
        - The throwaway commit switches the lift on in the class function, ten times capped, with `nestedRunLimit`
          capped again after its ×3. It replaces every test job in `full-portability.yml` with the planned jobs, each
          running `test:full` with `--shard=1/1` and `ARC_PORTABILITY_RECORD`, so its record names a shard. Each job
          uploads under an artifact name of its own, platform and job, since every job's record names shard 1 and a
          run refuses a second artifact of one name; 4.3's reader keys on it.
        - The same commit rewires the check job that needs the shard matrix and adjusts the workflow contract tests it
          breaks, so it passes its commit gate; all of it stays on the throwaway branch.
        - `gh workflow run full-portability.yml --ref <throwaway-branch>`.

    - `[ ]` **4.5.b Read and reconcile the outcomes**
        - Each outcome as § 7 "Outcomes" reads it, reconciled with the plan by platform, file, full name, number of
          occurrences and whether each ran; a second inconclusive result stops for a read of the job's log.
        - The run IDs and each case's and hook's outcome go into `notes-test-suite-contention-hardening.md`
          § Lifted-limit run.

### `[ ]` **4.6 Route each unresolved case and suite hook as a suspected hang — § 10**

- _Goal:_ Every case and suite hook the lifted run left unresolved reaches whoever fixes hangs at the routing stage then
  in force, with a known-failures entry that names it.

    - The stage in force (§ 10): the known-failures change's per-file Errand queue, or, once its verification Errand
      has closed, a personal § Errand capture carrying the case, its runs and logs, and its passing durations against
      its limit.
    - Each entry in `portability-known-failures.json` carries as `text` a part of its time-limit message that stays the
      same from run to run, and as `cause` the capture's ID, or `per-file` while a queued Errand holds it.
    - A case whose full name its file repeats cannot be listed, since the check turns a duplicate name red: it stops
      for a decision, its capture kept.

## **Phase 5:** The derivation script and the first derivation

_Purpose:_ Fit, raise and map in the derivation script, then run the first derivation as one reviewed diff that replaces
the interim table.

_Exit criterion:_ The first derivation's reviewed diff sets every class, factor, named setting, the hook class, the
helper classes, the project defaults and every declaration's class, leaving no interim class or `nestedRunLimit`; a
whole-suite dispatch at its head ends no case at a time limit on Windows or macOS beyond the listed suspected hangs.

_Design decisions:_ Before each measurement task starts, the task audit runs on it against the code as it then stands;
see `notes-test-suite-contention-hardening.md` § Measurement-task audits.

### `[ ]` **5.1 Fit classes and factors and raise them — § 1.1, § 1.7, § 8.2**

- _Goal:_ From the samples, the script finds each platform's factor and each declaration's class, only ever raises
  them, never breaks the ceiling, a floor or an ordered helper pair, and lists what it cannot make consistent; a timeout
  raises nothing and is flagged or listed by the timer that ended it.

    - `[ ]` **5.1.a Fit factors and classes**
        - Build `test-first` (one behavior at a time):
            - § 1.1's factor per platform, Linux's for a platform with none
            - § 1.1's class choice on every platform with the margin, and § 1.3's highest class for a declaration that
              registers several cases
            - § 1.7's ceiling: a class added within it, and a case beyond it kept at the top class and listed as too
              slow

    - `[ ]` **5.1.b Raise only, and fail closed**
        - Build `test-first` (one behavior at a time):
            - § 1.8 and § 8.2: a class or factor only rises, and helper classes and the hook class never change
            - § 8.2 "Fail closed": a write only under one consistent set of factors, the rest listed

    - `[ ]` **5.1.c Read timeouts without raising**
        - Build `test-first` (one behavior at a time):
            - each rule of § 6 "Timeouts"
            - a helper stop whose record does not identify the limit, as `exec-file-with-time-limit.ts`'s error names
              only the command, lists the case and run for a session to identify it

### `[ ]` **5.2 Map each row to its declaration — § 8.5**

- _Goal:_ Each row reaches the one declaration its registering source establishes at the head the script reads, or is
  listed for the session, and each declaration's class is rewritten to the highest any of its rows needs.

    - A name at the call resolves through its bindings to the class call that sets it, in whatever file: the
      store-lifecycle E2E cases' `LIFECYCLE_TIMEOUT_MS` comes from `store-lifecycle-fixture.ts`. That file joins the
      check that the source is unchanged since the locating run.
    - Build `test-first` (one behavior at a time):
        - each mapping rule of § 8.5, the wrapper list and the nearest enclosing suite's limit included
        - a name resolved through an import to another file's declaration
        - a name that does not resolve to one place, a changed binding file, and each case § 8.5 lists, listed instead
          of edited
        - a declaration's class rewritten to the highest any of its rows needs, upward only outside the first
          derivation

### `[ ]` **5.3 Record the derivation in the table and replay it — § 2, § 8.6**

- _Goal:_ The table records the runs, settings, source revision and reviewed inputs it came from, and given them the
  script reproduces its raises while the runs' reports are kept.

    - Build `test-first` (one behavior at a time):
        - § 8.6's record: every run ID and attempt read with its platform, the settings and the source revision
        - each reviewed input with the source revision its change was made against, since the change that sets it
          cannot name its own commit
        - a replay from the prior table, the reviewed inputs, the revision and the runs reproduces the raises,
          recomputing only case classes and factors

### `[ ]` **5.4 Apply the first derivation's rules — § 1.5, § 8.3**

- _Goal:_ In its first-derivation mode the script replaces the interim classes and factors with derived ones, may set a
  class below today's value, and protects each case the lifted run left unresolved with a floor.

    - Build `test-first` (one behavior at a time):
        - each rule of § 8.3
        - § 1.1's ladder: classes from the smallest limit in use today at the class ratio, up to the ceiling; an ordered
          helper pair (§ 1.6) that would share a class is listed
        - a hook's own declared limit, such as `ci-build-transfer.test.ts`'s, takes § 8.3's no-sample rule: today's
          value rounded up to a class
        - a first derivation replays from the table it wrote (§ 8.6)

### `[ ]` **5.5 Derive the table and every declaration's class at the branch head — § 8.3, § 12**

- _Goal:_ One reviewed diff sets the derived classes, factors, named settings, hook class, helper classes and project
  defaults and every declaration's class, removes the interim classes and `nestedRunLimit`, and every suspect it flags
  is routed.

    - `[ ]` **5.5.a Locate every case at the head**
        - After the branch's last base merge, a whole-suite `full-portability.yml` dispatch at the head gives each row
          its location; its run ID goes into `notes-test-suite-contention-hardening.md`.

    - `[ ]` **5.5.b Run the first derivation**
        - Over `main`'s nights in the window, the branch-head dispatches (4.1), the head's dispatch (5.5.a) and the
          lifted run (4.5), the last three by run ID. When the nights-read default proposed here exceeds the
          branch-head dispatches run, the difference is dispatched first (§ 5), and the window read goes into the notes.
        - The session edits each row the script lists, and the diff names those edits. The session proposes each named
          setting's default from the measurement, and the same diff's review settles them.
        - No interim class or `nestedRunLimit` remains: `call-limit.ts`'s callers name classes, and each mock of
          `call-limit.js`, such as `execa-time-limits.test.ts`'s, moves with them, its short deadline still controlling
          its test.

    - `[ ]` **5.5.c Route the derivation's suspects and too-slow cases**
        - Each suspected hang the derivation flags is routed as 4.6 routes the lifted run's (§ 10), and each case too
          slow to fit the ceiling is captured to be split or sped up (§ 1.7).

### `[ ]` **5.6 Run the derived limits on a whole-suite dispatch** — validate exit criterion at segment scope

- _Goal:_ The derived limits hold on a whole-suite run: on Windows and macOS no case ends at a time limit beyond the
  listed suspected hangs.

    - `gh workflow run full-portability.yml --ref <branch>` at 5.5's head.
    - A time limit there is met by an evidenced move or a suspected-hang listing in a revision parent of this phase, and
      the dispatch runs again.
    - Request `arc check segment`.

## **Phase 6:** The near-limit list, the script's lists and the ADR

_Purpose:_ Have each nightly publish its near-limit cases and the script print what could come down, what looks hung
and what it could not settle, and record the limit model.

_Mode:_ `slice` — closes on a nightly that publishes its near-limit cases and a script run that prints every list.

_Exit criterion:_ A `full-portability.yml` dispatch at the head writes its near-limit list as a file and in its summary,
its Linux reports present without setting the conclusion and no unlisted time limit on Windows or macOS; the script,
run over it, prints each of its lists.

_Design decisions:_ Before each measurement task starts, the task audit runs on it against the code as it then stands;
see `notes-test-suite-contention-hardening.md` § Measurement-task audits.

### `[ ]` **6.1 Record every project's limit on each case — § 9**

- _Goal:_ Every case that runs, in every project, carries its effective limit in its report row's `meta`.

    - A setup file of its own records `TEST_COST_VITEST_TIMEOUT_META` in every project, apart from
      `__tests__/helpers/unit-setup.ts`, whose guards stay with the unit projects. `integration` loads
      `index-schema-guard.ts` today, and `integration-timing`, `integration-bursts` and `e2e` load none.
    - The setup files' consumers follow: the copied-config stubs in `store-ref-timing-isolation.test.ts`, the list in
      `native-vitest-config.test.ts`, and `__tests__/reach/store-suites.json`, which `check-store-environment.test.ts`
      holds to the `integration` project's setup files.
    - Build `test-first` (one behavior at a time):
        - a running case in each project records its effective limit, inherited or explicit

### `[ ]` **6.2 List the near-limit cases in the nightly — § 9**

- _Goal:_ Each nightly publishes, per platform, the cases whose passing time used more than the near-limit share of
  their limit, as a machine-readable file uploaded with the run and in its summary, and Linux still sets no result.

    - A job after the shard and timing jobs, run whatever their result, downloads each archive into a directory of its
      own, since every shard's archive uses the same file names, and reads every report present; the share is the
      table's named setting.
    - It writes JSON per platform, and a missing or unreadable report is listed as unread, never a failure, so a Linux
      report cannot set the run's conclusion.
    - Build `test-first` (one behavior at a time):
        - a passing case above the share of its recorded limit is listed with its platform, file, full name, duration
          and limit
        - a failed case, or one without a recorded limit, is not
        - several shards, a failed shard with passing cases, the timing reports and missing Linux output each read
          correctly
    - The workflow contract tests pin the job.

### `[ ]` **6.3 Print the derivation script's lists — § 8.4, § 8.7**

- _Goal:_ Each run of the script prints what could come down and every list a session acts on, so lowering stays a
  reviewed change and nothing the script could not settle goes unseen.

    - Build `test-first` (one behavior at a time):
        - § 8.4's come-down list, with § 1.3 and § 1.4: a declaration, default or factor listed only when every case it
          reaches would fit lower and none of them is excluded
        - § 1.5: a hook timeout keeps every case in its file off the list
        - § 8.4's other lists
        - a replay reproduces the lists (§ 8.6)
    - Sessions run it when the near-limit list asks, at the re-derivation cadence the table sets, and at each inbox
      drain (§ 10).

### `[ ]` **6.4 Write the limit-model ADR — § 14**

- _Goal:_ The limit model stands recorded as an ADR a reader can follow without this change's planning: what it decides,
  the alternatives weighed, and how it differs from common practice.

- **Additional Context:** `strategy-adr-methodology.md`

    - The next free number in `.arc/reference/adr/` (`adr-045` is the latest today), recording what § 14 assigns to it.

### `[ ]` **6.5 Capture the success-run verification Errand — § Success Criteria**

- _Goal:_ The Errand that reads the success run after landing exists before landing, held until this change merges, so
  closeout cannot lose it.

    - A personal § Errand capture through `arc-inbox`, held until this change's pull request merges, carrying the
      success run's reading rules, its length setting and when the known-failures check starts counting time limits.

### `[ ]` **6.6 Read a dispatch's near-limit list and the script's lists** — validate exit criterion at segment scope

- _Goal:_ A nightly-shaped run at the head publishes its near-limit cases, and the script run over it prints every list.

    - A `full-portability.yml` dispatch at the head: its near-limit file and summary present, its Linux reports present
      without setting the conclusion, and no unlisted time limit on Windows or macOS.
    - The script run over it prints each of its lists and leaves the working tree unchanged; a raise it writes goes into
      a revision parent of this phase, and the dispatch runs again.
    - Request `arc check segment`.

## **Phase 7:** The store-suite profile

_Purpose:_ Locate the store suites' cost family by family, so each fix found leaves as its own Errand.

_Mode:_ `replication` — closes when every top family is profiled.

_Exit criterion:_ The top store-suite families by summed Windows time each have their setup timed apart from the
behavior under test and their Git process starts counted, and each fix found is captured as an Errand.

### `[ ]` **7.1 Rank the store-suite families by summed Windows time — § 11**

- _Goal:_ The store-suite families are ranked by summed Windows time, and the top ones to profile are named.

    - A family is the `store-ref-*` files sharing the first word after `store-ref-`; the store code's own record
      families are a different thing.
    - Summed from the nightlies' Windows durations, with the lifted run's filling the cases that never passed. The
      ranking, the nights and lifted samples it summed, and the cut go into `notes-test-suite-contention-hardening.md`
      § Store-suite profile; the cut is settled at this task's approval, and 7.2 gains a subtask per family named.

### `[ ]` **7.2 Profile the top families and capture each fix — § 11**

- _Goal:_ For each top family, setup is timed apart from the behavior under test and Git process starts are counted,
  and each fix found leaves as its own Errand capture.

    - On Windows, where the cost is, through a throwaway branch's named-file dispatch or the local Windows runner; the
      instrumentation never lands, since this change alters no product code, Git process use or fixture.
    - Each fix keeps fresh mutable repositories, real Git and every assertion, and is captured as an Errand through
      `arc-inbox`; each profile goes into `notes-test-suite-contention-hardening.md` § Store-suite profile.

### `[ ]` **7.3 Read every top family's profile** — validate exit criterion at segment scope

- _Goal:_ Every top family has a recorded profile, setup apart from behavior with Git starts counted, and every fix it
  found has its capture.

    - Request `arc check segment`.

## **Phase 8:** Verification

### `[ ]` **8.1 Complete verification** — load and follow `verify-design-unit.md`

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

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
