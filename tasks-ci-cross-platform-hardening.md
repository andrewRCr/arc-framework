# Task List: ci-cross-platform-hardening

- **Design:** `spec-ci-cross-platform-hardening.md`

---

## **Phase 1:** The shard record and `TestTimeLimitError`

_Purpose:_ Give every whole-suite shard a record of every error its run threw, and make every helper's limit name
itself, so the check has complete input it can classify.

_Mode:_ `slice` through Phase 3 — closes on a branch whole-suite run read end to end through the check.

### `[ ]` **1.1 Write the shard record from the test runner — D9**

- _Goal:_ A `test:full` run given `ARC_PORTABILITY_RECORD` leaves, as its last act on every path, one record holding
  every test's, suite's and file's state and every error any level of the run threw; nothing it starts can write one.

- _Note:_ `closeVitestController` logs a close error and sets the exit code without keeping it,
  `checkVitestUnitLaunchFloor` runs before the close, and `executeVitestSelection`'s `afterClose` runs inside the
  artifact lease, which `withTestArtifactOwnership` holds inside the admission. The write therefore wraps the whole of
  `runLocalVitestTier`, discovery included. A `finally` that throws replaces the error in flight
  (`withRenewableLease`'s release, `executeVitestSelection`'s close), so the runner records each error where it is
  thrown, before such a `finally` runs.

    - Read and unset `ARC_PORTABILITY_RECORD` in the runner `test:full` starts (`run-local-test-tier.ts` through
      `runLocalVitestTier`, `src/lib/local-vitest-runner.ts`) before Vitest starts; keep everything it logs today.
    - One module under `src/lib/` defines the record's schema and its file name in a shard's archive; the writer, the
      check (Task 2.2), the shard action (Task 3.1.a) and `portability-verdict` (Task 3.2) all take them from it.
    - Record shape per spec § 3: platform; shard `i` of `n` from `--shard=i/n`; every collected test (file, name, state)
      and every suite's and file's state, each with its parent suite or file; each task's errors in recorded order
      through `TestCase.result().errors`, `TestSuite.errors()` and `TestModule.errors()`; each error's `name` and
      `message` and those along its `cause` chain.
    - A test's name joins its ancestor titles and title with one space, as the JSON report's `fullName` does;
      Vitest's `TestCase.fullName` joins them with `" > "` and would match no entry.
    - Run errors taken by source, never the logger's whole output: `state.getUnhandledErrors()`, the diagnostics of
      `checkVitestCompletion` and `checkVitestUnitLaunchFloor`, an error the controller's close throws or logs, and an
      error any level throws, the lease's release and the admission included.
    - Build `test-first` (one behavior at a time), in an integration test running fixture test files through
      `executeVitestSelection`:
        - a nested test's name joins its ancestor titles and title with one space
        - each test's and suite's parent link, with a top-level test named "a b" beside a test "b" in suite "a"
        - a test's error, with each error along its `cause` chain, and a `describe` block's hook error, each on its
          own task
        - a file-level `afterAll` error beside a file-level `afterEach` error, the latter held on its test
        - an import failure, and an unhandled rejection
        - a runner diagnostic, a close that throws, a passing run whose close only logs an error, held in the record, a
          thrown run, and a discovery failure before `executeVitestSelection`
        - a passing run whose lease release fails still writes a record holding that error
        - a thrown run whose close also throws, and a thrown run whose lease release also fails, each record both errors
        - a nested run a fixture test starts leaves no record

### `[ ]` **1.2 Hand back `TestTimeLimitError` from the process helpers — D9**

- _Goal:_ When a process helper's own limit ends a process, its caller receives a `TestTimeLimitError` carrying the
  helper's message, unless the caller asked for a time-limit result because the limit is what its test checks. A process
  that exited before the limit hands back that exit, even when its output stays open past the limit: at the limit the
  helper stops waiting and hands back the exit with the output read so far, so no helper waits past its limit. The rule
  holds here and at every site Task 1.3 moves, and each site's tests show it: its limit, an exit before the limit, and,
  where the site reads the process's output, an exit whose output stays open past the limit each hand back what this
  rule says. A site whose caller asks for the time-limit result settles as it does today, and so does `runGateChild`
  (Task 1.3.c), whose callers read or remove what its controller writes as it shuts down.

- _Note:_ This changes only what the sites hand back; `test-suite-contention-hardening` owns their limit values.

    - `[ ]` **1.2.a Add `TestTimeLimitError` and move `runCli` and `runScript` onto it**
        - New class in `__tests__/helpers/` that sets `name` to `TestTimeLimitError`, the name the record keeps and
          the check (Task 2.3) matches.
        - Sites: `runCli` (`helpers/run-cli.ts`), `runScript` (`helpers/run-script.ts`). They return the exit result
          as today and reject with the class at their limit.
        - Build `test-first` (one behavior at a time):
            - each site rejects with `TestTimeLimitError` at its limit, keeping its message, with `name` set
            - an exit before the limit whose output stays open past it returns that exit at the limit

    - `[ ]` **1.2.b Move the E2E helpers onto it**
        - In `e2e/helpers.ts`, `runArc`, `runArcNoTty`, `runArcWithStdoutPipe` and `runArcAnchoredSequence` turn their
          limit into a `timedOut: true` result today, `runArcAnchored` into exit code 1, and `runArcWithStdin` into a
          plain `Error`. Each rejects with the class instead, unless its caller asks for the time-limit result
          through an explicit option; only `anchored-sequence.e2e` asks.
        - `runShell` in `e2e/release-commit.e2e.test.ts`, which throws a plain `Error` today; its own test asserts
          the message, which the class keeps.
        - Build `test-first` (one behavior at a time):
            - each site rejects with `TestTimeLimitError` at its limit
            - an exit before the limit whose output stays open past it hands back that exit at the limit, through an
              `execFile` launcher and through a `spawn` one
            - a caller that asks receives the time-limit result, and `anchored-sequence.e2e`'s assertions on it
              still run

### `[ ]` **1.3 Hand back `TestTimeLimitError` from the store writers and the controller fixture — D9**

- _Goal:_ The store writers and the controller fixture report their own limit as `TestTimeLimitError`, and no other
  helper that kills a process on a timer still returns a plain error or a result for its limit, unless its caller
  asked for a time-limit result.

- _Note:_ `startRefWriter` reports its limit and drops a parse failure it already holds, and the projection writer's
  limit overwrites its first failure; the first terminal reason wins here.

    - `[ ]` **1.3.a Move the ref and projection writers onto it**
        - The ref writer (`helpers/store/ref-process.ts`), whose `ready` rejects with "Writer exited" after its limit
          today, including its limit before `READY`; the projection writer (`helpers/store/projection-process.ts`).
        - Build `test-first` (one behavior at a time):
            - the ref writer's limit before `READY`, and after it, rejects with `TestTimeLimitError`
            - the projection writer does the same at its limit
            - an exit before the limit settles as it would without one, also when its output stays open past the
              limit: a failed exit rejects with it, and a clean one resolves as it does today
            - a malformed report followed by the limit rejects `ready` and `result` with the parse failure
            - the projection writer's later requests reject with its first failure, not a later limit

    - `[ ]` **1.3.b Move `runVitestControllerFixture` onto it**
        - `helpers/vitest-controller-fixture.ts` turns its `execFile` limit into exit code 1 today; it throws the class
          instead when its limit ended the child.
        - Build `test-first` (one behavior at a time):
            - the limit ending the child rejects with `TestTimeLimitError`, and a child's own exit returns its code,
              an exit before the limit whose output stays open past it included

    - `[ ]` **1.3.c Sweep for the remaining limit sites**
        - Every other test helper or fixture that kills a process on a timer or passes a `timeout` option and whose
          limit reaches a test; move each onto the class and name the sites found in the completion note. A site that
          handles its own limit stays, such as `selectIntegrationTempRoot` (`helpers/integration-temp-root.ts`), which
          falls back to the system temporary directory while Vitest's configuration loads. An assertion that only
          mentions "timed out" stays a failure.
        - An execa call with `reject: false` throws the class at its limit, in place of the exit code or raw result it
          returns or throws today: `helpers/focused-vitest-fixture.ts`, `helpers/ci-build-fixture.ts`,
          `helpers/test-cost-native-fixture.ts`, `fixtures/checks/hook-manager.ts`. An exit before the limit hands back
          that exit, as Task 1.2's Goal states. At `hook-manager.ts` the class carries the error output read before the
          limit, which `integration/native-hook-commit.test.ts` asserts.
        - `runGateChild` (`helpers/gate-qualification/run.ts`) keeps returning its sample to the stalled-controller
          trial in `gate-qualification.test.ts`, which checks `processExit.timedOut`: that trial asks for the
          time-limit result. For every caller it settles as it does today, after the controller's shutdown, since its
          callers read or remove what that shutdown writes; a caller that did not ask then receives the class.
        - Build `test-first` (one behavior at a time):
            - an execa site's limit throws `TestTimeLimitError`, told apart from an ordinary nonzero exit, from an exit
              before the limit whose output stays open past it, and from a launch failure

## **Phase 2:** The known-failures list and the check

_Purpose:_ Define the list and a check that reads a whole-suite run's records against it, proven over constructed
records before any workflow runs it.

### `[ ]` **2.1 Define the known-failures list and its unit test — D9**

- _Goal:_ `packages/arc-framework/portability-known-failures.json` exists outside the published package, and its unit
  test fails on any list that does not parse, holds a malformed entry, is out of order, or repeats an entry.

    - One JSON object with one array, `entries`, one entry per line, sorted by platform, file, kind, name and `text`;
      it starts empty. Fields and constraints per spec § 2 (`platform`, `file`, `kind`, `name`, `cause`, optional
      `text`); `text` is required for a capture's entry and every `suite` or `file` entry, and entries sharing a
      task differ in `text`, each then required.
    - Parse and validate in a module under `src/lib/` that the check reuses; the unit test reads the repository's
      file. Confirm with `npm pack --dry-run --json --ignore-scripts --workspace @arc-framework/cli` that the file
      stays out of the package.
    - `cause` accepts `per-file`, an eight-hex capture ID, and, while this unit is open, the nine shared-fix slugs
      of spec § 6.
    - _Retired in:_ Phase 5
    - Build `test-first` (one behavior at a time):
        - each malformed field, a missing required `text`, a wrong order and a repeated five-field entry each fail
        - a well-formed list with several `text` entries on one test passes

### `[ ]` **2.2 Read a run's attempts and records in `portability:check` — D9**

- _Goal:_ `npm run -s portability:check -- <run-id>` gathers, for a finished whole-suite run, every attempt's
  shard records and the list at the run's head commit, or refuses the run, or gives no result while shards still run.

    - New script beside `portability-verdict` in `src/scripts/`, with a root `portability:check` npm script; it reads
      runs through the same `PortabilityPort` (`src/scripts/portability-verdict.ts`) and archive naming
      (`reportArtifact`, `src/lib/portability-verdict/reports.ts`). The port gains a read of the list at a commit,
      fetching the commit when the checkout lacks it.
    - Reads only `full-portability.yml` runs and `ci.yml` runs with `run_full_portability_pair`, refusing any other.
      The port's run read carries no dispatch inputs, so a `ci.yml` whole-suite run is told by its
      `Measure full portability` shard jobs.
    - Reads the list at the run's head; run from another commit, it applies that commit's rule and its summary names
      both commits and calls the result a replay.
    - Each shard's record comes from that shard job's last attempt; the timing jobs' archives are not shards.
    - Green, red, and a refusal or no result exit with three distinct statuses; the workflow job fails on either
      nonzero status, since its shards have all finished when it runs.
    - Build `test-first` (one behavior at a time), over a fake port:
        - a run that is not a whole-suite run is refused, a `ci.yml` dispatch without the whole-suite pair included
        - the list is read at the run's head, not the checkout's
        - unfinished shard jobs give no result
        - the attempt read before and after the other reads, and read again when it changed
        - per platform, each shard's last-attempt record, timing archives left out, agree on `n` and cover shards 1 to
          `n`; a platform with no record, a missing shard and disagreeing `n` are each red
        - after a rerun of failed jobs, the shards not rerun are read from their earlier attempt; a rerun shard whose
          last attempt has no record is red; a retry of the check job alone reads the same records
        - an earlier attempt's records are read; an earlier attempt whose archive holds no record is red, and one with
          no archive is not required
        - a replay names both commits

### `[ ]` **2.3 Decide the run's verdict under the rule — D9**

- _Goal:_ The check is green only when every required record is present and readable and every error in every record
  belongs to an entry or to a time-limit case, and it reports, without turning red, what spec § 4 says it reports.

    - Time-limit case: a task whose first recorded error is one of Vitest's three limit messages, or carries
      `TestTimeLimitError` at the top or along its `cause` chain.
    - An error belongs to the entry for its platform, file, kind and name whose `text` it contains, in its message or
      along its `cause` chain; an entry without `text` covers every error its test records. A failed task with no
      recorded error and no failed child counts as one error with an empty message.
    - Build `test-first` (one behavior at a time), each beside a listed failure and each asserting the verdict, every
      error's own outcome (red, covered by the named entry, or part of a time-limit case) and every entry's status
      where it has one (matched, its case passed, unmatched, or gone):
        - a test's errors as a table: a first error that is a limit or ordinary; a later error that is absent,
          ordinary or a limit; and no entry, an entry without `text`, or one whose `text` covers neither error, either
          one alone, or both
        - red: a failed test with no recorded error; an `afterAll` failing with no recorded error after its tests pass
        - a suite failing only through its failing child, the child listed, is green; one with a passing child whose
          own hook fails with no recorded error is red, told apart by the record's parents, with Task 1.1's colliding
          names
        - a listed test skipped behind a covered setup failure has no status and is not reported, also when an earlier
          attempt passed it: an entry's status comes from its shard's last attempt
        - red: a suite error, and a file error, with no entry
        - red: a listed name two collected tests in one file share, named in the summary
        - red: an unhandled error, and a runner error, a passing run's failed lease release included
        - red: a missing last-attempt record, an unreadable one, a missing shard, and records disagreeing on `n`
        - red: an unlisted failure in an earlier attempt
        - green: a first error that is a limit nested in a `cause`, and one wrapped by `.resolves`
        - green: two `text` entries on one test, covering its two errors, and two whose `text` both match one error
        - green and reported: each time-limit case, a hook's and one with no later error included; a listed case that
          passed; an unmatched entry; a gone entry

### `[ ]` **2.4 Write the check's summary — D9**

- _Goal:_ A reader of the summary sees the run's totals, every time-limit case, every red error with what to do about
  it, and every error recorded after a time limit, so a green run never reads as a suite with no failures.

- _Note:_ A suite's or file's hook that hangs has no test name, and two hooks in one file can report the same message;
  the summary names a hook's time-limit case by its task.

    - Writes to standard output and, in a workflow, to the job summary; past GitHub's 1 MiB step-summary limit the job
      summary is cut and points to the full output.
    - Build `test-first` (one behavior at a time):
        - totals of failures, time limits and entries
        - each time-limit case by platform, file and name
        - each red error with a ready-to-paste entry line where an entry can cover it, otherwise what must be fixed
        - listed cases that passed, unmatched entries, and gone entries
        - errors recorded after a time limit, grouped by message with paths and numbers masked, a temporary
          directory's name stem such as `arc-prepared-copy-` or `arc-test-` kept, naming each test in a group

## **Phase 3:** The workflows and the first list

_Purpose:_ Run the check in the nightly and the measurement path, record what a nightly's result means, build the
first list, and read a branch whole-suite run end to end.

_Exit criterion:_ A whole-suite pair run dispatched at the branch head uploads a record from every Windows and macOS
shard, and its check job reads them against the first list and posts the summary.

### `[ ]` **3.1 Run the check after the shards in both workflows — D9**

- _Goal:_ Every `full-portability.yml` run, and every `ci.yml` run with `run_full_portability_pair` and without
  `portability_timing_only`, ends in a check job that reads its own run, and the workflow contract tests pin it.

- _Note:_ `store-cross-call-sharing` also edits these workflows' timing jobs; whichever lands second merges.

    - The workflow contract tests that pin these jobs, `duration-layout-workflow.test.ts` and
      `review-gate-workflows.test.ts`, pin each change below.

    - `[ ]` **3.1.a Carry the record in the shard action**
        - `.github/actions/full-portability-shard/action.yml`: the test step sets `ARC_PORTABILITY_RECORD` and
          continues on error; the existing archive carries the record beside the JSON report.

    - `[ ]` **3.1.b Add the check job to `full-portability.yml`**
        - On `ubuntu-latest`, needs the shard matrix, runs unless the run was cancelled, holds `actions: read` and
          `contents: read`, and runs the check on its own run with the job's token passed to `gh`; the two timing jobs
          keep their result and have no list.
        - _Note:_ The job reads its own run while the run is still in progress, which assumes the artifacts list and
          `gh run download` serve an in-progress run's archives; Task 3.5's run exercises it.

    - `[ ]` **3.1.c Add the check job to `ci.yml`'s measurement path**
        - Needs `measure-full-portability` and runs on `!cancelled()` together with that job's input condition, so a
          failed shard still gets its check and a dispatch that also sets `portability_timing_only` runs none; outside
          `ci_ok`. The contract test pins both halves: the status function, and a dispatch setting both inputs.

### `[ ]` **3.2 Read shard archives by file name in `portability-verdict` — D9**

- _Goal:_ `portability-verdict` keeps reading named-file and nightly runs correctly now that a shard job's success no
  longer means its tests passed and an archive can hold a record without a report.

    - `downloadReports` already reads each archive's report by its file name, and `readNightly` already skips a
      cancelled nightly's archives; both stay. An archive without its report fails the whole read today, in
      `downloadReports`'s `readFileSync`.
    - Every attempt's reports still feed the comparison, as today.
    - Build `test-first` (one behavior at a time):
        - a report read by name beside a record
        - a platform whose latest attempt has a shard archive without its report leaves every case on that platform
          unattributed with that reason, read beside a healthy shard and an earlier attempt's report

### `[ ]` **3.3 Build the first list from the three latest nightlies — D9**

- _Goal:_ The committed list holds every Windows and macOS failure other than a time limit that § 7's rule selects,
  each under the cause § 6's trace rules select and each test under a name of its own in its file, so the check reads
  `main`'s known failures from the first night.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Building the first list

    - `[ ]` **3.3.a Select the cases**
        - A one-off build, not kept, reads the JSON reports of the three complete nightlies before the list's commit,
          and applies § 7's selection and its reading of a time limit in those reports; an ambiguous one is read
          against its source.

    - `[ ]` **3.3.b Give each listed test a name of its own**
        - Each group of same-named tests in a file with at least one listed occurrence is renamed; a group whose
          occurrences all pass keeps its name. In the latest nightlies these are `rename-reference-sweep`'s
          "rewrites the registered spec basename-bound identity H1" (four) and "…tasks…" (two), and
          `view/artifact`'s "bare view selects the furthest present artifact" (four): `it.each` titles with no
          placeholder that tells their rows apart, each of which gains one.

    - `[ ]` **3.3.c Assign each entry its cause**
        - § 6's trace rules, else `per-file`; the listed captures under their IDs with `text`; the failures outside
          any test (`pre-push.e2e`'s hook, `install-script-policy`'s setup, `build-config`'s launch block) as `suite`
          or `file` entries with `text`.
        - A test Task 3.3.b renamed takes its new name; the old reports list its occurrences in file order, which
          maps each to its row.

    - `[ ]` **3.3.d Write and validate the list**
        - Write it through Task 2.1's validator and run its unit test. No nightly before this unit lands carries a
          record, so the list's first read through the check is the branch run in Task 3.5.
        - Before the commit, read the nightlies again as `notes-ci-cross-platform-hardening.md` § Reading a hosted run
          says; a newer complete nightly or a new attempt rebuilds the selection from the current three (Task 3.3.a),
          keeping the renames and causes that still apply.

### `[ ]` **3.4 Record what a nightly's result means — D9**

- _Goal:_ A reader of the rules or the ADRs learns that a nightly's conclusion says whether its commit has a
  non-timeout failure the list does not hold, or a failing timing suite, or could not reach a verdict.

- **Additional Context:** `strategy-adr-methodology.md`, for the ADR

    - `[ ]` **3.4.a Change `DEV-RULES.PROJECT` § Test execution's sentence**
        - The sentence saying each completed `Full portability` run's conclusion records whether its commit passes
          (spec § 11).
        - _Note:_ The rule files' owner makes the change, as the agents directory's `arc-framework/IN-FORCE.md`
          names it when the build reaches it.

    - `[ ]` **3.4.b Write the ADR for D9**
        - A new ADR: known platform failures are listed, and the nightly's result reads the list.

### `[ ]` **3.5 Read a branch whole-suite run end to end** — validate exit criterion at segment scope

- _Goal:_ A whole-suite pair run at the branch head shows the record, the check job and the first list working
  together on hosted Windows and macOS.

- _Note:_ Its red errors inform the fixes; suite errors and a file's later errors join the list from the landing
  run's record (Task 5.7), not from this run.

## **Phase 4:** Shared fixes for keyed fakes, roots and fake programs

_Purpose:_ Fix the first three shared causes in § 6's order, each by one change at its fix point, removing the
entries it clears in the same change.

_Mode:_ `replication` through Phase 5 — closes when no entry's cause names a shared fix, batch-verified by the
landing run.

### `[ ]` **4.1 Fix `posix-keyed-fake`**

- _Goal:_ No in-memory filesystem or path-keyed fake misses a native key on Windows, and the entries it caused leave
  the list.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

    - Spell keys and lookups through `fixturePath` (`__tests__/helpers/fixture-path.ts`) in each file the trace
      selects, `readiness.test.ts` the largest.

### `[ ]` **4.2 Fix `posix-root`**

- _Goal:_ No test hands a POSIX literal root to code that resolves or refuses it, and the entries it caused leave the
  list.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

    - Spell each root through `path.resolve`, with no new helper; includes held Errand capture `f6d044f8`,
      `unit/init.test.ts`'s `/project` root.

### `[ ]` **4.3 Write the shared fake-program writer**

- _Goal:_ One helper writes a fake program that runs on Linux, macOS and Windows, and returns the `PATH` that finds
  it.

    - In `__tests__/helpers/`: writes the fake, and on Windows a `<name>.cmd` beside it running a shell body through
      Git's `sh.exe` and a Node body through `process.execPath`; returns the `PATH` value joined with
      `path.delimiter`. Absorbs `writeWindowsWrapper` (`helpers/session-init-wrappers.ts`).
    - A fake that hands off to a real program calls it by absolute path, never through a composed `PATH`.
    - Before adopting it, check on Windows whether a store write's multi-line commit message reaches a faked `git`
      through `delivery-position-suite`; a case that fails that way is the product's, captured and listed under the
      capture, and the `.cmd` design stands.
    - Build `test-first` (one behavior at a time):
        - the fake runs from the returned `PATH` on each platform
        - arguments with spaces, quotes, `%PATH%` and `&|^` reach the fake intact
        - a delegating fake reaches the real program

### `[ ]` **4.4 Move the shared fake writers onto it**

- _Goal:_ Every shared helper that writes a fake program writes it through the shared writer, and the tests using
  those helpers show on Windows what their fakes, now running, change.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

- _Note:_ `createSpawnRawGitExec` and `NativeBatchReader` start `git` through Node's `spawn`, which never runs a
  `.cmd`; trace each migrated fake to its launcher before counting the cases it clears.

- _Note:_ `store-locus-inbox-fixture.ts` writes its fake with a `mode` on write, not `chmod`, and its fake and
  `base-advance.ts`'s hand off to the real `git` by exporting a composed `PATH`; both move to an absolute-path
  hand-off.

    - `helpers/store/native-delivery-repository.ts`, `helpers/base-advance.ts`, `helpers/delivery-position-suite.ts`,
      `helpers/session-init-wrappers.ts`, `helpers/candidate-lineage-suite.ts`, `helpers/delivery-native-suffix-e2e.ts`,
      `helpers/store-locus-inbox-fixture.ts`.
    - Their consumers that pass today run on Windows too: newly failing cases, such as the seven
      `delivery-position.test.ts` cases the prototype saw, are traced and fixed or listed.

### `[ ]` **4.5 Move the first list's own fakes and `PATH`s onto it**

- _Goal:_ Every file on the first list that writes a fake of its own or composes the `PATH` of a process it launches
  uses the shared writer and `path.delimiter`, and the entries it clears leave the list.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

    - `[ ]` **4.5.a Sweep and batch**
        - Every first-list file, and every helper or fixture module a first-list file imports, that writes a fake (an
          extensionless script made executable, by `chmod` or by a `mode` on write) or joins a launched process's
          `PATH` with `:`. Among them is `fixtures/review-fan-out-harness.ts`, which puts `productionHostBin` on `PATH`
          with `:` around delivery admission. Cut into batches by test area, each its own commit with its entry
          removals.

    - `[ ]` **4.5.b Review-area files**
        - The 18 "could not resolve exact change-request authority" cases start here and are read again once the
          batch lands; `review-fan-out-lifecycle` and `review-status-base-movement` join `PATH` with `:` in a form
          the prototype missed.

    - `[ ]` **4.5.c Delivery, integration-landing and store files**

    - `[ ]` **4.5.d E2E files**
        - Includes held Errand capture `7c4b7dde`, `errand.e2e`'s fake `gh`.

    - `[ ]` **4.5.e The remaining files**

## **Phase 5:** The remaining shared fixes and the landing run

_Purpose:_ Fix the remaining shared causes in § 6's order, then land the whole-suite run that shows none left.

_Exit criterion:_ The landing run at the branch's head is green under the check, both timing jobs pass on it, and it
shows no entry naming a shared fix, no failed prepared-copy removal after a time limit, and no prepared-copy teardown
hook at its time limit.

### `[ ]` **5.1 Fix `real-program`**

- _Goal:_ `one-shot-script-entrypoints`, `root-test-forwarding`, `install-script-policy`, `review-gate-packaging` and
  `integration/validate-links.test.ts` start their real programs on Windows, and their entries leave the list.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

    - Run `validate-links.sh` through `bash`, as `integration/scripts/validate-links.test.ts` does; launch `npm` through
      execa, which resolves and quotes `npm.cmd`, in place of passing `npm.cmd` or a bare `npm` to `execFile`. Where a
      test passes a filtered environment, as `install-script-policy` does, launch with `extendEnv: false`;
      `one-shot-script-entrypoints`' failure assertion reads execa's `exitCode` in place of `code`.

### `[ ]` **5.2 Fix `path-spelling`**

- _Goal:_ No assertion compares paths by spelling, no negative assertion over raw worktree listings passes vacuously,
  and no fixture writes a backing pointer that reads back with doubled backslashes.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

    - `[ ]` **5.2.a Compare resolved paths in assertions**
        - Each assertion the trace selects moves to `toForwardSlash` (`src/lib/fs.ts`) or `registersCheckout`
          (`__tests__/helpers/store/projection-retirement.ts`).

    - `[ ]` **5.2.b Make the worktree-listing negatives real**
        - The files spec § 6 names, plus any the sweep finds; `test-cost-ref` compares the checkout's root instead of
          the package directory `measureTestCostAtRef` (`src/lib/test-cost/ref.ts`) receives, and shows the root
          listed while the capture runs.

    - `[ ]` **5.2.c Write backing pointers single-quoted**
        - Fixtures write `storage.backing_repository` as `writeBackingRepository` (`src/lib/config/status-reader.ts`)
          does; the tests parsing the double-quoted form, such as `prepared-repository.test.ts`, move with them.

    - The two `store-ref-push-listing` cases failing on a lock refusal go to `per-file`.

### `[ ]` **5.3 Fix `repository-file-parent`**

- _Goal:_ `writeRepositoryFile` (`__tests__/helpers/base-advance.ts`) creates a native path's parent directory, and
  the entries it caused leave the list.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

    - Find the parent with `dirname` in place of `lastIndexOf("/")`.

### `[ ]` **5.4 Fix `restricted-path`**

- _Goal:_ Every program `restrictedGitPath` (`__tests__/helpers/restricted-git-path.ts`) links runs on Windows with
  only its one directory on `PATH`, and the entries it caused leave the list.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

    - On Windows, place in that directory what the linked programs need to load (Git's `msys-*.dll` on the desktop's
      layout); it still returns one directory, which `pre-commit-installed-validators.test.ts` links `arc` into.
    - Its own test, `integration/restricted-git-path.test.ts`, which skips Windows today, confirms each linked program
      on the hosted image.
    - Build `test-first` (one behavior at a time):
        - on every platform, each program the helper links starts with only the returned directory on `PATH`

### `[ ]` **5.5 Fix `unreadable-acl` — D4**

- _Goal:_ A test that makes a path unreadable denies reads on Windows as on POSIX and restores it afterward, so
  ARC's unreadable-record handling runs on Windows.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

    - `[ ]` **5.5.a Write the deny-and-restore helper**
        - POSIX `chmod` as today; Windows `icacls` with the forms spec § 6 gives for a file, a directory and the
          restore.
        - Build `test-first` (one behavior at a time):
            - a denied file refuses reads and can still be deleted
            - a denied directory refuses listing and its children's reads
            - restoring returns every access

    - `[ ]` **5.5.b Move its adopters onto it**
        - `helpers/store/in-repo-fixture.ts`, `denyPath` (`helpers/store/in-repo-substrates.ts`),
          `store-personal-read.test.ts`, `review-delivery-member-lookup.test.ts`, and `update-raised-claims.test.ts`,
          whose Windows skip goes and which expects `EPERM` there; each fixture registers every denial and restores
          it. Sweep for any other Windows skip that exists only for unreadability.
        - A case that depends on refusing a new file in a denied directory goes to `per-file`; a case takes a named
          skip only if the denial fails on the hosted runner.

### `[ ]` **5.6 Fix `linked-git-file`**

- _Goal:_ Prepared copies' pointer rewrites succeed on Windows, their removals do not fail after a time limit, and no
  teardown hides one root's failed removal behind another's.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

    - `[ ]` **5.6.a Rewrite the hidden `.git` file in place**
        - `rewriteRequiredPath` and `rewriteRootForms` (`__tests__/helpers/prepared-repository.ts`) open the file
          `r+`, truncate it and write.

    - `[ ]` **5.6.b Diagnose and fix the failed removals**
        - From a prepared copy's removal that fails after a time limit on Windows (`errand.e2e` and
          `integration/candidate-lineage.test.ts` each had eight on 12-10), find why `removeGitBackedDir`
          (`__tests__/helpers/temp-repo.ts`) exhausts its attempts, and fix it at the helper.
        - `check-runner-execution` fails differently under the same slug: its first error is the removal of its own
          `arc-increment-declared-*` root while its execution session is still open. It is traced on its own.
        - _Note:_ A grandchild process left running in the copy was the desktop probe's suspect, and it removed the
          copy cleanly; the diagnosis is open.

    - `[ ]` **5.6.c Report every root's failed removal**
        - A teardown removing several roots, where one can be a prepared copy, waits for every removal; it throws a
          single failure as it is and two or more as an `AggregateError`, which Vitest records as separate errors on
          the task. Sites: `removeGitBackedDirs` (`helpers/temp-repo.ts`), which throws only the
          first failure, and the `Promise.all` teardowns in `delivery-position-suite` (its `afterAll` and
          `afterEach`), `candidate-lineage-suite`, `prepared-repository.test.ts`, `command-input-no-input.e2e` and
          `errand.e2e`, plus any the sweep finds.
        - Build `test-first` (one behavior at a time):
            - two roots' removals fail, the prepared copy's second: the task's record holds two errors, each naming
              its root, and an entry whose `text` names only the first root leaves the prepared copy's failure red

### `[ ]` **5.7 Land the whole-suite run at the head — D1**

- _Goal:_ The branch's head has a whole-suite pair run green under the check with both timing jobs passing, on a list
  whose every cause is `per-file` or a capture.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Landing run

    - `[ ]` **5.7.a Dispatch and read the run**
        - `gh workflow run ci.yml --ref <branch> -f run_full_portability_pair=true`, read through its check job as
          `notes-ci-cross-platform-hardening.md` § Reading a hosted run says. On this run the two timing jobs are
          `ci.yml`'s `Portability timing (windows-latest)` and `Portability timing (macos-latest)`.

    - `[ ]` **5.7.b Settle every red error and every shared-fix entry**
        - Join suite errors and a file's later errors from the record under § 6's rules (§ 7); extend a fix whose entry
          still matches its trace, else move the entry to `per-file`; apply § 2's one-more-run rule, read as
          `notes-ci-cross-platform-hardening.md` § Fix evidence step 4 reads it, to a listed case that timed out in its
          proving run; confirm no failed prepared-copy removal follows a time limit and no prepared-copy teardown hook
          reaches its limit.
        - For each file that creates or removes a prepared copy in a hook, read every error its tasks record in the
          landing records, not only the summary: a hook time limit at any position counts, one after a listed ordinary
          error included. A test's hook limit is told apart by the hook's line in the stack its shard's JSON report
          prints; a suite's or file's hook, which that report does not hold, is read against its source; one that
          cannot be told apart holds the landing as a teardown limit.
        - Remove the shared-fix slugs from the list's accepted causes, retiring Task 2.1's allowance.

    - `[ ]` **5.7.c Run again at the new head**
        - Repeat until a run at the head is green and both timing jobs pass on it; a timing miss gets the one free
          look `DEV-RULES.ARC` § Quality gate failure gives, and the stop reports both results.

### `[ ]` **5.8 Read the landing run** — validate exit criterion at segment scope

- _Goal:_ The landing run's ID, head, check summary and Task 5.7.b's reading of every prepared-copy hook show the exit
  criterion met at the branch's head, where verification reads Success Criterion 1.

- _Note:_ Every later commit moves the head, the review copy that verification adds and integration removes included,
  so the head that merges takes one more run, read as `notes-ci-cross-platform-hardening.md` § Landing run says.

    - The phase report names the run as Phase 5's platform feedback, in place of the named-file dispatch.

## **Phase 6:** Verification

### `[ ]` **6.1 Complete verification** — load and follow `verify-design-unit.md`

---

## Success Criteria

- `[ ]` A `run_full_portability_pair` dispatch at the pull request's head is green under the check, both timing jobs
  pass on it, and in that run no entry names a shared fix, no failed removal of a prepared copy follows a time limit,
  and no teardown hook that removes one reaches its time limit.

- `[ ]` The writer's integration test shows each kind of error in the record, including a passing run whose lease
  release fails, and a nested run leaves no record.

- `[ ]` Each kind of helper site hands back `TestTimeLimitError` at its limit, or the result a caller asked for.

- `[ ]` The rule's tests turn the check red for each kind of error beside a listed failure, a missing shard and a
  passing run whose lease release fails included, and keep time-limit cases, listed passes, unmatched entries and gone
  entries green and reported.

- `[ ]` The list's unit test passes on the committed list, and every entry's cause is `per-file` or a capture.

- `[ ]` `full-portability.yml` and the `ci.yml` measurement path run the check, the shard step continues on error,
  and the workflow contract tests pin both.

- `[ ]` In every file on the first list and every shared helper, a fake program goes through the shared writer, and
  the `PATH` of a process a test launches is joined with `path.delimiter`.

- `[ ]` Every negative assertion over raw `git worktree list` output, in the files spec § 6 names and any the sweep
  adds, compares resolved paths, and `test-cost-ref`'s compares the checkout's root.

- `[ ]` `DEV-RULES.PROJECT` § Test execution states what a nightly's conclusion records, and the new ADR records D9.

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
