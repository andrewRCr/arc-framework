# Spec (`detailed` · `RFC`): ci-cross-platform-hardening

- **Origin:** [internal]

- **Purpose:** Make `main`'s whole suite pass on Linux, Windows and macOS by fixing its non-timeout failures, so
  sessions stop working around red platform runs. Known failures are listed in one reviewed file, and the nightly run
  is read against it, so its result says whether `main` has a failure nobody has recorded. This unit fixes the causes
  many files share and lands; queued Errands fix the per-file remainder. It raises no time limit.

---

## Introduction / Context

Since #1452 (2026-12-04), the `Full portability` workflow (`.github/workflows/full-portability.yml`) runs `main`'s whole
suite each night on hosted Windows (14 shards) and macOS (9 shards). It has failed every night. A red nightly that
everyone reads past hides new regressions, and every phase-close platform dispatch needs a case-by-case attribution
against `main`'s failures (`DEV-RULES.PROJECT` § Platform feedback at phase close). Windows adoption of ARC needs the
suite to hold there.

**Measurement.** A failure is a **time limit** when the first error it recorded is the harness's own limit: Vitest's
test or hook limit, or a test helper's limit on a process it started. Anything else is a **non-timeout failure**.

| Night                                    | Platform | Failed cases | Time limits | Non-timeout        |
| ---------------------------------------- | -------- | -----------: | ----------: | ------------------ |
| `48270535003` (`326ec46d5b`, 2026-12-09) | Windows  |        1,277 |         213 | 1,064 in 196 files |
|                                          | macOS    |           16 |          10 | 6 in 3 files       |
| `48514273673` (`b4ba075a72`, 2026-12-10) | Windows  |        1,287 |         223 | 1,064              |
|                                          | macOS    |            6 |           1 | 5                  |

- **Failures outside any test:** every night, `pre-push.e2e` fails in a hook (a path spelled two ways, 9 tests
  skipped), `install-script-policy` fails in setup (`npm.cmd` passed to `execFile`), and `build-config` fails with "Unit
  process launch blocked". `markdown-file-lint`'s `beforeAll` hook reaches its limit, so it is a time limit.
- **Night to night:** 1,040 of 12-09's 1,057 distinct Windows non-timeout failures failed again on 12-10, eleven timed
  out and six passed. Only 138 of 12-09's 213 Windows time limits recurred. Non-timeout failures are stable enough to
  list; time limits are not.
- **A list built today** under § 7's rule holds 1,080 Windows test names in 200 files, 5 macOS tests, and the three
  failures outside any test above.

**Prototype (2026-12-10).** Throwaway fixes for `fake-program`, `path-spelling`, `repository-file-parent`,
`restricted-path`, `unreadable-acl` and `linked-git-file` (§ 6) ran together on the local Windows desktop runner over
82 failing files. Of the 473 listed cases in them, 279 passed, 58 timed out and 136 still failed. Part of the rest is
the prototype's own faults, named under each fix. The desktop also failed 56 cases on `Filename too long`, from its
longer temporary path; hosted Windows fails three a night the same way, where `arc review local prepare` creates a
worktree (§ 6, filesystem limits). The run shows how each mechanism behaves on Windows. It does not measure each fix's
reach, since it changed the platform host and the fixes at once.

## Goals

1. **The suite passes on all three platforms, time limits aside:** on three consecutive single-attempt nightlies, a
   rerun night passed over (§ 8), the run is green on a list that holds only accepted captures (§ 8), and `ci.yml`
   passes on Linux at each nightly's head.
2. **The nightly says whether `main` has an unrecorded failure:** every known Windows or macOS failure is an entry
   in a reviewed file, and the nightly is red when any error is neither listed nor part of a time limit.
3. **Shared causes are fixed in this unit**, each by one change to the helper or pattern every affected file uses.
   The per-file remainder runs as a queue of Errands on disjoint file sets.
4. **Product defects stay visible:** a failure whose cause is the product is captured and listed under the capture,
   never fixed inside a fixture change.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

Each item routed out names who holds it, what is lost meanwhile and when it returns.

- **Changing any time limit.** Limits move only through `test-suite-contention-hardening`, which derives them from
  measured hosted durations and holds every time-limit case by file and case. Loss: a new time limit does not turn the
  nightly red, and a time limit can hide another failure (twelve did before 12-10). It returns with the change that
  counts time limits, after that unit lands (§ 9). A case its lifted-limit run shows hung comes back here.
- **Fixing product defects** that failing tests expose. Each is captured and ranked by `project-manager.ARC`. Loss:
  their cases stay failing, listed under the capture, until each capture runs.
- **Pre-merge Windows and macOS signal gated on relevance.** `ci-tiered-portability-gating` (provisional) holds it in
  its Purpose. Loss: as today, phase-close dispatches stay manual and a regression they miss first shows in the
  nightly. It returns when that unit delivers. Running the whole suite on both platforms for every pull request is set
  aside, not routed: about an hour of hosted shards per run.
- **The timing suites' Linux leg** (`store-ref-timing`, `store-ref-projection-timing`). `store-cross-call-sharing` adds
  it. Loss: no Linux timing signal until it lands. This unit does not change the timing jobs.
- **A review path for app-authored dependency-update pull requests** (`dependency-update-review-path`, provisional,
  P3) and **a module-graph cycle gate** (Errand capture `6d032d12`). Loss: Dependabot's monthly pull request for the
  pinned actions merges by hand outside ARC's records, and an import cycle can pass every gate, as today. Each returns
  when its holder runs.
- **Per-file fixes** beyond the shared causes in § 6. They run as the queue in § 8 after this unit lands.

Amended 2026-12-23 — the timing suites' Linux leg landed on `main` in `f1eebfb23e` while this unit was open, so the
nightly's timing job also runs on Linux — pass-2 review, F804

## Proposed Design

### 1. Delivery and landing (D1)

This unit's pull request carries the known-failures list (§ 2), the shard record (§ 3), the check (§ 4), the workflow
changes (§ 5) and the shared fixes (§ 6). Build order: the list, record, check and workflows first; then the shared
fixes in the order of § 6, each removing the entries it clears in the same change.

It lands when a whole-suite pair run (`ci.yml`, `run_full_portability_pair`) is green under § 4, its Windows and macOS
timing jobs pass on it, and in that run (A2):

- no entry's cause names a shared fix: an entry a fix did not clear moves to `per-file` only once its current failure
  no longer matches the fix's trace (§ 6);
- no failed removal of a prepared repository copy follows a time limit (§ 6, linked-`.git` file), and no teardown hook
  that removes a prepared copy reaches its time limit, which would cut off the removal's own failure.

Verification marks this met on such a run at the head it verifies. What a later commit needs depends on what it changes
(A2):

- **No code, test or workflow change**, as when this specification's review copy is added or removed: no further run.
- **A small fix from review:** a passing required CI run, and a `portability_files` run on Windows and macOS of the test
  files it changes and the tests that reach its changed source, whose only failures the known-failures list holds. The
  Owner approves this cover with the fix.
- **A merge of `main` without conflicts:** a passing required CI run at the merged head.
- **Anything else:** another whole-suite run, read before the merge. That includes a merge of `main` with conflicts, and
  a change to the check, the known-failures list or its rules, a workflow, or a helper most suites use.

`main`'s first nightly after the merge then checks the whole suite as it landed.

A timing miss on that run holds the landing like any other red result: it gets the one free look
`DEV-RULES.ARC` § Quality gate failure gives a timing bound, and the stop reports both results. That run is a
measurement run, not the CI run verification attests on. The per-file queue (§ 8) then runs, and its last Errand
verifies Goal 1.

### 2. The known-failures list

`packages/arc-framework/portability-known-failures.json`, beside `eslint-suppressions.json` and outside the published
package. It is a JSON object with one array, `entries`, one entry per line, sorted by platform, file, kind, name and
`text`. A unit test reads the repository's file and fails when it does not parse, an entry is malformed, the order is
wrong or two entries share all five.

An **entry** is one known failure on one platform:

| Field      | Value                                                                                                                             |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `platform` | `windows` or `macos`; Linux has no list                                                                                           |
| `file`     | the test file, package-relative with `/` separators, as Vitest names the module                                                   |
| `kind`     | `test`, `suite` or `file`: the task Vitest records the error on (below)                                                           |
| `name`     | a test's ancestor titles and title joined by one space, as the JSON report's `fullName`; a suite's the same way; empty for a file |
| `cause`    | `per-file`, a capture's eight-hex ID, or, only before this unit lands, a shared fix's slug from § 6                               |
| `text`     | a non-empty part of the message that stays the same from run to run; required but as below                                        |

- **`kind`** follows the task Vitest records the error on: `test` for the test's own errors and its `beforeEach` and
  `afterEach` hooks' errors; `suite` for a `describe` block's `beforeAll` and `afterAll` errors; `file` for a file's
  top-level `beforeAll` and `afterAll` errors and its collection errors.
- **`text`** is required on every entry but a `test` entry whose cause is a shared fix, and none of those remains once
  this unit lands (A1). Every error the entry covers must contain it in its message or in a message along its `cause`
  chain. An entry without `text` covers every error its test records.
- **Several entries** may name the same test, suite or file only with different `text`, each then required. An error
  belongs to the entry whose `text` it contains, so two hooks of one block that fail for different reasons take two
  entries and can carry two causes.
- **Distinct names.** A listed test has a name of its own in its file. The tests that share one are renamed in this
  unit: `rename-reference-sweep`'s "rewrites the registered spec basename-bound identity H1" (four) and "…tasks…" (two),
  and `view/artifact`'s "bare view selects the furthest present artifact" (four). A later test in the same file
  that takes a listed name turns the check red (§ 4).
- **Errors outside any file** — Vitest's unhandled errors and the runner's own (§ 3) — cannot be listed. Each is red
  until fixed. Loss: a product defect that shows only as an unhandled error holds the nightly red until it is fixed.
  The two measured nightlies' job logs show none.
- **An entry joins, or changes cause,** only in a reviewed change that shows the failure. After this unit lands, a new
  entry needs a capture or a queued Errand behind it.
- **An entry leaves** only in a reviewed change that shows why: a run where the case passed with its fix, in its shard's
  last attempt at the fix's head, three consecutive nightlies where it passed without one, a platform skip § 10 allows,
  or a deleted test. A scheduled nightly in which its case has passed three single-attempt nights in a row is red, as
  cleanup (§ 4, A1). An entry with `text` that no error of its still-failing case contains is reported as unmatched, and
  leaves only once whoever removes it has read why its error is gone. Whoever removes or moves an entry first reads the
  case's current failure.
- **A listed case that times out in the run meant to prove its fix** gets one more named-file run on that platform, from
  a throwaway branch that raises every limit on the case tenfold (two limits can be equal), except a limit the test sets
  as the behavior it checks, as `anchored-sequence.e2e` does. A pass proves the fix and removes the entry. Reaching a
  raised limit is a hang: a defect, and the entry stays for the per-file queue. Any other result leaves the entry as it
  is. The raised limits never reach `main`.

### 3. The shard record

Vitest's JSON report keeps only a file's first error and no suite's errors, so each shard's own test runner writes a
record. A record is the shard's evidence only when that shard's top-level runner wrote it, as its last act, holding
every error any level of the run threw:

- **The writer.** When `ARC_PORTABILITY_RECORD` names a path, the runner `test:full` starts
  (`src/scripts/run-local-test-tier.ts`, through `executeVitestSelection` in `src/lib/vitest-execution.ts`) reads it
  and removes the variable from its own environment before it starts Vitest. No process a test starts, a nested run of
  the same runner included, can then write a record.
- **When.** It writes the record once the whole selection has settled, the artifact lease's release and the test
  admission included, on every path, including when any of them throws.

The record holds:

- its platform and its shard, `i` of `n`, as the runner receives them in `--shard=i/n`;
- every collected test, with its file, full name (as § 2 names it) and state, and every suite's and file's state,
  each with its parent suite or file, so a suite or file whose only failure is a failing child is told apart;
- every error Vitest holds for each test, suite and file, in recorded order, read through the reported-task API
  (`TestCase.result().errors`, `TestSuite.errors()`, `TestModule.errors()`);
- the run's own errors: unhandled errors (`state.getUnhandledErrors()`), the diagnostics of `checkVitestCompletion`
  and `checkVitestUnitLaunchFloor`, an error the controller's close throws or logs, and an error any level of the run
  throws, the lease's release and the admission included, and, when the run sets a failing exit status and no failed
  test or other run error is recorded, one error naming that status (A3). Vitest's reporters print test failures
  through the same logger, so the record takes these sources by name, never the logger's whole output;
- for each error, its `name` and `message`, and those along its `cause` chain.

The runner keeps what it logs today and adds the copy. A Linux probe at `5e2698accd` showed that an error's `name`,
its own fields and its `cause` survive Vitest's worker boundary into `TestCase.result().errors`, and that `.resolves`
wraps a rejection in an `AssertionError` whose `cause` is the original.

### 4. The check

`npm run -s portability:check -- <run-id>`, a new script beside `portability-verdict` (`src/scripts/`), reading runs
through the same GitHub API port (`PortabilityPort`, `src/scripts/portability-verdict.ts`). It reads the list at the
run's head commit. A run's verdict on the list is its own check job's, which runs at that commit, so it uses that
commit's list and rule; whether the run is green is § 5's. Run by hand from another commit, the check applies that
commit's rule to the list at the run's head, and its summary names both commits and calls its result a replay. It reads
whole-suite runs only, `full-portability.yml` or `ci.yml` with `run_full_portability_pair`, and refuses any other run.

**Inputs.** For every attempt of the run, the shard jobs and their artifacts (`reportArtifact`'s naming,
`src/lib/portability-verdict/reports.ts`). For each of Windows and macOS, the records of the shards' last attempts must
agree on `n` and cover every shard from 1 to `n`; a platform with no record is red. The check gives no result on a run
whose shard jobs have not all finished; it is run again once they have. It reads the run's attempt before and after its
other reads, and reads again if the attempt changed. Earlier attempts' records are read too, so an unlisted failure
stays red after a passing rerun until it is read, then fixed or listed. An earlier attempt whose archive holds no record
is red; one with no archive at all is not required (§ Stated limits).

**Earlier nightlies** (A1). When the run is a scheduled `full-portability.yml` run on `main`, the check also reads its
two predecessors: the two scheduled runs on `main` created before it, whatever their status. They supply only whether
each listed case passed, judged against the list at this run's head, and the previous night's time-limit count; their
errors never enter this run's verdict. A night, this run's included, counts as a pass for a listed case only when its
run has a single attempt and the case passed in it with no recorded error, so a rerun night breaks the run of passes.
The history read has a time budget inside the check job's limit, each command bounded, and ends by reading each
predecessor's status and attempt again. No case is judged on its history that night when the earlier runs cannot be
listed, when a predecessor has not completed, was cancelled, holds no record, fails to read, was rerun or is found
changed by that last read, or when the read outruns its budget; this run's verdict and summary stand. Other runs read no
earlier run.

**A time limit.** A test, suite or file is a time-limit case when its first recorded error is one of:

- Vitest's own limit: an error whose message begins `Test timed out in <n>ms.`, `Hook timed out in <n>ms.`, or, for an
  around hook, `The <phase> phase of "<hook>" hook timed out after <n>ms.`;
- an error named `TestTimeLimitError`, at the top or anywhere along the `cause` chain.

`TestTimeLimitError` is a new class in `__tests__/helpers/`. When a test helper's own limit ends a process, the helper
throws or rejects with it, keeping its message. It returns a time-limit result only to a caller that asks for one,
because the limit is what that test checks, as `anchored-sequence.e2e` does with `runArcAnchoredSequence`'s `timedOut`.
Otherwise it never returns a result for a limit, since a returned result cannot carry the error into the record. Every
promise a helper returns settles on the first terminal reason it reads: an exit, or a failure the process showed and the
helper read before the limit, such as a malformed report, handed back as it would be without a limit, or else the limit
(A6). The sites include:

- `runCli` (`helpers/run-cli.ts`) and `runScript` (`helpers/run-script.ts`);
- the ref writer (`helpers/store/ref-process.ts`), whose `ready` today rejects with "Writer exited" after its limit,
  and the projection writer (`helpers/store/projection-process.ts`);
- the helpers in `e2e/helpers.ts`, and `runShell` in `e2e/release-commit.e2e.test.ts`, which throws a plain `Error`;
- `runVitestControllerFixture` (`helpers/vitest-controller-fixture.ts`), which today turns its `execFile` limit into
  exit code 1; it throws instead when its limit ends the child.

The build sweeps for every other helper that kills a process on a timer or passes a `timeout` option. An assertion that
only mentions "timed out" stays a failure. `test-suite-contention-hardening` changes these sites' limit values; this
unit changes only what they hand back.

**The rule.** The run is green only when every record required above is present and readable, and every error in every
record belongs to an entry or to a time-limit case. A failed test, suite or file with no recorded error and no failed
child counts as one error with an empty message; a suite or file whose only failure is a failing child adds none. Only a
test's entry without `text` covers an empty message, and only an entry waiting on a shared fix may lack it, so once this
unit lands any task failing this way is red until fixed (A1). Anything else is red: an error no entry covers, an entry's
error missing its `text`, a listed test whose file and name more than one collected test in one record carries, which
the summary names, an error outside any file, a missing or unreadable record, a missing shard.

In a scheduled nightly, a listed case that passed in it and in its two predecessors is red too (A1). That red is
cleanup, not a new failure, and the summary's first line says so. It recurs each night the case has passed three in a
row, until its entries leave; a case that fails again first is green again and keeps its entries, which it still needs.

**It reports, and stays green, for:**

- time-limit cases (§ 9);
- a listed case that passed, short of the third scheduled nightly in a row above, or an entry with `text` that no error
  of its still-failing case contains;
- an entry whose test is gone, i.e. no record of that platform names it.

Cases flip between nights: six did on 12-10, so one pass alone never turns the run red.

**The summary** goes to standard output and, in a workflow, to the job summary. It gives:

- a first line (A1) giving the verdict and, when red, whether it is cleanup only, which a red holding any other red item
  never is; the failed cases entries excused, counting each failed case whose errors in its shard's last attempt are all
  covered, once, under the cause of the entry covering its first error (`per-file`, captures, and shared fixes while any
  remain); the time-limit cases, beside the previous scheduled nightly's count when that run was read, and otherwise
  saying it was not; and, in a scheduled nightly, whether history was judged or why not, naming each predecessor not
  read or the failed listing. Every red with entries to remove lists them beneath the first line, each as its line in
  the list;
- totals of failures, time limits and entries, so a green run never reads as a suite with no failures;
- each time-limit case, by platform, file and name;
- each red error, with a draft entry line where an entry can cover it (A1): its `text` is the first non-blank line of
  its message, or of the first cause with one when the message has none, shown with each cause's first non-blank line.
  Whoever lists the error edits `text` to a part that stays the same from run to run and names what failed, from
  whichever line does, or keeps the whole line when none does, and the list change's review checks it. Otherwise the
  summary says what must be fixed; an error with no non-blank line in its message or causes cannot be listed;
- listed cases that passed, unmatched entries, and gone entries;
- every error recorded after a time limit, grouped by its message with paths and numbers masked, keeping a temporary
  directory's name stem such as `arc-prepared-copy-` or `arc-test-`, naming each test in a group (about fifteen groups
  a night).

**Proof.** Three layers of tests:

- **The writer:** an integration test runs fixture test files through `executeVitestSelection` and shows each kind of
  error in the record: a test, a describe-block hook, a file-level `afterAll` beside a file-level `afterEach`, which the
  record holds on its test, an import failure, an unhandled rejection, a runner diagnostic, a close error, a thrown run,
  and a passing run whose lease release fails. A nested run that a fixture test starts leaves no record.
- **The helpers:** each kind of site hands back `TestTimeLimitError` at its limit, including the ref writer's limit
  before `READY`; a malformed report followed by the limit gives the malformed report; `anchored-sequence.e2e`'s
  assertions on a requested time-limit result still run.
- **The rule:** unit tests over constructed records show each kind turning the check red beside a listed failure:
    - an unlisted test error, a failed test with no recorded error, and an `afterAll` that fails with no recorded error
      after its tests pass;
    - a listed test whose error lacks the entry's `text`;
    - a suite or file error;
    - a listed name that two collected tests in one file share;
    - an unhandled or runner error;
    - a missing last-attempt record, an unreadable one, a missing shard, and records that disagree on `n`;
    - an unlisted failure in an earlier attempt;
    - in a scheduled nightly, a listed case that passed in it and in its two predecessors, with the summary's first line
      saying cleanup only and the entry listed beneath it; and the same beside another red item, with the entry still
      listed and the first line never saying cleanup only (A1).

  The same tests show what stays green: a failure whose first error is a limit, including one nested in a `cause` or
  wrapped by `.resolves` (its later errors appear in the summary), and the summary naming each time-limit case, a hook's
  and one with no later error included, a listed case that passed, an unmatched entry, and a gone entry. From an
  otherwise green run, a listed case that passed three nights stays green when a predecessor is unfinished, cancelled,
  record-less, unreadable, rerun or changed when read again, when the read outruns its budget, when one of the three
  nights was a rerun, when it failed or timed out in one of them, or when the run is not a scheduled nightly; and a
  predecessor's own red error never turns this run red (A1).

### 5. Workflow changes

- **The shard action** (`.github/actions/full-portability-shard/action.yml`): the test step sets
  `ARC_PORTABILITY_RECORD` and continues on error. The existing artifact carries the record beside the JSON report,
  which `portability-verdict` and § 8's skip comparison keep reading.
- **`full-portability.yml`:** a check job on `ubuntu-latest` needs the shard matrix, runs unless the run was cancelled,
  holds `actions: read` and `contents: read`, and runs the check on its own run, which reads the two scheduled nightlies
  before it when the run is one (§ 4, A1). The timing job's three legs (Linux, Windows and macOS) keep their result and
  have no list. A run is green only when the check job and all three legs are, whatever failed in them, a time limit
  included.
- **`ci.yml`:** the same check job follows `measure-full-portability` when `run_full_portability_pair` is set, so the
  landing run has a result. It stays out of `ci_ok`, as the measurement job is.
- **Workflow contract tests** that pin these jobs (`duration-layout-workflow.test.ts`,
  `review-gate-workflows.test.ts`) move with them.
- **Named-file runs** (`portability_files`) keep `portability-verdict`; the check reads whole-suite runs.
- **`portability-verdict`** reads each artifact's report by file name, and a nightly's artifacts unless the run was
  cancelled. A shard job that fails now means its setup, build or upload failed. A shard whose runner throws before
  Vitest's JSON reporter starts (runtime preparation or the lease, `executeVitestSelection`) uploads a record without a
  report. Such a shard collected no tests, so nothing says which cases it held: when a platform's latest attempt has a
  shard archive without its report, `portability-verdict` leaves every case on that platform unattributed with that
  reason, and its tests read one beside a healthy shard and an earlier attempt's report.
- `store-cross-call-sharing` also edits these workflows' timing jobs; whichever lands second merges.

### 6. Shared fixes

Each fix has a trace rule that selects its cases from the failing call or the helper the test uses, a fix point, and
a slug the list's `cause` uses until landing. A case starts under the fix its rule selects; one no rule selects starts
under `per-file`, undiagnosed. A case a landed fix does not clear moves to `per-file` only when its current failure no
longer matches the fix's trace; one that still matches stays the fix's, and the fix is extended to clear it. In this
order:

**`posix-keyed-fake`.**

- **Trace:** a unit test supplies an in-memory filesystem or path-keyed fake whose keys are POSIX-spelled, while the
  code under test joins native paths. The failing call is the fake missing a native key. `readiness.test.ts`, the
  largest, keys on `ROOT = "/tree"` and `/`-joined segments while `readiness.ts` resolves native paths.
- **Fix:** spell keys and lookups through `fixturePath` (`__tests__/helpers/fixture-path.ts`), which eleven tests
  already import.

**`posix-root`.**

- **Trace:** a test passes a POSIX literal root (`/project`, `/repo`) to code that refuses or resolves it, such as
  `validateRoot` (`src/lib/layout/materialization.ts`, "Invalid materialization root").
- **Fix:** spell each root through `path.resolve`, with no new helper.
- **Folded:** held Errand capture `f6d044f8`, `unit/init.test.ts`'s `/project` root.

**`fake-program`.**

- **Trace:** the test starts a fake executable through a writer Windows cannot launch: an extensionless script made
  executable with `chmod`, found through a `PATH` the test composes. About 46 failing files do, against the eight the
  first triage counted. At least 23 test files join `PATH` with `:`, which Windows does not read as a separator.
- **Fix:** one writer in `__tests__/helpers/`. It writes the fake, and on Windows a `<name>.cmd` beside it that runs
  the fake: a shell body through Git's `sh.exe`, a Node body through `process.execPath`. This is the pattern of
  `writeWindowsWrapper` (`helpers/session-init-wrappers.ts`), which the writer absorbs. The writer also returns the
  `PATH` value, joined with `path.delimiter`.
- **Adopters:** the shared fake writers, which passing files use too: `helpers/store/native-delivery-repository.ts`,
  `helpers/base-advance.ts`, `helpers/delivery-position-suite.ts`, `helpers/session-init-wrappers.ts`,
  `helpers/candidate-lineage-suite.ts`, `helpers/delivery-native-suffix-e2e.ts`, `helpers/store-locus-inbox-fixture.ts`.
  Then every file on the first list that writes a fake of its own or composes the `PATH` of a process it launches.
  About 44 passing files write fakes of their own and keep them (§ Stated limits).
- **Folded:** held Errand capture `7c4b7dde`, `errand.e2e`'s fake `gh`.
- **Delegating fakes:** a fake that hands off to a real program calls it by absolute path. Exporting a composed
  `PATH` inside `sh` breaks: `delivery-position-suite.ts`'s fake `git` does and exits 127 in the prototype.
- **Why `.cmd` resolves:** the product starts `gh` and `git` through execa, whose lookup reads `PATHEXT` and runs a
  `.cmd` safely (`gitExecutable`, `src/lib/git/executable.mjs`, follows the same lookup). On the desktop, a `.cmd` fake
  kept arguments with spaces, quotes, `%PATH%` and `&|^` intact. Two launchers are the exception:
  `createSpawnRawGitExec` (`src/lib/change-facts.ts`) and `NativeBatchReader` (`src/lib/git/batch-reader.ts`) start
  `git` through Node's `spawn`, which never runs a `.cmd`. `gitExecutable` keeps the bare name when a shim comes first,
  so on Windows the real Git answers if one is on `PATH`, and otherwise the start fails with `ENOENT`. The build traces
  each migrated fake to its launcher before counting the cases it clears.
- **A faked `git` and the store:** a store write's structured commit message is multi-line and reaches
  `git commit-tree` (`commitRefTreeOid`, `src/lib/store/ref/write-commits.ts`) through execa, which refuses a line
  break to a `.cmd`. A test whose fake `git` is on the product's `PATH` while the product writes the store may fail on
  Windows for that reason. Nothing has shown it yet: `session-init.e2e` already puts a `git.cmd` first on `PATH` on
  Windows, and its failures there are time limits. The build checks it first on `delivery-position-suite`, whose fake
  `git` comes first on the CLI's `PATH`. A case that fails this way is the product's, since ARC cannot write a
  structured store commit when `git` resolves to a `.cmd`: it is captured and listed under the capture, and the `.cmd`
  design stands.
- **Reach includes tests that pass today.** On Windows today the fake never runs and the real program answers. In the
  prototype, where the fakes ran, seven `delivery-position.test.ts` cases that pass on the nightly failed; their cause
  was not traced. The landing run covers them.
- **Review "unexpected-failure" cases:** on 12-09 and 12-10, 36 Windows cases in 9 files failed with that code. The 18
  in 4 files that say "could not resolve exact change-request authority" start under `fake-program` and are re-read once
  it lands. The 3 that say `Filename too long` are `8840001d`'s (filesystem limits, below). The other 15 take the cause
  the trace rules select. `review-fan-out-lifecycle` (10 of those 15) and `review-status-base-movement` (22 other
  failing cases) join `PATH` with `:` in a form the prototype missed, so they were not measured.

**`real-program`.** Run `validate-links.sh` through `bash`, as `integration/scripts/validate-links.test.ts` does.
Launch `npm` through execa, which resolves and quotes `npm.cmd`, in place of passing `npm.cmd` to `execFile`, which
Node refuses with `EINVAL`. This covers `one-shot-script-entrypoints`, `root-test-forwarding`, `install-script-policy`
and `review-gate-packaging`.

**`path-spelling`.**

- **Assertions:** an assertion compares a native path with Git's `C:/…` spelling, a doubled-escape string, or a
  separator. It moves to a resolved comparison: `toForwardSlash` (`src/lib/fs.ts`) or `registersCheckout`
  (`__tests__/helpers/store/projection-retirement.ts`).
- **Vacuous negatives**, selected from source and not from failures: a negative assertion over raw
  `git worktree list --porcelain` output passes whatever Git lists on Windows. Each moves to the same resolved
  comparison. At `5e2698accd` they are in `e2e/teardown.e2e`, `e2e/teardown-stale-projection.e2e`, and the integration
  files `linked-worktree-stale-registration`, `missing-folder-lock-remedies`, `reconcile-work-unit-worktree-move`,
  `reconcile-work-unit-worktree-setup`, `schema-command/transient-provisioning`, `schema-command/work-unit-provisioning`,
  `spawn-rollback-ownership`, `start-dispatch`, `test-cost-ref` and `worktree-projection-lock`. The build sweeps again
  for any added since. `test-cost-ref` also compares the wrong directory: its capture receives the package directory
  inside the checkout (`measureTestCostAtRef`, `src/lib/test-cost/ref.ts`), which Git never lists. It compares the
  checkout's root instead, and shows the root listed while the capture runs.
- **Backing pointers:** a fixture writes `storage.backing_repository` as `JSON.stringify(path)`, 28 writes in about
  18 files. `parseArcConfig` (`src/lib/config/index.ts`) strips the quotes and keeps the escapes, so the path reads
  back with doubled backslashes. Fixtures write it single-quoted, as `writeBackingRepository`
  (`src/lib/config/status-reader.ts`) does. The tests that parse the double-quoted form move with them, such as
  `prepared-repository.test.ts`, whose two cases failed in the prototype for that reason.
- **Not spelling:** the two `store-ref-push-listing` cases that fail on a lock refusal go to `per-file`.

**`repository-file-parent`.** `writeRepositoryFile` (`__tests__/helpers/base-advance.ts`) finds the parent with
`lastIndexOf("/")`, which a native Windows path lacks, so it skips `mkdir`. It uses `dirname` instead.

**`restricted-path`.** On Windows, the programs `restrictedGitPath` (`__tests__/helpers/restricted-git-path.ts`) links
into its directory exit `3221225781`, because they cannot find Git's runtime DLLs.

- **Fix:** on Windows it also places in that directory what the linked programs need to load. The contract: one
  directory, and every program it links runs with only that directory on `PATH`. The desktop showed linked `bash`
  running that way once Git's `msys-*.dll` files sat beside it, on that machine's Git layout. The build confirms each
  linked program on the hosted image.
- **Interface:** it still returns one directory. `pre-commit-installed-validators.test.ts` links `arc` into it; the
  prototype returned a `PATH` list instead, and six cases failed for that reason.

**`unreadable-acl`.** POSIX `chmod(path, 0)` does not deny reads on Windows.

- **Fix:** one helper denies and restores read access:
    - on POSIX, `chmod` as today;
    - on Windows, for a file, `icacls <path> /deny *S-1-1-0:(RD)`;
    - for a directory, `icacls <path> /deny *S-1-1-0:(OI)(CI)(RD)`;
    - to restore, `icacls <path> /remove:d *S-1-1-0`.
- **Adopters:** `helpers/store/in-repo-fixture.ts`, `denyPath` (`helpers/store/in-repo-substrates.ts`),
  `store-personal-read.test.ts`, `review-delivery-member-lookup.test.ts`, and `update-raised-claims.test.ts`, whose
  unreadable raised copy skips Windows today and expects `EPERM` there instead. Each fixture registers every denial, a
  file's included, and restores it. The build sweeps for any other Windows skip that exists only for unreadability.
- **Desktop probe:** without elevation, a denied file refuses reads with `EPERM` and can still be deleted. A denied
  directory refuses listing, and reads of its children. Restoring returns everything.
- **Prototype faults:** the prototype denied a file `(R)`, which also blocks deletion, so 11 cases failed at cleanup.
  It denied directories without inheritance, so children stayed readable.
- **Difference that remains:** Windows still lets a new file be created in a denied directory; a case that depends on
  that refusal goes to `per-file`.
- **Hosted runners** run elevated, so the landing run confirms the denial there (§ 10).

**`linked-git-file`.**

- **Pointer rewrite:** Git marks a linked worktree's `.git` file hidden on Windows, and Node's default write flag
  cannot overwrite a hidden file (`EPERM`, on the desktop). `rewriteRequiredPath` and `rewriteRootForms`
  (`__tests__/helpers/prepared-repository.ts`) open the file `r+`, truncate it and write. The desktop showed that this
  succeeds and keeps the file hidden.
- **Failed removals:** about 100 removals fail each night after a time limit, "Failed to remove … after 10 attempts
  (last error: EBUSY)" in `removeGitBackedDir` (`__tests__/helpers/temp-repo.ts`), plus a few `EBUSY` and `EPERM` on
  `rmdir`. About 60 of them are prepared copies, and the rest other temporary repositories. A removal that fails as a
  test's first error (`check-runner-execution` each night, `check-runner-request-control`) starts under this fix. A
  desktop probe of the likely cause, a grandchild process that keeps running in the copy after its parent is killed,
  removed the copy cleanly. The build diagnoses the cause on Windows from one of these cases and fixes it at the helper.
  § 1's landing condition holds it for prepared copies; the verification Errand reads the rest among the errors after a
  time limit (§ 8). A teardown that removes a prepared copy beside other roots waits for every removal and reports every
  failure, so the copy's failed removal never hides behind another root's (A6), as it can today where
  `delivery-position-suite` and `errand.e2e` remove roots in one `Promise.all`. A test fails the prepared copy's removal
  second and shows it reported.

**Filesystem limits** take a decision per case under § 10, under `per-file`:

- a newline in a filename;
- a long path the test builds itself (`update-hook-upgrade.e2e`, four cases);
- case-insensitive directories (`store-lifecycle-storage`, macOS);
- an undecodable ref name (`store-ref-invalid-name-reads`, macOS).

A long path ARC creates is the product's, never shortened in a test: `arc review local prepare`'s worktree
(`review-candidate-supersession.e2e`, two cases a night, and `candidate-lineage`, one) is listed under held capture
`8840001d`, and an aside copy under `27bebf53`.

`check-matching` (28 cases) creates its newline-named file on disk in shared setup. Its fixture builds that one entry
into the Git tree directly with `git mktree -z`, as `helpers/store/ref-plant.ts` does, and keeps on disk the other files
its other cases edit. `link-skills` (an unsorted `readdir`) and `vitest-controller-logic` (literal `/package` paths)
are ordinary fixes, not skips.

**Captures listed, not fixed:**

- `29085403`, text "Executable `/bin/bash` not found": the pre-commit framework resolves the hook's `#!/bin/bash`
  literally on Windows. Eight cases: four in `hook-manager-commit.e2e`, two in `hook-manager-push.e2e`, one each in
  `hook-manager-fixers.e2e` and `hook-manager-partial-staging.e2e`. The two repaired-push cases in
  `hook-manager-push.e2e` do not record that text and stay `per-file`.

**Product questions before a fix.** `parseArcConfig`'s reading of a hand-written double-quoted Windows path is Errand
capture `574bc228`; the fixtures' cases are this unit's (`path-spelling`). Two cases are read first by the Errand that
takes their file, which captures a product defect before fixing anything: `provisioning-runtime`'s relative skill link
written as `..\..\.arc\…`, and `constitution.test.ts`'s `.arc\system\rules\…` path.

### 7. The first list

The first list takes every test, and every hook or file failing outside a test, whose latest result other than a time
limit is a failure across the three nightlies before the list's commit, and that the latest of them still collects. A
test the latest does not collect, in a file that still exists, is read first: it is listed unless its definition is
gone. Cases that straddle a time limit and a failure in either order are on it. Older nightlies have no record, so this
one-off build reads their JSON reports; it is not kept. In those reports a time limit is a first error that begins
`Error: STACK_TRACE_ERROR`, as a test's failure messages print Vitest's limit, or that begins one of Vitest's limit
messages in § 4, as a file's message prints it, or that names a helper's limit (`Writer exceeded`, `timed out`); an
ambiguous one, such as an assertion that mentions "timed out", is read against its source. The check never uses this
reading. Those reports hold each test's errors and a file's first error, but no suite's, so a suite's errors and a
file's later errors join from the landing run's record. One that does not recur there is not listed, and is read like
any new failure if it returns. Each entry takes the cause § 6's rules select. The landing run then reads the list
through the check, and any red error it shows is read and fixed or listed.

**`text` on the first list** (A1). Each `per-file` entry takes `text` from the errors its case recorded on the nights it
was not a time-limit case, every error of those nights included. The `text` is part of an error's message or a cause's,
never the error-type prefix a report prints before it, since the check matches messages only, and it names what failed:
an error type or a generic assertion phrase such as `expected` alone does not. Errors that share such a part take one
entry; every other error takes an entry of its own. An error the reports show only as `Error: STACK_TRACE_ERROR` after
an ordinary first error takes no `text` from them; the landing run's check reads that case like any other, and any red
error it shows there is read and fixed or listed. A renamed test takes its old name's errors.

Held Errand capture `ff895b95`, running the other anchored E2E files on Windows, is folded here: the nightly runs them,
and their failures are on the first list.

### 8. After landing

- **Re-measure:** the first complete nightly containing the merge. The queue's first Errand reads it through the
  check, diagnoses each `per-file` entry once, and cuts the entries into Errands on disjoint file sets.
- **Per-file Errands:**
    - The Errand workflow's overlap check runs at launch, advising and not blocking; whichever change lands second
      merges `main` in.
    - Each set takes the Errand-or-unit test at the cut. A set that needs recorded design becomes a unit through
      `project-manager.ARC`, and its entries stay listed until that unit clears them.
    - A product defect found in a file is captured, its entries move to the capture, and the Errand fixes only what the
      test owns.
    - Each Errand proves its fix with a named-file run on its own set (`portability_files`) and removes the entries it
      clears in the same change. Only the queue's last Errand waits on nightlies.
- **Review-area files** are fixed in the queue too:
    - `review-orchestration-right-sizing` rewrites or deletes tests that assert Candidate state on singleton and Errand
      paths, and names no file it deletes outright. Its review-area failures are fixed in the queue, and a test it later
      rewrites carries the fix.
    - `frontline-lane-removal` plans to delete its lane-named test files. By name these include two failing files,
      `unit/handlers/review-frontline-store` (6) and `unit/scripts/review-gate/hosts/local/frontline-source-preferences`
      (1), though its spec names neither and its coverage rule keeps some tests. They are fixed in the queue like the
      rest: holding them would tie Goal 1 to that unit's landing, since a `per-file` entry holds the criterion.
- **Who runs them** (D8):
    - the Codex runner takes the fixture-only sets once each names its cause and the fix pattern § 6 sets, and the
      store suites (about 38 files, ~198 cases) once each names its cause;
    - `guidance.ARC` takes instead what the re-measure's diagnosis finds needs a change to how concurrent store
      writes are handled, such as locking: a set whose fix needs it, and the product capture, with or without a set;
    - `primary.ARC` takes none;
    - unclassified sets qualify for the Codex runner only after the re-measure classifies them.
- **The verification Errand,** last in the queue, confirms Goal 1:
    - **Pass:** on three consecutive single-attempt nightlies, the run is green on a list holding only captures it
      accepts, and a `ci.yml` run at each nightly's head passes on Linux. Each Linux run is dispatched with
      `portability_store_full` and no diagnostic input, since without it a ref other than `main` can leave out the three
      burst suites. `store-ref-timing` and `store-ref-projection-timing` also pass on Linux with `ARC_STORE_BURSTS=1` at
      the last of the three heads, unless `store-cross-call-sharing`'s Linux leg has already passed them there.
    - **Accepted captures:** a defect in the product or the repository's tooling, until it is fixed, and a deadline
      under load handed to `test-suite-contention-hardening` (§ 9). A capture covers only what its defect breaks,
      splitting a case where needed. A failure that a test change can fix holds the criterion until it is fixed,
      whatever tracks it.
    - **Reruns:** a night whose run has more than one attempt is passed over: it does not count toward the three, and
      the next night continues them. The Errand records each night's attempt, and passes the night over if it changes
      before the proof closes.
    - **Errors after a time limit:** before a night counts, the Errand reads each group in the summary. The failed
      removals of prepared copies must be gone. Any other group is shown to come from the limit, or gets an entry or a
      capture under the same rule as any other failure.
    - **Skips:** tests a platform skips or filters out before collection are compared with run `48270535003`, leaving
      out the 37 Windows tests it skipped only because their suite failed, and with the other platform's tests on the
      same night, which shows a newer test that one platform filters out. The comparison takes each file and name's
      count of occurrences and their states, since names repeat in a file; where a count changes, the test definitions
      are read. Every test skipped since is one § 10 names, or is read again before the night counts. That run's
      reports are kept with the measurement evidence.
    - **Proof:** the nightly run IDs and each one's conclusion, the list at their heads, and the Linux runs, timing
      suites included.
- **Keeping it green** (D5): the nightly and its check stay after this unit. A new non-timeout failure in a case the
  list does not hold turns the nightly red the night it lands, unless it follows a time limit, when the summary shows
  it. Entries a scheduled nightly names for removal (A1), whether its red is cleanup only or also holds new failures,
  are removed by the per-file queue's Errand in progress, the verification Errand included, whose run of nights restarts
  once the removal lands; with none in progress, by the next; after the queue, through one Errand the session running
  the next inbox drain captures, which project-manager.ARC ranks first while `main` is red. Whoever removes one first
  reads its case's current failure (§ 2). A case that leaves this way and fails again, after a removal a later rerun
  showed premature included, is red as a new failure, and takes a capture as its cause. The phase-close dispatch and its
  attribution (`DEV-RULES.PROJECT` § Platform feedback at phase close) keep their conditions, and once `main` is green
  few of a dispatch's red cases match a failure on `main`.

### 9. Time limits and hangs (D2)

`test-suite-contention-hardening` owns every time limit. A listed case keeps its entry until it passes, so a time limit
never clears this unit's work.

- **The check reports time limits** and does not count them, through Goal 1's three nights. Counting them is the
  verification Errand's last change, after those nights and once that unit's derived limits have landed. From then on
  every time-limit error is red unless its case is listed as a hang, a hang's entry covers nothing else, and the errors
  after a time limit stay with the case and are reported as now. The change sets how the list marks a hang and matches a
  time limit to it, and states what its record cannot tell apart. The same change updates the rule file's sentence
  (§ 11) to say time limits count. If the derived limits have not landed, the Errand leaves the change as a personal
  Errand capture that waits on them.
- **Hangs come here.** That unit runs the nightly once with every limit lifted by a large factor, except a limit a test
  sets as the behavior it checks (§ 2). A case that still does not finish is a hang, a defect, with an entry on the
  list. While this unit is open it comes to this unit's inbound list; after landing, to the per-file queue; after the
  verification Errand closes, to a personal capture ranked by `project-manager.ARC`. Before a case is routed as a hang,
  the run names the timer that ended it: the case limit, a helper's limit, or the shard's 150-minute cap. A capped shard
  writes no record and names no case, so it is no evidence that a case hung. `local-vitest-related`'s 13 cases, which
  end at exactly 90 seconds on Windows where macOS runs them in about 8, are the likely first, and stay with that unit
  until its lifted-limit run.
- **Deadlines under load go back.** A failure whose cause is a product deadline under load, such as the 120-second sync
  deadline the twenty-clone burst cases can reach (`cc741dc1`), goes to `test-suite-contention-hardening` even when its
  message is not a time limit, listed under that capture. Those cases passed on every measured night.

### 10. Platform skips (D4)

A case takes a platform skip only where the filesystem cannot represent it: a newline in a filename, or directory names
that differ only in case. A case whose helper or fixture needs something Windows lacks, a program such as `script`,
`stty` or `/bin/sh` or a POSIX signal handler, also takes a skip there, naming it (A5). Each skip names its reason in
the test, and covers only the assertion the platform cannot run, splitting a case where needed. Filtering a case out by
platform counts as a skip. Where the file on disk is incidental, the fixture builds the Git tree directly instead
(`check-matching`, § 6).

Unreadability is not a skip: `unreadable-acl` denies reads on Windows, so ARC's unreadable-record handling runs there.
A case takes a named skip only if the denial also fails on the hosted runner, which the landing run shows.

### 11. The rule file

`DEV-RULES.PROJECT` § Test execution says each completed `Full portability` run's conclusion records whether its commit
passes. After this unit it records whether the commit has a non-timeout failure the known-failures list does not hold, a
listed failure that has passed three scheduled nightlies in a row (A1), or a failing timing suite, or that the run could
not reach a verdict. That sentence changes in this unit's pull request.

### 12. Boundary and ADRs

**One unit** (assess-boundary-fit: `stays one WU`).

- It covers one concern, a whole suite that holds on every platform, with one measurement.
- Forecast change set: 4,500–5,500 lines. The shared fixes take 1,500–2,500 across about 150 test files, the largest
  `fake-program`. The record, check and their tests take about 2,000 with A1. The list takes about 1,100 lines, one per
  entry. Workflows and the ADR take about 200.
- Both marks hold: 10,000 changed lines, and 1,500 lines of spec.
- The per-file work is a queue of Errands, not a cut. `fake-program`'s reach (about 46 files, against the eight first
  counted) raises the forecast within "a few thousand lines".

| Decision                                                                        | ADR                                                            |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| D9: known platform failures are listed, and the nightly's result reads the list | new, delivered by this unit: what the nightly's result means   |
| D1: delivery shape; D7: one unit                                                | `none`: a delivery choice and a planning boundary              |
| D2: time limits and hangs belong to the contention unit                         | `none`: a temporary boundary between two units                 |
| D3: Goal 1's criteria; D5: keeping it green                                     | `none` for D3, this unit's criteria; D5 is covered by D9's ADR |
| D4: platform skips and the ACL denial                                           | `none`: a test-fixture choice, stated in each fixture          |
| D6: the routed facets; D8: who runs the Errands                                 | `none`: routing and staffing                                   |
| The shared helpers, the `.cmd` launcher, `TestTimeLimitError`                   | `none`: test-fixture choices                                   |

## Alternatives & Rationale

- **The list follows prior art:** Chromium's and web-platform-tests' expectation files, LLVM's `XFAIL`, and ESLint's
  suppressions file, which this repository already uses. No established Vitest tool was found that does this.
- **A shim over `node:fs` in Vitest setup** that adds a `.cmd` whenever a test makes a script executable, and turns
  `chmod(path, 0)` into an ACL denial. The prototype used one to measure without editing 46 files. Set aside: it also
  changes the product's own writes when a test runs a handler in-process, so tests would observe files the product never
  writes. An explicit writer and helper keep the change visible at each call.
- **A compiled `.exe` launcher** in place of `.cmd`. The real `gh` and `git` are `.exe`, and execa refuses an argument
  containing a line break when it starts a `.cmd`. Set aside: no listed test's own call passes a line break to a faked
  program. The product's multi-line arguments are `pr create --body` (`openRequest`,
  `src/scripts/delivery/hosts/github.ts`), which no fake serves, a reply body (`postReply`,
  `src/scripts/review-gate/hosted/gh-process.ts`), which the tests supply on one line, and a store commit's structured
  message to `git commit-tree`, which can reach a faked `git` (§ 6, `fake-program`). A compiled launcher needs a build
  tool on Windows that the repository does not carry. § Stated limits keeps the case.
- **The JSON report alone** as the check's input. Set aside: it keeps only a file's first error and no suite's, so a
  second failure in a file and a hook failure in a `describe` would go unread.
- **Matching time limits by message text** (`/timed out/`). Set aside: four tests assert on those words, and the
  helpers' messages vary. A named class through the `cause` chain survives `.resolves` wrapping, as the probe showed.
- **`test.fails` or a skip in each failing test** (D9). Set aside: about 200 files edited, then edited again by their
  fixes, and a skip gives no signal at all.
- **Red when a listed case passes**, as LLVM's `XFAIL` does. Set aside on one pass: the cases that flip between nights
  would trip it most nights. Red on the third scheduled nightly in a row is taken instead (A1), as the repository's
  `eslint-suppressions.json` refuses a fixed violation until the record is pruned; without it an entry stays until
  someone notices, and the list only grows.
- **Keeping the unit Active until every Errand lands** (D1). Set aside: a long-held checkout and a branch with little
  content of its own. **One pull request for everything**: it reverses the parallel split and its forecast passes the
  size mark.
- **Skipping unreadability on Windows** (D4). Set aside: it leaves ARC's unreadable-record handling untested on the
  platform Windows adoption needs.

## Cross-cutting Considerations

- **Trust:** the check job holds `actions: read` and `contents: read` only, and reads artifacts of its own run and, in a
  scheduled nightly, of the two scheduled nightlies on `main` before it (A1). The list changes only in reviewed pull
  requests, and every deferral is a line in a diff.
- **Cost:** the shards run as today. The check job adds a few minutes on `ubuntu-latest`, and a few more in a scheduled
  nightly, which downloads two earlier runs' archives (A1). The record adds a file of a few megabytes per shard
  artifact, kept 90 days like the report.
- **Testing:**
    - the record and rule proofs in § 4, and the list's own unit test (§ 2);
    - each shared fix proven by the cases it clears in the landing run;
    - the platform-sensitive helpers (`unreadable-acl`, `restricted-path`, `linked-git-file`, the fake writer) tested on
      Windows through the phase-close dispatch (`DEV-RULES.PROJECT` § Platform feedback at phase close).
- **Rollout:** the list, record and check land together, so the nightly is green from the first night after landing,
  unless something unlisted fails.
- **User-facing impact:** none on the shipped CLI. Contributors read the nightly against the list, and add or remove
  entries in reviewed changes.

### Stated limits

- **A listed case without `text`**, which only an entry waiting on a shared fix can be and none is once this unit lands
  (A1), can break at an earlier step than its known failure, or record a further error, and nobody sees it until its
  entry is worked. How often is unknown. It closes when the case passes, and whoever removes or moves the entry reads
  its current failure first.
- **A second failure inside a message that an entry's `text` matches** is excused until the entry goes. How often is
  unknown.
- **A hook that fails with no error beside another failure on the same task**, a failing child or another error the task
  records, is not seen: Vitest marks the task failed for either and records no error for the hook. Loss: the hook's
  failure waits until the other failure is fixed; a suite or file then still fails with no error and turns red.
  Frequency: none seen; it needs a hook that throws an empty `AggregateError` or an empty array. Route: the other
  failure's fix exposes it, for a test too once this unit lands, since no entry then lacks `text` (A1); before that, a
  test listed without `text` keeps covering the empty error until whoever works that entry reads the test's current
  failure.
- **An error a test records after a time limit** does not turn the check red until the limit stops firing, which the
  contention unit's limits bring. The summary shows it, and Goal 1's verification reads it.
- **A failure a helper reads only after its limit**, such as an output overflow whose killed process has not exited by
  then or a report the parent rejects while the process still runs, is handed back as the limit. Loss: that failure is
  excused as a time limit until the limit stops firing, which the contention unit's limits bring. Frequency: none seen
  in the whole-suite runs. Route: none; it ends with the limit (A6).
- **A case cut at its time limit** keeps running, since Vitest does not stop it, and what it changes afterwards (process
  state, a variable its file's cases share, a fixture or its cleanup) can reach a later case, which most often fails red
  as its own failure and can also run against the wrong state. No helper skips a later case for it. The two shared
  queues that run in-process commands drop a waiting call whose case has ended when the caller passes that case's
  signal, which the Candidate suite does. Loss: a red failure on the wrong case, which the night's reader traces to the
  time limit before it in the same file, or one night's run of a later case against the wrong state. Frequency:
  unknown. Route: `test-suite-contention-hardening`, which owns every time limit (§ 9), takes isolating a cut case (A4).
- **A root a fixture made before a later setup step failed**, or one a teardown did not reach because an earlier removal
  in it failed, stays on the runner, outside a teardown that removes a prepared copy. The case or hook is already red,
  so no verdict changes. Loss: a temporary directory, which a hosted runner discards. Frequency: unknown. Route: none
  (A6).
- **A listed test that another branch renames** shows the next night as a gone entry and, if it still fails, as one red
  failure under its new name. How often is unknown, at most once per rename. Route: that night's reader moves the
  entry.
- **A line break in an argument to a faked program** fails on Windows with execa's refusal. No listed test's own call
  sends one; a store commit's message may, through a faked `git` (§ 6, `fake-program`). A test that later needs a line
  break on Windows routes to the per-file queue, which chooses a launcher for that program then; a line break the
  product sends routes to a product capture.
- **A passing test whose own fake never runs on Windows** keeps passing there with the real program answering, so it
  proves less than it says. About 44 passing files write fakes of their own. Nothing shows it until such a test fails
  or is changed. Route: held Errand capture `bd0ccfc3`, which moves them to the shared writer once this unit lands.
- **The runner images** are assumed to stay `windows-latest` and `macos-latest` as measured. An image change can add or
  clear failures; Goal 1's three nights read it as a new measurement.
- **An earlier attempt with no archive**, whether the shard crashed before writing anything or its upload failed, is
  not required once the shard's last attempt has a record; one whose archive holds no record is red (§ 4). Loss: an
  intermittent unlisted failure it held waits until it recurs. Frequency: none in the three measured nights. Route: it
  recurs, and the check reads it then.
- **A timing job that passes on rerun** counts as passed. Loss: one noisy night. Frequency: none failed in the three
  nights. Route: its next failure shows.
- **A test both hosted platforms leave out before collection** runs on Linux only, and § 8's skip comparison does not
  show it, since neither platform's report names it; a test both platforms skip is collected, and shows. Loss: a Windows
  or macOS failure in it goes unseen. Frequency: unknown. Route: the review of the change that adds one, which reads its
  platform condition.
- **A night whose predecessors cannot be read** judges no case on its history (A1), and neither does a rerun night.
  Loss: cleanup waits until three readable single-attempt nights in a row form again; a case that relapses first keeps
  its entry, as an intermittent case does, and its known error stays excused. Frequency: every rerun, cancelled or
  unfinished nightly, and every failed or over-budget read, delays the windows that include it; none seen. Route: the
  summary's first line says history was not judged and why; the next clean window, or whoever works the entry, judges
  the case.

## Success Criteria

This unit lands when:

1. A `run_full_portability_pair` dispatch at the pull request's head is green under § 4, and both timing jobs pass on
   it (§ 1). In that run, no entry names a shared fix, no failed removal of a prepared copy follows a time limit, and no
   teardown hook that removes one reaches its time limit.
2. The tests of § 4 pass: each kind of error appears in the record, and each turns the check red beside a listed
   failure, as do a missing shard and a passing run whose lease release fails; a nested run leaves no record; each kind
   of helper hands back `TestTimeLimitError` at its limit, or the result a caller asked for. Time-limit cases, listed
   passes, unmatched entries and gone entries stay green and are reported.
3. The list's unit test passes on the committed list, and every entry's cause is `per-file` or a capture.
4. `full-portability.yml` and the `ci.yml` measurement path run the check, the shard step continues on error, and the
   workflow contract tests pin both.
5. In every file on the first list and every shared helper, a fake program goes through the shared writer, and the
   `PATH` of a process a test launches is joined with `path.delimiter`.
6. Every negative assertion over raw `git worktree list` output, in the files § 6 names and any the build's sweep
   adds, compares resolved paths, and `test-cost-ref`'s compares the checkout's root.
7. `DEV-RULES.PROJECT` § Test execution states what a nightly's conclusion records, and the new ADR records D9.
8. In a scheduled nightly, the rule's tests turn the check red when a listed case passed in it and in its two
   predecessors, with the summary's first line saying cleanup only and the entry listed beneath it, and, beside another
   red item, with the entry still listed and the first line never saying cleanup only; and, from an otherwise green run,
   keep it green when a predecessor is unreadable, rerun or changed when read again, one of the three nights was a
   rerun, the case failed or timed out in one of them, or the run is not a scheduled nightly. A listed pass short of
   three nights stays green, as Criterion 2 has it (A1).
9. The summary's first line gives the verdict, the failed cases entries excused by cause and the time-limit cases,
   beside the previous scheduled nightly's count when that run was read or saying it was not, and in a scheduled nightly
   whether history was judged or, if not, which predecessor or listing failed (A1).
10. The list's unit test refuses a `per-file` entry without `text`, and every `per-file` entry on the committed list has
    one taken from its error's message that names what failed, not only an error type or a generic assertion phrase
    (A1).
11. A `run_full_portability_pair` dispatch is green under § 4, its Windows and macOS timing jobs pass on it, and in that
    run no entry names a shared fix, no failed removal of a prepared copy follows a time limit, and no teardown hook
    that removes one reaches its time limit; and every later commit has the cover § 1 gives it (A2).
12. The writer's integration test shows a run that sets a failing exit status, with no failed test or other run error
    recorded, gaining one run error naming that status, and that error turns the check red (A3).
13. The read-denial helper's test shows that a denial whose access is restored after its case ended skips no other case
    (A4).
14. Each platform skip the change adds names its reason in the test, and the reason is one § 10 allows (A5).
15. Each helper site hands back an exit or a failure it read before its limit as it would without a limit, and every
    teardown that removes a prepared copy beside other roots waits for every removal and reports each failure (A6).

Goal 1 is the queue's: its verification Errand confirms it (§ 8).

## Open Questions

None blocks the build. Two diagnoses are the build's, each with its outcome fixed above:

- **Removal after a time limit:** the cause of the prepared copies' failed removals (§ 6, `linked-git-file`). § 1 holds
  the landing until none remains.
- **Review "change-request authority" cases:** whether the 18 clear with `fake-program` (§ 6). A case that does not clear
  moves to `per-file` before landing only once its failure no longer matches `fake-program`'s trace.

## Amendments

- **A1** — 2026-12-16 — design: a case passing three nightlies turns red; per-file entries need `text`. _Supersedes:_
  § 2 `text`, § 4 rule, § 11, § Alternatives ¶7. _Trigger:_ 3.4.b door. _Work:_ 3.R. _Revalidated:_ 3.5.
- **A2** — 2026-12-21 — design: a small change after the landing run takes a run of the affected test files.
  _Supersedes:_ § 1 ¶3, Criterion 1. _Trigger:_ 6.1 door. _Work:_ none. _Revalidated:_ 6.1.
- **A3** — 2026-12-22 — spec-depth: a failing exit status with no failure recorded becomes a run error naming it.
  _Supersedes:_ none. _Trigger:_ pass-1-F704 review. _Work:_ review-fix. _Revalidated:_ review-fix.
- **A4** — 2026-12-22 — spec-depth: a case cut at its time limit is not isolated from later cases, and
  `test-suite-contention-hardening` takes isolating it. _Supersedes:_ none. _Trigger:_ pass-2 review (F401 and
  siblings). _Work:_ review-fix. _Revalidated:_ review-fix.
- **A5** — 2026-12-22 — design: a platform skip also covers a case whose helper or fixture needs something Windows
  lacks. _Supersedes:_ § 10 ¶1's sole reason. _Trigger:_ pass-2-F706 review. _Work:_ review-fix. _Revalidated:_
  review-fix.
- **A6** — 2026-12-23 — design: a failure a helper reads only after its limit is handed back as the limit, and the
  every-removal rule covers teardowns that remove a prepared copy. _Supersedes:_ § 4's sentence on a helper's first
  terminal reason, § 6's teardown sentence under failed removals. _Trigger:_ pass-3 review (F301, F804 and siblings).
  _Work:_ review-fix. _Revalidated:_ review-fix.
