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
- **A list built today** under § 7's rule holds 1,080 Windows tests in 200 files, 5 macOS tests, and the three
  failures outside any test above.

**Prototype (2026-12-10).** Throwaway fixes for `fake-program`, `path-spelling`, `repository-file-parent`,
`restricted-path`, `unreadable-acl` and `linked-git-file` (§ 6) ran together on the local Windows desktop runner over
82 failing files. Of the 473 listed cases in them, 279 passed, 58 timed out and 136 still failed. Part of the rest is
the prototype's own faults, named under each fix. The desktop also failed 56 cases on `Filename too long`, from its
longer temporary path, which hosted runners do not show. The run shows how each mechanism behaves on Windows. It does
not measure each fix's reach, since it changed the platform host and the fixes at once.

## Goals

1. **The suite passes on all three platforms, time limits aside:** on three consecutive nightlies, the run is green
   on a list that holds only accepted captures (§ 8), and `ci.yml` passes on Linux at each nightly's head.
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

## Proposed Design

### 1. Delivery and landing (D1)

This unit's pull request carries the known-failures list (§ 2), the shard record (§ 3), the check (§ 4), the workflow
changes (§ 5) and the shared fixes (§ 6). Build order: the list, record, check and workflows first; then the shared
fixes in the order of § 6, each removing the entries it clears in the same change.

It lands when a whole-suite pair run dispatched at the pull request's head (`ci.yml`, `run_full_portability_pair`) is
green under § 4, and in that run:

- no entry's cause names a shared fix: an entry a fix did not clear moves to `per-file`, after its current failure is
  read;
- no failed removal of a prepared repository copy follows a time limit (§ 6, linked-`.git` file).

That run is a measurement run and attests nothing for verification. The per-file queue (§ 8) then runs, and its last
Errand verifies Goal 1.

`naming-conventions` renames lines in a dozen shared-cause test files. Neither unit waits: whichever lands second merges
`main` in and resolves conflicts, listed tests it renames included. If this unit lands second, its landing run is at
the merged head.

### 2. The known-failures list

`packages/arc-framework/portability-known-failures.json`, beside `eslint-suppressions.json` and outside the published
package. It is a JSON object with one array, `entries`, one entry per line, sorted by platform, file, kind and name.
A unit test reads the repository's file and fails when it does not parse, an entry is malformed, the order is wrong or
two entries share a key.

An **entry** is one known failure on one platform:

| Field      | Value                                                                                                                             |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `platform` | `windows` or `macos`; Linux has no list                                                                                           |
| `file`     | the test file, package-relative with `/` separators, as Vitest names the module                                                   |
| `kind`     | `test`; `suite`, for a failure in a `describe` block's hook; `file`, for one outside any `describe` block                         |
| `name`     | a test's ancestor titles and title joined by one space, as the JSON report's `fullName`; a suite's the same way; empty for a file |
| `cause`    | `per-file`, a capture's eight-hex ID, or, only before this unit lands, a shared fix's slug from § 6                               |
| `text`     | optional: a part of the message that stays the same from run to run                                                               |

- **`text`** is required for a capture's entry and for every `suite` or `file` entry. Every error the entry covers
  must contain it in its message or in a message along its `cause` chain. An entry without `text` covers every error its
  test records.
- **Distinct names.** A listed test has a name of its own in its file. The tests that share one are renamed in this
  unit: `rename-reference-sweep`'s "rewrites the registered spec basename-bound identity H1" (four) and "…tasks…" (two),
  and `view/artifact`'s "bare view selects the furthest present artifact" (four).
- **Errors outside any file** — Vitest's unhandled errors and the runner's own (§ 3) — cannot be listed. Each is red
  until fixed. Loss: a product defect that shows only as an unhandled error holds the nightly red until it is fixed.
  Two measured nightlies had none.
- **An entry joins, or changes cause,** only in a reviewed change that shows the failure. After this unit lands, a new
  entry needs a capture or a queued Errand behind it.
- **An entry leaves** only in a reviewed change that shows why: a run where the case passed with its fix, three
  consecutive nightlies where it passed without one, a platform skip § 10 allows, or a deleted test. Whoever removes or
  moves an entry first reads the case's current failure.
- **A listed case that times out in the run meant to prove its fix** gets one more named-file run on that platform,
  from a throwaway branch that raises every limit on the case tenfold (two limits can be equal). A pass proves the fix
  and removes the entry. Reaching a raised limit is a hang: a defect, and the entry stays for the per-file queue. Any
  other result leaves the entry as it is. The raised limits never reach `main`.

### 3. The shard record

Vitest's JSON report keeps only a file's first error and no suite's errors, so each shard's own test runner writes a
record. When `ARC_PORTABILITY_RECORD` names a path, `executeVitestSelection` (`src/lib/vitest-execution.ts`) writes it
there, after the controller closes and before the artifact lease is released. It writes it on every path, including
when the run throws.

The record holds:

- every collected test, with its file, full name (as § 2 names it) and state;
- every error Vitest holds for each test, suite and file, in recorded order, read through the reported-task API
  (`TestCase.result().errors`, `TestSuite.errors()`, `TestModule.errors()`);
- the run's own errors: unhandled errors (`state.getUnhandledErrors()`), the diagnostics of `checkVitestCompletion`
  and `checkVitestUnitLaunchFloor`, an error the controller's close throws or logs, and an error the run throws.
  Vitest's reporters print test failures through the same logger, so the record takes these sources by name, never the
  logger's whole output;
- for each error, its `name` and `message`, and those along its `cause` chain.

The runner keeps what it logs today and adds the copy. Today `closeVitestController` (`src/lib/vitest-closing.ts`) logs
a close error and sets the exit code without keeping it, and `checkVitestCompletion` and `checkVitestUnitLaunchFloor`
(`src/lib/vitest-completion.ts`) log before close; the record keeps all of them. A Linux probe at `5e2698accd` showed
that an error's `name`, its own fields and its `cause` survive Vitest's worker boundary into
`TestCase.result().errors`, and that `.resolves` wraps a rejection in an `AssertionError` whose `cause` is the original.

### 4. The check

`npm run -s portability:check -- <run-id>`, a new script beside `portability-verdict` (`src/scripts/`), reading runs
through the same GitHub API port (`PortabilityPort`, `src/scripts/portability-verdict.ts`). It reads the list at the
run's head commit, so it gives the same answer wherever it runs.

**Inputs.** For every attempt of the run, the shard jobs and their artifacts (`reportArtifact`'s naming,
`src/lib/portability-verdict/reports.ts`). The last attempt that ran a shard must have a readable record for it.
Earlier attempts' records are read too, so an unlisted failure stays red after a passing rerun until it is read, then
fixed or listed.

**A time limit.** A test, suite or file is a time-limit case when its first recorded error is one of:

- Vitest's own limit: an error whose message begins `Test timed out in <n>ms.` or `Hook timed out in <n>ms.`;
- an error named `TestTimeLimitError`, at the top or anywhere along the `cause` chain.

`TestTimeLimitError` is a new class in `__tests__/helpers/`. The helpers that end a process at their own limit throw it
in place of a plain `Error`, keeping their messages: `runCli` (`helpers/run-cli.ts`), `runScript`
(`helpers/run-script.ts`), the ref writer (`helpers/store/ref-process.ts`), the projection writer
(`helpers/store/projection-process.ts`), and the two in `e2e/helpers.ts`. A helper whose process had already failed
when its limit fired throws that failure, not a limit. An assertion that only mentions "timed out" stays a failure.
`test-suite-contention-hardening` changes these sites' limit values; this unit changes only the error they throw.

**The rule.** The run is green only when every record required above is present and readable, and every error in every
record belongs to an entry or to a time-limit case. Anything else is red: an error no entry covers, an entry's error
missing its `text`, an error outside any file, a missing or unreadable record.

**It reports, and stays green, for:**

- time-limit cases (§ 9);
- a listed case that passed;
- an entry whose test is gone, i.e. no record of that platform names it.

Cases flip between nights: six did on 12-10.

**The summary** goes to standard output and, in a workflow, to the job summary. It gives:

- totals of failures, time limits and entries, so a green run never reads as a suite with no failures;
- each red error, with a ready-to-paste entry line;
- listed cases that passed, and gone entries;
- every error recorded after a time limit, grouped by its message with paths and numbers masked, naming each test in a
  group (about fifteen groups a night).

**Proof.** Two layers of tests:

- **The writer:** an integration test runs fixture test files through `executeVitestSelection` and shows each kind of
  error in the record: a test, a describe-block hook, a file-level hook, an import failure, an unhandled rejection, a
  runner diagnostic, a close error and a thrown run.
- **The rule:** unit tests over constructed records show each kind turning the check red beside a listed failure:
    - an unlisted test error;
    - a listed test whose error lacks the entry's `text`;
    - a suite or file error;
    - an unhandled or runner error;
    - a missing last-attempt record, and an unreadable one;
    - an unlisted failure in an earlier attempt.

  The same tests show what stays green: a failure whose first error is a limit, including one nested in a `cause` or
  wrapped by `.resolves` (its later errors appear in the summary), a listed case that passed, and a gone entry.

### 5. Workflow changes

- **The shard action** (`.github/actions/full-portability-shard/action.yml`): the test step sets
  `ARC_PORTABILITY_RECORD` and continues on error. The existing artifact carries the record beside the JSON report,
  which `portability-verdict` and § 8's skip comparison keep reading.
- **`full-portability.yml`:** a check job on `ubuntu-latest` needs the shard matrix, runs unless the run was cancelled,
  holds `actions: read` and `contents: read`, and runs the check on its own run. The two timing jobs keep their result
  and have no list. A run is green only when the check job and both timing jobs are, whatever failed in them, a time
  limit included.
- **`ci.yml`:** the same check job follows `measure-full-portability` when `run_full_portability_pair` is set, so the
  landing run has a result. It stays out of `ci_ok`, as the measurement job is.
- **Workflow contract tests** that pin these jobs (`duration-layout-workflow.test.ts`,
  `review-gate-workflows.test.ts`) move with them.
- **Named-file runs** (`portability_files`) keep `portability-verdict`; the check reads whole-suite runs.
- **`portability-verdict`** is unaffected: it reads each artifact's report by file name, and a nightly's artifacts
  whatever the run's conclusion. A shard job that fails now means its setup, build or upload failed.
- `store-cross-call-sharing` also edits these workflows' timing jobs; whichever lands second merges.

### 6. Shared fixes

Each fix has a trace rule that selects its cases from the failing call or the helper the test uses, a fix point, and
a slug the list's `cause` uses until landing. A case starts under the fix its rule selects; one no rule selects starts
under `per-file`, undiagnosed. A case a landed fix does not clear moves to `per-file`. In this order:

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
  kept arguments with spaces, quotes, `%PATH%` and `&|^` intact.
- **Reach includes tests that pass today.** On Windows today the fake never runs and the real program answers. In the
  prototype, where the fakes ran, seven `delivery-position.test.ts` cases that pass on the nightly failed; their cause
  was not traced. The landing run covers them.
- **Review "unexpected-failure" cases** ("could not resolve exact change-request authority", about 36 in 9 files)
  start under `fake-program` and are re-read once it lands. Two of their files, `review-fan-out-lifecycle` and
  `review-status-base-movement`, join `PATH` with `:` in a form the prototype missed, so they were not measured.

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
  for any added since.
- **Backing pointers:** a fixture writes `storage.backing_repository` as `JSON.stringify(path)`, 28 writes in about
  18 files. `parseArcConfig` (`src/lib/config/index.ts`) strips the quotes and keeps the escapes, so the path reads
  back with doubled backslashes. Fixtures write it single-quoted, as `writeBackingRepository`
  (`src/lib/config/status-reader.ts`) does. The tests that parse the double-quoted form move with them, such as
  `prepared-repository.test.ts`, whose two cases failed in the prototype for that reason.
- **Not spelling:** the two `store-ref-push-listing` cases that fail on a lock refusal go to `per-file`.

**`repository-file-parent`.** `writeRepositoryFile` (`__tests__/helpers/base-advance.ts`) finds the parent with
`lastIndexOf("/")`, which a native Windows path lacks, so it skips `mkdir`. It uses `dirname` instead. In the
prototype, the 50 listed cases of the three files that use it passed.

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
  `store-personal-read.test.ts` and `review-delivery-member-lookup.test.ts`. Each fixture registers every denial, a
  file's included, and restores it.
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
- **Failed removals:** about 100 removals of a prepared copy fail each night after a time limit, "Failed to remove …
  after 10 attempts (last error: EBUSY)" in `removeGitBackedDir` (`__tests__/helpers/temp-repo.ts`), plus a few
  `EBUSY` and `EPERM` on `rmdir`. A desktop probe of the likely cause, a grandchild process that keeps running in the
  copy after its parent is killed, removed the copy cleanly. The build diagnoses the cause on Windows from one of these
  cases and fixes it at the helper. § 1's landing condition holds it.

**Filesystem limits** take a decision per case under § 10, under `per-file`:

- a newline in a filename;
- path length;
- case-insensitive directories (`store-lifecycle-storage`, macOS);
- an undecodable ref name (`store-ref-invalid-name-reads`, macOS).

`check-matching` (28 cases) creates its newline-named file on disk in shared setup. Its fixture builds that Git tree
directly with `git mktree -z`, as `helpers/store/ref-plant.ts` does. `link-skills` (an unsorted `readdir`) and
`vitest-controller-logic` (literal `/package` paths) are ordinary fixes, not skips.

**Captures listed, not fixed:**

- `29085403`, text "Executable `/bin/bash` not found": the pre-commit framework resolves the hook's `#!/bin/bash`
  literally on Windows. Eight cases: four in `hook-manager-commit.e2e`, two in `hook-manager-push.e2e`, one each in
  `hook-manager-fixers.e2e` and `hook-manager-partial-staging.e2e`. The two repaired-push cases in
  `hook-manager-push.e2e` do not record that text and stay `per-file`.
- `0b1516d6`: `executeLinter` (`src/scripts/lint-markdown-worktree.ts`) starts `markdownlint-cli2.cmd` without a
  shell, which Node refuses. `markdown-selection-recipes` runs the repository's real check declaration, and its one
  case covers three checks. It is split by check in this unit, and the Markdown-lint part is listed under the capture.

**Product questions before a fix.** `parseArcConfig`'s reading of a hand-written double-quoted Windows path is Errand
capture `574bc228`; the fixtures' cases are this unit's (`path-spelling`). Two cases are read first by the Errand that
takes their file, which captures a product defect before fixing anything: `provisioning-runtime`'s relative skill link
written as `..\..\.arc\…`, and `constitution.test.ts`'s `.arc\system\rules\…` path.

### 7. The first list

The first list takes every test, and every hook or file failing outside a test, whose latest result other than a time
limit is a failure across the three nightlies before the list's commit. Cases that straddle a time limit and a failure
in either order are on it. Older nightlies have no record, so this one-off build reads their JSON reports; it is not
kept. Each entry takes the cause § 6's rules select. The landing run then reads the list through the check, and any
red error it shows is read and fixed or listed.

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
    - the Codex runner takes the fixture-only sets once each names its cause and the fix pattern § 6 sets;
    - `guidance.ARC` takes the store suites (about 38 files, ~198 cases), after its own queue drains;
    - `primary.ARC` takes none;
    - unclassified sets qualify for the Codex runner only after the re-measure classifies them.
- **The verification Errand,** last in the queue, confirms Goal 1:
    - **Pass:** on three consecutive nightlies, the run is green on a list holding only captures it accepts, and a
      `ci.yml` run at each nightly's head passes on Linux. Each Linux run is dispatched with `portability_store_full`
      and no diagnostic input, since without it a ref other than `main` can leave out the three burst suites.
      `store-ref-timing` and `store-ref-projection-timing` also pass on Linux with `ARC_STORE_BURSTS=1` at the last of the
      three heads, unless `store-cross-call-sharing`'s Linux leg has already passed them there.
    - **Accepted captures:** a defect in the product or the repository's tooling, until it is fixed, and a deadline
      under load handed to `test-suite-contention-hardening` (§ 9). A capture covers only what its defect breaks,
      splitting a case where needed. A failure that a test change can fix holds the criterion until it is fixed,
      whatever tracks it.
    - **Errors after a time limit:** before a night counts, the Errand reads each group in the summary. The failed
      removals of prepared copies must be gone. Any other group is shown to come from the limit, or gets an entry or a
      capture under the same rule as any other failure.
    - **Skips:** tests a platform skips or filters out before collection are compared by name with run `48270535003`,
      leaving out the 37 Windows tests it skipped only because their suite failed, and with the other platform's tests
      on the same night, which shows a newer test that one platform filters out. Every test skipped since is one § 10
      names, or is read again before the night counts. That run's reports are kept with the measurement evidence.
    - **Proof:** the nightly run IDs, the list at their heads, and the Linux runs, timing suites included.
- **Keeping it green** (D5): the nightly and its check stay after this unit. A new non-timeout failure in a case the
  list does not hold turns the nightly red the night it lands, unless it follows a time limit, when the summary shows
  it. The phase-close dispatch and its attribution (`DEV-RULES.PROJECT` § Platform feedback at phase close) keep their
  conditions, and once `main` is green few of a dispatch's red cases match a failure on `main`.

### 9. Time limits and hangs (D2)

`test-suite-contention-hardening` owns every time limit. A listed case keeps its entry until it passes, so a time limit
never clears this unit's work.

- **The check reports time limits** and does not count them, through Goal 1's three nights. Counting them is the
  verification Errand's last change, after those nights and once that unit's derived limits have landed: from then on a
  time limit is red unless its case is listed as a hang. If they have not landed, the Errand leaves the change as a
  personal Errand capture that waits on them.
- **Hangs come here.** That unit runs the nightly once with every limit lifted by a large factor. A case that still does
  not finish is a hang, a defect, with an entry on the list. While this unit is open it comes to this unit's inbound
  list; after landing, to the per-file queue; after the verification Errand closes, to a personal capture ranked by
  `project-manager.ARC`. Before a case is routed as a hang, the run names the timer that ended it: the case limit, a
  helper's limit, or the shard's 150-minute cap. A capped shard writes no record and names no case, so it is no
  evidence that a case hung. `local-vitest-related`'s 13 cases, which end at exactly 90 seconds on Windows where macOS
  runs them in about 8, are the likely first, and stay with that unit until its lifted-limit run.
- **Deadlines under load go back.** A failure whose cause is a product deadline under load, such as the 120-second sync
  deadline the twenty-clone burst cases can reach (`cc741dc1`), goes to `test-suite-contention-hardening` even when its
  message is not a time limit, listed under that capture. Those cases passed on every measured night.

### 10. Platform skips (D4)

A case takes a platform skip only where the filesystem cannot represent it: a newline in a filename, or directory names
that differ only in case. Each skip names its reason in the test, and covers only the assertion the platform cannot run,
splitting a case where needed. Filtering a case out by platform counts as a skip. Where the file on disk is incidental,
the fixture builds the Git tree directly instead (`check-matching`, § 6).

Unreadability is not a skip: `unreadable-acl` denies reads on Windows, so ARC's unreadable-record handling runs there.
A case takes a named skip only if the denial also fails on the hosted runner, which the landing run shows.

### 11. The rule file

`DEV-RULES.PROJECT` § Test execution says each completed `Full portability` run's conclusion records whether its
commit passes. After this unit it records whether the commit has a non-timeout failure the known-failures list does not
hold, or a failing timing suite. That sentence changes in this unit's pull request. Under the Owner's rule, edits to
the rule files go through `naming-conventions`' session before commit while its sweep is unlanded.

### 12. Boundary and ADRs

**One unit** (assess-boundary-fit: `stays one WU`).

- It covers one concern, a whole suite that holds on every platform, with one measurement.
- Forecast change set: 4,500–5,500 lines. The shared fixes take 1,500–2,500 across about 150 test files, the largest
  `fake-program`. The record, check and their tests take about 1,500. The list takes about 1,100 lines, one per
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
  containing a line break when it starts a `.cmd`. Set aside: no listed test passes a line break to a faked program.
  The product's only multi-line arguments are `pr create --body` (`openRequest`, `src/scripts/delivery/hosts/github.ts`),
  which no fake serves, and a reply body (`postReply`, `src/scripts/review-gate/hosted/gh-process.ts`), which the tests
  supply on one line. A compiled launcher needs a build tool on Windows that the repository does not carry. § Stated
  limits keeps the case.
- **The JSON report alone** as the check's input. Set aside: it keeps only a file's first error and no suite's, so a
  second failure in a file and a hook failure in a `describe` would go unread.
- **Matching time limits by message text** (`/timed out/`). Set aside: four tests assert on those words, and the
  helpers' messages vary. A named class through the `cause` chain survives `.resolves` wrapping, as the probe showed.
- **`test.fails` or a skip in each failing test** (D9). Set aside: about 200 files edited, then edited again by their
  fixes, and a skip gives no signal at all.
- **Red when a listed case passes**, as LLVM's `XFAIL` does. Set aside: the cases that flip between nights would trip
  it most nights.
- **Keeping the unit Active until every Errand lands** (D1). Set aside: a long-held checkout and a branch with little
  content of its own. **One pull request for everything**: it reverses the parallel split and its forecast passes the
  size mark.
- **Skipping unreadability on Windows** (D4). Set aside: it leaves ARC's unreadable-record handling untested on the
  platform Windows adoption needs.

## Cross-cutting Considerations

- **Trust:** the check job holds `actions: read` and `contents: read` only, and reads artifacts of its own run. The list
  changes only in reviewed pull requests, and every deferral is a line in a diff.
- **Cost:** the shards run as today. The check job adds a few minutes on `ubuntu-latest`. The record adds a file of a
  few megabytes per shard artifact, kept 90 days like the report.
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

- **A listed case without `text`** can break at an earlier step than its known failure, or record a further error, and
  nobody sees it until its entry is worked. How often is unknown. It closes when the case passes, and whoever removes or
  moves the entry reads its current failure first.
- **A second failure inside a message that an entry's `text` matches** is excused until the entry goes. How often is
  unknown.
- **An error a test records after a time limit** does not turn the check red until the limit stops firing, which the
  contention unit's limits bring. The summary shows it, and Goal 1's verification reads it.
- **A listed test that another branch renames** shows the next night as one red failure and one gone entry, costing
  that night's reader one edit.
- **A line break in an argument to a faked program** fails on Windows with execa's refusal. No listed test sends one.
  A test that later needs it on Windows routes to the per-file queue, which chooses a launcher for that program then.
- **A passing test whose own fake never runs on Windows** keeps passing there with the real program answering, so it
  proves less than it says. About 44 passing files write fakes of their own. Nothing shows it until such a test fails
  or is changed. Route: a personal Errand capture, made at landing, moves them to the shared writer.
- **The runner images** are assumed to stay `windows-latest` and `macos-latest` as measured. An image change can add or
  clear failures; Goal 1's three nights read it as a new measurement.
- **A shard that crashes without a record and passes on rerun** is accepted: its earlier attempt's missing record is not
  required. So are a timing job that passes on rerun, and a new test both hosted platforms filter out.

## Success Criteria

This unit lands when:

1. A `run_full_portability_pair` dispatch at the pull request's head is green under § 4. In that run, no entry names a
   shared fix, and no failed removal of a prepared copy follows a time limit.
2. The tests of § 4 pass: each kind of error appears in the record, and each turns the check red beside a listed
   failure. Time-limit cases, listed passes and gone entries stay green and are reported.
3. The list's unit test passes on the committed list, and every entry's cause is `per-file` or a capture.
4. `full-portability.yml` and the `ci.yml` measurement path run the check, the shard step continues on error, and the
   workflow contract tests pin both.
5. In every file on the first list and every shared helper, a fake program goes through the shared writer, and the
   `PATH` of a process a test launches is joined with `path.delimiter`.
6. Every negative assertion over raw `git worktree list` output, in the files § 6 names and any the build's sweep
   adds, compares resolved paths.
7. `DEV-RULES.PROJECT` § Test execution states what a nightly's conclusion records, and the new ADR records D9.

Goal 1 is the queue's: its verification Errand confirms it (§ 8).

## Open Questions

None blocks the build. Two diagnoses are the build's, each with its outcome fixed above:

- **Removal after a time limit:** the cause of the prepared copies' failed removals (§ 6, `linked-git-file`). § 1 holds
  the landing until none remains.
- **Review "unexpected-failure" cases:** whether they clear with `fake-program` (§ 6). Cases that do not clear move to
  `per-file` before landing.

## Amendments

None.
