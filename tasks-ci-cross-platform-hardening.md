# Task List: ci-cross-platform-hardening

- **Design:** `spec-ci-cross-platform-hardening.md`

---

## **Phase 1:** The shard record and `TestTimeLimitError`

_Purpose:_ Give every whole-suite shard a record of every error its run threw, and make every helper's limit name
itself, so the check has complete input it can classify.

_Mode:_ `slice` through Phase 3 — closes on a branch whole-suite run read end to end through the check.

### `[x]` **1.1 Write the shard record from the test runner — D9**

- _Goal:_ A `test:full` run given `ARC_PORTABILITY_RECORD` leaves, as its last act on every path, one record holding
  every test's, suite's and file's state and every error any level of the run threw; nothing it starts can write one.

- _Outcome:_ `src/lib/portability-record.ts` owns the record's schema, `parsePortabilityRecord`, its archive name
  `full-portability-record.json`, `ARC_PORTABILITY_RECORD` and the writer. `runLocalVitestTier` takes the variable
  before discovery and writes in its outermost `finally`. Each error is recorded where it is thrown: the lease and
  admission take an error observer, and closing and the completion checks report their diagnostics by source. A
  thrown value is recorded once as it crosses boundaries, while each failing release adds its own error. Vitest's
  printer prefixes cause names in place with "Caused by: ", which the writer strips.

### `[x]` **1.2 Hand back `TestTimeLimitError` from the process helpers — D9**

- _Goal:_ When a process helper's own limit ends a process, its caller receives a `TestTimeLimitError` carrying the
  helper's message, unless the caller asked for a time-limit result because the limit is what its test checks. A process
  that exited before the limit hands back that exit, even when its output stays open past the limit: at the limit the
  helper stops waiting and hands back the exit with the output read so far, so no helper waits past its limit. The rule
  holds here and at every site Task 1.3 moves, and each site's tests show it: its limit, an exit before the limit, and,
  where the site reads the process's output, an exit whose output stays open past the limit each hand back what this
  rule says. A site whose caller asks for the time-limit result settles as it does today, and so does `runGateChild`
  (Task 1.3.c), whose callers read or remove what its controller writes as it shuts down.

    - `[x]` **1.2.a Add `TestTimeLimitError` and move `runCli` and `runScript` onto it**
        - `TestTimeLimitError` (`__tests__/helpers/test-time-limit-error.ts`) sets `name` as an own property. `runCli`
          and `runScript` record the process's `exit` apart from its `close`: at the limit they hand back a recorded
          exit with the output read so far, or kill the process and reject with the class.

    - `[x]` **1.2.b Move the E2E helpers onto it**
        - The E2E launchers settle the same way; `execFileWithinLimit` keeps a deadline apart from `execFile`'s
          callback. `runArc`, `runArcNoTty`, `runArcWithStdoutPipe` and `runArcAnchoredSequence` take
          `timeLimitResult: true`, which only `anchored-sequence.e2e` passes. `runShell` keeps its message and its
          process-group kill.
        - The early-exit tests give the program 2 s to start and exit before the limit, so a loaded Windows runner
          does not reach the limit first.

### `[x]` **1.3 Hand back `TestTimeLimitError` from the store writers and the controller fixture — D9**

- _Goal:_ The store writers and the controller fixture report their own limit as `TestTimeLimitError`, and no other
  helper that kills a process on a timer still returns a plain error or a result for its limit, unless its caller
  asked for a time-limit result.

    - `[x]` **1.3.a Move the ref and projection writers onto it**
        - Both writers reject with `TestTimeLimitError` at their own limit and settle on their first terminal reason:
          an exit recorded before the limit settles as it would without one, with its output still open included, and
          the ref writer's first malformed report and the projection writer's first failure outlast a later limit.

    - `[x]` **1.3.b Move `runVitestControllerFixture` onto it**
        - The fixture runs through `execFileWithTimeLimit` (`helpers/exec-file-with-time-limit.ts`), whose own deadline
          rejects with the class while the child still runs and otherwise hands back the child's exit, open output
          included; the fixture passes the class through in place of exit code 1.

    - `[x]` **1.3.c Sweep for the remaining limit sites**
        - Moved onto the class through `execFileWithTimeLimit` and a new `execaWithTimeLimit`: the `reject: false`
          fixtures (`focused-vitest-fixture`, `ci-build-fixture`, `test-cost-native-fixture`, `focused-lint-fixture`,
          `hook-manager-tools`, and `hook-manager`, whose class carries the hook's error output), `runGateChild` (the
          class after shutdown unless a caller asks for its sample), `native-writer-fixture`,
          `store-session-personal-terminal`, the `read-only-git-remote` daemon, the `true-race` barrier, the
          `store-ref-layout-move` worker, `benchmarks/ref-host-access`, and test-local calls in 5 E2E and 21 integration
          files. Two unit-tier process tests moved to integration (`portability-build-selection`, and the OpenSSH case
          as `git-ssh-prompt-precedence`), leaving the unit allowlist.
        - Stay, handling their own limit: `selectIntegrationTempRoot`, the gate child's provider query,
          `pinnedPreCommit`'s version probe, and six timer signals passed into Git's own cancellation, which turns the
          limit into its result (`store-ref-fetch`, `ref-host-backend-evidence`, `ref-host-race-evidence` twice,
          `store-ref-host-lease-races`, `benchmarks/ref-host-transport`); routed as inbound `2b7f645d` to
          `test-suite-contention-hardening` and Errand capture `9bac052a`.

## **Phase 2:** The known-failures list and the check

_Purpose:_ Define the list and a check that reads a whole-suite run's records against it, proven over constructed
records before any workflow runs it.

### `[x]` **2.1 Define the known-failures list and its unit test — D9**

- _Goal:_ `packages/arc-framework/portability-known-failures.json` exists outside the published package, and its unit
  test fails on any list that does not parse, holds a malformed entry, is out of order, or repeats an entry.

    - _Retired in:_ Phase 5
    - _Amended in:_ 3.R (A1)
- _Outcome:_ `readKnownFailures` (`src/lib/portability-known-failures.ts`) returns the list's entries or every problem
  by entry number, for the check to reuse; it sorts in code-unit order with an entry lacking `text` first, and a repeat
  is the same five fields whatever the cause. The list starts empty, outside the packed tarball.

### `[x]` **2.2 Read a run's attempts and records in `portability:check` — D9**

- _Goal:_ `npm run -s portability:check -- <run-id>` gathers, for a finished whole-suite run, every attempt's
  shard records and the list at the run's head commit, or refuses the run, or gives no result while shards still run.

    - _Amended in:_ 3.R (A1)

- _Outcome:_ `gatherPortability` (`src/lib/portability-check/gather.ts`) returns one `PortabilityInput`: every
  attempt's parsed records by platform, shard and attempt, each shard's last attempt, coverage, input problems and the
  list's entries. GitHub lists a job not rerun under the new attempt with its earlier start time, so a shard's last
  attempt is the latest whose start time differs from the attempt before. Exits: 0 green, 1 red, 2 no verdict. Against
  nightly `49507402249` the real port read the jobs and archives and gave no verdict, since that head has no list.

### `[x]` **2.3 Decide the run's verdict under the rule — D9**

- _Goal:_ The check is green only when every required record is present and readable and every error in every record
  belongs to an entry or to a time-limit case, and it reports, without turning red, what spec § 4 says it reports.

    - _Amended in:_ 3.R (A1)

- _Outcome:_ `decidePortability` (`src/lib/portability-check/rule.ts`) judges every attempt's errors and takes entry
  statuses, gone entries and duplicate names from each shard's last attempt. Every error of a time-limit case belongs
  to the case whatever the entries say, while entry matching runs the same way there, so its entry still reads matched
  or unmatched. An error several entries match is covered by the first in list order, and each of them reads matched.

### `[x]` **2.4 Write the check's summary — D9**

- _Goal:_ A reader of the summary sees the run's totals, every time-limit case, every red error with what to do about
  it, and every error recorded after a time limit, so a green run never reads as a suite with no failures.

    - _Amended in:_ 3.R (A1)

- _Outcome:_ `formatSummary` (`src/lib/portability-check/summary.ts`) renders the headline, totals, red items, time-limit
  cases, entry statuses and the masked later-error groups as Markdown that also reads in a log. A red error an entry can
  cover gets its entry line, with `text` from its first message line for a suite or file, or for a test whose task
  already has an entry. `portability:check` appends the same text to `GITHUB_STEP_SUMMARY`, cut at a line boundary
  under 1 MiB with a pointer to the job log.

## **Phase 3:** The workflows and the first list

_Purpose:_ Run the check in the nightly and the measurement path, record what a nightly's result means, build the
first list, and read a branch whole-suite run end to end.

_Exit criterion:_ A whole-suite pair run dispatched at the branch head uploads a record from every Windows and macOS
shard, and its check job reads them against the first list and posts the summary.

### `[x]` **3.1 Run the check after the shards in both workflows — D9**

- _Goal:_ Every `full-portability.yml` run, and every `ci.yml` run with `run_full_portability_pair` and without
  `portability_timing_only`, ends in a check job that reads its own run, and the workflow contract tests pin it.

    - _Amended in:_ 3.R (A1)

    - `[x]` **3.1.a Carry the record in the shard action**
        - The test step writes `full-portability-record.json` through an absolute `ARC_PORTABILITY_RECORD` and
          continues on error; the upload's `path` lists the report and the record, so the archive holds both.

    - `[x]` **3.1.b Add the check job to `full-portability.yml`**
        - `check-full-portability` needs the shard matrix, runs unless cancelled, and runs `portability:check` on
          `github.run_id` with read-only Actions and contents permissions; its setup mirrors `merge-test-durations`.

    - `[x]` **3.1.c Add the check job to `ci.yml`'s measurement path**
        - The same job needs `measure-full-portability` under `!cancelled()` and that job's input condition, outside
          `ci_ok`. `review-gate-workflows.test.ts` pins both jobs, and `duration-layout-workflow.test.ts` the action.

- _Outcome:_ A shard job now fails only when its setup, build or upload fails, and the check job carries the run's
  test verdict. `store-cross-call-sharing` also edits these workflows' timing jobs; whichever lands second merges.
  The close also captured `f5157122bb` and `09b5d5bfdb`, fixes to Tasks 1.1, 1.2.b and 1.3.c's tests that no verb can
  move to those closed tasks (`242234b8`).

### `[x]` **3.2 Read shard archives by file name in `portability-verdict` — D9**

- _Goal:_ `portability-verdict` keeps reading named-file and nightly runs correctly now that a shard job's success no
  longer means its tests passed and an archive can hold a record without a report.

- _Outcome:_ `readNightly` downloads nightly archives with missing files allowed and indexes the reports it finds.
  When a platform's latest attempt has a shard archive without its report, every case on that platform is
  unattributed with a reason naming that archive; an earlier attempt's gap only drops that archive. A named-file
  dispatch archive without its report is still refused.

### `[x]` **3.3 Build the first list from the three latest nightlies — D9**

- _Goal:_ The committed list holds every Windows and macOS failure other than a time limit that § 7's rule selects,
  each under the cause § 6's trace rules select and each test under a name of its own in its file, so the check reads
  `main`'s known failures from the first night.

    - _Amended in:_ 3.R (A1)

    - `[x]` **3.3.a Select the cases**
        - 1,124 cases from nightlies `49762407521`, `49507402249` and `49254464210`, each at attempt 1: 1,116 Windows
          tests, five macOS tests and three Windows file failures. No time limit needed reading against source, and
          the latest nightly collects every selected case.

    - `[x]` **3.3.b Give each listed test a name of its own**
        - `rename-reference-sweep`'s identity-H1 rows now carry their title (`'%s'`), and `view/artifact`'s
          furthest-artifact rows their present artifacts (`%j`); every listed name is now unique in its file.

    - `[x]` **3.3.c Assign each entry its cause**
        - From the failure message where a trace rule reads it, the 12-09 triage's buckets where it does not, and the
          test's composed `PATH` or shared fake writer for `fake-program` where the failing call reaches the fake.
          `review-evaluator-disclosure.e2e`'s 20 "Filename too long" cases and `source-sweep`'s two go under
          `8840001d`, a removal that fails as a test's first error under `linked-git-file`, and `27bebf53` and
          `cc741dc1` have no failing case.

    - `[x]` **3.3.d Write and validate the list**
        - `portability-known-failures.json` holds 1,124 entries across 204 files and passes its validator.

- _Outcome:_ By cause: `per-file` 296, `fake-program` 203, `posix-keyed-fake` 199, `posix-root` 110, `path-spelling` 94,
  `repository-file-parent` 57, `restricted-path` 39, `real-program` 39, `unreadable-acl` 34, `8840001d` 25,
  `linked-git-file` 20, `29085403` 8. No newer nightly or later attempt had run when the list was committed.

### `[x]` **3.4 Record what a nightly's result means — D9**

- _Goal:_ A reader of the rules or the ADRs learns that a nightly's conclusion says whether its commit has a
  non-timeout failure the list does not hold, or a failing timing suite, or could not reach a verdict.

- **Additional Context:** `strategy-adr-methodology.md`, for the ADR; `notes-ci-cross-platform-hardening.md`
  § Phase 3 audit

    - `[x]` **3.4.a Change `DEV-RULES.PROJECT` § Test execution's sentence**
        - The sentence now gives spec § 11's amended clauses, says green does not mean the suite passes, and points to
          ADR-050; this unit makes the change on its own branch, since no session owns the rule files.

    - `[x]` **3.4.b Write the ADR for D9**
        - `adr-050-list-known-platform-failures.md`, `Proposed`, numbered by project-manager.ARC across the open units:
          the list, the record, the check, amendment A1's ratchet, the result's meaning in spec § 11's amended clauses,
          how entries join and leave, where it applies, and that it stays. It turns `Accepted` in this unit's change
          before merge.

- _Outcome:_ The ADR and the rule sentence state the three clauses the Goal names and amendment A1's fourth, a listed
  failure that has passed three scheduled nightlies in a row.

### `[x]` **3.R Ratchet the list and require `text` on per-file entries — D9 (A1)**

- _Goal:_ Under amendment A1, a scheduled nightly turns red, as cleanup, once a listed case has passed in it and in the
  two scheduled nightlies before it; the summary's first line gives the verdict, the failed cases excused by cause, the
  time-limit count beside the previous nightly's when that run was read, and whether history was judged or why not; and
  every `per-file` entry on the list carries `text`.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § A1

    - `[x]` **3.R.a Require `text` on `per-file` entries and give the first list's theirs**
        - `readKnownFailures` refuses an entry without `text` unless it is a test's waiting on a shared fix. The
          summary's draft entry line takes `text` from the first non-blank line of the message, or else of the first
          cause with one, shows each cause's first line and says to edit `text` to a part that names what failed; an
          error with no such line cannot be listed. The tests' textless fixtures took a shared-fix cause. The list's 295
          `per-file` test entries took `text` from their counted nights' errors, the renamed `view/artifact` rows from
          their old name's: 305 entries, since a case with two distinct errors takes two and six later
          `Failed to remove '…arc-prepared-copy-…'` EBUSY errors take `linked-git-file` entries. Each of the 863 errors
          on those nights contains its entry's `text`.

    - `[x]` **3.R.b Turn a listed case that passed three scheduled nightlies red**
        - In a scheduled `full-portability.yml` run on `main`, `history.ts` lists the two scheduled runs created before
          it in one call, reads each at attempt 1 inside a five-minute budget whose remaining time bounds every command,
          and reads each run again at the end. `applyNightlyHistory` adds one `listed-case-passed` red item, carrying
          its entries, per case that passed with no errors on all three single-attempt nights, and exposes whether
          history was judged, each reason it was not, the earlier runs' IDs and the previous night's time-limit count.
          The fake-port tests drive each reason, the budget, and the runs that never ratchet. The port's listing test
          mocks the subprocess, so it runs in its own file in the isolated `unit-mocks` tier.

    - `[x]` **3.R.c Open the summary with the verdict and its counts**
        - The summary's first line gives the verdict, `red, cleanup only` when every red item is a cleanup; the failed
          cases excused, each counted once under the cause of the entry covering its first error in its shard's last
          attempt (`per-file`, captures, and shared fixes while any remain); the time-limit cases beside the previous
          scheduled nightly's count or saying it was not read; and, in a scheduled nightly, whether history was judged
          or each reason it was not. Beneath it, every cleanup red's entries appear as their lines in the list, and the
          red item points to them.

### `[x]` **3.5 Read a branch whole-suite run end to end** — validate exit criterion at segment scope

- _Goal:_ A whole-suite pair run at the branch head shows the record, the check job and the first list working
  together on hosted Windows and macOS.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Phase 3 audit

- _Outcome:_ Run `50097737815` at `65aafc463d`, attempt 1, read records from all 14 Windows and 9 macOS shards. Its
  check job matched 1,104 of the list's 1,134 entries and posted the summary, whose first line reads red, excuses 1,077
  failed cases (per-file 269, captures 33, shared fixes 775), and counts 245 time-limit cases, the previous scheduled
  nightly not read. Its 14 red errors fall in 11 cases. Ten of those cases also failed on `main` in the list's
  nightlies, in a form § 7 leaves to the landing run: a pass on the latest night, a time limit, a suite error, a later
  error, or another message. The eleventh, macOS `store-ref-processes` "(separate) … 1 surfaces", passed on all three
  nights and here missed its retry bound. The run stands in for Phase 3's named-file dispatch.

## **Phase 4:** Shared fixes for keyed fakes, roots and fake programs

_Purpose:_ Fix the first three shared causes in § 6's order, each by one change at its fix point, removing the
entries it clears in the same change.

_Mode:_ `replication` through Phase 5 — closes when no entry's cause names a shared fix, batch-verified by the
landing run.

### `[x]` **4.1 Fix `posix-keyed-fake`**

- _Goal:_ No in-memory filesystem or path-keyed fake misses a native key on Windows, and the entries it caused leave
  the list.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

- _Outcome:_ The fakes in the 11 files the trace selects key and look up paths through `fixturePath`. On hosted Windows
  (proving run `50127727125`, shared with 4.2) 184 of the fix's 199 cases passed, as did one `per-file` case in
  `manifest/apply.test.ts`, and their entries left the list. The other 15 now fail on an assertion comparing a native
  path with a POSIX one, outside the trace, and moved to `per-file` with that failure as `text`; `apply.test.ts`'s
  other `per-file` case took its new failure as `text`.

### `[x]` **4.2 Fix `posix-root`**

- _Goal:_ No test hands a POSIX literal root to code that resolves or refuses it, and the entries it caused leave the
  list.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

- _Outcome:_ The 19 files the trace selects, `unit/init.test.ts`'s `/project` root (held Errand capture `f6d044f8`)
  among them, spell each root through `path.resolve` and derive their fake keys and expected paths from it. On hosted
  Windows (proving run `50127727125`, shared with 4.1) 107 of the fix's 110 cases passed, as did 11 `per-file` cases in
  `lifecycle-verbs`, `start` and `init`, and their entries left the list. `reconfigure.test.ts`'s other three now fail
  in a status fake matching POSIX-spelled `git` arguments, outside the trace, and moved to `per-file`.

### `[x]` **4.3 Write the shared fake-program writer**

- _Goal:_ One helper writes a fake program that runs on Linux, macOS and Windows, and returns the `PATH` that finds
  it.

- _Outcome:_ `writeFakeProgram` (`helpers/fake-program.ts`) writes the fake and, on Windows, a `.cmd` running it
  through Git's `sh.exe` (found from `git --exec-path`) or `process.execPath`, and returns the `PATH`;
  `resolveRealProgram` gives a delegating fake its real program's absolute path. `session-init-wrappers.ts` uses both
  in place of `writeWindowsWrapper`. Its five cases pass on hosted Windows and macOS (proving run `50131712467`),
  where `session-init.e2e` keeps only a time limit `main`'s nightlies share. With a `.cmd` `git` first on `PATH`, a
  store commit is refused (execa's line-break refusal), but no `delivery-position.test.ts` case reached a store commit
  with the suite's fake `git` on the writer, so none failed that way and nothing is captured; Task 4.4 reads the rest.

### `[x]` **4.4 Move the shared fake writers onto it**

- _Goal:_ Every shared helper that writes a fake program writes it through the shared writer, and the tests using
  those helpers show on Windows what their fakes, now running, change.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

- _Outcome:_ The seven helpers write their fakes through `writeFakeProgram`, `base-advance.ts` and
  `store-locus-inbox-fixture.ts` hand off to the real `git` by absolute path, and `review-status-base-movement.test.ts`'s
  own `gh` stub moved too. Proving runs `50151222716`, `50151232488` and `50151245803` (Windows split after
  `50138555967` reached the shard limit) and the tenfold retry `50160953535` removed 82 entries whose cases had failed
  every nightly; cases that pass only some nights keep theirs, and all 24 `delivery-position.test.ts` cases pass. Four
  `candidate-lineage` cases fail as they do on `main`, before any fake ran, and moved to `per-file`. Review-fix publish's
  Windows `evidence-unavailable` is product capture `197a67e7`. `delivery-position.e2e`'s "…after terminal rebind"
  passed three times in its own tenfold retry, `50194973773`, with its fake unchanged, and left the list too.

### `[x]` **4.5 Move the first list's own fakes and `PATH`s onto it**

- _Goal:_ Every file on the first list that writes a fake of its own or composes the `PATH` of a process it launches
  uses the shared writer and `path.delimiter`, and the entries it clears leave the list.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

    - `[x]` **4.5.a Sweep and batch**
        - The sweep of the first list's files and the helpers they import found about 34 fakes on a composed `PATH`
          and 25 `PATH` joins with `:`, in 26 files with `fixtures/review-fan-out-harness.ts` among them. Git hooks,
          the noexec probe and `arc` wrappers a hook finds by explicit path stay as written. Four batches by area
          follow, each proved on its own branch.

    - `[x]` **4.5.b Review-area files**
        - Eight files' own `git`, `gh` and `arc` fakes use the writer, and `review-fan-out-harness.ts` and
          `review-fan-out-lifecycle` join `PATH` with `path.delimiter`. Proving run `50157745367` and the tenfold retry
          `50168456683` took 56 entries off the list. All 21 cases `main` fails with "could not resolve exact
          change-request authority" now pass, three of them in 4.4's runs.

    - `[x]` **4.5.c Delivery, integration-landing and store files**
        - Eight files' own fakes use the writer; their hosts reach `cat` and the real `git` by absolute path on
          Windows. Proving run `50157756766` and the retry took 50 entries off the list. `delivery-terminal-recovery`'s
          write denial (`chmod 0o555`), which Windows ignores, moved to `per-file`. `delivery-plan`'s
          incomplete-lifecycle case, whose assertion now prints the result, is listed under capture `197a67e7`.

    - `[x]` **4.5.d E2E files**
        - Five files' own `gh`, `git` and `arc` fakes use the writer and `path.delimiter`;
          `commit-message-consumers` launches its hooks by explicit path and needed none. In proving run `50157768609`
          the two `errand.e2e` cases behind held capture `7c4b7dde` pass and leave the list. `locus-errand-roundtrip`'s
          seven fail as on `main`, at its `codex` anchor harness (a symlink to `/bin/bash`), and moved to `per-file`.

    - `[x]` **4.5.e The remaining files**
        - `classify-change`, `commit-msg-shim`, `validate-config` and `validate-links` write their fakes through
          the writer; `commit-msg-shim` runs its hook on a `PATH` of Git's shell tools, and `validate-links` stays
          skipped on Windows. `commit-msg-shim`'s listed case passes and leaves the list. `validate-config`'s fails
          as on `main`, comparing a native path with a mixed-separator one, and moved to `path-spelling`.

### `[x]` **4.R Extend `posix-keyed-fake` to `reconfigure.test.ts`'s status fake**

- _Goal:_ `reconfigure.test.ts`'s three refusal cases, which fail on Windows in a `git status` fake keyed by
  POSIX-spelled paths while `findUncommittedPaths` passes native ones, pass there, and their entries leave the list.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

- _Outcome:_ `reconfigure.test.ts`'s status fake and its argument check, `access.test.ts`'s in-memory file system and
  `task-list/cursor.test.ts`'s `realpath` and `lstat` fakes key through `fixturePath`. In proving run `50310640321`
  all six listed cases (three under `per-file`, three under `path-spelling`) pass on hosted Windows and macOS, as the
  three `reconfigure` cases did in `50306611162`, and their entries left the list.

## **Phase 5:** The remaining shared fixes and the landing run

_Purpose:_ Fix the remaining shared causes in § 6's order, then land the whole-suite run that shows none left.

_Exit criterion:_ The landing run at the branch's head is green under the check, both timing jobs pass on it, and it
shows no entry naming a shared fix, no failed prepared-copy removal after a time limit, and no prepared-copy teardown
hook at its time limit.

### `[x]` **5.1 Fix `real-program`**

- _Goal:_ `one-shot-script-entrypoints`, `root-test-forwarding`, `install-script-policy`, `review-gate-packaging` and
  `integration/validate-links.test.ts` start their real programs on Windows, and their entries leave the list.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence and § Phase 5 audit

- _Outcome:_ `validate-links.test.ts` runs the script through `bash`; the four `npm` tests launch it through execa
  (`execaWithTimeLimit` where a time limit applied), `install-script-policy` with `extendEnv: false` and
  `one-shot-script-entrypoints`' refusal asserting `exitCode`. In proving run `50306611162` all 39 `real-program`
  cases pass on hosted Windows, with macOS unchanged, and the cause has no entry left.

### `[x]` **5.2 Fix `path-spelling`**

- _Goal:_ No assertion compares paths by spelling, no negative assertion over raw worktree listings passes vacuously,
  and no fixture writes a backing pointer that reads back with doubled backslashes.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence and § Phase 5 audit

    - `[x]` **5.2.a Compare resolved paths in assertions**
        - The assertions the trace selects in the remaining areas compare through `toForwardSlash` or resolved paths.
          Proving runs `50313005951`, `50313016323` and `50313027556` pass 43 cases, each failed on every nightly, and
          their entries left the list. The rest no longer fail on spelling: `build-config` and `build-inputs` now reach
          esbuild, which cannot resolve a temporary root on another drive than the checkout, and moved to `per-file`,
          as did `integration-temp-root`'s Unix-only probe and the two skill-link copies; `config-validate.e2e`'s case
          is ARC's own backslashed display (capture `00635ed8`), and `lifecycle-contribution`'s three are capture
          `197a67e7`. `pre-push.e2e` now loads, and its nine cases fail under `restricted-path` until Task 5.4.

    - `[x]` **5.2.b Make the worktree-listing negatives real**
        - `resolvedWorktreePaths` (`helpers/resolved-worktree-paths.ts`) reads Git's NUL-delimited listing as
          resolved roots, which 18 negatives in the files spec § 6 names and the sweep's `source-sweep.test.ts` compare
          against; `test-cost-ref` checks the checkout's root, listed while the capture runs and absent after it.

    - `[x]` **5.2.c Write backing pointers single-quoted**
        - The store fixtures' 28 `storage.backing_repository` writes are single-quoted, as `writeBackingRepository`
          writes them, and `prepared-repository.test.ts` parses that form. With the store area's spelling assertions
          (5.2.a), proving runs `50309893313`, `50309902381`, `50309912827` and `50309922683` pass 37 `path-spelling`
          and 27 `per-file` cases, each failed on every nightly, and their entries left the list.

- _Outcome:_ The six cases that met time limits in the proving runs pass in the tenfold retry `50349224527`, so no
  entry names `path-spelling`. The two `store-ref-push-listing` cases failing on a lock refusal are listed under
  `per-file`.

### `[x]` **5.3 Fix `repository-file-parent`**

- _Goal:_ `writeRepositoryFile` (`__tests__/helpers/base-advance.ts`) creates a native path's parent directory, and
  the entries it caused leave the list.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

- _Outcome:_ `writeRepositoryFile` creates the parent `dirname` gives. Proving runs `50306754003` and `50306763235`
  pass 55 of the cause's 57 cases on hosted Windows, and the tenfold retry `50346360881` the two that met time
  limits there; all 57 entries left the list, with four `per-file` `publication-spine` cases that passed there and
  had never passed on a nightly (three of them met time limits on most nights). That file's cases that pass on some
  nightlies keep their entries.

### `[x]` **5.4 Fix `restricted-path`**

- _Goal:_ Every program `restrictedGitPath` (`__tests__/helpers/restricted-git-path.ts`) links runs on Windows with
  only its one directory on `PATH`, and the entries it caused leave the list.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence

- _Outcome:_ On Windows the helper also links, once per name, the libraries beside each linked program and Git's
  transport programs: the hosted image's Git (`ucrt64\bin\git.exe`) needs its own directory's libraries, not only the
  shell tools' `msys-*.dll`, and, started from a link, finds `git-receive-pack` only on `PATH`. Its own test starts
  every linked program and pushes to a local repository with only the returned directory on `PATH`. Proving runs
  `50307525950` and `50346348063` showed the hosted Git missing its libraries, then `git-receive-pack`; in
  `50351290238` 47 of the cause's 48 cases pass, `pre-push.e2e`'s nine among them, and leave the list.
  `hook-manager-push`'s declared missing-CLI case now fails on a native path its assertion expects in the hook's
  output, outside the trace, and moved to `per-file`.

### `[x]` **5.5 Fix `unreadable-acl` — D4**

- _Goal:_ A test that makes a path unreadable denies reads on Windows as on POSIX and restores it afterward, so
  ARC's unreadable-record handling runs on Windows.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence and § Phase 5 audit

    - `[x]` **5.5.a Write the deny-and-restore helper**
        - `denyRead` (`__tests__/helpers/deny-read.ts`) denies with `chmod` on POSIX and an `icacls` deny entry on
          Windows, and returns the restore. On Windows it then confirms the process is refused; a process whose backup
          privilege reads past the denial has the access restored and the running case skipped, with that reason. Its
          own test also shows, on every Windows, that an ordinary program is refused the denied paths.

    - `[x]` **5.5.b Move its adopters onto it**
        - The five adopters deny through it and restore every denial, and `update-raised-claims.test.ts` no longer
          skips Windows outright. No other Windows skip exists only for unreadability.

- _Outcome:_ ARC's unreadable-record handling now runs on a Windows that enforces the denial: all 34 listed cases pass
  on the desktop's. On the hosted runner a denial holds for Node started from PowerShell but not from Git Bash, which
  starts the whole-suite and named-file tests, so there the 34 cases and the four new ones take the named skip (proving
  run `50363348838`), and the 34 entries left the list under the decision in `notes-ci-cross-platform-hardening.md`
  § Phase 5 findings. Running those tests under PowerShell is captured as `2f230409`.

### `[x]` **5.6 Fix `linked-git-file`**

- _Goal:_ Prepared copies' pointer rewrites succeed on Windows, their removals do not fail after a time limit, and no
  teardown hides one root's failed removal behind another's.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Fix evidence and § Phase 5 audit

    - `[x]` **5.6.a Rewrite the hidden `.git` file in place**
        - `rewriteRequiredPath` and `rewriteRootForms` replace the file's content through an `r+` handle, which
          Windows allows on the hidden `.git` file where a replacing write fails with `EPERM`. Proving runs
          `50346880006` and `50346892808` pass 17 of the cause's 26 cases on hosted Windows, in
          `prepared-repository.test.ts`, `teardown-stale-projection.e2e` and `publication-spine.e2e`, and their
          entries left the list.

    - `[x]` **5.6.b Diagnose and fix the failed removals**
        - The operation a time limit abandoned runs on and keeps the copy in use (§ Phase 5 findings in the notes).
          `removeGitBackedDir` now leaves a path still in use to a sweep after the file's tests
          (`__tests__/helpers/removal-sweep.ts`, a setup file of the integration and E2E projects), which waits up to
          a minute and fails naming each path still held. It also retries `EPERM`, which Windows raises for a path in
          use.
        - `check-runner-execution` removed the checkout its open session works in, which Windows never allows; it
          empties it instead. Two files' plain `rm` teardowns go through the helper.

    - `[x]` **5.6.c Report every root's failed removal**
        - `removeGitBackedDirs` waits for every removal and throws one failure as it is and several as an
          `AggregateError`. The teardowns removing several roots, where one can be a prepared copy, go through it, the
          sweep's 35 or so files beside the named sites. `portability-record.test.ts` shows Vitest records each error
          on the task, so an entry naming the first root leaves the prepared copy's failure red.

- _Outcome:_ Proving runs `50363348838`, `50363353554` and `50363358334` hold no failed removal, no teardown hook at
  its limit and no file-level error on either platform, through 33 hosted Windows time limits. The cause's last nine
  cases pass and leave the list; the one entry still naming a shared fix is `fake-program`'s `errand.e2e` case, which
  passes most nights and Task 5.7.b settles. The supersession E2E case leaves too: its `EBUSY` was this removal, and it
  passes with raised limits (`50346360881`). A test that follows one cut at its limit can still fail on what the
  abandoned operation does; capture `615ef867` holds that.

### `[x]` **5.7 Land the whole-suite run at the head — D1**

- _Goal:_ The branch's head has a whole-suite pair run green under the check with both timing jobs passing, on a list
  whose every cause is `per-file` or a capture.

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Landing run and § Phase 5 audit

    - `[x]` **5.7.a Dispatch and read the run**
        - Run `50371818918` at `d937880c7f` was red on 16 errors no entry held, with all 23 shards reporting and both
          timing jobs passing. No prepared-copy removal failed and no prepared-copy hook reached its limit. Causes:
          § Landing findings in the notes.

    - `[x]` **5.7.b Settle every red error and every shared-fix entry**
        - Ten errors came from tests cut at their limit that ran on into the next one. Calls through `runHandlerAt` now
          wait for the previous call, and the affected suites tie their assertions, store override and processes to the
          test instead of its body. The other six had single causes, each fixed; a new `subject-meta-projection` case
          is listed beside its 22 neighbors, and `store-ref-processes` now names its refused write and stays unlisted.
          Causes: § Landing findings in the notes.
        - The last shared-fix entry, `errand.e2e`'s, passed and left the list, which now accepts only `per-file` and
          capture causes, each with `text` (ADR-050).
        - Proving runs `50409385969`, `50409389472`, `50409393745`, `50409397386`, `50409400894` and `50427113799`
          leave no failure outside the list but time limits. `review-gate-packaging`'s npm cause shows only under
          `npm run`, so its evidence is the desktop's Windows.

    - `[x]` **5.7.c Run again at the new head**
        - Run `50818514287` at `b1c5d5355a` is green, with no red error, all 23 shards reporting and both timing jobs
          passing. No prepared-copy removal failed and no prepared-copy hook reached its limit.
        - Run `50431218301` at `24f00a3484` before it was red on two Windows errors, each from a test cut at its limit
          that ran on: `teardown.e2e`'s tests now keep their folders in variables of their own, and the
          candidate-lineage helpers start nothing once their case is cut. Its Windows timing job missed one bound, and
          the free rerun `50442149047` passed at the same head. Causes: § Landing findings in the notes.

### `[x]` **5.8 Read the landing run** — validate exit criterion at segment scope

- _Goal:_ The landing run's ID, head, check summary and Task 5.7.b's reading of every prepared-copy hook show the exit
  criterion met at the branch's head, where verification reads Success Criterion 1.

    - _Amended in:_ 6.1 (A2)

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Landing run and § Phase 5 audit

- _Outcome:_ Run `50818514287`, attempt 1, at the branch's head `b1c5d5355a` meets the exit criterion. The check is
  green, with 238 failures excused by the list, 289 time-limit cases and nothing red, and both timing jobs pass. No
  entry names a shared fix and no prepared-copy removal failed. The one hook limit in its 23 records is
  `markdown-file-lint`'s `beforeAll`, which makes no prepared copy. The run stands in for Phase 5's named-file platform
  dispatch. The head that merges takes one more run, since every later commit moves it.

## **Phase 6:** Verification

### `[x]` **6.1 Complete verification** — load and follow `verify-design-unit.md`

- **Additional Context:** `notes-ci-cross-platform-hardening.md` § Phase 5 audit, for Criterion 12 and § 4

- _Quality gates:_ `arc check gate merge --force` at `585eef0d8b`: 22 passed, 6 CI-only not selected. At
  `d4a52244f6` it had failed on `store-ref-inbox-cli`'s age test, which reads the UTC date where the product reads the
  local one, a defect `main` carries too, routed to an Errand lane. Hosted CI `51081740396` at `585eef0d8b`, with no
  diagnostic inputs: attempt 1 failed only on `candidate-lineage-settlement.e2e`'s "executes the persisted plan
  idempotently…" at its 30-second limit, and attempt 2, the one rerun the time-limit rule allows, passed. The landing
  evidence is under Criterion 13.

- _Success criteria:_ 15 criteria: 13 met, four with deviations (3, 7, 12, 13), and 1 superseded (1, by A2). The change
  set resolves `scope-selected` at `585eef0d8b` (9,445 lines, 282 files; target `sha256:2e251ceb…`). A2's delta:
  criterion 1 `[~]`, citing A2; criterion 13 appended, digest `sha256:1c2366b627a16984…`, `[x]`, fresh. The author
  check over the aggregate diff led to the four approved review fixes and found nothing in the commits after them. An
  independent criteria pass (headless Codex, pass 1 of 2) returned 11 findings, all approved as disposed: F10 fixed in
  `585eef0d8b`; F4 and F5 deferred to their routed owners under Criterion 3's note; eight rejected, F1 and F6 as the
  accepted deviations, F7 under Criterion 7's note, F2 as settled by the gate and CI, and F3, F8, F9 and F11 as
  unreachable. The criteria check stopped at pass 1.

- _Captures:_ Inbound `5729ccdd` dismissed as done: `e8fd1e8123` removed all 25 `8840001d` entries, 24 of which run
  `49907081141` shows passing. The one it asked to move to `615ef867`, the supersession E2E's "keeps two settled
  standard passes on a superseding root", now fails only at its time limit (run `50818514287`), so it needs no entry.

---

## Success Criteria

- `[~]` A `run_full_portability_pair` dispatch at the pull request's head is green under the check, both timing jobs
  pass on it, and in that run no entry names a shared fix, no failed removal of a prepared copy follows a time limit,
  and no teardown hook that removes one reaches its time limit.
    - **Superseded:** by A2, whose criterion (13) names the Windows and macOS timing jobs, since `main` added a Linux
      one, and gives each later commit the cover spec § 1 now sets.

- `[x]` The writer's integration test shows each kind of error in the record, including a passing run whose lease
  release fails, and a nested run leaves no record.

- `[x]` Each kind of helper site hands back `TestTimeLimitError` at its limit, or the result a caller asked for.
    - **Deviation:** three probes that handle their own limit (`selectIntegrationTempRoot`, `pinnedPreCommit`'s version
      probe and the gate child's provider query) and six timer signals passed into Git's own cancellation still turn a
      limit into their own result or an ordinary error, as Task 1.3.c left them. They are routed to
      `test-suite-contention-hardening` (inbound `2b7f645d`) and Errand capture `9bac052a`; a limit there shows as a
      red error, never a hidden pass. `main`'s CLI measurement helper hands back the named error since `d4a52244f6`.

- `[x]` The rule's tests turn the check red for each kind of error beside a listed failure, a missing shard and a
  passing run whose lease release fails included, and keep time-limit cases, listed passes, unmatched entries and gone
  entries green and reported.

- `[x]` The list's unit test passes on the committed list, and every entry's cause is `per-file` or a capture.

- `[x]` `full-portability.yml` and the `ci.yml` measurement path run the check, the shard step continues on error,
  and the workflow contract tests pin both.

- `[x]` In every file on the first list and every shared helper, a fake program goes through the shared writer, and
  the `PATH` of a process a test launches is joined with `path.delimiter`.
    - **Deviation:** fakes a test launches by explicit path stay as written, as Task 4.5.a left them: `codex-cli`'s fake
      `arc` and build scripts and its `bash` anchor, `locus-errand-roundtrip`'s `codex` anchor, Git hooks and the
      noexec probe. The design's `fake-program` trace selects a fake found through a composed `PATH`, which these are
      not.

- `[x]` Every negative assertion over raw `git worktree list` output, in the files spec § 6 names and any the sweep
  adds, compares resolved paths, and `test-cost-ref`'s compares the checkout's root.

- `[x]` `DEV-RULES.PROJECT` § Test execution states what a nightly's conclusion records, and the new ADR records D9.

- `[x]` In a scheduled nightly, the rule's tests turn the check red when a listed case passed in it and in its two
  predecessors, with the summary's first line saying cleanup only and the entry listed beneath it, and, beside another
  red item, with the entry still listed and the first line never saying cleanup only; and, from an otherwise green run,
  keep it green when a predecessor is unreadable, rerun or changed when read again, one of the three nights was a rerun,
  the case failed or timed out in one of them, or the run is not a scheduled nightly. A listed pass short of three
  nights stays green, as Criterion 2 has it.

- `[x]` The summary's first line gives the verdict, the failed cases entries excused by cause and the time-limit cases,
  beside the previous scheduled nightly's count when that run was read or saying it was not, and in a scheduled nightly
  whether history was judged or, if not, which predecessor or listing failed.

- `[x]` The list's unit test refuses a `per-file` entry without `text`, and every `per-file` entry on the committed list
  has one taken from its error's message that names what failed, not only an error type or a generic assertion phrase.
    - **Deviation:** 130 of the 270 `per-file` test entries keep the whole first line of their error, as spec § 2 has
      it when no line names what failed; 30 of those show no content of their own, such as
      `expected 1 to be +0 // Object.is equality`. Accepted 2026-12-21: their errors hold nothing better to match, so a
      tighter entry needs a better assertion in its test, which the per-file queue supplies.

- `[x]` A `run_full_portability_pair` dispatch is green under the check, its Windows and macOS timing jobs pass on it,
  and in that run no entry names a shared fix, no failed removal of a prepared copy follows a time limit, and no
  teardown hook that removes one reaches its time limit; and every later commit has the cover spec § 1 gives it.
    - **Deviation:** met on run `50939212158` at `d4a52244f6`, red on two Windows errors and counted with both settled:
      `46ae76cbd7` fixed `errand.e2e`'s, which forcing the overlap reproduces, and `824baf76d4` lists
      `store-ref-processes`' refused write. Its Windows and macOS timing jobs passed, no entry names a shared fix, no
      prepared-copy removal failed, and no hook that makes or removes a prepared copy reached its limit. Two departures
      from spec § 1, accepted 2026-12-21: a red run is counted, and the list's new entries take a run of the changed
      test files (`50967873407`: macOS passed, Windows only time limits) instead of a whole-suite run. The whole-suite
      run at `771c042c23` (`50972943733`) was red only on two more cases of those kinds, listed in `34adce62b2`. Later
      commits: `main` merged clean at `771c042c23`, with CI `50964184188`; `34adce62b2` and `585eef0d8b`, with CI
      `51069753721` and `51081740396`. What is lost is a green whole-suite run before the merge: the one after the next
      merge of `main`, read before the merge, gives it back, and `main`'s first whole-suite run after it.

- `[x]` All quality gates pass (tests, linting, type checking)

- `[x]` Ready for integration
