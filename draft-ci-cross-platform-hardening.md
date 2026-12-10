# Draft: CI cross-platform hardening — the whole-suite shake-out

- **Cohort:** `architecture-remediation`, a theme bucket of independent CLI and codebase-health units.
- **Origin:** [internal]. Assembled 2026-06-27 from three CI and gate-hardening captures. Re-scoped 2026-12-07 to the
  whole-suite Windows and macOS shake-out (`dd1238b4`, `3fefa06d`, `44031bd6`).
- **Purpose:** Make `main`'s whole suite pass on Linux, Windows and macOS by fixing its non-timeout failures, so
  sessions stop working around red platform runs. This unit raises no time limit. Limits move only through
  `test-suite-contention-hardening`'s derivation from measured hosted durations (Owner, 7:20 am CT 2026-12-09). The
  whole-suite run on the hosted pair, nightly or dispatched, is both the measurement and the proof (§ Evidence). Fix the
  shared test causes first, then the per-file remainder in parallel, and capture any product defect the failures expose
  instead of folding it into a fixture fix.

- **State:** maturing. Re-measured at the 2026-12-09 nightly. The shape follows the Owner's 2026-12-07 split, and the
  Owner settled D1–D7 on 2026-12-09 (7:32 am CT), D8 at 7:58 am CT, and D2's two rules with TSCH at 8:11 am CT. The
  design review's first loop ended at 7:56 am CT on 2026-12-10 with a return to shaping for one part, how a case is
  settled (§ Evidence), which the Owner settled then. A fresh review follows.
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
(#1487) and comes after `cutover-tracked-state-removal` (#1461) and #1462. Each platform ran 41,347 cases, compared
case by case with run `48028489830` (`3803f2b580`, 2026-12-08). A timeout is a vitest case or hook limit, which the
report records as `STACK_TRACE_ERROR`, or a helper's own process limit (`runScript`, CLI invocation, writer).

| Platform | Failed cases                                                | Timeouts | Non-timeout        | Also failed 12-08 |
| -------- | ----------------------------------------------------------- | -------: | ------------------ | ----------------: |
| Windows  | 1,277 in 238 files                                          |      213 | 1,064 in 196 files |         all but 4 |
| macOS    | 16 in 8 files                                               |       10 | 6 in 3 files       |         all but 1 |
| Linux    | not measured: a push run skips the integration and E2E jobs |        — | —                  |                 — |

- **Suite-level failures** on Windows, which case counts miss:
    - `markdown-file-lint` (its `beforeAll` hook hits 10 s, skipping 25 cases);
    - `pre-push.e2e` (path spelling in a suite assertion, 9 skipped);
    - `install-script-policy` (`npm.cmd` passed to `execFile`, 3 skipped), which S10's fix covers;
    - `build-config` (a blocked unit-process launch).
- **Skips:** Windows skips 1,814 cases and macOS 1,670. The difference is platform skips plus the suite-level failures
  above.
- **Since 12-08:** 95 Windows cases cleared, almost all store suites, and 69 were deleted with their tests.
- **Timeouts** go to `test-suite-contention-hardening`, by file and case: 186 Windows cases plus the
  `markdown-file-lint` hook, and 10 macOS cases. 27 Windows cases stay here: they timed out on 12-09 but failed a
  non-timeout assertion on 12-08, so each carries a platform defect. The cases that went the other way stay here too.
  D2 says which unit owns a timeout.

### Causes (Windows, non-timeout)

Counts are upper bounds that size the work: case-level failure messages, with the 2026-12-07 triage's per-file labels
filling gaps. Neither a bucket here nor the per-case list kept with the measurement evidence decides what this unit's
landing must settle. § What settles a case does.

| #   | Cause                                                                                      | Cases | Files | Fix point                                                                                                                                                                                                                                                   |
| --- | ------------------------------------------------------------------------------------------ | ----: | ----: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | In-memory filesystem fakes keyed by POSIX paths while the code joins native paths          |  ~199 |    11 | Adopt `fixturePath` (`__tests__/helpers/fixture-path.ts`, which tests already import)                                                                                                                                                                       |
| S2  | POSIX fixture roots (`/project`, `/repo`) that `validateRoot` refuses on Windows           |  ~109 |    19 | Spell each root through `path.resolve`, no new helper; `validateRoot` in `src/lib/layout/materialization.ts`                                                                                                                                                |
| S3  | Fake `gh`/`git`/shell executables Windows cannot run or bypasses (`EINVAL`, `EFTYPE`)      |   ~43 |     8 | One platform-runnable fake writer, replacing the fake writers in `helpers/store/native-delivery-repository.ts`, `helpers/store/native-hosted-refusal.ts`, `helpers/base-advance.ts`, `helpers/session-init-wrappers.ts` and the suite helpers the spec maps |
| S3b | Review commands' `unexpected-failure` ("could not resolve exact change-request authority") |   ~36 |     9 | Likely downstream of S3: the real `gh` answers where the fake should; confirm after S3                                                                                                                                                                      |
| S4  | Path spelling: Git's `C:/…` worktree listing, doubled escapes, separators                  |   ~93 |    33 | `registersCheckout` (`__tests__/helpers/store/projection-retirement.ts`) and assertions; also the assertions that pass vacuously and the backing-pointer writes (below)                                                                                     |
| S5  | Parent directories never created in the multi-clone fixtures (`ENOENT … src\…`)            |   ~57 |     5 | `writeRepositoryFile` in `__tests__/helpers/base-advance.ts` finds the parent with `lastIndexOf("/")`, which a native Windows path lacks, so it skips `mkdir`; use the native `dirname`                                                                     |
| S6  | Restricted hook subprocess exits `3221225781` (a DLL not found)                            |    39 |     5 | `__tests__/helpers/restricted-git-path.ts`                                                                                                                                                                                                                  |
| S7  | Unreadability fixtures built with POSIX `chmod`                                            |    34 |     3 | `__tests__/helpers/store/in-repo-fixture.ts` and two file-local fixtures                                                                                                                                                                                    |
| S8  | File locks (`EPERM`, `EBUSY`) on a prepared copy's linked `.git` files and on removal      |    18 |     4 | The linked `.git` pointer rewrite in `__tests__/helpers/prepared-repository.ts` (16 cases); the two removals, with `edd3e5b5`'s cleanup half (`3ebac08b`). The mid-test rename in `store-ref-adoption-existing` goes per file                               |
| S9  | Filesystem limits: a newline in a filename, path length, case-insensitive directories      |   ~43 |     8 | Per case. `check-matching` (28) creates its newline-named file in shared setup; move it to the tests that need it. `link-skills` (unsorted `readdir`) and `vitest-controller-logic` (literal `/package` paths) are ordinary fixes, not skips                |
| S10 | Real programs launched directly: a `.sh` script and `npm.cmd` passed to `execFile`         |    37 |     3 | Run `validate-links.sh` through `bash`, as `integration/scripts/validate-links.test.ts` does; launch `npm.cmd` the way Node allows on Windows (`one-shot-script-entrypoints`, `root-test-forwarding`)                                                       |
| —   | Unclassified                                                                               |  ~347 |    99 | Read per file in the Errand split                                                                                                                                                                                                                           |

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
  text are excluded by the capture (D3): four in `hook-manager-commit.e2e`, two in `hook-manager-push.e2e`, and one each
  in `hook-manager-fixers.e2e` and `hook-manager-partial-staging.e2e`. The two repaired-push cases in
  `hook-manager-push.e2e` do not record it, so they stay unclassified.
- This repository's lint script: `executeLinter` (`src/scripts/lint-markdown-worktree.ts`) starts `markdownlint-cli2.cmd`
  without a shell, which Node refuses on Windows (`spawn EINVAL`), personal Errand capture `0b1516d6`.
  `markdown-selection-recipes` runs the repository's real check declaration, so no fixture clears its case, which is
  excluded by that capture (D3).
- `c42fc517`'s relative skill link written as `..\..\.arc\…` (`provisioning-runtime`), and `constitution.test.ts`'s
  `.arc\system\rules\…` path. The Errand that takes each file decides first whether the product or the test is wrong,
  and captures a product defect before fixing anything.

The cutover-copy candidate (`f2b344d1`) is moot here: `ce21133700` removed the cutover-window tooling and its tests.

## Shape of the work

The Owner set it on 2026-12-07: shared fixes first, then the per-file work as Errands in parallel on disjoint file
sets.

1. **Shared fixes,** ordered by cases cleared per helper changed: S1, S2, S3 (then re-read S3b), S10, S4's helper and
   assertion fixes, S5, S6, S7, S8. Each fix touches its helper and its adopting files only.
   - **`naming-conventions`:** neither unit waits for the other. Whichever lands second merges `main` in and resolves any
     conflict there. If that is this unit, its landing run is at the merged head (D1).
2. **Re-measure** at the first complete nightly containing the merge (§ Evidence). The queue's first Errand owns it:
   it classifies the unclassified remainder per file, since the shared fixes will clear part of it, and turns any
   shared-cause case still failing into a per-file Errand.
3. **Per-file Errands** on disjoint file sets:
   - **Overlap check:** the Errand workflow's own, at launch. It advises and does not block: whichever change lands
     second merges `main` in.
   - **Review-area files** are fixed now unless `review-orchestration-right-sizing`'s build deletes the test outright.
     A test that build rewrites carries the fix with it. Holding them would keep Windows `main` red until that build
     lands, weeks out.
   - **Errand or unit:** each set takes the existing Errand-or-unit test at the cut. A set that needs recorded design
     becomes a unit through `project-manager.ARC`, and its cases stay on the verification Errand's list.
   - **Who runs them:** see D8.
   - **Proof per Errand:** a named-file portability run on its own file set (`portability_files`, sharded by #1493).
     Only the queue's last Errand waits on the nightly, for D3's three green nights.
   - **Product defects** found in a file are captured, and the Errand fixes only what the test owns.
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
- **`naming-conventions`:** Active. Its rename sweep changes a dozen shared-cause test files, a few renamed lines in each,
  so a few small conflicts are likely. Neither unit waits (step 1).
- **`review-orchestration-right-sizing`:** its Part 1 rewrites or deletes the tests that assert Candidate state on
  singleton and Errand paths. 42 failing files with ~297 cases are review-area suites. Its build is weeks out, so these
  are fixed now (step 3).
- **Planning branches** carry no code.

## Evidence

Which run proves what, and what each result does to a case.

- **This unit's landing (D1):** a whole-suite pair dispatch at the pull request's head (`run_full_portability_pair`),
  from which the landing list below is settled. It is a measurement run and attests nothing for verification.
- **The re-measure:** the first complete nightly containing the merge, read by the queue's first Errand.
- **A per-file Errand's fix:** its own named-file run (`portability_files`).
- **Linux:** a `ci.yml` dispatch at the nightly's head with no diagnostic inputs, its integration and E2E jobs passing.
  A push run skips both, and `ci.yml`'s own schedule runs only on Mondays.

### What settles a case

A case is one test on one platform; tests that share a name are read as a group. **This unit's cases** are:

- every non-timeout failure on either measured night that the suite still runs, so the straddlers both ways, and any that
  a later nightly adds before D3 is met;
- every suite that failed before its cases ran, other than on a timeout;
- any hang TSCH returns (D2).

The **landing list** is the cases whose failing call reaches what a shared fix changes (S1–S8 and S10). The spec builds it
from source. S3b's cases join it if the re-read after S3 shows they follow from S3. This unit lands once every case on the
list is settled (D1). The other cases go to the per-file queue, and D3 is met only once every case is settled.

| A run shows                      | What happens to the case                                                                                                                                              |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| It passes                        | Settled                                                                                                                                                               |
| It takes a skip D3 allows        | Settled, with the skip named                                                                                                                                          |
| It fails on a shared fix's cause | Fixed in this unit's pull request before it lands; once landed, by a per-file Errand                                                                                  |
| It fails on another cause        | Goes to the per-file queue, unless D3 excludes it: a captured defect, or a deadline under load that goes to TSCH                                                      |
| It times out                     | Rerun alone with the limit that ended it lifted for that run only, and read by this table. A pass proves the fix and settles the case here, and the timeout is TSCH's |
| It does not finish even then     | A hang, so a defect: goes to the per-file queue                                                                                                                       |
| Anything else                    | Read again before it counts                                                                                                                                           |

On the landing list, a case that goes to the queue or is excluded no longer holds this unit's landing; it stays this
unit's case until the queue settles it. The lifted limit is never committed, so this unit still raises no limit. Each such
rerun costs one named-file run. The spec sets how each kind of run is read and how the lifted rerun is made.

## Decisions

Settled by the Owner on 2026-12-09 (7:32 am CT), as recommended.

- **D1 — Delivery shape.** This unit's pull request carries the shared fixes. It lands on a whole-suite pair run at its
  head that settles the landing list (§ Evidence). The per-file Errands then run as a queue, which the queue's first
  Errand writes at the re-measure. The queue's last item is a verification Errand that confirms D3's criterion.
    - The gain: a change of a few thousand lines lands early, and the Errands start sooner. The cost: the unit closes
      before `main` is green, so the queue carries the end goal.
    - Set aside: keeping the unit Active until every Errand lands, with its own pull request last. That costs a
      long-held checkout and a branch with little of its own content.
    - Also set aside: one pull request for everything. It reverses the parallel split, and its forecast passes the size
      mark.
    - ADR: `none`, a temporary delivery choice for this unit.
- **D2 — Who owns a timeout.** TSCH does, unless the case is this unit's (§ What settles a case). There this unit proves
  its fix first, by the lifted rerun, and then hands the timeout over (Owner, 7:56 am CT 2026-12-10). ADR: `none`, a
  temporary boundary between two units.
    - The two rules below were agreed with TSCH and approved by the Owner at 8:11 am CT.
    - **Hangs come here.** `test-suite-contention-hardening`'s build runs the nightly once with every limit lifted by a
      large factor. A handed-over case that still does not finish is a hang, a defect, and joins this unit's scope: its
      inbound list while this unit is open, the per-file Errand queue after it lands, and a personal capture ranked by
      `project-manager.ARC` once the verification Errand has closed. Before a case is routed here as a hang, the run
      names the timer that ended it: the case limit, a helper's process limit, or the shard's 150-minute cap.
      `local-vitest-related`'s 13 cases are the likely first: they end at exactly 90 s on Windows, where macOS runs them
      in about 8 s. They stay with TSCH until that run (agreed with TSCH, 7:57 am CT 2026-12-09).
    - **Deadlines under load go back.** A failure whose cause is a product deadline under load, such as the 120 s sync
      deadline the twenty-clone burst cases can reach (`cc741dc1`), goes to TSCH even when its message is not a timeout.
      TSCH's draft holds the fix and where that load stays covered. Nothing is lost now: those cases passed on both
      measured nights.
- **D3 — Criteria.**
    - **Pass:** on three consecutive nightlies, Windows and macOS have zero non-timeout failures and zero suite-level
      failures outside the exclusions, a `ci.yml` run at each nightly's head passes on Linux, and every one of this
      unit's cases is settled (§ Evidence). Three nights matches the 12-07 "steady" definition.
    - **Exclusions:** timeouts TSCH owns (D2), a hook timeout with the file and cases it took down included; the failures
      handed back to TSCH as deadlines under load (D2); and the cases of each captured defect, listed by capture until
      that defect is fixed. A case is excluded only while its recorded failure text is the excluded failure's own; with
      other text it is read again (§ Evidence). Stated limit: while a captured defect stands, its failing assertion can
      hide a later regression in the same case; how often is unknown, and it closes when the capture is fixed. Hangs TSCH
      routes here count once routed (D2; the Owner, 8:11 am CT).
    - **Skips:** the platform-skip count changes only by the skips S9 names and any S7 skip D4's probe forces.
    - **Proof:** the nightly run IDs and the Linux runs at their heads.
    - **This unit's own landing:** the landing list settled from a whole-suite pair run at its head (D1).
    - ADR: `none`, this unit's own success criteria.
- **D4 — Platform skips** only where the filesystem cannot represent the case (a newline in a filename, case-only
  directory names), each named with its reason. For unreadability (S7), the fixture denies read access with an ACL
  (`icacls /deny`), so ARC's unreadable-record handling runs on Windows. The spec's `desktop-windows` probe shows three
  things under the runner's user: a file-read denial, a directory-listing denial, and that cleanup removes the deny
  entry, which a POSIX `chmod` restore does not. A case whose denial the probe cannot produce takes a named platform
  skip with its reason. Set aside: skipping S7 on Windows, which leaves that handling untested on the platform Gate A
  adopts. ADR: `none`, a tactical test-fixture choice, stated in each fixture.
- **D5 — Keeping it green** composes what exists:
    - the nightly, plus the phase-close platform dispatch that `portability-verdict` (#1493) scripts;
    - once `main` is green, few of a dispatch's red cases match a failure on `main`, so the attribution procedure in
      `DEV-RULES.PROJECT` § Platform feedback at phase close keeps its conditions and takes less work to run.
    - Set aside: the whole suite on Windows and macOS for every pull request, about an hour of hosted shards per run.
      Relevance-gated pre-merge platform signal belongs to `ci-tiered-portability-gating` (provisional), whose Purpose
      holds it; § Scope boundary states the loss until then.
    - ADR: `none`. It keeps the posture #1452 set and changes no structure or contract. The posture is recorded where
      it lives, in `full-portability.yml` and `DEV-RULES.PROJECT` § Platform feedback at phase close.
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
    - It covers one concern (platform-correct tests) with one measurement.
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
| Which cases are on the landing list                                         | This unit, from source                  | Spec                   |
| Whether an ACL gives S7 a file denial, a listing denial and a clean restore | This unit, by a `desktop-windows` probe | Spec                   |
| The ~347 unclassified cases                                                 | This unit's first Errand, per file      | The re-measure         |

Assumption: the nightly's Windows and macOS images stay as they are (`windows-latest`, `macos-latest`). An image
change can add or clear failures; the three-night criterion reads that as a new measurement.

## Scope boundary (Won't Do)

Each item routed out names a receiver that holds it, what the project loses meanwhile, and when it returns.

- **Timeouts** → `test-suite-contention-hardening`, which plans from the residue by file and case and holds it in scope.
  Loss: none here, since this unit's criteria exclude them. They return through TSCH's landing, except a case its
  lifted-limit run shows hung, which comes back here (D2).
- **Product defects** found in tests → captured and ranked by `project-manager.ARC`, never folded into a fixture fix.
  Loss: their cases stay red, listed by capture. They return when each capture runs.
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
    - D1–D7 (Owner, 7:32 am CT 2026-12-09) and D8 (7:58 am CT);
    - the inbound pass, with the list empty;
    - the design review's first loop: pass 1's 22 findings fixed (Owner, 8:36 am CT 2026-12-09), then three fix checks
      (7:23, 7:43 and 7:56 am CT 2026-12-10), the last ending in a return to shaping;
    - how a case is settled, as one table (Owner, 7:56 am CT 2026-12-10).
- **Open:** none for the draft. The unknowns above resolve at spec or at the Errand cut.
- **Next:** the readiness check, the fresh design review the Owner approved, then create-spec.
- **Dropped in this rewrite:** the 2026-06-27 matrix-generalization plan, which #1452's nightly delivered, and the
  pinning facet's approach text, since the pins landed. Facets 2 and 3 move to D6.
