# Draft: CI cross-platform hardening — the whole-suite shake-out

- **Cohort:** `architecture-remediation`, a theme bucket of independent CLI and codebase-health units.
- **Origin:** [internal]. Assembled 2026-06-27 from three CI and gate-hardening captures. Re-scoped 2026-12-07 to the
  whole-suite Windows and macOS shake-out (`dd1238b4`, `3fefa06d`, `44031bd6`).
- **Purpose:** Make `main`'s whole suite pass on Linux, Windows and macOS by fixing its non-timeout failures, so
  sessions stop working around red platform runs. This unit raises no time limit. Limits move only through
  `test-suite-contention-hardening`'s derivation from measured hosted durations (Owner, 7:20 am CT 2026-12-09). The
  nightly whole-suite run on the hosted pair is both the measurement and the proof. Fix the shared test causes first,
  then the per-file remainder in parallel, and capture any product defect the failures expose instead of folding it
  into a fixture fix.
- **Success signal:** on three consecutive nightlies, Windows and macOS have zero non-timeout failures and zero
  suite-level failures, and `ci.yml` stays green on Linux, with D3's exclusions (Owner, 7:32 am CT 2026-12-09).
- **Changed since, by the Owner:** a dispatched whole-suite run proves this unit's own landing, beside the nightly (8:36
  am CT 2026-12-09). The known-failures list and its nightly check join the unit, and D3 states the success signal
  through them (8:03 am CT 2026-12-10). § Scope boundary names what has left the unit.

- **State:** formalization-ready (Owner, 12:54 pm CT 2026-12-10). Re-measured at the 2026-12-09 nightly. The shape
  follows the Owner's 2026-12-07 split, and the Owner settled D1–D7 on 2026-12-09 (7:32 am CT), D8 at 7:58 am CT, and
  D2's two rules with TSCH at 8:11 am CT. The design review's first loop ended at 7:56 am CT on 2026-12-10 with a return
  to shaping for one part, how a failing case is tracked and settled. The Owner settled that at 8:03 am CT as the
  known-failures list (D9). The fresh loop ran three full passes, each with a fix check, and the Owner stopped it at
  12:54 pm CT.
- **Class:** `Heavy`. Scale triggers it: a correct plan maps about 200 failing test files onto about ten
  shared fix points. Derivation is low, since the fixes compose existing patterns such as `fixturePath` and the
  resolved-path comparison against Git's worktree listing. Nothing has to be invented, so not `Novel`.

---

## Problem / Motivation

Since #1452 (2026-12-04), `main`'s whole suite runs nightly on hosted Windows and macOS (`full-portability.yml`).
Before that, nothing had run most suites on either platform, and the nightly has failed every night since. The
Owner's goal (2026-12-03): "we need this reliable". A red nightly that everyone reads past hides new regressions, and
it makes every phase-close platform dispatch need a case-by-case attribution against `main`'s failures
(`DEV-RULES.PROJECT` § Platform feedback at phase close). Gate A's first native-Windows adoption also needs the suite
to hold on Windows.

## Measurement

Measured at nightly run `48270535003` (`326ec46d5b`, 2026-12-09). It is the first nightly to include `git-read-reuse`
(#1487) and comes after `cutover-tracked-state-removal` (#1461) and #1462. Each platform collected 41,347 cases,
compared case by case with run `48028489830` (`3803f2b580`, 2026-12-08). A timeout is a vitest case or hook limit, which
the report records as `STACK_TRACE_ERROR`, or a helper's own process limit (`runScript`, CLI invocation, writer). A case
counts as one when that is the first error it recorded.

| Platform | Failed cases                                                | Timeouts | Non-timeout        |
| -------- | ----------------------------------------------------------- | -------: | ------------------ |
| Windows  | 1,277                                                       |      213 | 1,064 in 196 files |
| macOS    | 16                                                          |       10 | 6 in 3 files       |
| Linux    | not measured: a push run skips the integration and E2E jobs |        — | —                  |

- **Suite-level failures** on Windows, which case counts miss:
    - `markdown-file-lint` (its `beforeAll` hook hits 10 s, skipping 25 cases);
    - `pre-push.e2e` (path spelling in a suite assertion, 9 skipped);
    - `install-script-policy` (`npm.cmd` passed to `execFile`, 3 skipped), which S10's fix covers;
    - `build-config` (a blocked unit-process launch).
- **Skips:** Windows skips 1,815 cases and macOS 1,671. The difference is platform skips plus the suite-level failures
  above.
- **Since 12-08:** 95 Windows cases cleared, almost all store suites, and 69 were deleted with their tests.
- **Timeouts** go to `test-suite-contention-hardening`, by file and case: 186 Windows cases plus the
  `markdown-file-lint` hook, and 10 macOS cases. 27 Windows cases stay here: they timed out on 12-09 but failed a
  non-timeout assertion on 12-08, so each carries a platform defect. The cases that went the other way stay here too.
  D2 says which unit owns a timeout.
- **Night to night:** at run `48514273673` (`b4ba075a72`, 2026-12-10), 1,040 of 12-09's 1,057 distinct Windows
  non-timeout failures failed again, eleven timed out and six passed. Sixteen failures were neither on a list made from
  the two earlier nights nor timeouts, twelve of them cases that had only timed out before. Only 138 of 12-09's 213
  Windows timeouts timed out again. A list can hold the first kind and not the second.

### Causes (Windows, non-timeout)

Counts are upper bounds that size the work: case-level failure messages, with the 2026-12-07 triage's per-file labels
filling gaps. They do not decide what this unit's landing must clear. The known-failures list does (D1). For it, the
spec traces each shared fix from its call to the cases it reaches, and marks every other case for the per-file queue
without diagnosing it.

| #   | Cause                                                                                                         | Cases | Files | Fix point                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------- | ----: | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | In-memory filesystem fakes keyed by POSIX paths while the code joins native paths                             |  ~199 |    11 | Adopt `fixturePath` (`__tests__/helpers/fixture-path.ts`, which tests already import)                                                                                                                                                                                                                                                                                                                   |
| S2  | POSIX fixture roots (`/project`, `/repo`) that `validateRoot` refuses on Windows                              |  ~109 |    19 | Spell each root through `path.resolve`, no new helper; `validateRoot` in `src/lib/layout/materialization.ts`                                                                                                                                                                                                                                                                                            |
| S3  | Fake `gh`/`git`/shell executables Windows cannot run or bypasses (`EINVAL`, `EFTYPE`)                         |   ~43 |     8 | One platform-runnable fake writer, replacing the fake writers in `helpers/store/native-delivery-repository.ts`, `helpers/base-advance.ts`, `helpers/session-init-wrappers.ts` and the suite helpers the spec maps                                                                                                                                                                                       |
| S3b | Review commands' `unexpected-failure` ("could not resolve exact change-request authority")                    |   ~36 |     9 | Likely downstream of S3: the real `gh` answers where the fake should; confirm after S3                                                                                                                                                                                                                                                                                                                  |
| S4  | Path spelling: Git's `C:/…` worktree listing, doubled escapes, separators                                     |   ~93 |    33 | `registersCheckout` (`__tests__/helpers/store/projection-retirement.ts`) and assertions; also the assertions that pass vacuously and the backing-pointer writes (below)                                                                                                                                                                                                                                 |
| S5  | Parent directories never created in the multi-clone fixtures (`ENOENT … src\…`)                               |   ~57 |     5 | `writeRepositoryFile` in `__tests__/helpers/base-advance.ts` finds the parent with `lastIndexOf("/")`, which a native Windows path lacks, so it skips `mkdir`; use the native `dirname`                                                                                                                                                                                                                 |
| S6  | Restricted hook subprocess exits `3221225781` (a DLL not found)                                               |    39 |     5 | `__tests__/helpers/restricted-git-path.ts`                                                                                                                                                                                                                                                                                                                                                              |
| S7  | Unreadability fixtures built with POSIX `chmod`                                                               |    34 |     3 | `__tests__/helpers/store/in-repo-fixture.ts` and two file-local fixtures                                                                                                                                                                                                                                                                                                                                |
| S8  | `EPERM` overwriting a prepared copy's linked `.git` file, every night, and `EPERM` or `EBUSY` on two removals |    18 |     4 | The linked `.git` pointer rewrite (`rewriteRequiredPath`) in `__tests__/helpers/prepared-repository.ts` (16 cases). Suspected: Git marks that file hidden on Windows, and Node cannot overwrite a hidden file with its default write flag, so a retry would not help; the two removals, with `edd3e5b5`'s cleanup half (`3ebac08b`). The mid-test rename in `store-ref-adoption-existing` goes per file |
| S9  | Filesystem limits: a newline in a filename, path length, case-insensitive directories                         |   ~43 |     8 | Per case. `check-matching` (28) creates its newline-named file on disk in shared setup; build that Git tree directly (D4). `link-skills` (unsorted `readdir`) and `vitest-controller-logic` (literal `/package` paths) are ordinary fixes, not skips                                                                                                                                                    |
| S10 | Real programs launched directly: a `.sh` script and `npm.cmd` passed to `execFile`                            |    37 |     3 | Run `validate-links.sh` through `bash`, as `integration/scripts/validate-links.test.ts` does; launch `npm.cmd` the way Node allows on Windows (`one-shot-script-entrypoints`, `root-test-forwarding`)                                                                                                                                                                                                   |
| —   | Unclassified                                                                                                  |  ~347 |    99 | Read per file in the Errand split                                                                                                                                                                                                                                                                                                                                                                       |

S4 also covers negative assertions that compare a native path with Git's raw `git worktree list --porcelain` output,
such as `missing-folder-lock-remedies.test.ts` and `linked-worktree-stale-registration.test.ts` (`c42fc517`). They pass
whatever Git lists, so they prove nothing on Windows. The spec selects them from source and moves each to the
resolved-path comparison (`toForwardSlash` or `registersCheckout`). The two `store-ref-push-listing` cases that fail on
a lock refusal are not spelling and go per file.

S4 also takes the backing-pointer writes: every fixture that writes `storage.backing_repository` as
`JSON.stringify(path)`, a JSON-escaped path in double quotes, such as `helpers/store/follow.ts` and
`store-ref-follow-copy-handoff.test.ts`. `parseArcConfig` (`src/lib/config/index.ts`) strips the quotes and keeps the
escapes, so the path reads back with doubled backslashes. The fixtures write the pointer single-quoted, as
`writeBackingRepository` (`src/lib/config/status-reader.ts`) does.

The shared helper fixes, the single fake writer (S3) included, are tactical fixture choices: ADR `none`.

S1 rests on the fakes themselves: `readiness.test.ts`, the largest, keys its fake on `ROOT = "/tree"` and `/`-joined
segments, while `readiness.ts` resolves native paths.

macOS has six non-timeout cases: case-insensitive archive directories (`store-lifecycle-storage`, 4), an undecodable
ref name (`store-ref-invalid-name-reads`, 1) and one new case in `store-session-personal-reconcile.e2e`.

**Product defect candidates** are captured and ranked, not folded:

- `parseArcConfig` reads a hand-written double-quoted Windows path with doubled backslashes: personal Errand capture
  `574bc228` asks whether it should unescape, refuse or keep the shell's reading. The failing cases are this unit's
  (S4).
- ARC's hooks under the pre-commit framework on Windows: the framework resolves the hook script's `#!/bin/bash`
  literally ("Executable `/bin/bash` not found"), personal Errand capture `29085403`. The eight cases that record that
  text are listed under the capture (D9): four in `hook-manager-commit.e2e`, two in `hook-manager-push.e2e`, and one
  each in `hook-manager-fixers.e2e` and `hook-manager-partial-staging.e2e`. The two repaired-push cases in
  `hook-manager-push.e2e` do not record it, so they stay unclassified.
- This repository's lint script: `executeLinter` (`src/scripts/lint-markdown-worktree.ts`) starts
  `markdownlint-cli2.cmd` without a shell, which Node refuses on Windows (`spawn EINVAL`), personal Errand capture
  `0b1516d6`. `markdown-selection-recipes` runs the repository's real check declaration, so no fixture clears it. Its
  one case covers three checks, and the capture breaks only the Markdown lint one, so this unit splits the case by check
  and lists that part under the capture (D9).
- `c42fc517`'s relative skill link written as `..\..\.arc\…` (`provisioning-runtime`), and `constitution.test.ts`'s
  `.arc\system\rules\…` path. The Errand that takes each file decides first whether the product or the test is wrong,
  and captures a product defect before fixing anything.

The cutover-copy candidate (`f2b344d1`) is moot here: `ce21133700` removed the cutover-window tooling and its tests.

## Shape of the work

The Owner set it on 2026-12-07: shared fixes first, then the per-file work as Errands in parallel on disjoint file
sets.

1. **The known-failures list and its check** (§ The known-failures list), then the **shared fixes,** ordered by cases
   cleared per helper changed: S1, S2, S3 (then re-read S3b), S10, S4's helper and assertion fixes, S5, S6, S7, S8. Each
   fix touches its helper and its adopting files, and removes the entries it clears.
   - **`naming-conventions`:** neither unit waits for the other. Whichever lands second merges `main` in and resolves
     any conflict there, listed tests the sweep renames included. If that is this unit, its landing run is at the merged
     head (D1).
2. **Re-measure** at the first complete nightly containing the merge (§ Evidence). The queue's first Errand owns it: it
   diagnoses the entries still marked for the per-file queue, once, after the shared fixes have cleared their part, and
   cuts them into Errands.
3. **Per-file Errands** on disjoint file sets:
   - **Overlap check:** the Errand workflow's own, at launch. It advises and does not block: whichever change lands
     second merges `main` in.
   - **Review-area files** are fixed now unless `review-orchestration-right-sizing`'s build deletes the test outright.
     A test that build rewrites carries the fix with it. Holding them would keep Windows `main` red until that build
     lands, weeks out.
   - **Errand or unit:** each set takes the existing Errand-or-unit test at the cut. A set that needs recorded design
     becomes a unit through `project-manager.ARC`, and its entries stay on the list until that unit clears them.
   - **Who runs them:** see D8.
   - **Proof per Errand:** a named-file portability run on its own file set (`portability_files`, sharded by #1493),
     with the entries it clears removed in the same change. Only the queue's last Errand waits on the nightly, for D3's
     three green nights.
   - **Product defects** found in a file are captured, their entries move to the capture, and the Errand fixes only what
     the test owns.
4. **S9** gets a decision per case: fix the fixture where Windows can represent the case, or name a platform skip with
   its reason (see D4).

Inbound items folded into this shape:

- the fixture captures `c42fc517` and `edec6112`;
- `3ebac08b`, the cleanup half of `test-suite-contention-hardening`'s `edd3e5b5`, in S8 (Owner, 7:27 am CT 2026-12-09);
- the held Windows Errands the nightly now covers: `f6d044f8` (`unit/init.test.ts`, in S2), `7c4b7dde` (`errand.e2e`'s
  fake `gh`, in S3) and `ff895b95` (the anchored E2E files).

The other held Windows Errands are product changes that no failing nightly case covers, so they stay in the ranking.

### Overlap (2026-12-09)

- **Open code branches:** PR #1493 (`portability-verdict`), the only one touching a failing file, merged on 2026-12-09.
- **`naming-conventions`:** Active. Its rename sweep changes a dozen shared-cause test files, a few renamed lines in
  each, so a few small conflicts are likely. Neither unit waits (step 1).
- **`review-orchestration-right-sizing`:** its Part 1 rewrites or deletes the tests that assert Candidate state on
  singleton and Errand paths. 42 failing files with ~297 cases are review-area suites. Its build is weeks out, so these
  are fixed now (step 3).
- **Planning branches** carry no code.

## The known-failures list

`main`'s known Windows and macOS failures live in one tracked file,
`packages/arc-framework/portability-known-failures.json`, beside `eslint-suppressions.json` and outside the published
package. A check reads every whole-suite run against it (D9).

- **An entry** is one known failure on one platform: a test, or a hook, suite or file that fails outside any test. It
  holds the platform, file, name and cause. The rules below say "case" for all of these, a listed hang included. The
  cause is a shared fix (S1–S8, S10), the per-file queue, or the ID of a capture. S3b's cases start under S3, and the
  re-read after S3 keeps or moves them; S9's are in the per-file queue. A listed test has a name of its own in its file:
  the three failing groups whose tests share one (`rename-reference-sweep`, `view/artifact`) get distinct names here.
- **Message text:** a capture's entry, and one for a failure outside any test, also holds the part of the message that
  stays the same from run to run, such as "Executable `/bin/bash` not found". Every error the entry covers must contain
  it. An entry without text covers every error its case records.
- **The rule:** the check is green only when every error in the run belongs to an entry or to a time limit. Anything
  else, and anything the check cannot read, is red. Each is read, then fixed or given an entry. On 12-10 that would have
  been sixteen cases.
- **A time limit** takes a test, hook, suite or file when the harness's own limit (the test's, a hook's or a helper's)
  is the first error it recorded, with whatever it recorded afterwards. When another error came first, it is a failure.
  On the three measured nights 128, 117 and 109 Windows timeouts recorded another error afterwards, nearly all a failed
  cleanup.
- **The evidence** is one record that each shard's own test runner writes after it closes, holding every error Vitest
  holds, in order, and the runner's own. The check reads every attempt's record, and the last attempt that ran a shard
  must have one, so an unlisted failure stays red after a passing rerun until it is read, then fixed or given an entry.
  The shard still uploads its JSON report, which `portability-verdict` and D3's skip baseline read, and the record names
  a test the same way.
- **The proof** is a test for each kind of error, showing that it turns the check red beside a listed failure. The spec
  settles the rest.
- **It reports, and stays green,** for those timeouts (D2), a listed case that passed, and an entry whose test is gone.
  Cases that flip between nights would otherwise turn it red for no new defect: six did on 12-10. Its summary also
  groups every error recorded after a time limit by its message, failed cleanups included, and names each test in a
  group: about fifteen groups a night.
- **The two timing jobs** keep their own result and have no list. A whole-suite run is green only when the check and
  both timing jobs are, whatever failed in them, a timeout included. They passed on all three measured nights.
- **An entry leaves** only in a reviewed change that shows why: a run where the case passed with its fix in place, three
  nightlies in a row where it passed without one, a platform skip D4 allows, or a deleted test.
- **A listed case that times out** in the run meant to prove its fix gets one more named-file run on the same platform,
  from a throwaway branch that raises every limit on the case tenfold, since two can be equal. A pass proves the fix and
  removes the entry. Reaching a raised limit is a hang, a defect, and the entry stays for the per-file queue. Any other
  result leaves the entry as it is. The raised limits never reach `main`.
- **An entry joins, or changes cause,** only in a reviewed change that gives the evidence. The first list takes every
  case whose latest result other than a timeout is a failure, so the straddlers both ways are on it. After this unit
  lands, a new entry needs a capture or a queued Errand behind it.

Stated limits:

- A listed case without message text can break at an earlier step than its known failure, or record a further error, and
  nobody sees it until its entry is worked. How often is unknown. It closes when the case passes, and whoever removes or
  moves an entry reads the case's current failure first.
- A second failure inside a message that an entry's text matches is excused until the entry goes. How often is unknown.
- An error that a test records after a time limit does not turn the check red until the limit stops firing, which TSCH's
  limits bring. The summary shows it, and D3 has it read.
- A listed test that another branch renames shows the next night as one unlisted failure and one entry whose test is
  gone. It costs that night's reader one edit.

## Evidence

Which run proves what.

- **This unit's landing (D1):** a whole-suite pair dispatch at the pull request's head (`run_full_portability_pair`),
  read by the check. It is a measurement run and attests nothing for verification.
- **The re-measure:** the first complete nightly containing the merge, read by the check and the queue's first Errand.
- **A per-file Errand's fix:** its own named-file run (`portability_files`).
- **Linux:** a passing `ci.yml` dispatch at the nightly's head with `portability_store_full` set and no diagnostic
  input. That input runs every store suite whatever ref the dispatch uses; without it, a ref other than `main` can leave
  out the three burst suites. A push run skips the integration and E2E jobs, and `ci.yml`'s own schedule runs only on
  Mondays. Linux has no list. That dispatch skips `store-ref-timing` and `store-ref-projection-timing`, so both must
  also pass on Linux with `ARC_STORE_BURSTS=1` at the last of D3's three heads. The verification Errand runs them,
  unless `store-cross-call-sharing`'s Linux leg has already passed them there.

## Decisions

Settled by the Owner on 2026-12-09 (7:32 am CT), as recommended.

- **D1 — Delivery shape.** This unit's pull request carries the known-failures list, its check and the shared fixes. It
  lands once a whole-suite pair run at its head is green, as § The known-failures list defines it, no entry names a
  shared fix, and no failed cleanup of a prepared copy follows a time limit in that run (S8). The per-file Errands then
  run as a queue, which the queue's first Errand writes at the re-measure. The queue's last item is a verification
  Errand that confirms D3's criterion.
    - The gain: a change of a few thousand lines lands early, and the Errands start sooner. The cost: the unit closes
      before `main` is green, so the queue carries the end goal.
    - Set aside: keeping the unit Active until every Errand lands, with its own pull request last. That costs a
      long-held checkout and a branch with little of its own content.
    - Also set aside: one pull request for everything. It reverses the parallel split, and its forecast passes the size
      mark.
    - ADR: `none`, a temporary delivery choice for this unit.
- **D2 — Who owns a timeout.** TSCH does. A timeout never clears this unit's work: a case on the list keeps its entry
  until it passes, so this unit proves its fix before the timeout is TSCH's alone. ADR: `none`, a temporary boundary
  between two units.
    - **The check only reports timeouts** through D3's three nights. Counting them is the verification Errand's last
      change, after those nights and once TSCH's derived limits have landed. From then on a timeout is red unless its
      case is listed as a hang. If TSCH has not landed by then, the Errand leaves the change as a personal Errand
      capture that waits on TSCH. Until it is made, a new timeout shows in the nightly's summary and does not turn it
      red.
    - The two rules below were agreed with TSCH and approved by the Owner at 8:11 am CT.
    - **Hangs come here.** `test-suite-contention-hardening`'s build runs the nightly once with every limit lifted by a
      large factor. A handed-over case that still does not finish is a hang, a defect, and joins this unit's scope with
      an entry on the list. It goes to this unit's inbound list while the unit is open, to the per-file Errand queue
      after it lands, and to a personal capture ranked by `project-manager.ARC` once the verification Errand has closed.
      Before a case is routed here as a hang, the run names the timer that ended it: the case limit, a helper's process
      limit, or the shard's 150-minute cap. `local-vitest-related`'s 13 cases are the likely first: they end at exactly
      90 s on Windows, where macOS runs them in about 8 s. They stay with TSCH until that run (agreed with TSCH, 7:57 am
      CT 2026-12-09).
    - **Deadlines under load go back.** A failure whose cause is a product deadline under load, such as the 120 s sync
      deadline the twenty-clone burst cases can reach (`cc741dc1`), goes to TSCH even when its message is not a timeout,
      with its entry under that ID. TSCH's draft holds the fix and where that load stays covered. Nothing is lost now:
      those cases passed on every measured night.
- **D3 — Criteria.**
    - **Pass:** on three consecutive nightlies the run is green on a list that holds only captures D3 accepts, and a
      `ci.yml` run at each nightly's head passes on Linux, with the two timing suites there as § Evidence says. Three
      nights matches the 12-07 "steady" definition.
    - **Captures D3 accepts:** a defect in the product or in the repository's tooling, until it is fixed, and a deadline
      under load handed to TSCH (D2). As with a skip (D4), a capture covers only what its defect breaks, splitting a
      case where needed. A failure that a test change can fix holds D3 until it is fixed, whatever tracks it.
    - **Timeouts** the check reads are TSCH's and stay outside these nights (D2). A timeout in a timing job fails that
      job, and the night does not count. Before a night counts, the verification Errand reads each group of errors the
      summary shows after a time limit. The failed cleanups of prepared copies (`3ebac08b`, about half of the failed
      cleanups on Windows) must be gone, since S8 fixes them. Any other group is shown to come from the limit, or gets
      an entry or a capture, under the same rule as any other failure.
    - **Skips**, meaning tests that a platform skips or filters out before they are collected, are compared by test
      name, not by total, with run `48270535003`, leaving out the 37 Windows tests it skipped only because their suite
      failed, and with the other platform's tests on the same night, which shows a newer test that one platform filters
      out. Every test skipped since is one D4 names, or is read again before the night counts. That run's full reports
      are kept with the measurement evidence, since GitHub drops them after 90 days.
    - **Proof:** the nightly run IDs, the list at their heads, and the Linux runs, the timing suites' included.
    - ADR: `none`, this unit's own success criteria.
- **D4 — Platform skips** only where the filesystem cannot represent the case (a newline in a filename, case-only
  directory names), each named with its reason. Filtering a case out by platform counts as a skip. For unreadability
  (S7), the fixture denies read access with an ACL (`icacls /deny`), so ARC's unreadable-record handling runs on
  Windows. The spec's `desktop-windows` probe shows three things under the runner's user: a file-read denial, a
  directory-listing denial, and that cleanup removes the deny entry, which a POSIX `chmod` restore does not. A case
  takes a named platform skip with its reason only when the denial also fails on the hosted runner. A skip covers only
  the assertion the platform cannot run, splitting a case where needed. Where the file on disk is incidental, as in
  `check-matching`, the fixture builds the Git tree directly with `git mktree -z`, as `helpers/store/ref-plant.ts` does.
  Set aside: skipping S7 on Windows, which leaves that handling untested on the platform Gate A adopts. ADR: `none`, a
  tactical test-fixture choice, stated in each fixture.
- **D5 — Keeping it green** composes what exists:
    - the nightly and its check, which stays after this unit: a new non-timeout failure in a case the list does not hold
      turns the nightly red the night it lands, unless it follows a time limit, when the summary shows it;
    - the phase-close platform dispatch that `portability-verdict` (#1493) scripts;
    - once `main` is green, few of a dispatch's red cases match a failure on `main`, so the attribution procedure in
      `DEV-RULES.PROJECT` § Platform feedback at phase close keeps its conditions and takes less work to run.
    - Set aside: the whole suite on Windows and macOS for every pull request, about an hour of hosted shards per run.
      Relevance-gated pre-merge platform signal belongs to `ci-tiered-portability-gating` (provisional), whose Purpose
      holds it; § Scope boundary states the loss until then.
    - ADR: covered by D9's, which records what the nightly's result means.
- **D6 — The draft's other facets.**
    - **Supply-chain pinning** is done: every workflow pins its actions to commit SHAs.
    - **`783150ee`** (a review and merge path for app-authored dependency-update pull requests) goes to the new
      provisional stub `dependency-update-review-path` (P3), since no unit's decisions cover it. Meanwhile Dependabot
      opens a monthly grouped pull request for the pinned actions (`.github/dependabot.yml`; #1215 was one), which
      merges by the Owner's hand in the host UI, outside ARC's review and records. That returns when the stub is built.
    - **The module-graph gate** (`madge --circular`) goes to an Errand capture. Until it runs, an import cycle can pass
      every gate, as today. Its first step counts the existing cycles, and that count decides whether it stays an Errand
      or becomes a unit.
    - ADR: `none`, routing rather than design.
- **D7 — One unit,** `Class: Heavy`.
    - It covers one concern, a whole suite that holds on every platform, with one measurement.
    - Its own change set under D1 is forecast at a few thousand lines, below the 10,000-line mark.
    - The per-file work is a queue of Errands, not a cut.
    - ADR: `none`, a planning boundary.
- **D8 — Who runs the per-file Errands.** As `project-manager.ARC` recommended (Owner, 7:58 am CT 2026-12-09):
    - the Codex runner takes the fixture-only file sets, once each Errand names its cause and the fix pattern the shared
      helpers set;
    - `guidance.ARC` takes the store suites (38 files, ~198 cases, outside the Codex runner's charter). Its own queue
      drains before these Errands can start. A set that needs a design call is not an Errand (step 3);
    - `primary.ARC` takes none, so its queue (`store-replay-linear`, then the rebuild and lease renewal) is not
      delayed;
    - unclassified sets qualify for the Codex runner only after the re-measure classifies them;
    - ADR: `none`, a staffing choice.
- **D9 — Known failures are listed, and the nightly is read against the list** (Owner, 8:03 am CT 2026-12-10). § The
  known-failures list states the rules.
    - **Why:** today a new failure hides among about 1,280 known ones. With the list, the nightly's result says whether
      `main` has a failing case nobody has recorded, and every deferral is a line in a reviewed diff.
    - **Prior art:** Chromium's and web-platform-tests' expectation files, LLVM's `XFAIL`, and ESLint's suppressions
      file, which this repository already uses.
    - **Composes** the repository's own test runner, whose `executeVitestSelection` (`src/lib/vitest-execution.ts`)
      already has a step after it closes, when Vitest still holds every test, suite, file and unhandled error. Vitest's
      JSON report keeps only a file's first error and no suite's. The check keys a result by platform, file and full
      test name, as `caseKey` (`src/lib/portability-verdict/reports.ts`) does. No established Vitest tool was found that
      does this.
    - **What changes around it:** a shard no longer fails its job for a failing test, and the check decides the shards'
      result. The two timing jobs keep theirs. The run's summary gives the totals for failures, timeouts and entries, so
      a green run never reads as a suite with no failures. `DEV-RULES.PROJECT` § Test execution, which says a completed
      run's conclusion records whether its commit passes, changes in the same pull request, through the rule files'
      owner as `IN-FORCE.md` names it then.
    - **Set aside:** Vitest's `test.fails` or a skip in each failing test, which edits about 200 files that the fixes
      then edit again, and a skip gives no signal at all. Turning red when a listed case passes, as LLVM does, which the
      cases that flip would trip most nights.
    - ADR: a new one, delivered by this unit: known platform failures are listed, and what the nightly's result means.

## Inbound dispositions

The Owner's pass, 2026-12-09 (7:58 am CT). The list is empty after it.

| Entry      | Outcome                                  | Where, or why                                                                                                                                                                                                                                   |
| ---------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dd1238b4` | fold                                     | Purpose, Measurement, Scope boundary                                                                                                                                                                                                            |
| `3fefa06d` | fold                                     | Measurement, Causes                                                                                                                                                                                                                             |
| `44031bd6` | fold                                     | Shape of the work                                                                                                                                                                                                                               |
| `c42fc517` | fold; two parts dismissed; one step cut  | S4, S7, S3 and the product-defect candidates. Dismissed as resolved: `locus-release` and `user.test.ts` pass at `48270535003`. Cut: adding each fixed suite to `PORTABILITY_SUITES`, since the nightly runs every suite on both platforms (D5). |
| `edec6112` | fold; one step cut                       | S4 (8 cases fail at `48270535003`). Cut: the same `PORTABILITY_SUITES` step.                                                                                                                                                                    |
| `3ebac08b` | fold; one half dismissed                 | S8: the `arc-prepared-copy-*` cleanup after a timeout. Dismissed: the `decompose-v3-repository-plan` half, since `2c62a406d8` deleted that test                                                                                                 |
| `783150ee` | new-stub `dependency-update-review-path` | No unit's decisions cover a review path for app-authored pull requests; `host-policy-evidence` decides branch-rule reads, a neighbor only. Provisional, P3; the entry moved to its inbound list.                                                |

The draft's module-graph facet went to the personal inbox as Errand capture `6d032d12` (D6).

## Unknowns and Assumptions

| Unknown                                                                     | Resolved by                             | When                   |
| --------------------------------------------------------------------------- | --------------------------------------- | ---------------------- |
| Whether S3b is downstream of S3                                             | This unit                               | After S3, a routed run |
| Which failing review-area tests RORS's Part 1 deletes outright              | This unit, reading that spec's Part 1   | Spec                   |
| Which cases each shared fix reaches                                         | This unit, from the call that fails     | Spec                   |
| Whether an ACL gives S7 a file denial, a listing denial and a clean restore | This unit, by a `desktop-windows` probe | Spec                   |
| Whether the hidden attribute causes S8's 16 `.git` write failures           | This unit, by a `desktop-windows` probe | Spec                   |
| The ~347 unclassified cases                                                 | This unit's first Errand, per file      | The re-measure         |

Assumption: the nightly's Windows and macOS images stay as they are (`windows-latest`, `macos-latest`). An image
change can add or clear failures; the three-night criterion reads that as a new measurement.

## Scope boundary (Won't Do)

Each item routed out names a receiver that holds it, what the project loses meanwhile, and when it returns. Two earlier
facets have also left the unit, the dependency-update review path and the module-graph gate (D6), and supply-chain
pinning was delivered before it opened.

- **Timeouts** → `test-suite-contention-hardening`, which plans from the residue by file and case and holds it in scope.
  Loss: a new timeout does not turn the nightly red, and a timeout can hide another failure, as twelve did before 12-10.
  The signal returns with D2's change to the check, after TSCH lands. A case its lifted-limit run shows hung comes back
  here (D2).
- **Product defects** found in tests → captured and ranked by `project-manager.ARC`, never folded into a fixture fix.
  Loss: their cases stay failing, listed under their capture. They return when each capture runs.
- **Relevance-gated pre-merge platform signal** → `ci-tiered-portability-gating` (provisional), whose Purpose holds it
  (D5). Loss: no automatic Windows or macOS signal before merge, as today, so phase-close dispatches stay manual and a
  regression they miss first shows in the nightly. It returns when that unit delivers it. Whole-suite platform runs on
  every pull request are set aside, not routed.
- **The timing suites' Linux leg** (`portability-timing`, `full-portability-timing`) → `store-cross-call-sharing`, which
  adds it. This unit does not touch those jobs. Loss: no Linux timing signal until that unit lands it, when it returns.

## Continuity

- **Resolved:**
    - the re-measure at `48270535003`;
    - the timeout hand-off to `test-suite-contention-hardening`, and the straddler and `edd3e5b5` boundaries with it;
    - the cause map S1–S10 with its fix points;
    - the overlap read;
    - D1–D7 (Owner, 7:32 am CT 2026-12-09) and D8 (7:58 am CT), with D1–D5 recast on 2026-12-10 for D9;
    - the inbound pass, with the list empty;
    - the design review's first loop: pass 1's 22 findings fixed (Owner, 8:36 am CT 2026-12-09), then three fix checks
      (7:23, 7:43 and 7:56 am CT 2026-12-10), the last ending in a return to shaping;
    - how a failing case is tracked and settled: the known-failures list (D9; Owner, 8:03 am CT 2026-12-10);
    - the fresh loop's first pass: 16 findings fixed (Owner, 8:38 am CT 2026-12-10), and its fix check: seven fixed,
      three left to the build and one rejected (Owner, 10:36 am CT);
    - its second pass: the check's rule rewritten, 11 findings fixed and two left to the build (Owner, 11:41 am CT
      2026-12-10), and its fix check: four fixed, two left to the build and one not supported (Owner, 11:57 am CT);
    - its third and last full pass: five fixed and two left to the build (Owner, 12:16 pm CT 2026-12-10), and its fix
      check: three fixed and three accepted, where the Owner stopped the review (12:54 pm CT).
- **Open:** none for the draft. The unknowns above resolve at spec or at the Errand cut.
- **Next:** create-spec.
- **Dropped in this rewrite:** the 2026-06-27 matrix-generalization plan, which #1452's nightly delivered, and the
  pinning facet's approach text, since the pins landed. Facets 2 and 3 move to D6.
