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

- **State:** maturing. Re-measured at the 2026-12-09 nightly. The shape follows the Owner's 2026-12-07 split, and the
  Owner settled D1–D7 on 2026-12-09 (7:32 am CT), D8 at 7:58 am CT, and D2's two rules with TSCH at 8:11 am CT.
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
per-case list is kept with the measurement evidence, and the spec fixes each case's bucket from it. That list is this
unit's landing set. S3b counts toward it only if the spec confirms it follows from S3.

| #   | Cause                                                                                      | Cases | Files | Fix point                                                                                                                                                                                                                                                   |
| --- | ------------------------------------------------------------------------------------------ | ----: | ----: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | In-memory filesystem fakes keyed by POSIX paths while the code joins native paths          |  ~199 |    11 | Adopt `fixturePath` (`__tests__/helpers/fixture-path.ts`, already used by 14 test files)                                                                                                                                                                    |
| S2  | POSIX fixture roots (`/project`, `/repo`) that `validateRoot` refuses on Windows           |  ~109 |    19 | Spell each root through `path.resolve`, no new helper; `validateRoot` in `src/lib/layout/materialization.ts`                                                                                                                                                |
| S3  | Fake `gh`/`git`/shell executables Windows cannot run or bypasses (`EINVAL`, `EFTYPE`)      |   ~81 |    12 | One platform-runnable fake writer, replacing the fake writers in `helpers/store/native-delivery-repository.ts`, `helpers/store/native-hosted-refusal.ts`, `helpers/base-advance.ts`, `helpers/session-init-wrappers.ts` and the suite helpers the spec maps |
| S3b | Review commands' `unexpected-failure` ("could not resolve exact change-request authority") |   ~36 |     9 | Likely downstream of S3: the real `gh` answers where the fake should; confirm after S3                                                                                                                                                                      |
| S4  | Path spelling: Git's `C:/…` worktree listing, doubled escapes, separators                  |   ~78 |    33 | `registersCheckout` (`__tests__/helpers/store/projection-retirement.ts`) and assertions; also six suites that pass vacuously (below)                                                                                                                        |
| S5  | Files missing after Git operations in the multi-clone fixtures (`ENOENT … src\…`)          |   ~57 |     5 | `__tests__/helpers/base-advance.ts`; cause not yet read                                                                                                                                                                                                     |
| S6  | Restricted hook subprocess exits `3221225781` (a DLL not found)                            |    43 |     5 | `__tests__/helpers/restricted-git-path.ts`                                                                                                                                                                                                                  |
| S7  | Unreadability fixtures built with POSIX `chmod`                                            |    34 |     3 | `__tests__/helpers/store/in-repo-fixture.ts` and two file-local fixtures                                                                                                                                                                                    |
| S8  | File locks on cleanup (`EPERM`, `EBUSY`)                                                   |    19 |     5 | `__tests__/helpers/prepared-repository.ts`; with `edd3e5b5`'s cleanup half                                                                                                                                                                                  |
| S9  | Filesystem limits: a newline in a filename, path length, case-insensitive directories      |   ~43 |     8 | Per file; `check-matching` (28) creates a newline-named file                                                                                                                                                                                                |
| —   | Unclassified                                                                               |  ~365 |    99 | Read per file in the Errand split                                                                                                                                                                                                                           |

S4 also covers six suites that read Git's raw `git worktree list` output without the resolved-path comparison:
`errand-preservation-store-cli`, `lifecycle-default-locus-ports`, `spawn-rollback-ownership`, `store-marker-creation`,
`store-holder-reuse` and `schema-command/transient-provisioning` (`c42fc517`). Their negative checks pass whatever Git
lists, so five of them pass on Windows without proving anything. They move to `registersCheckout`.

S1 rests on the fakes themselves: `readiness.test.ts`, the largest, keys its fake on `ROOT = "/tree"` and `/`-joined
segments, while `readiness.ts` resolves native paths.

macOS has six non-timeout cases: case-insensitive archive directories (`store-lifecycle-storage`, 4), an undecodable
ref name (`store-ref-invalid-name-reads`, 1) and one new case in `store-session-personal-reconcile.e2e`.

**Product defect candidates** are captured and ranked, not folded:

- The backing remote's URL comes back with doubled backslashes on Windows: personal Errand capture `574bc228`. Running
  `store-ref-follow-copy-handoff`'s "hands a 'accepted' old copy …" case alone on `desktop-windows` (2026-12-09)
  reproduces the nightly's failure, so no shared fixture state causes it.
- `c42fc517`'s relative skill link written as `..\..\.arc\…` (`provisioning-runtime`), and `constitution.test.ts`'s
  `.arc\system\rules\…` path. The Errand that takes each file decides first whether the product or the test is wrong,
  and captures a product defect before fixing anything.

The cutover-copy candidate (`f2b344d1`) is moot here: `ce21133700` removed the cutover-window tooling and its tests.

## Shape of the work

The Owner set it on 2026-12-07: shared fixes first, then the per-file work as Errands in parallel on disjoint file
sets.

1. **Shared fixes, S1–S8,** ordered by cases cleared per helper changed: S1, S2, S3 (then re-read S3b), S4's helper
   adoption, S5, S6, S7, S8. Each fix touches its helper and its adopting files only.
2. **Re-measure** at the first nightly after the shared fixes land. Classify the unclassified remainder there, per file,
   since the shared fixes will clear part of it.
3. **Per-file Errands** on disjoint file sets:
   - **Overlap check:** at cut time, against every live branch and every live unit's task list. A file that
     `naming-conventions`' sweep touches waits for the sweep to land or goes into it.
   - **Review-area files** are fixed now unless `review-orchestration-right-sizing`'s build deletes the test outright.
     A test that build rewrites carries the fix with it. Holding them would keep Windows `main` red until that build
     lands, weeks out.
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

- **Open code branches:** among them, only PR #1493 (`portability-verdict`) touches a failing file
  (`classify-change.test.ts`) and a helper (`portability-file-shards.ts`).
- **`naming-conventions`:** Active, and its sweep will edit visible text across `__tests__/`. Its branch has no commits
  yet.
- **`review-orchestration-right-sizing`:** its Part 1 rewrites or deletes the tests that assert Candidate state on
  singleton and Errand paths. 42 failing files with ~297 cases are review-area suites. Its build is weeks out, so these
  are fixed now (step 3).
- **Planning branches** carry no code.

## Decisions

Settled by the Owner on 2026-12-09 (7:32 am CT), as recommended.

- **D1 — Delivery shape.** This unit's pull request carries S1–S8 and the re-measure. Its landing criterion is the
  shared causes at zero on the first nightly after it lands. The per-file Errands then run as a queue written at that
  re-measure. The queue's last item is a verification Errand that confirms D3's criterion.
    - The gain: a change of a few thousand lines lands early, and the Errands start sooner. The cost: the unit closes
      before `main` is green, so the queue carries the end goal.
    - Set aside: keeping the unit Active until every Errand lands, with its own pull request last. That costs a
      long-held checkout and a branch with little of its own content.
    - Also set aside: one pull request for everything. It reverses the parallel split, and its forecast passes the size
      mark.
    - ADR: `none`, a temporary delivery choice for this unit.
- **D2 — The timeout straddlers** stay here, as `test-suite-contention-hardening` agreed: the 27 + 34 cases above. Each
  returns to TSCH only if it still times out after its fix, measured at the re-measure nightly. ADR: `none`, a
  temporary boundary between two units.
    - The two rules below were agreed with TSCH and approved by the Owner at 8:11 am CT.
    - **Hangs come here.** `test-suite-contention-hardening`'s build runs the nightly once with every limit lifted by a
      large factor. A handed-over case that still does not finish is a hang, a defect, and joins this unit's scope:
      its inbound list while this unit is open, the per-file Errand queue after it lands. `local-vitest-related`'s 13
      cases are the likely first: they end at exactly 90 s on Windows, where macOS runs them in about 8 s. They stay
      with TSCH until that run (agreed with TSCH, 7:57 am CT 2026-12-09).
    - **Deadlines under load go back.** A failure whose cause is a product deadline under load, such as the
      twenty-clone burst cases' 120 s sync deadline (`cc741dc1`), returns to TSCH even when its message is not a
      timeout. TSCH's fix is scaling the case's concurrency to the runner.
- **D3 — Criteria.**
    - **Pass:** on three consecutive nightlies, Windows and macOS have zero non-timeout failures and zero suite-level
      failures, and `ci.yml` stays green on Linux. Three nights matches the 12-07 "steady" definition.
    - **Exclusions:** timeouts (TSCH's), the failures handed back to TSCH as deadlines under load (D2), and the cases
      of each captured product defect, listed by capture until that defect is fixed. Hangs TSCH routes here count once
      routed (D2; the Owner, 8:11 am CT).
    - **Skips:** the platform-skip count changes only by the skips S9 names.
    - **Proof:** the nightly run IDs.
    - **This unit's own landing:** S1–S8's cases at zero on one nightly.
    - ADR: `none`, this unit's own success criteria.
- **D4 — Platform skips** only where the filesystem cannot represent the case (a newline in a filename, case-only
  directory names), each named with its reason. For unreadability (S7), the fixture denies read access with an ACL
  (`icacls /deny`), so ARC's unreadable-record handling runs on Windows. Set aside: skipping S7 on Windows, which leaves
  that handling untested on the platform Gate A adopts. ADR: `none`, a tactical test-fixture choice, stated in each
  fixture.
- **D5 — Keeping it green** composes what exists:
    - the nightly, plus the phase-close platform dispatch that `portability-verdict` (#1493) scripts;
    - once `main` is green, any red case in a dispatch is the branch's own. The attribution procedure in
      `DEV-RULES.PROJECT` § Platform feedback at phase close can then shrink. That proposal goes at spec to the rule
      files' owner as `IN-FORCE.md` names it then.
    - Set aside: the whole suite on Windows and macOS for every pull request, about an hour of hosted shards per run.
      Nothing is lost against today, since pull-request events do not run the portability pair now. Relevance-gated
      pre-merge platform signal belongs to `ci-tiered-portability-gating` (provisional), whose Purpose holds it.
    - ADR: `none`. It keeps the posture #1452 set and changes no structure or contract. The posture is recorded where
      it lives, in `full-portability.yml` and `DEV-RULES.PROJECT` § Platform feedback at phase close.
- **D6 — The draft's other facets.**
    - **Supply-chain pinning** is done: every workflow pins its actions to commit SHAs.
    - **`783150ee`** (a review and merge path for app-authored dependency-update pull requests) goes to the new
      provisional stub `dependency-update-review-path` (P3), since no unit's decisions cover it. Meanwhile no updater
      is configured, so the pins stay current only by hand; that returns when the stub is built.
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
    - `guidance.ARC` takes the store suites (38 files, ~198 cases, outside the Codex runner's charter) and any set that
      needs a design call. Its own queue drains before these Errands can start;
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

| Unknown                                                        | Resolved by                                        | When                      |
| -------------------------------------------------------------- | -------------------------------------------------- | ------------------------- |
| S5's cause in `helpers/base-advance.ts`                        | This unit                                          | Spec grounding            |
| Whether S3b is downstream of S3                                | This unit                                          | After S3, a routed run    |
| Which failing review-area tests RORS's Part 1 deletes outright | This unit, reading that spec's Part 1              | Spec                      |
| Which failing files NC's sweep touches, S1–S8's included       | This unit, against `naming-conventions`' task list | Spec, and the Errand cut  |
| Whether `icacls /deny` gives S7's fixtures a read denial       | This unit, by a `desktop-windows` probe            | Spec                      |
| The ~365 unclassified cases                                    | This unit, per file                                | First nightly after S1–S8 |

Assumption: the nightly's Windows and macOS images stay as they are (`windows-latest`, `macos-latest`). An image
change can add or clear failures; the three-night criterion reads that as a new measurement.

## Scope boundary (Won't Do)

Each item routed out names a receiver that holds it, what the project loses meanwhile, and when it returns.

- **Timeouts** → `test-suite-contention-hardening`, which plans from the residue by file and case and holds it in scope.
  Loss: none here, since this unit's criteria exclude them. They return through TSCH's landing, except a case its
  lifted-limit run shows hung, which comes back here (D2).
- **Product defects** found in tests → captured and ranked by `project-manager.ARC`, never folded into a fixture fix.
  Loss: their cases stay red, listed by capture. They return when each capture runs.
- **Whole-suite platform runs on every pull request** are set aside, with nothing lost against today: pull-request
  events do not run the portability pair now. Relevance-gated pre-merge platform signal → `ci-tiered-portability-gating`
  (provisional), whose Purpose holds it (D5).
- **The timing suites' Linux leg** (`portability-timing`, `full-portability-timing`) → `store-cross-call-sharing`, which
  adds it. This unit does not touch those jobs.
- **Rule-file edits** → the rule files' owner as `IN-FORCE.md` names it when the proposal is ready, as proposals.

## Continuity

- **Resolved:**
    - the re-measure at `48270535003`;
    - the timeout hand-off to `test-suite-contention-hardening`, and the straddler and `edd3e5b5` boundaries with it;
    - the cause map S1–S9 with its fix points;
    - the overlap read.
    - D1–D7 (Owner, 7:32 am CT 2026-12-09) and D8 (7:58 am CT);
    - the inbound pass, with the list empty.
- **Open:** none for the draft. The unknowns above resolve at spec or at the Errand cut.
- **Next:** the readiness check, then create-spec.
- **Dropped in this rewrite:** the 2026-06-27 matrix-generalization plan, which #1452's nightly delivered, and the
  pinning facet's approach text, since the pins landed. Facets 2 and 3 move to D6.
