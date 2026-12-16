# Draft: Test-Suite Contention Hardening

- **Origin:** [internal]. First drafted 2026-08-10 from repeated full-suite failures; re-planned on 2026-12-09 from the
  timeout residue left after `git-read-reuse` (#1487), as the Owner directed on 2026-12-08 at 3:47 pm CT.
- **Purpose:** Make `main`'s whole suite run on hosted Windows and macOS without timeouts, by deriving each case's time
  limit per platform from measured hosted durations. The timeouts come mostly from limits sized for Linux and macOS,
  not from contention between concurrent runs (§ Problem / Motivation).
- **Readiness:** formalization-ready (9:20 am CT 2026-12-16), after loop 4's first pass was settled by a cut-back at
  9:12 am CT; five particulars go to create-spec (§ Hosted time limits § Open). Reshaped after each of three
  draft-review loops' first passes on 2026-12-15; loop 3's four reopened questions were settled by 7:54 am CT 2026-12-16
  (§ Hosted time limits § Open).

---

## Problem / Motivation

The goal (Owner, 2026-12-03): "we need this reliable". Hosted Windows fails many of `main`'s whole-suite cases each
night, and timeouts are most of the night-to-night flakiness, so sessions work around red runs instead of trusting
them.

### The residue after `git-read-reuse`

- **Handed over** by `ci-cross-platform-hardening` from nightly run `48270535003` (`326ec46d5b`, 2026-12-09, the first
  with #1487): 186 Windows cases and one hook in 51 files, and 10 macOS cases in 5 files that end at a time limit. A
  time limit here is a case limit (Vitest reports it as `STACK_TRACE_ERROR`, not "timed out"), a hook limit, or a
  helper's own process limit. That unit keeps 27 Windows cases that failed a non-timeout assertion the night before;
  they come here only if they still time out after its fix.
- **Five nights, counted one way** (Windows; the import suites `cutover-tracked-state-removal` deleted are left out;
  runs `47503573614`, `47632426717`, `47789551373`, `48028489830`, `48270535003`):

| Class                             | 12-05 | 12-06 | 12-07 | 12-08 | 12-09, after #1487 |
| --------------------------------- | ----: | ----: | ----: | ----: | -----------------: |
| Store suites                      |   109 |   135 |   130 |   129 |                114 |
| Review, candidate and lifecycle   |    52 |    48 |    47 |    63 |                 59 |
| Others                            |    60 |    66 |    52 |    49 |                 48 |
| `markdown-fix` (integration)      |    16 |    16 |    16 |     0 |                  0 |
| Total                             |   237 |   265 |   245 |   241 |                221 |

- **What #1487 moved.** One night cannot separate its effect from the nightly spread: the store class fell, but inside
  its earlier range. In `store-ref-follow-copy-handoff`, one of #1487's two fixture files, 20 cases that timed out on
  12-08 failed a non-timeout assertion on 12-09: a Windows path-escaping defect in a test fixture that the timeouts had
  hidden, which `ci-cross-platform-hardening` keeps. `markdown-fix`'s timeouts had cleared before #1487. The review and
  candidate class did not move: `git-read-reuse` left those paths to `review-orchestration-right-sizing`.

### What the measurements say about the cause

- The same passing case varies across nights by a median 1.55× (1.93× at the 90th percentile), among cases that passed
  all five nights at 3 s or more each night.
- In the same run, hosted Windows takes a median 2.6× as long as macOS per case (4.0× at the 90th percentile), among
  cases that passed on both at 2 s or more on macOS.
- A case's duration over its own five-night median correlates 0.36 with the test time its shard carried that night, the
  case's own time included, over the same cases: shard load is associated with part of the spread, not most of it.

The limits were sized where cases run about 2.6× faster than on hosted Windows, and the nightly spread tips the cases
that sit near them. Contention between concurrent runs is not the main cause. The cases that time out every night
end at their limit, so their Windows durations are unknown: deriving their limits needs a measurement with the limits
lifted.

## Boundary decision

`assess-boundary-fit` returned a cut-map, which `project-manager.ARC` checked on merit and the Owner approved at
7:20 am CT on 2026-12-09. The 26 inbound entries held four independent problems in separate code:

- hosted per-case limits: the test files, `CALL_LIMIT` and `nestedRunLimit` in `__tests__/helpers/call-limit.ts`, the
  Vitest projects' `testTimeout`, and CI's measurement; this unit;
- local gate admission and execution: `withLocalHeavyTestAdmission`, which CI bypasses; `local-gate-admission`;
- test selection by what a change reaches: the reach check; `test-selection-by-reach`;
- test-cost budgets and shard balance: `src/lib/test-cost/`, CI's report steps and the shard sequencer;
  `test-cost-budgets`.

One unit with phases would serve worse. Delivery is paused, so one unit is one pull request, and the timeout work
would wait on three surfaces that do nothing for it; landing them as separate deliverables of one unit needs the paused
delivery machinery. Each new unit holds its entries in scope, so nothing is dropped. What the project gives up is the
three running on this unit's clock: they arrive when `project-manager.ARC` ranks them active, `test-cost-budgets` right
behind this unit, `test-selection-by-reach` after `e61f3900` lands, and `local-gate-admission` with no wait. The four
sit in the cohort `test-suite-health`.

## Hosted time limits

This unit's own design.

### Decided

- **A limit is a hang detector** (Owner, 7:20 am CT 2026-12-09). Limits are derived from measured hosted durations
  with a stated margin wide enough for the nightly spread, so a slow night changes a margin and not a verdict. A case
  whose passing time nears its limit is flagged to be sped up, split, or moved up a class with evidence (below). A
  stage getting slower surfaces through `test-cost-budgets`, not through case limits.
- **One factor per platform, over a few named classes** (Owner, 7:51 am CT 2026-12-09). Each limit is its class's
  value times its platform's factor. About four named classes replace the roughly 17 distinct literal values declared
  today. Per-file factors and per-case derived limits were set aside: they buy tighter hang detection, which no goal
  asks for, at the cost of a derived table and its churn.
    - Linux, where the class values are set, has a factor of 1 (Owner, 8:19 am CT). A platform's factor is a chosen
      percentile of its cases' ratios (fitting rules, Owner, 3:38 pm CT 2026-12-15): a case's ratio is its slowest
      passing duration on that platform over its slowest passing duration on Linux, across the nights read, taken only
      for a case that passed on both and whose Linux duration is above a floor, since a tiny denominator makes a wild
      ratio (the 2026-12-09 Windows-to-macOS measurement left out cases under 2 s on macOS). Linux's per-case durations
      come from the nightly's Linux leg (below). A factor rises when its percentile rises and is listed to come down
      when it falls.
    - A case's class is the smallest whose value, times each platform's factor, covers that platform's slowest sample
      with the margin, checked on every platform, so the tail of ratios the percentile leaves out lands in a higher
      class instead of raising the factor for everyone. A case with no Linux duration is sized on its other platforms
      alone.
    - The classes sit a fixed ratio apart, starting from the smallest limit in use today. A case slower than the top
      class adds a class in the reviewed diff.
    - A project default, such as a Vitest project's `testTimeout`, is the bottom class for the cases that inherit it.
      A case that needs more gets an explicit class at its call site; the default never rises for one case.
    - This is common practice: Chromium's and web-platform-tests' timeout multipliers per configuration, Bazel's timeout
      classes and its warnings for over-generous limits, Playwright's `test.slow()`, mochitest's `requestLongerTimeout`.
      ARC differs in deriving each case's first class and in requiring evidence to move it.
- **The fit is generous, and its settings are named** (Owner, 2:33 pm CT 2026-12-15). A hang detector only has to catch
  a hang before the job limit does, and a limit that trips on a healthy night costs a rerun and the Owner's attention,
  so the fit leaves each case's slowest sample well inside its limit. Its settings: the Linux floor for a case to count
  toward a factor, the percentile of the ratios that sets a factor, the ratio between classes, the margin over the
  slowest sample, and how many nights a derivation reads. Each is a named setting in the derivation script with a
  default, proposed with the first derivation and approved in its reviewed diff; a later change to one is a reviewed
  diff too. None of the sources surveyed fixes any of them (prior-art research, 2026-12-15: Bazel, Chromium,
  web-platform-tests, Mozilla, Go, Playwright, Jest, Vitest and pytest-timeout publish classes and multipliers, but no
  percentile, margin, window or lowering rule).
    - Vitest fixes a case's limit when it collects the case (`options.timeout ?? runner.config.testTimeout` in
      `@vitest/runner`), and Vitest 4.1.12 has no global multiplier, so every declared limit reaches the factor
      through a function its call site names, as `nestedRunLimit` does for nested runs today.
- **The derivation moves limits upward only; lowering is a reviewed change** (Owner, 4:20 pm CT 2026-12-15). The script
  raises a case's class, a shared declaration's class or a platform's factor when a sample needs it, and never lowers
  one. It lists the cases, declarations and factors whose samples over the nights read would fit something lower with
  the margin, and a session lowers from that list in a reviewed change, as an evidenced class move (below), re-checking
  the effective limits that result, every class and factor it lowers taken together, against the samples of every case
  they reach (9:12 am CT 2026-12-16). The first derivation is such a reviewed change: it sets each case's class from its
  samples, below today's value where they allow. Lowering buys only faster hang detection, which no goal asks for; what
  the project gives up is limits that come down on their own, for example after `store-cross-call-sharing` makes store
  cases cheaper, which waits for a session to act on the list.
- **A limit moves by derivation or by an evidenced class move, never to clear a red run** (Owner, 7:51 am CT, refining
  `6bd28353`'s "not case by case"). A case may move to a slower class in an ordinary reviewed change that carries its
  measured durations: the strong default with an explicit override that the Owner prefers to a hard rule (2026-12-01). A
  move up stands, since the script never lowers a class; a move down is made from the script's list (4:20 pm CT
  2026-12-15). Raising a limit because a run went red stays out; working-memory rule `2789f9f4` (rerun once) covers that
  moment until this lands. No over-budget run is cleared by re-baselining (`3ccc36b7`, in `test-cost-budgets`).
- **The review and candidate suites are derived now** with the rest (Owner, 7:20 am CT), rather than waiting for
  `review-orchestration-right-sizing`'s build; their limits are re-derived when that build rewrites those suites.
- **Store-suite order with `store-cross-call-sharing`** (agreed by that unit at 8:03 am CT 2026-12-09). This unit
  derives the store suites' limits now, and green comes from those limits. That unit's store-suite tail, one retained
  `update-ref --stdin` process per store call, then makes store cases cheaper, and this unit's next scheduled
  re-derivation lists their limits to come down, for a session to lower. Neither waits. That unit raises no existing
  time limit; the cases it adds carry their own named limits, which come into this unit's inventory if that unit lands
  first and take a class under the lint rule if it lands after.
- **Build order** (7:53 am CT; extended 8:19 am CT; revised 3:11 pm CT 2026-12-15 and 9:12 am CT 2026-12-16): (1) take
  the inventory of declared limits and route each through one function that applies its class and the platform factor,
  keeping today's values and `nestedRunLimit`'s Windows ×3, so nothing changes yet, and add the nightly's Linux leg,
  dispatched at the branch head for the first Linux durations (below); (2) measure the never-passing cases, and the
  suite hooks that ended at their limit, with their limits lifted (below), so they report a real duration; (3) derive
  the classes, the factors and each case's first class from the nightlies' passing runs and the lifted run, folding in
  the ×3 and replacing today's values, and give each helper and hook limit its class in the same reviewed diff; (4) add
  the near-limit list and re-derivation with its list of what could come down; (5) profile the store-suite families
  (below).
- **Re-derivation is a script a session runs** (Owner, 7:53 am CT). It reads the last nightly reports, raises what the
  samples need in the class and factor table as an ordinary reviewed diff, and lists what could come down, when the
  near-limit list asks for it or on a set cadence. The table records the runs it was derived from, the fit's settings
  and the source revision it was derived at, so the script, given the prior table, that revision and those runs,
  reproduces its raises and its list while the runs' report artifacts are kept, 90 days (9:12 am CT 2026-12-16). It
  sizes case classes and factors only: a helper's or hook's named class is a reviewed input it leaves alone (4:02 pm
  CT). A scheduled workflow opening bot pull requests was set aside: the table changes rarely and is a reviewed record.
  Deriving limits at run time from recent durations was rejected: a run's verdict would depend on history, not code.
- **This unit produces the near-limit list; `test-cost-budgets` carries it to sessions** (Owner, 7:53 am CT). A
  nightly step lists the cases whose passing time used more than a set share of their limit, as a machine-readable
  file and in the run summary. `test-cost-budgets` holds the carry in scope (its inbound `ab78103a`) beside its own
  breaches. Until it lands, the list sits in the nightly summary, where only someone looking finds it; it reaches
  sessions when `test-cost-budgets`, ranked right behind this unit, ships.
- **The lifted-limit run sorts each case into one of four outcomes** (Owner, 7:57 am CT 2026-12-09 and 2:33 pm CT
  2026-12-15; the hang routing is `ci-cross-platform-hardening`'s spec § 9, settled through its spec review; what is
  lifted, 3:11 pm CT 2026-12-15). The run lifts only the cases that ended at a time limit and never passed in the
  nightlies' reports, on the platform where they did, selected by name, and each suite-level hook that ended at its
  limit, selected by its file with the cases it blocks (9:12 am CT 2026-12-16), leaving out any case
  `ci-cross-platform-hardening` holds (4:02 pm CT): a skipped case has nothing to measure, an assertion failure is that
  unit's, and a case that passes already has its sample, including the burst cases and the timing suites with their 900
  s limits. Their limits are lifted tenfold, the factor `ci-cross-platform-hardening`'s raised-limit run uses, so a case
  either unit calls hung was hung under the same test, except a limit a test checks (below). Each case's lifted limit is
  capped so it fits one job with room for setup and upload, and the dispatch plans its jobs for the worst case: the
  capped limits of the cases each job runs, plus the hook class of each suite-level hook its files run and their setup,
  splitting a file by case where one file would not fit. Every job so finishes. Its durations come from the JSON report
  each job already writes, and its errors from `ci-cross-platform-hardening`'s shard record (below).
    - A case that passes is slow, and its duration is one sample, provisional like any other: the nightlies at its
      new limit add more (3:21 pm CT).
    - A case that fails an assertion is an ordinary failure. It is not sized, and goes to `ci-cross-platform-hardening`
      as it would today.
    - A case ended by a timer at its capped lifted limit is unresolved at the cap (3:13 pm and 3:21 pm CT 2026-12-15):
      its first recorded error is Vitest's own limit (`Test timed out` or `Hook timed out`) or
      `ci-cross-platform-hardening`'s `TestTimeLimitError`, which each kind of test helper hands back at its limit,
      anywhere along its cause chain. The run reads these from that unit's shard record, which keeps every error with
      its cause chain; the JSON report flattens them and cannot tell a case limit from a hook limit (that unit's spec §
      3). A helper that kills its child can turn a hang into an ordinary-looking failure, as
      `runVitestControllerFixture` does with exit code 1, so a failure that ran past its case's original limit without
      either error is read by the session before it is routed. It is expected rarely, for a helper that unit's change
      did not reach, and costs one read. The record and the error land with that unit, so build step 2 follows its
      merge, expected within a week of 2026-12-15; this unit's spec and step 1 do not wait for it.
    - A case whose result is unclear, or whose job ended without its report, is inconclusive: it runs once more before
      it is sized or routed. A second inconclusive result stops for the session, which reads the job's logs; since every
      job is planned to finish, this is expected rarely, at the cost of one read.
    - An unresolved case is not proven hung, since no source establishes that tenfold, or one run, settles it, and it is
      not sized from that run. It is a suspected hang, routed as one (below). `local-vitest-related`'s 13 cases, which
      end at exactly 90 s on Windows every night where macOS runs them in about 8 s, are the likely first; they stay
      here until that run.
- **A suspected hang follows `ci-cross-platform-hardening`'s spec § 9, and a drain reader finds the nightly ones**
  (Owner, 9:12 am CT 2026-12-16, replacing the 4:31 pm CT 2026-12-15 routing straight to personal captures; the reader,
  4:33 pm CT 2026-12-15, relayed by `project-manager.ARC`). That unit is activated, so its § 9 stands: a hang goes to
  its inbound list while it is open, to its per-file queue after it lands, and, once its verification Errand closes, to
  a personal § Errand capture that `project-manager.ARC` ranks and whose fix runs as an Errand. The capture carries the
  case, its runs and logs, and its passing durations against its limit, with an entry in the known-failures list citing
  it, so the nightly check stays green while the suspect stays visible. The known-failures list and its check land with
  that unit and outlive both units. Two sources feed it: the lifted run's cases unresolved at the cap, and the nightly
  cases the derivation flags (below). Once that unit's verification Errand has closed, the reader for the nightly ones
  is the session running the inbox drain (`primary.ARC` by default), which at each drain runs the re-derivation script
  and reads the nightly check for new suspects, then writes their captures and list entries; naming the drain rather
  than a session keeps the duty through a rename or retirement. `project-manager.ARC` writes the binding line into the
  project's `IN-FORCE.md` at `ci-cross-platform-hardening`'s close. The duty stands until a unit carries flagged
  suspects to a session: `test-cost-budgets` holds that in scope (its inbound `4a51788b`, beside `54b6b816`'s
  stage-budget breaches and `ab78103a`'s near-limit list), and the duty ends when it lands.
- **Every declared limit takes a class, except a limit a test checks** (Owner, 7:57 am CT 2026-12-09 for helpers; 2:33
  pm CT 2026-12-15 for the rest). The build takes the inventory: the Vitest projects' `testTimeout` and `hookTimeout`
  defaults, each case's and hook's own limit, and every helper's limit, constants and defaults alike (among them
  `CALL_LIMIT`, `nestedRunLimit`, `runScript`'s and `runCli`'s `DEFAULT_TIMEOUT_MS`, `startRefWriter`'s 60 s default,
  `ERRAND_TIMEOUT_MS` and `CASE_TIMEOUT_MS`). `runScript`'s 10 s ends some of the integrity script's cases on Windows
  every night, where macOS takes about 3 s. `nestedRunLimit`'s Windows ×3 folds into the derived factor.
  `test-timeout-metadata.test.ts`, which checks that the inherited default is recorded, compares with the class
  function's bottom value rather than 5,000 ms (4:02 pm CT).
    - Every helper limit is a named class times the platform factor (Owner, 7:57 am CT 2026-12-09, restored at 9:12 am
      CT 2026-12-16 after loop 4's first pass showed that a stop computed from the case's deadline could neither keep a
      timed-out body's later work attached to its case nor settle sibling children). A helper's class is a reviewed
      input: the first derivation's diff sets it from today's value, and evidence moves it. A stop at its own limit
      hands back `ci-cross-platform-hardening`'s `TestTimeLimitError` under that unit's spec § 4, and the derivation
      lists that limit for review (below). What the project gives up: a helper class too small for a platform still
      stops a healthy call early, as `runScript`'s 10 s does on the integrity script's Windows cases, until that review
      raises it; and a child that outlives its timed-out case runs on as today, its removal failures after the time
      limit staying with that unit's failed-removal fix (its spec § 6). A helper in a separate worker process takes the
      class its parent passes. Two limits that must keep their order, such as `race-worker.ts`'s 30 s barrier wait
      against `true-race.ts`'s 20 s ready wait, take named classes in that order, which the common factor preserves.
    - The evidence probes' four Git calls take a named class at their call sites (Owner, 9:12 am CT 2026-12-16, folding
      inbound `2b7f645d`, replacing the 7:56 am CT fold): `ref-host-backend-evidence.test.ts`,
      `ref-host-race-evidence.test.ts` (two) and `store-ref-host-lease-races.test.ts`, today 5 s and 3 s. The probes
      record a cancelled call as evidence (`probeBackend` in `__tests__/benchmarks/ref-host-backend.ts`,
      `probeReceiverLeaseRaces` in `__tests__/benchmarks/ref-host-lease-races.ts`), so the limit never reaches the test
      as `TestTimeLimitError`. The loss the entry states is accepted: a hosted limit at these sites fails as an ordinary
      failure, listable only by its message text. Carrying the limit through the probes and the tests that catch their
      errors was set aside for four rarely failing calls.
    - Every hook, per-test (`beforeEach`, `afterEach`) or suite-level (`beforeAll`, `afterAll`), has a timer of its own,
      which `beforeEach` and its peers in `@vitest/runner` set from the project's `hookTimeout` (the E2E project's is 60
      s) unless the hook declares one (4:02 pm CT). Every hook takes one generous hook class through the projects'
      `hookTimeout` defaults, set in the first derivation's reviewed diff, since Vitest cannot time individual suite
      hooks: it reports one batched start and end per hook list, without timestamps, and no end when a hook throws. A
      per-test hook's time also falls inside its case's duration (`runTest` in `@vitest/runner`), so the case's samples
      cover it. A hook whose setup is legitimately heavy may name a higher class at its declaration.
      `markdown-file-lint`'s setup hook, which ends at 10 s on Windows every night, so gains headroom; the lifted run
      measures it (above), and after landing a hook that ends at its class is routed as a suspected hang (9:12 am CT
      2026-12-16).
    - A limit that is the behavior a test checks keeps its literal value and is never lifted, as in
      `anchored-sequence.e2e`, which gives a step 2 s, holds the child for 12 s and requires the timed-out result
      within 9 s. It is marked with the lint rule's disable comment and its reason, the existing ESLint mechanism;
      since it never passes through the class function, the lifted run leaves it alone. `ci-cross-platform-hardening`'s
      raised-limit run carries the same exception.
- **A declaration that registers many cases takes the highest class any of them needs** (Owner, 2:33 pm CT 2026-12-15),
  and is listed to come down only when every one of them would fit lower (3:38 pm and 4:20 pm CT). One `it.each` or
  shared case wrapper sets the limit for every case it registers: `caseTest` in the store suites' `suite-tools.ts` gives
  every conformance case `CASE_TIMEOUT_MS`, and `store-ref-copy-journal-exits` registers sixteen cases through one
  `it.each`. A re-derivation edits the class named at each such declaration together with the class and factor table, in
  the same reviewed diff, raising it, or lowering it when a session takes it from the list.
- **Each limit names its class at its call site, and a lint rule rejects a bare number** (Owner, 7:57 am CT), so new
  tests cannot drift back to hand-picked values. One wrapper module the tests import was set aside: it would hide the
  mechanism. The rule covers test limits in `__tests__/`, which `lint:ts` lints; product timeouts in `src/` are outside
  it (9:12 am CT 2026-12-16). A unit test holds the Vitest projects' defaults in `vitest.config.ts`, which lint does not
  reach, to the class function. A limit inside code a test generates for its child process, as
  `dev-build-managed-run.test.ts`'s 10 s harness limit, takes a class the test passes into the generated code (9:12 am
  CT 2026-12-16). Which expression forms the rule accepts is the spec's.
- **No shard-composition change** (Owner, 7:57 am CT; `bde1c40b`). Shard load explains part of the spread (correlation
  0.36), and the derived factor covers it. This is a stated limit, not a deferral: correctness loses nothing, because
  every nightly duration is measured in the current layout, and the lifted run's few are provisional samples like any
  other. What the project gives up is wall time: if mixing the store suites with the lifecycle cases still slows them,
  the factor sits higher and the nightly runs longer than it needs to, which `test-cost-budgets`' stage budgets show. No
  layout comparison is planned.
- **A case near a fixed product deadline gets no mechanism now** (Owner, 7:57 am CT; `cc741dc1`). The 120 s sync
  deadline (`REF_SYNC_DEADLINE_MS`) is product behavior that test limits cannot move. The twenty-clone burst cases
  passed all five nights, at 129 to 251 s on Windows. A deadline failure that surfaces, as a non-timeout failure in
  `ci-cross-platform-hardening`'s triage, comes back here, and the case then scales its concurrency to the
  runner on the platform where it nears the deadline only. After this unit closes, such a hit goes to a personal
  capture that `project-manager.ARC` ranks, as a late hang does. Twenty simultaneous publishers stay covered on the
  nightly's macOS and Linux legs, both with the bursts on (`ARC_STORE_BURSTS`).
- **Linux durations come from a Linux leg in the nightly** (Owner, 2:33 pm CT 2026-12-15, replacing the 8:19 am CT
  choice of the Linux CI jobs, which rested on a wrong premise: `ci.yml`'s integration and E2E jobs run on pull
  requests, dispatches and the Monday schedule, never on a push to `main`, and no Linux job runs the bursts by default).
  This unit adds Linux to `full-portability.yml`'s shard matrix: the whole suite apart from the timing suites' own job,
  bursts on, at the same head on the same night as Windows and macOS, on free hosted runners. The leg is a duration
  source only, outside the nightly's verdict: Linux pass and fail stay `ci.yml`'s. Its jobs run with job-level
  `continue-on-error`, so no Linux failure, setup and upload included, sets the run's conclusion, which a workflow
  contract test holds; a night whose Linux job fails contributes no Linux samples (9:12 am CT 2026-12-16). Setting the
  classes on macOS instead was set aside: Linux would run at values never measured there. Agreed with
  `ci-cross-platform-hardening` (2:30 pm CT 2026-12-15): its check reads only Windows and macOS, its report matcher
  (`reportArtifact` in `src/lib/portability-verdict/reports.ts`) ignores a Linux artifact, its verification keeps its
  own `ci.yml` Linux dispatches, and whichever unit lands second merges, the two diffs meeting in the workflow contract
  tests (`duration-layout-workflow.test.ts`, `review-gate-workflows.test.ts`). The first Linux durations come from
  dispatching the nightly workflow at the branch head (Owner, 7:54 am CT 2026-12-16). Once build step 1 has added the
  leg, a session dispatches `full-portability.yml` at the branch head on separate days, as many as the derivation's
  nights-read setting, any time after about 5 pm CT once `gh run list` shows no other run in progress or queued,
  overnight being simplest. The first derivation reads all three platforms from these runs, at one head on one day,
  beside main's nightlies for Windows and macOS. Step 1 keeps today's values, so durations at the branch head match
  main's, and the runs stay out of main's nightly reads, which list only `branch=main` runs (`nightlies` in
  `src/scripts/portability-verdict.ts`). The wait overlaps step 2's wait for `ci-cross-platform-hardening`'s merge.
  Landing the leg on main ahead of the unit was set aside: it is a second pull request, which the boundary decision
  rules out while delivery is paused, and a third landing in the workflow contract tests. The timing suites' Linux leg
  is `store-cross-call-sharing`'s (`ci-cross-platform-hardening`'s spec, Non-Goals); until it lands, their cases are
  sized on Windows and macOS alone, as any case with no Linux duration is (above), and the timing job keeps its separate
  verdict.
- **The derivation reads each case's passing runs and timeouts** (Owner, 3:08 pm CT 2026-12-15, replacing the 2:33 pm CT
  rule that counted only whole nights, under which no night counted while other failures remained; what a timeout means,
  7:43 am CT 2026-12-16, replacing the 3:21 pm CT reading of a timeout as a sample of at least its limit, under which a
  case that hangs now and then would rise without end). Every passing run of a case in a nightly's per-case JSON report,
  on any of the three platforms, is a sample of that case, and only samples size a class or a factor. A run that ended
  at its time limit never raises a class; the derivation knows one by `ci-cross-platform-hardening`'s rule (its spec §
  4), from that unit's shard record, since the JSON report flattens a helper's `TestTimeLimitError`. A timeout is
  classified by the timer that ended it, which the first recorded error names (9:12 am CT 2026-12-16): a stop at a
  helper's or a hook's own limit lists that limit for an evidenced class move; a stop at the case's limit, while the
  case's passing runs sit well inside it, fitting its class with the margin, flags the case as a suspected intermittent
  hang, routed as one (above); when they do not, they raise the class themselves. A case `ci-cross-platform-hardening`'s
  list holds is never flagged, as the lifted run leaves it out (9:12 am CT 2026-12-16). A case that is only slow on some
  nights reaches a session the same way, which can move it up a class with evidence (above). A failure of any other
  kind, a skip or a file that did not load contributes nothing, so another case's failure never discards a measurement.
  A case with a timeout among the nights a derivation reads is never listed to come down. A case that never passes at
  its current limit, such as one that times out every night, takes its sample from the lifted run. A class goes up on a
  single sample that needs it; nothing comes down without a session's review (above). A case renamed between nights
  starts a new history. Each row carries its case's effective limit, through the `task.timeout` metadata `unit-setup.ts`
  already records for the unit projects, extended to every project, and rows group by file and full name: rows one
  `it.each` registers under one title, as `unit/view/artifact.test.ts` does, share its declaration, whose class covers
  the slowest of them; Vitest's task location cannot tell them apart, since each row reports the `it.each` call (9:12 am
  CT 2026-12-16). Every read takes each night's first attempt, as the success signal does. A declaration with no sample,
  skipped or failing for another reason on every platform, keeps today's value, rounded up to a class (4:02 pm CT). The
  nightlies need no record of their own beyond the JSON report each shard already writes, the timing suites' separate
  job included (3:11 pm CT); the lifted run needs none either (below). `ci-cross-platform-hardening`'s nightly check
  stays the red or green signal.
- **A loaded local machine is `local-gate-admission`'s** (Owner, 8:19 am CT). Limits derived from hosted nights do
  not reach a local runner slowed by concurrent plans or runs; a local runner takes its own platform's factor. The
  local halves of `c51313bb` and `be0aa18d` went to that unit as its inbound `39a3b9bb` and `65e1a9fe`; their hosted
  halves are answered here, since the nightly durations are measured in the full suite in reused workers. Until that
  unit lands, an overloaded local machine keeps timing out at its platform's hosted values.
- **The build ends by profiling the store-suite families** (Owner, 8:19 am CT; `913378b3`). Derived limits make the
  store suites green, not cheaper. Each conformance case builds its fixture inside the case, so the lifted run's one
  duration per case mixes setup with behavior. Rank the store-suite families by summed Windows time from the nightlies'
  durations, with the lifted run's filling cases that never passed (4:02 pm CT), then profile the top families on their
  own, timing setup apart from the behavior under test and counting Git process starts, and capture each fix found in
  that profile as an Errand. Fixes keep fresh mutable repositories, real Git and every assertion.
- **Assertions stay strict.** No loosened stderr or behavioral assertion stands in for a limit.
- **Free GitHub-hosted runners only** (Owner, 2026-11-16).

### Success signal

- Over a run of consecutive nightly whole-suite runs on hosted Windows and macOS, its length set from the measured
  nightly spread, no case ends at a time limit, other than suspected hangs routed under `ci-cross-platform-hardening`'s
  spec § 9 and in the known-failures list (§ Decided). A timing-suite case has no such exception, since those jobs keep
  their own result and have no list (that unit's spec § 5): one that ends at a time limit breaks the run and is read by
  the session. Every night counts, in order, at its first attempt; a night whose run has more than one attempt is passed
  over, and the next night continues the run, as `ci-cross-platform-hardening`'s verification does (Owner, 3:04 pm CT
  2026-12-15). A night where a file failed to load or a hook failed, hiding a case that ended at a time limit on an
  earlier night, is passed over the same way (4:02 pm CT). The read uses that unit's shard record, which holds every
  collected case's state and each suite's and file's errors, and compares each file and name's count of occurrences and
  their states as that unit's verification does (its spec § 8), passing over a night whose cases did not all run (9:12
  am CT 2026-12-16); it is passed over as often as such failures fall on a reading night, each costing the run one
  night.
- Every declared limit names a class, except a limit a test checks, which carries the lint rule's disable comment and
  its reason; the lint rule rejects any other bare number in a timeout argument, and a unit test holds the Vitest
  projects' defaults to classes.
- Each nightly run lists its near-limit cases, as a file and in the run summary.
- The re-derivation script, given the prior table and the runs and settings the table records, reproduces the checked-in
  class and factor table and the class named at each declaration, apart from lowerings a session took from its list,
  which the reviewed diff names.

### ADR dispositions

- **New ADR, delivered by this unit:** the limit model. A limit is a hang detector; every limit is a named class times a
  derived factor per platform; a case moves to a slower class only with measured evidence in a reviewed change, never to
  clear a red run; a session re-derives the table with a script, never at run time, from each case's passing runs in the
  nightly reports, raising a class or factor on one sample that needs it and never lowering one, while a session lowers
  from the script's list in a reviewed change, with the fit's settings named and changed only in a reviewed diff; a
  factor is a percentile of per-case ratios above a Linux floor, a case's class covers its slowest sample on every
  platform, a project default is the bottom class, and a declaration registering many cases takes the highest class any
  of them needs; Linux is the reference platform, measured in the nightly's Linux leg; every helper limit is a named
  class times the factor, suite-level hooks take one hook class, and a limit a test checks keeps its literal value; a
  timeout never raises a class: one at a helper's or hook's limit puts that limit up for review, and a case that ends at
  its case limit while its passing runs fit its class, or does not finish under a lifted limit, is investigated as a
  hang; each nightly publishes the cases near their limit as a file and in its summary, which prompts re-derivation; the
  lint rule enforces named classes. Several alternatives were weighed, it differs from common practice in deriving each
  first class and in requiring evidence to move one, and it could be reversed.
- **`none`, a temporary planning choice:** the build order, with step 2 after `ci-cross-platform-hardening`'s merge; the
  lifted run's scope and its job plan; the first Linux durations from dispatches at the branch head; the routing of
  suspected hangs under `ci-cross-platform-hardening`'s spec § 9 and the drain reader, until `test-cost-budgets` carries
  flagged suspects; the store-suite profile and its Errands; the review and candidate suites derived now; the
  store-suite order with `store-cross-call-sharing`; the near-limit list carried by `test-cost-budgets`; no
  shard-composition change; no mechanism for a case near a product deadline; the boundary decision.
- **`none`, a tactical choice:** the evidence probes' four Git calls taking a named class, with the loss their inbound
  entry states accepted.
- **`none`, meeting none of the five criteria:** assertions stay strict and free hosted runners only, both standing
  practice recorded elsewhere.

### Open

Loop 3's first pass reopened four questions (Owner, 4:02 pm CT 2026-12-15), reshaped with the Owner one at a time:
whether limits move upward only (4:20 pm CT), what a timeout means for sizing (7:43 am CT 2026-12-16, § Decided, the
derivation), helper cleanup (7:48 am CT, returned to the 12-09 rule at 9:12 am CT after loop 4's first pass, § Decided,
every declared limit takes a class) and where the first Linux durations come from (7:54 am CT, § Decided, the Linux
leg). None remains open.

Loop 4's first pass (Owner, 9:12 am CT 2026-12-16) handed these particulars to create-spec, which settled them at its
entry:

- Which runs carry what the first derivation reads (its F2). Settled at create-spec's entry (Owner, 11:05 am CT
  2026-12-16, "Ok, agreed"): passing durations are read from every run in the window, main's nightlies, the
  branch-head dispatches and the lifted run, since every JSON report holds a case's state and duration and step 1
  changes no value or helper behavior. A timeout is classified only from a run with `ci-cross-platform-hardening`'s
  shard record (its spec § 4); in an earlier run it only keeps its case off the come-down list and at today's limit or
  above in the first derivation, flagging no hang and listing no helper or hook limit. The first derivation needs no
  row's limit, taking today's values from step 1's inventory, so extending the `task.timeout` metadata to every
  project lands in step 4 with the near-limit list. The 7:54 am CT dispatches stand. Reading older reports' error text,
  as that unit's first list does once (its spec § 7), was set aside as a second classifier. The loss: a case that
  times out only on nights before the record is not flagged by the first derivation, and is by the next one if it
  recurs.
- Distinct nights and attempts (its F13). Settled (Owner, 11:07 am CT 2026-12-16, "Yes, agreed as proposed", for this
  and the three below): a night is one `schedule` run of `full-portability.yml` on main; a dispatch on main is never
  one, and the derivation reads a dispatch only when its run ID is named, as the first derivation names the
  branch-head runs. The derivation reads attempt 1 of each night, whose shard report artifacts keep their attempt in
  their names, so a rerun night still gives samples; the table records each run ID and attempt read. The success signal
  follows `ci-cross-platform-hardening`'s verification (its spec § 8): a night with more than one attempt is passed
  over, and the session records each night's attempt and passes the night over if it changes before the proof closes.
- The per-test hook timers in the lifted run's job plan (its F14). Every `beforeEach`, `afterEach` and `onTestFinished`
  callback has its own timer, and fixtures register them at run time, so no count from source bounds them. Each job's
  capped case limits, suite hooks and setup are planned to a set share of the 150 minutes, a named setting, leaving the
  rest for per-test hooks and upload. A job that ends without its report makes its cases inconclusive (§ Decided), and
  their second run gives each case a job of its own; a second loss stops for the session.
- A ceiling on the classes (its F15). No case's effective limit on any platform exceeds a set share of the job, a named
  setting whose default comes with the first derivation's diff, and classes stop there. A case whose samples need more
  keeps the top class and is listed as too slow to fit, for the session to capture to be split or sped up. A shard that
  still ends at the job limit turns `ci-cross-platform-hardening`'s check red for its missing record and is no evidence
  that a case hung (that unit's spec § 9); the derivation reads no samples from it, the success signal passes the night
  over, and the session reads the job's log.
- A floor where a case stayed unresolved (its F16). Where the lifted run leaves a case unresolved on a platform, the
  first derivation gives its declaration the smallest class that covers every passing sample on every platform with
  the margin and, times that platform's factor, is at least today's effective limit there, `nestedRunLimit`'s Windows ×3
  included; a declaration registering several cases takes the highest any needs. It comes down only from the list, once
  a fix lets the case pass and the nightlies give it samples. A case that passes nowhere keeps today's value, rounded up
  to a class.

Create-spec's discovery settled three more (Owner, 2:23 pm CT 2026-12-16, "yes, sounds reasonable to me, agreed"):

- How the lifted run is dispatched. A throwaway branch, cut from this unit's branch once `ci-cross-platform-hardening`
  has merged into it, carries one commit. The commit switches the lift on in the class function, so every limit routed
  through it becomes ten times its value, capped per case, while a limit a test checks, which never passes through the
  function, stays; and it replaces `full-portability.yml`'s shard matrix with the planned jobs, each naming its
  platform, its files and the case names it runs, with the shard record on. A session dispatches it with
  `gh workflow run full-portability.yml --ref <branch>`, which runs that branch's copy of the workflow. Nothing from the
  branch lands: the plan, the run IDs and each case's outcome go into the unit's notes, and the first derivation reads
  the run by its ID, as `ci-cross-platform-hardening`'s tenfold reruns are read. The loss: the planning script is not
  reviewed code on main; what it produces is reviewed through the first derivation's diff. A permanent dispatch input on
  the nightly was set aside: it would keep a one-off measurement's machinery in the nightly and its contract tests.
- How the derivation finds the declaration to edit. From step 1 the nightly turns on Vitest's `includeTaskLocation`, so
  each JSON report row carries the line and column of the test-file call that registered it; the branch-head dispatches
  run the whole suite, so they locate every current case, and rows from older runs are matched to those locations by
  file and full name. Step 1's inventory names each wrapper that sets a shared limit and where that limit is declared,
  as `caseTest` takes `CASE_TIMEOUT_MS` in `suite-tools.ts`. The script maps a row to the class argument at its call, to
  the wrapper's declaration for a wrapper the inventory names, or, for a call with no limit, to the project default,
  adding an explicit class at the call when the case needs more. It rewrites the class at each declaration, upward
  only, to the highest any of its rows needs, in the reviewed diff. A row whose file changed since the run that located
  it, or whose call the script does not recognize, is listed for the session instead of edited.
- What the lint rule accepts. It covers the timeout argument or `timeout` option of a Vitest case, suite or hook, and
  any `timeout` or `timeoutMs` property or parameter default under `__tests__/`. It accepts a call to the class
  function or a name, and rejects a number written directly, arithmetic on one, and a name that resolves in the same
  file to a number. Tests are linted without type information, so helpers are held by the type checker instead: the
  class function returns a distinct `TimeLimit` type, every helper's limit parameter takes it, and a bare number passed
  to a helper, a positional one such as `startRefWriter`'s included, fails the test typecheck. A limit a test checks
  carries the rule's disable comment with its reason. The loss: a bare number exported from one test module and used as
  a Vitest limit in another is not caught; step 1 converts every such site there is, so only a new one could slip
  through, for review to catch.

And two more (Owner, 2:34 pm CT 2026-12-16, "yes, agreed"), with four consequences written in:

- What a project's default becomes. Each Vitest project's default keeps today's value, rounded up to a class, and is
  the floor for the cases that inherit it: a case that needs more takes an explicit class at its call, the default
  never rises for one case, and it comes down only from the script's list once every case that inherits it would fit
  lower. Every project declares its defaults through the class function, the 5 s and 10 s it now inherits from Vitest
  included, and a unit test holds each to its class. One shared bottom class was set aside: it would lower the 30 s
  defaults and add an explicit class to hundreds of integration and E2E cases, buying only faster hang detection.
- When the success signal is read. The unit lands on one `full-portability.yml` dispatch at the verified head in which,
  on Windows and macOS at attempt 1, no case ends at a time limit other than a listed suspected hang, and the timing
  jobs pass; a time limit there is met by an evidenced class move or a suspected-hang listing, then a new dispatch.
  After landing, a verification Errand captured at landing reads the run of consecutive nightlies by § Success signal's
  rules; a night with an unlisted time limit is met the same way and restarts the count. The run's length is a named
  setting proposed with the first derivation. Proving the run before the merge, from branch-head dispatches on separate
  days, was set aside: it holds the merge for days and restarts on any later code change.
- Consequences: the lifted run selects its cases only from nightlies carrying `ci-cross-platform-hardening`'s shard
  record, so it waits for at least one main nightly after that unit merges; the first derivation maps cases to
  declarations from a whole-suite dispatch at the head it edits, after the last base merge; the lint rule also covers
  `AbortSignal.timeout`'s argument; `DEV-RULES.PROJECT` § Test execution and `eslint/README.md` are updated beside
  TECHNICAL-OVERVIEW's runner line, and a failed Linux job's report still counts its passing cases.

The question loop 2's first pass reopened, which measurement mechanisms a generous hang detector needs, was reshaped
with the Owner one question at a time on 2026-12-15 (§ Decided, 3:08 pm to 3:38 pm CT), with a prior-art research pass
between the fourth and fifth questions. No record beyond the JSON reports the nightlies already write and
`ci-cross-platform-hardening`'s shard record remains, so none needs an ADR disposition.

The numbers come from the measurement in the build: the class values and factors, the defaults of the fit's named
settings (approved in the first derivation's reviewed diff), the re-derivation cadence, and the share of a limit that
lists a case.

### Folded inbound entries

#### `6bd28353` Set test time limits from measured hosted durations, not case by case

- _Shapes:_ `§ Direction (timeout sizing from measured headroom with a documented margin)`
- _Created:_ `2026-12-03`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ time limits on subprocess-heavy integration and E2E cases are raised one case at a time after a
  hosted failure, and the next slow runner finds the next case. Of 31 CI runs from 2026-11-24 to 11-29, 15 failed
  their first attempt, 12 of them with a time-limit failure and 7 with nothing else: 19 cases, 27 hits, 16 of them in
  `review-fan-out-lifecycle.test.ts` and `candidate-lineage-settlement.e2e.test.ts`. One passing run took 27.5 s of
  a 30 s limit. On 2026-11-30, run 46448857992 failed four attempts in a row on one case in
  `session-init.e2e.test.ts` ("reopens substantial integration work to an exact task and recovers without stale
  Candidate authority") at 30.13 to 30.22 s of its 30 s limit, then passed on the fifth at 23.8 s; the same case took
  16.8, 19.6 and 22.6 s in three earlier passing runs. That shard's test time was about 1,810 to 1,830 s on the failing
  attempts against 1,440 to 1,500 s on passing ones.

- _Approach:_ read each case's duration from hosted runs over a period, set each limit from the observed spread with
  a stated margin, and record how the limits are re-derived, so a slow runner changes a margin and not a verdict.
  Decide whether a case whose passing time sits near its limit is split or sped up instead.

- _Further evidence:_ on 2026-12-08, on `cutover-notes-removal`'s branch, `save-relock.test.ts` › "takes in saves
  between acceptance and replacement or retains an unsettled guard (ongoing=true)" timed out on hosted Windows shard 7
  three times, at 31.6 to 32.1 s of its 30 s limit (run 48094205842's two attempts and run 48127661782). `main`'s
  nightly run 48028489830 passed it in 16.5 s, but `main`'s weekly targeted pair 47780256833, with the same
  seven-shard layout, passed it in 29.7 s, and the desktop's Windows side passed the whole suite at the branch's
  `6004ab6cc3`. The branch's only change on the case's path does less work. The Owner treated it as a case at its
  limit, not a regression. The same day, `candidate-lineage-settlement.e2e.test.ts` › "repeats the settlement pass
  without appending a second response" timed out at 30.1 s in run 48135430759 and passed on its rerun.

- _Further evidence (`ce3ed151`, from `store-cross-call-sharing`, 2026-12-15):_ hosted Windows failed a different 30 s
  limit on each attempt of run `49581026776` (`Portability targeted (windows-latest, 6)`). New:
  `removal-archive-persist.test.ts`, "'release' lands an opened 'existing' archive file without a preceding save", at
  31.0 s on the first attempt, with an EBUSY removing its temporary copy after ten attempts; it took 7.1 s on the rerun
  and 9.4 to 10.8 s in `main`'s nightly `49507402249`. `save-relock.test.ts`'s case above took 30.5 s on the rerun,
  22.3 s on the first attempt and 18.3 s in that nightly. That unit changes neither file, and both passed in the
  nightly.

- _Captured during:_ `cutover-flip`'s integration and cutover window (Owner, 2026-11-29 and 2026-11-30).

#### `13ac8a2e` Hosted Windows whole-suite timeouts: about 390 cases a night, nearly all the night-to-night flakiness

- _Folded 2026-12-09:_ § Problem / Motivation's five-night count supersedes these counts.
- _Created:_ `2026-12-07`

- _Observation:_ `main`'s first three whole-suite nightlies on hosted Windows (CI runs `47503573614`,
  `47632426717`, `47789551373`) time out 193 cases in 43 files every night and 199 more in 74 files on some nights:
  199 of the 235 cases that change between nights, 129 of which flipped between two nights at the same head. Vitest's
  JSON report records each as `Error: STACK_TRACE_ERROR`, not "timed out"; the durations sit at the case limits (30,
  60, 90, 120 and 180 s). macOS times out 7 cases in 5 files, flaky only.
- _Approach:_ set limits from these measured hosted durations with `6bd28353`; the cause is Git process cost
  (`git-read-reuse`, inbound `190c857a` and `49384a59`, planned before this unit's turn), so re-measure after it lands
  before raising any limit. Count `STACK_TRACE_ERROR` as a timeout in any tooling that reads these reports.

- _Captured during:_ `project-manager.ARC`'s triage of the first nightlies, 2026-12-07 (Owner, 7:30 am CT: "ok,
  agreed"). `git-read-reuse`'s PM brief cites this entry.

#### `d662b4df` Corrected timeout accounting for `13ac8a2e`: about 280 a night, 187 Git-cost candidates after CTSR

- _Folded 2026-12-09:_ § Problem / Motivation's five-night count supersedes these counts.
- _Created:_ `2026-12-07`

- _Observation:_ read with `13ac8a2e`, whose title overstates the rate: 392 is the three-night union (193 steady +
  199 flaky), and one nightly times out about 280 Windows cases (283 in CI run `47789551373`). By caller, that
  night's 283 split into 177 in store suites (43 files), 52 in handler-heavy review, candidate and lifecycle files
  (14) and 54 in others (13; verify-integrity, markdown-fix, local-vitest-related and similar). 42 of the 177 are in
  the `store-ref-import-*` suites, which `cutover-tracked-state-removal` deletes with `lib/store/ref/import/`, so
  after it lands the Git-cost candidates are 187: 52 handler-file and 135 store-suite.
- _Where each goes:_ `git-read-reuse` (now "Git process cost", Heavy, P1; the Owner approved its direction at
  10:33 am and its revisions at 10:50 am CT 2026-12-07) takes the 187 through six phases, including test-side fixture
  reuse with `3bf958d7`, and predicts each phase's effect once Windows baselines are taken. The 54 others go to
  `ci-cross-platform-hardening`'s cause triage first. Store cases whose subject is a heavy migration may still exceed
  their limits after those phases; set those per file from measured hosted durations at the re-measure, and raise
  nothing before it.

- _Captured during:_ `project-manager.ARC`, from `draft-design.GRR`'s per-call traces, 2026-12-07.

#### `822f293f` Use `git-read-reuse`'s draft for the timeout split; `d662b4df`'s counts are superseded

- _Folded 2026-12-09:_ the pre-#1487 baseline; § Problem / Motivation measures against it.
- _Created:_ `2026-12-07`

- _Observation:_ read with `13ac8a2e` and `d662b4df`. `git-read-reuse`'s per-case traces corrected the split of CI
  run `47789551373`'s 283 Windows timeouts: 177 in store suites, of which 48 (not 42) leave with
  `cutover-tracked-state-removal`'s deletion of the import suites; 52 in handler-heavy files; 5 large-corpus
  `markdown-fix` cases, whose repeated Git directory resolution joins `git-read-reuse`'s phase 2; and 49 others,
  12 of them `markdown-fix`'s small cases, which go to `ci-cross-platform-hardening`'s cause triage. The Owner
  approved that draft's cut-back at about 1:25 pm CT 2026-12-07; its draft is the source for these counts from here.

- _Captured during:_ `project-manager.ARC`, from `draft-design.GRR`'s correction, 2026-12-07.

#### `bde1c40b` Hosted Windows runs the store setup chain at 6–8 times its desktop time beside the lifecycle cases

- _Created:_ `2026-12-04`

- _Observation:_ in `store-ref-init-designation.test.ts`, "names join when a clone lacks the published project
  identity, then reads it after joining" (60 s limit) timed out twice on hosted Windows on
  `adopter-install-authority`'s branch, at the limit plus teardown. In run `47239291548` its join step took 7.1 s, as
  on the desktop; the excess sat in the setup chain (publisher init with 72 `git` starts, store push with 44, commit
  and clone, CLI reload), which ran beside `review-status-base-movement`'s lifecycle cases (53–65 s each) on the same
  runner. Hosted ran init-only cases at about twice the desktop's time and the clone-and-join remainder at about 6–8
  times. `main`'s one hosted Windows sample passed at 59.9 s with teardown; hosted Windows has no other `main` data,
  since its schedule leaves the store suites out. The sibling "joins without minting a project ID" uses 74–89% of its
  60 s limit there; four other cases in the file run the same init, push and clone chain under 90 s limits.
- _Approach:_ evidence for `6bd28353`'s limits from measured hosted durations, and for keeping the store suites off a
  runner while the lifecycle cases run. Inbound `190c857a` and the join entry in `git-read-reuse` hold the per-start
  cost.

- _Captured during:_ `adopter-install-authority`, 2026-12-04; routed by `project-manager.ARC` (Owner, 8:25 am CT, in
  `process-task-loop.AIA`: "ask the PM - they already have a plan for this root issue, but see how this factors in").

#### `523d93ea` Re-derive the two join cases raised to 90 s by a one-time exception

- _Created:_ `2026-12-04`

- _Observation:_ `store-ref-init-designation.test.ts`'s "names join when a clone lacks the published project
  identity, then reads it after joining" and "joins without minting a project ID" went from 60 s to 90 s in
  `177436e815` on `adopter-install-authority`'s branch, matching the file's four other cases on the same init, push
  and clone chain. The Owner approved it at 8:30 am CT 2026-12-04 ("yes, as recommended - go ahead") as a one-time
  exception to working-memory rule `2789f9f4`, which still holds for every other case. The evidence is `bde1c40b`.
- _Approach:_ when `6bd28353` sets limits from measured hosted durations, re-derive these two with the rest rather
  than keeping 90 s as given.

- _Captured during:_ `adopter-install-authority`, 2026-12-04; routed by `project-manager.ARC` at that session's
  request.

#### `cc741dc1` Record a per-platform margin for a test near a fixed product deadline

- _Shapes:_ `§ Direction, timeout sizing with a documented safety margin.`
- _Created:_ `2026-10-28`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-28).

- _Observation:_ `storage-ref-backend`'s twenty-clone burst case ran 30 s on Linux and 350-383 s on hosted Windows,
  where one settle pull hit the 120 s sync deadline. The suite runs only in scheduled or dispatched portability, so
  the margin shows only when a dispatch is paid for, and Linux never shows it.

- _Approach:_ give a case near a fixed product deadline a recorded per-platform margin, or scale its concurrency to the
  runner.

- _Evidence:_ `fix-check-1/verification.md` § Windows discriminators, under
  `storage-ref-backend`'s review and measurement evidence (kept outside the repository), `verification/prepublication/`.

- _Captured during:_ triage of `storage-ref-backend`'s process lessons, 2026-10-24 (Owner-approved).

#### `c51313bb` Measure test headroom inside reused unit workers, not only in isolation

- _Split 2026-12-09:_ the local-machine half went to `local-gate-admission` as its inbound `39a3b9bb`; the hosted
  half is answered by § Hosted time limits.
- _Shapes:_ `Direction — "Measure duration-to-timeout headroom across the suite" and the timeout-sizing`
- _Created:_ `2026-10-28`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-28).

  decision.

- _Observation:_ The repository inventory suite's 30-second setup hook timed out on intel-mbp in full `test:unit`
  run `0f7adf45ca124f81bc0f9dc93142e937` (one of two failed `test:unit` runs among eight there on 2026-10-27), while
  the same scan takes 6.8 seconds standalone on that runner. The run showed no host contention: CPU busy at most 39%
  of eight threads, CPU, memory and I/O pressure under 1%, 10.6 GB available. The unit project runs `isolate: false`,
  so the hook runs in a worker carrying earlier files' heap; garbage-collection pressure on this allocation-heavy scan
  is the suspected inflation, not a shown one. A budget sized from an isolated run misses it.

- _Approach:_ When measuring headroom, take in-suite durations from reused workers on the slowest eligible runner,
  then decide whether allocation-heavy suites belong in the isolated project, need worker recycling, or take a sized
  timeout. The scan itself was halved in parse work by `perf(command-input): parse each scanned module once`
  (standalone 6.8 to 4.8 seconds on intel-mbp); whether that keeps this hook under budget in a reused worker is
  unproven.

- _Second runner, 2026-10-28:_ A forced merge gate at head `8cad4cecf` ran `test:unit` (plan `c4aefc03`) on m4-mini
  beside that gate's `lint:ts` and `typecheck:test` plans, with no other work on the runner. Five cases exceeded the
  5,000 ms per-test timeout: `line-merge-api` (declaration transpile), `entry-merge`, `source-presentation`,
  `source-verify` and `local-example-inputs`. The plan's backend took 131.5 seconds, against 84 seconds for the same
  three-plan shape that morning. Per-plan worker counts against the runner's cores are unexamined; how much of the
  timeout pressure is three plans sharing one runner, rather than worker reuse, is unshown.

- _Third instance, 2026-10-28:_ a routed full `test:unit` run from `distributed-check-shards` failed one case of
  19,404: `local-example-inputs.test.ts` "keeps a probe's leading byte order mark in known runtime
  qualification", the first `qualifyNodeRuntime` call in its file, passed the 5,000 ms timeout while its five
  sibling cases took 0.7–1.7 s each. The whole file passes in 1.9 s locally. A cold first call (the first dynamic
  import of the check-runner example's runtime module) under full-suite load is the suspected cost, not a shown
  one. The log is `test%3Aunit.5b6708d1-d2b8-4fd8-a8b5-245b535fb08e.log` under that work unit's private Git
  directory, in `arc-checks/` (checkout-local).

- _Captured during:_ Errand `inventory-scan-setup-timeout`, 2026-10-27; the residual after its scan fix.

#### `be0aa18d` Make the end-to-end subprocess budget tolerant of a loaded machine

- _Split 2026-12-09:_ the local-machine half went to `local-gate-admission` as its inbound `65e1a9fe`; the hosted
  half is answered by § Hosted time limits.
- _Checked 2026-12-09:_ the helpers' fixed subprocess budget is now `CALL_LIMIT`, 30,000 ms in
  `__tests__/helpers/call-limit.ts`, not 10,000 ms. What remains is the per-test limits on a loaded machine.
- _Created:_ `2026-09-30`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: test-suite-contention-hardening`), housekeep drain (2026-09-30);
  captured during `local-ci-capacity-qualification` Task 3.3, 2026-09-08.
- _Observation:_ `__tests__/e2e/helpers.ts` kills a spawned CLI after a fixed 10 000 ms and the tests assert it did
  not time out; `command-input-no-input.e2e.test.ts` alone passes that budget at twelve call sites. The subprocesses
  finish in roughly 5.6 s at rest, so the margin is about 2x. Measured on the Mac mini guest: two of 36 jobs failed
  the assertion when three anchors ran concurrently (1.90x slowdown, implying ~10.6 s), while 13 solo, 8 two-slot,
  and 16 four-slot jobs passed. The CLI behaved correctly in every failure — right stderr, right exit code — only
  slowly.
- _Observation:_ not currently reached in CI. Every failed job across the last 120 workflow runs was checked on both
  routes and none carries the signature; hosted gives each job a dedicated machine. It becomes reachable the moment
  several jobs share one host, which is exactly what a local runner does.
- _Approach:_ settle a load-relative or environment-scaled budget that keeps the prompt-termination guard while
  removing machine-load fragility, including whether other suite wall-clock assumptions share the exposure. A
  simple unconditional increase would weaken the guard it is meant to preserve.
- _Observation:_ blocks nothing today, but it is what caps the Mac mini at two runner slots rather than three — a
  9.4 percent throughput difference — so it has a concrete payoff if the local runner ships.
- _Follow-up evidence:_ PR #588's first E2E shard-3 run timed out after 30 seconds in
  `errand.e2e.test.ts`'s foreign-generation promotion test while the self-hosted runner was loaded. The complete
  file passed locally (47 tests in 77.38 seconds), and the unchanged shard passed on its one-job rerun (5m05s).
  This exposes the same load-relative fragility at Vitest's per-test budget, not only the helper's 10-second
  subprocess budget, and should be included when auditing other fixed wall-clock assumptions.
- _Additional evidence captured during:_ `recover-integration-context-across-staged-archive-sweep` Errand,
  PR #588, 2026-09-10.

#### `edd3e5b5` Windows test cleanup fails with EBUSY or EPERM after timeouts and on random cases

- _Split 2026-12-09:_ the cleanup failures went to `ci-cross-platform-hardening` as its inbound `3ebac08b`; the
  timeouts stay here, in the measured residue.
- _Shapes:_ `Direction, the audit of non-timeout failures for temp-tree cleanup ownership.`
- _Created:_ `2026-12-07`

- _Observation:_
    - `e2e/session-init` lines 575, 727 and 809 time out at 30 s on Windows, then EBUSY removing their
      `arc-prepared-copy-*` temporary directories (`main` at `4d3241edb1`, CI runs `47216705968`, `47221578003`); the
      2026-12-07 nightlies still time out three of its cases. macOS timed out line 575 once at 30.2 s, passing on rerun.
    - `decompose-v3-repository-plan`: EPERM removing a `decompose-worktrees` temporary directory, 17 cases on a branch
      and 18 on `main`, 7 of the branch's not among `main`'s, so the lock lands on cases at random.
    - Unattributed timeouts: `user.test.ts:330` ("prevents a save from reading a torn identity-global load
      materialization"), twice on one branch; and `notes-export-state-coherence`'s "projects mixed-uncontested
      compaction divergence", which once read `git note out of date` instead of the divergence headline.

- _Approach:_ the timeouts join `13ac8a2e`'s set and its re-measure after `git-read-reuse`; the cleanup failures look
  like a timed-out case removing a tree its child processes still hold, so give each temporary tree one owner that
  stops those processes before removing it.

- _Captured during:_ split from the `platform-path-defects` Errand (inbox `f5265bd8`), 2026-12-07.

#### `913378b3` Reassess contention hardening after the storage and runner work, and assess decomposition

- _Split 2026-12-09:_ the reassessment and the decomposition assessment it asks for are done (§ Boundary
  decision); the store investigation below stays here.
- _Shapes:_ `` § Commitment Boundary. Its waits are met: `storage-ref-backend`, `machine-check-runner` and ``
- _Created:_ `2026-11-10`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

  `distributed-check-shards` have shipped, and the store-suite cost was partly measured on 2026-10-29
  (`analysis-test-suite-cost-baseline.md` § Store-suite process cost).

- _Observation:_ The existing draft now covers several outcomes, while the shared runner pool and
  `distributed-check-shards` / `machine-check-runner` work change its execution and admission assumptions. The store
  backend and eventual cutover also change fixture costs and dependencies. Earlier evidence should be remeasured
  against that resulting setup before choosing remedies.

- _Approach:_ Keep the work unstarted for now. Reassess the remaining concerns after the storage/backend and runner
  work settles; explicitly decide whether to wait through `storage-cutover`. At that planning pass, assess a
  decomposition into cohesive work units before launching the broad existing scope. No child cut-map or new
  `Depends On` edge has been approved by this sequencing discussion.

- _Store-suite follow-up (Owner, 2026-10-27):_ Evaluate performance after `storage-ref-backend` lands, when
  capacity allows. This focused evaluation is an exception to the broader hold above: it need not wait for
  `storage-cutover` or launch the whole contention-hardening WU. It is outside SRB and nonblocking for its landing,
  the storage program, and release. At drain, size any resulting work as independent Errand(s) or a dedicated
  performance WU, checking overlap with this candidate home before choosing placement.

- _Store baseline:_ Remote run `7a9be2c4a58241209103890f148f3bfc`, head `8412e79235b25b8435479e401307cfe0ead51600`, on
  `air-battery` with two Vitest workers: 1,264.97 seconds total (21m05s), 1,258.69 seconds execution (20m59s), 1.40
  seconds preparation, and 0.00061 seconds runner admission wait. Vitest reported 277 passing files and 5,018 passing
  cases; transform took 8.69 seconds. The slowest 20 files contributed about 42% of aggregate test duration. Aggregate
  durations overlap across workers and are not serial wall time; this one run establishes neither a performance floor
  nor a promised speedup.

- _Store investigation:_ Profile fixture setup versus behavior, subprocess counts, and the slowest families.
  Source-confirmed candidates are repeated real `peerStore.pull()` before individual remote observations, full
  root/origin/peer fixture copies per case, repeated Git configuration and migration setup, and repeated CLI
  syntax discovery. Immutable fixture templates are already cached, and file parallelism and duration-balanced
  shard assignment already exist. Measure before changing them; preserve fresh mutable repositories, assertions,
  and real Git, hook, sync, and recovery coverage. Do not turn a speed improvement into a coverage reduction.

- _Store coordination and validation:_ `machine-check-runner` and `distributed-check-shards` own pool execution
  and shard dispatch. Coordinate with them rather than duplicating that work. Rebaseline as they land; compare
  fixed test populations on the same runner and worker settings, recording wall time and aggregate work separately.
  Distinguish elapsed-time savings from more parallel capacity from savings due to doing less repeated work.
  Check the cutover suite inventory before investing in fixtures that will retire.

- _Store source loci:_ Under `packages/arc-framework/__tests__/helpers/`: `store/ref-remote.ts`,
  `store/ref-fixture.ts`, `prepared-repository.ts`, `store/suite-tools.ts`, and `store/import-fixture.ts`.
  Timing evidence: `remote-check history 7a9be2c4a58241209103890f148f3bfc --json` and the primary checkout's
  `.git/worktrees/arc-framework.storage-ref-backend/arc-checks/` log
  `test%3Astore.382dbb63-487a-4797-b714-6ac174e5d808.log`.

- _Captured during:_ `machine-check-runner` launch and distributed-shard co-design discussion, 2026-10-26.

#### `50c6764f` Name the per-file queue in the hang hand-off, and expect the nightly to count timeouts after this unit lands

- _Folded 2026-12-15:_ own-work coverage: § Hosted time limits § Decided, the lifted-limit run, and § Success signal.
- _Shapes:_ `§ Hosted time limits, the lifted-limit run and the hang hand-off`
- _Created:_ `2026-12-10`
- _Id:_ `50c6764f`

- _Observation:_ this draft sends a hang to `ci-cross-platform-hardening`'s inbound list while that unit is open, and to
  a personal capture once its verification Errand has closed. Between the two, after that unit lands and while its
  per-file Errands run, a hang goes to that Errand queue, and the draft does not say so. The hand-off conditions it
  marks as not yet confirmed were approved by the Owner in `ci-cross-platform-hardening`'s session (8:11 am CT
  2026-12-09, as the two rules agreed between the units; the timer list and the late personal capture with its first
  review pass, 8:36 am CT). Also new: that unit adds a tracked list of known Windows and macOS failures and a check that
  reads each nightly against it (Owner, 8:03 am CT 2026-12-10). The check reports timeouts without turning red until
  this unit's derived limits have landed. Its verification Errand then makes them count, so a timeout is red unless its
  case is listed as a hang; if this unit lands later than that Errand, a personal capture holds the change.
- _Approach:_ correct the hang paragraph with the middle destination, drop "not yet confirmed", and read the success
  signal against a nightly that will count timeouts. A listed case that times out in the run meant to prove its fix is
  rerun with its limit raised tenfold on a throwaway branch, so it reaches this unit only with its platform fix proven.
- _Captured during:_ `ci-cross-platform-hardening` draft-design, the design review's fresh loop, 2026-12-10
  (Owner-approved, 8:38 am CT).

#### `2697995b` Leave a limit a test checks unlifted in the lifted-limit run

- _Folded 2026-12-15:_ own-work coverage: § Hosted time limits § Decided, every declared limit takes a class, except a
  limit a test checks.
- _Shapes:_ `§ Hosted time limits, the lifted-limit run and the hang hand-off`
- _Created:_ `2026-12-14`
- _Id:_ `2697995b`

- _Observation:_ the lifted-limit run multiplies every limit, helper limits included. `anchored-sequence.e2e` asks
  `runArcAnchoredSequence` for a 2-second timeout, keeps its child alive for 12 seconds and requires the timed-out
  result within 9 seconds, so lifting that limit fails a healthy test, which the run would not read as a hang.
- _Approach:_ the lifted-limit run leaves alone a limit a test sets as the behavior it checks, as
  `anchored-sequence.e2e` does. `ci-cross-platform-hardening`'s spec carries the same exception for its own
  raised-limit run.
- _Captured during:_ `ci-cross-platform-hardening` create-spec, spec review pass 3 and its fix check (Owner-approved,
  9:23 and 9:35 am CT 2026-12-14).

#### `2b7f645d` Give four evidence-probe Git calls a limit the portability check can name

- _Folded 2026-12-16:_ § Hosted time limits § Decided, every declared limit takes a class: the four probe calls take a
  named class, and the loss this entry states is accepted (Owner, 9:12 am CT, replacing the 7:56 am CT fold).
- _Shapes:_ `§ Hosted time limits § Decided: every declared limit takes a class, and the read of a case ended by a
  helper the time-limit error does not reach`
- _Created:_ `2026-12-15`
- _Id:_ `2b7f645d`

- _Observation:_ Four test call sites pass a fixed `AbortSignal.timeout` to `createExecaGitExec` inside the Git
  callbacks they hand to evidence probes: `ref-host-backend-evidence.test.ts` (5 s, into `probeBackend`),
  `ref-host-race-evidence.test.ts` (two, 5 s) and `store-ref-host-lease-races.test.ts` (3 s), into
  `probeReceiverLeaseRaces`. When the signal fires, the production executor cancels the process and throws a
  `GitProcessError` of kind `canceled`. The probes record that as evidence: the contender's rejection is the race
  probe's own subject (`__tests__/benchmarks/ref-host-lease-races.ts:63`, kept as `receipt.processFailure`), and
  `ref-host-backend.ts:68` treats a refusal the same way. So the limit never reaches the test as
  `TestTimeLimitError`. `ci-cross-platform-hardening`'s helper sweep recorded these sites as handling their own limit
  (Owner, 4:18 pm CT 2026-12-15), since rethrowing the class would change what the probes report, including on the
  real-host evidence runs. The loss: a hosted limit at these sites shows as an ordinary failure, red in the
  known-failures check and listable only by its message text, not as a time-limit case. Who reads that red reopens
  this: `ci-cross-platform-hardening`'s nightly check until that unit lands, then the known-failures check's reader.
- _Approach:_ These are helper limits in this unit's inventory. Passing the case's abort signal, as the helper default
  decided here does, or a named class at the call site, settles them only if the probes keep a limit apart from a
  rejection they measure. That is a probe-design choice this unit makes with the inventory.
- _Captured during:_ `ci-cross-platform-hardening` Task 1.3.c, the sweep for helper time-limit sites.

## Scope boundary (Won't Do)

- Non-timeout failures, including cleanup failures after a timeout: `ci-cross-platform-hardening`, whose spec takes them
  (§ 6 and § 8, after folding inbound `3ebac08b`) and which raises no time limit.
- Command speed, the latency gate, and the product reads that make store cases slow: `store-cross-call-sharing`.
- Git process cost: `git-read-reuse`, shipped.
- How machines place checks: arc-homelab.
- Local admission, selection by reach, and budgets: the three cohort members.
- Paid or larger runners.

## Inbound dispositions

Owner's planning pass, approved at 7:27 am CT 2026-12-09.

| Entry      | Outcome                                                   | Where                                               | Reason                                                 |
| ---------- | --------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------ |
| `6bd28353` | fold                                                      | § Hosted time limits                                |                                                        |
| `13ac8a2e` | fold                                                      | § Hosted time limits                                | counts superseded by § Problem / Motivation            |
| `d662b4df` | fold                                                      | § Hosted time limits                                | counts superseded by § Problem / Motivation            |
| `822f293f` | fold                                                      | § Hosted time limits                                | the pre-#1487 baseline                                 |
| `bde1c40b` | fold                                                      | § Hosted time limits                                |                                                        |
| `523d93ea` | fold                                                      | § Hosted time limits                                |                                                        |
| `cc741dc1` | fold                                                      | § Hosted time limits                                |                                                        |
| `c51313bb` | fold the hosted half; route the local half                | § Hosted time limits; `local-gate-admission`        | local load is admission's; new entry `39a3b9bb`        |
| `be0aa18d` | fold the hosted half; route the local half                | § Hosted time limits; `local-gate-admission`        | local load is admission's; new entry `65e1a9fe`        |
| `edd3e5b5` | fold the timeouts; route the cleanup half                 | § Hosted time limits; `ci-cross-platform-hardening` | cleanup is a non-timeout failure; new entry `3ebac08b` |
| `913378b3` | dismiss the reassessment; fold the store investigation    | § Hosted time limits                                | this pass re-measured and assessed the cut             |
| `835bd70b` | fold                                                      | § Local gate admission and execution                |                                                        |
| `839d3fbd` | fold                                                      | § Local gate admission and execution                |                                                        |
| `0d3d83cc` | fold                                                      | § Local gate admission and execution                |                                                        |
| `14d1a14a` | fold                                                      | § Local gate admission and execution                |                                                        |
| `c724324a` | fold the declared requirement; reject the placement half  | § Local gate admission and execution; arc-homelab   | placement is local tooling, outside ARC                |
| `0a5cd175` | fold                                                      | § Test selection by reach                           |                                                        |
| `b7d0d092` | fold                                                      | § Test selection by reach                           |                                                        |
| `fe725742` | fold                                                      | § Test selection by reach                           |                                                        |
| `3ccc36b7` | fold                                                      | § Test-cost budgets and shard balance               |                                                        |
| `525f76af` | fold                                                      | § Test-cost budgets and shard balance               |                                                        |
| `54b6b816` | fold                                                      | § Test-cost budgets and shard balance               |                                                        |
| `b29e4eca` | fold                                                      | § Test-cost budgets and shard balance               |                                                        |
| `e089c239` | fold the local duration source; reject the placement half | § Test-cost budgets and shard balance; arc-homelab  | placement is local tooling, outside ARC                |
| `f13db13e` | reject                                                    | arc-homelab                                         | placement is local tooling, outside ARC                |
| `db4fbb2c` | reject                                                    | arc-homelab                                         | placement is local tooling, outside ARC                |

The arc-homelab rows reached its backlog through `project-manager.HL` at 7:22 am CT, held for its 12-15 review (Owner,
7:20 am CT). arc-homelab's PM backlog holds each as its own entry: `c724324a` ("Match check admission to runner heap
requirements"), `e089c239` ("Size local store shards to the machines they run on"), `f13db13e` ("Account for
faster-runner waits before overflowing long checks") and `db4fbb2c` ("Charge `test:changed` for what its selection
actually uses"). Its queue on 2026-12-15 takes `db4fbb2c` and `f13db13e` with its item 4 (m4-mini's memory), `c724324a`
after item 4 and `e089c239` after item 6. ARC loses nothing, since placement is local tooling; the machine-fit and
placement benefits arrive as those items land.

Owner's planning pass over later arrivals, approved at 2:39 pm CT 2026-12-15.

| Entry      | Outcome | Where                                                                  | Reason                              |
| ---------- | ------- | ---------------------------------------------------------------------- | ----------------------------------- |
| `50c6764f` | fold    | § Hosted time limits § Decided, the lifted-limit run; § Success signal | own-work coverage                   |
| `2697995b` | fold    | § Hosted time limits § Decided, a limit a test checks                  | own-work coverage                   |
| `ce3ed151` | fold    | `6bd28353`'s further evidence                                          | evidence for limits the build sizes |

Owner's planning pass over `2b7f645d`, approved at 7:56 am CT 2026-12-16 and revised at 9:12 am CT.

| Entry      | Outcome | Where                                                              | Reason                                                       |
| ---------- | ------- | ------------------------------------------------------------------ | ------------------------------------------------------------ |
| `2b7f645d` | fold    | § Hosted time limits § Decided, every declared limit takes a class | a named class at each call; the entry's stated loss accepted |

## Continuity

- **Readiness:** formalization-ready: loop 4's first pass (2026-12-16) drew 25 findings, settled at 9:12 am CT by a
  cut-back to the 12-09 helper rule and `ci-cross-platform-hardening`'s § 9 routing, in-place fixes, and particulars
  handed to create-spec; readiness re-run at 9:20 am CT: ready, with five particulars for create-spec to settle at its
  entry. All three review loops ended at their first pass as `re-entered` (Owner, 1:56 pm, 3:04 pm and 4:02 pm CT
  2026-12-15); the measurement design was reshaped one question at a time from 3:08 pm to 3:38 pm CT, and four questions
  were reopened and settled one at a time by 7:54 am CT 2026-12-16 (§ Hosted time limits § Open).
- **Resolved:** the boundary (§ Boundary decision) and every decision in § Hosted time limits § Decided, with the
  dividing lines agreed with `ci-cross-platform-hardening` (including the nightly's Linux leg, 2:30 pm CT 2026-12-15)
  and `store-cross-call-sharing`.
- **Dropped from the 2026-08-10 draft, on purpose:** contention as the cause, which § Problem / Motivation replaces;
  reproducing contention with concurrent suites, whose local half `local-gate-admission` holds; the choice among
  serializing suites, contention-aware scheduling and sized limits, settled as derived limits; the audit of non-timeout
  failures, which `ci-cross-platform-hardening` owns. Its rule against loosened assertions stays in § Decided.
- **Open:** only the numbers the build measures; the five particulars loop 4 handed on and five more found in
  discovery were settled at create-spec (§ Hosted time limits § Open).
- **Next:** the spec, `detailed` · RFC (create-spec, 2026-12-16). The split landed on 2026-12-09:
  `local-gate-admission`, `test-selection-by-reach` and `test-cost-budgets` are planned in `test-suite-health`.

---
