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

- **State:** maturing. Re-measured at the 2026-12-09 nightly; the shape follows the Owner's 2026-12-07 split. Open
  decisions are listed under **Decisions for the Owner**, each with a recommendation.
- **Class:** `Heavy`, proposed. Scale triggers it: a correct plan maps about 200 failing test files onto about ten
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

| Platform | Failed cases                                                     | Timeouts | Non-timeout        | Also failed 12-08 |
| -------- | ---------------------------------------------------------------- | -------: | ------------------ | ----------------: |
| Windows  | 1,277 in 238 files                                               |      213 | 1,064 in 196 files |         all but 4 |
| macOS    | 16 in 8 files                                                    |       10 | 6 in 3 files       |         all but 1 |
| Linux    | none: `ci.yml` green on `main` (run `48303565644`, `6ba21605e7`) |        — | —                  |                 — |

- **Suite-level failures** on Windows, which case counts miss:
    - `markdown-file-lint` (its `beforeAll` hook hits 10 s, skipping 25 cases);
    - `pre-push.e2e` (path spelling in a suite assertion, 9 skipped);
    - `install-script-policy` (`spawn EINVAL`, 3 skipped);
    - `build-config` (a blocked unit-process launch).
- **Skips:** Windows skips 1,814 cases and macOS 1,670. The difference is platform skips plus the suite-level failures
  above.
- **Since 12-08:** 95 Windows cases cleared, almost all store suites, and 69 were deleted with their tests. The macOS
  link-check fix (#1462) cleared about 74 macOS cases.
- **Timeouts** go to `test-suite-contention-hardening`, by file and case: 186 Windows cases plus the
  `markdown-file-lint` hook, and 10 macOS cases. 27 Windows cases stay here: they timed out on 12-09 but failed a
  non-timeout assertion on 12-08, so each carries a platform defect, and 34 more went the other way. TSCH gets any of
  them back only if it still times out after this unit's fix.

### Causes (Windows, non-timeout)

Counts are upper bounds: case-level failure messages, with the 2026-12-07 triage's per-file labels filling gaps. The
spec's grounding settles each case.

| #   | Cause                                                                                      | Cases | Files | Fix point                                                                                    |
| --- | ------------------------------------------------------------------------------------------ | ----: | ----: | -------------------------------------------------------------------------------------------- |
| S1  | In-memory filesystem fakes keyed by POSIX paths while the code joins native paths          |  ~199 |    11 | Adopt `fixturePath` (`__tests__/helpers/fixture-path.ts`, already used by 11 files)          |
| S2  | POSIX fixture roots (`/project`, `/repo`) that `validateRoot` refuses on Windows           |  ~109 |    19 | A platform-qualified fake-root helper; `validateRoot` in `src/lib/layout/materialization.ts` |
| S3  | Fake `gh`/`git`/shell executables Windows cannot run or bypasses (`EINVAL`, `EFTYPE`)      |   ~81 |    12 | One platform-runnable fake-executable writer for the fixtures that write their own           |
| S3b | Review commands' `unexpected-failure` ("could not resolve exact change-request authority") |   ~36 |     9 | Likely downstream of S3: the real `gh` answers where the fake should; confirm after S3       |
| S4  | Path spelling: Git's `C:/…` worktree listing, doubled escapes, separators                  |   ~78 |    33 | `registersCheckout` (`__tests__/helpers/store/projection-retirement.ts`) and assertions      |
| S5  | Files missing after Git operations in the multi-clone fixtures (`ENOENT … src\…`)          |   ~57 |     5 | `__tests__/helpers/base-advance.ts`; cause not yet read                                      |
| S6  | Restricted hook subprocess exits `3221225781` (a DLL not found)                            |    43 |     5 | `__tests__/helpers/restricted-git-path.ts`                                                   |
| S7  | Unreadability fixtures built with POSIX `chmod`                                            |    34 |     3 | `__tests__/helpers/store/in-repo-fixture.ts` and two file-local fixtures                     |
| S8  | File locks on cleanup (`EPERM`, `EBUSY`)                                                   |    19 |     5 | `__tests__/helpers/prepared-repository.ts`; with `edd3e5b5`'s cleanup half                   |
| S9  | Filesystem limits: a newline in a filename, path length, case-insensitive directories      |   ~43 |     8 | Per file; `check-matching` (28) creates a newline-named file                                 |
| —   | Unclassified                                                                               |  ~365 |    99 | Read per file in the Errand split                                                            |

macOS has six non-timeout cases: case-insensitive archive directories (`store-lifecycle-storage`, 4), an undecodable
ref name (`store-ref-invalid-name-reads`, 1) and one new case in `store-session-personal-reconcile.e2e`.

**Product defect candidates**, to capture and rank rather than fold:

- The backing remote's URL comes back with doubled backslashes on Windows. Running `store-ref-follow-copy-handoff`'s
  "hands a 'accepted' old copy …" case alone on `desktop-windows` (2026-12-09) reproduces the nightly's failure, so the
  cause is not a dirty shared fixture.
- `c42fc517`'s relative skill link written as `..\..\.arc\…`, and `constitution.test.ts`'s `.arc\system\rules\…` path.
  Each needs a check of whether the product or the test is wrong.

The cutover-copy candidate (`f2b344d1`) is moot here: `ce21133700` removed the cutover-window tooling and its tests.

## Shape of the work

The Owner set it on 2026-12-07: shared fixes first, then the per-file work as Errands in parallel on disjoint file
sets.

1. **Shared fixes, S1–S8,** ordered by cases cleared per helper changed: S1, S2, S3 (then re-read S3b), S4's helper
   adoption, S5, S6, S7, S8. Each fix touches its helper and its adopting files only.
2. **Re-measure** at the first nightly after the shared fixes land. Classify the unclassified remainder there, per file,
   since the shared fixes will clear part of it.
3. **Per-file Errands** on disjoint file sets:
   - **Overlap check:** cut against every live branch and planned rewrite at cut time.
   - **Who runs them:** the Codex runner takes fixture-only files outside the store's concurrency surface; `primary.ARC`
     takes the store suites (38 files, ~198 cases), which the Codex runner's charter excludes.
   - **Product defects** found in a file are captured, and the Errand fixes only what the test owns.
4. **S9** gets a decision per case: fix the fixture where Windows can represent the case, or name a platform skip with
   its reason (see D4).

Inbound items folded into this shape:

- the fixture captures `c42fc517` and `edec6112`;
- `edd3e5b5`'s cleanup half, from `test-suite-contention-hardening` (2026-12-09);
- the held Windows Errands the nightly now covers: `f6d044f8` (`unit/init.test.ts`, in S2), `7c4b7dde` (`errand.e2e`'s
  fake `gh`, in S3) and `ff895b95` (the anchored E2E files).

The other held Windows Errands are product changes that no failing nightly case covers, so they stay in the ranking.

### Overlap (2026-12-09)

- **Open code branches:** among them, only PR #1493 (`portability-verdict`) touches a failing file
  (`classify-change.test.ts`) and a helper (`portability-file-shards.ts`).
- **`naming-conventions`:** Active, and its sweep will edit visible text across `__tests__/`. Its branch has no commits
  yet.
- **`review-orchestration-right-sizing`:** its Part 1 rewrites or deletes the tests that assert Candidate state on
  singleton and Errand paths. 42 failing files with ~297 cases are review-area suites.
- **Planning branches** carry no code.

## Decisions for the Owner

- **D1 — Delivery shape.** Recommend (a).
    - **(a)** This unit's pull request carries S1–S8 and the re-measure. Its landing criterion is the shared causes at
      zero on the first nightly after it lands. The per-file Errands then run as a queue, written at that re-measure,
      and its last item is a verification Errand that confirms the final criterion below.
        - Gain: a reviewable change of a few thousand lines lands early, and the Errands start sooner.
        - Cost: the unit closes before `main` is green, so the queue carries the end goal.
    - **(b)** The unit stays Active as the goal's owner. Its own pull request lands last, after every Errand, carrying
      the verification.
        - Cost: a long-held checkout, and a branch with little of its own content.
    - **(c)** One pull request for everything. Rejected: it reverses the Owner's parallel split, and its forecast passes
      the size mark.
- **D2 — The timeout straddlers.** The 27 + 34 cases above stay here; TSCH agreed (2026-12-09). Recommend keeping them.
  Each case returns to TSCH only if it still times out after its fix, measured at the re-measure nightly.
- **D3 — Criteria.** Recommend the following:
    - **Pass:** on three consecutive nightlies, Windows and macOS have zero non-timeout failures and zero suite-level
      failures, and `ci.yml` stays green on Linux.
    - **Exclusions:** timeouts (TSCH's) and the cases of each captured product defect, listed by capture until that
      defect is fixed.
    - **Skips:** the platform-skip count changes only by the skips S9 names.
    - **Proof:** the run IDs. Three nights matches the 12-07 "steady" definition.
    - **Under D1(a):** this unit's own landing needs S1–S8's cases at zero on one nightly.
- **D4 — Platform skips.** Recommend skipping only where the filesystem cannot represent the case (a newline in a
  filename, case-only directory names), each named with its reason.
    - For unreadability (S7), deny read access with an ACL (`icacls /deny`) instead of skipping, so ARC's
      unreadable-record handling is exercised on Windows.
    - Rejected: skipping S7 on Windows, which leaves that handling untested on the platform Gate A adopts.
- **D5 — Keeping it green.** Recommend composing what exists:
    - the nightly, plus the phase-close platform dispatch that `portability-verdict` (#1493) scripts;
    - once `main` is green, any red case in a dispatch is the branch's own. The attribution procedure in
      `DEV-RULES.PROJECT` § Platform feedback at phase close can then shrink. That passage's owner
      (`naming-conventions`' session since its activation) gets the proposal at spec.
    - Rejected: the whole suite on Windows and macOS for every pull request. It costs about an hour of hosted shards per
      run; CI cost belongs to `ci-content-aware-depth`, and relevance-gated pre-merge signal to
      `ci-tiered-portability-gating`.
- **D6 — The draft's other facets,** at the Owner's pass over the inbound list. Each receiver is confirmed to hold the
  item in scope before readiness.
    - **Supply-chain pinning** is done: every workflow pins its actions to commit SHAs.
    - **`783150ee`** (a review and merge path for app-authored dependency-update pull requests) goes to the
      `review-protocol-alignment` cohort member that owns host policy evidence, once that member confirms. Meanwhile
      Dependabot's pull requests stay unconfigured, so the pins stay current only by hand.
    - **The module-graph gate** (`madge --circular`) goes to an Errand capture. Until it runs, an import cycle can pass
      every gate, as today. Its first step counts the existing cycles. That count decides whether it stays an Errand or
      becomes a unit.
- **D7 — One unit.** Stays one unit:
    - one concern (platform-correct tests) with one measurement;
    - its own change set, under D1(a), is forecast at a few thousand lines, below the 10,000-line mark;
    - the per-file work is a queue of Errands, not a cut.

## Unknowns and Assumptions

| Unknown                                                           | Resolved by                                                      | When                      |
| ----------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------- |
| S5's cause in `helpers/base-advance.ts`                           | This unit                                                        | Spec grounding            |
| Whether S3b is downstream of S3                                   | This unit                                                        | After S3, a routed run    |
| Which failing review-area files RORS's Part 1 rewrites or deletes | Ask `review-orchestration-right-sizing`; those files wait for it | Spec                      |
| When NC's sweep lands, and whether per-file Errands wait for it   | `naming-conventions`' session                                    | Errand cut                |
| The ~365 unclassified cases                                       | This unit, per file                                              | First nightly after S1–S8 |

Assumption: the nightly's Windows and macOS images stay as they are (`windows-latest`, `macos-latest`). An image
change can add or clear failures; the three-night criterion reads that as a new measurement.

## Scope boundary (Won't Do)

Each item routed out names a receiver that holds it, what the project loses meanwhile, and when it returns.

- **Timeouts** → `test-suite-contention-hardening`, which plans from the residue by file and case and holds it in scope.
  Loss: none here, since this unit's criteria exclude them. They return through TSCH's landing.
- **Product defects** found in tests → captured and ranked by `project-manager.ARC`, never folded into a fixture fix.
  Loss: their cases stay red, listed by capture. They return when each capture runs.
- **CI cost, depth and cancellation** → `ci-content-aware-depth`, which shares `.github/workflows/ci.yml`.
- **The timing suites' Linux leg** (`portability-timing`, `full-portability-timing`) → `store-cross-call-sharing`, which
  adds it. This unit does not touch those jobs.
- **Rule-file edits** → the rule files' owner (`naming-conventions`' session from its activation), as proposals.

## Continuity

- **Resolved:**
    - the re-measure at `48270535003`;
    - the timeout hand-off to `test-suite-contention-hardening`, and the straddler and `edd3e5b5` boundaries with it;
    - the cause map S1–S9 with its fix points;
    - the overlap read.
- **Open:** D1–D7.
- **Next:** take D1–D7 to the Owner, run the inbound pass (`route-discovered-work`), then the readiness check.
- **Dropped in this rewrite:** the 2026-06-27 matrix-generalization plan, which #1452's nightly delivered, and the
  pinning facet's approach text, since the pins landed. Facets 2 and 3 move to D6.
