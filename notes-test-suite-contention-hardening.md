# Notes: test-suite-contention-hardening

The planning and review history of this design unit.

## Draft review, loop 1

- **Pass 1 of 2** (2026-12-09; `Class` `Heavy`): one fresh headless Codex pass through the host's review route on a
  disposable clone at `main` `6ba21605e7`, with the draft, meta and inbound list copied in. Rubric:
  `assess-draft-readiness`, `assess-design-proportionality`, `design-audit` and `source-grounding`, with the project's
  review bar (a) to (c). 504 s; 2.71 M input tokens (2.57 M cached), 17 k output tokens.
    - 5 critical, 6 major, 4 minor; all 15 verified against source, none refuted. F12 regraded from major to minor:
      arc-homelab's backlog holds all four placement entries. Recorded with `arc review adversarial record`
      (`draft-readiness`, pass 1).
    - Shared causes: `measurement-record` (F1, F2, F4, F5, F8, F11), what the runs record and what counts as a clear
      night; `limit-declaration` (F3, F7), which declarations take a class and at what grain; `route-out-accounting`
      (F9, F10, F12), deferrals and route-outs without a trigger or a named receiver.
    - Approved (Owner, 1:56 pm CT 2026-12-15, "agreed - return to shaping"): all 15 as fixes. F1 to F8 are new design,
      settled through reshaping. F9 to F15 are local corrections, F13 and F14 as cuts. Fix check declined, since the
      return to shaping supersedes these folds.
    - Author corrections after the pass: the reviewed copy predates the 8:41 am CT 12-09 save, which marked
      `ci-cross-platform-hardening`'s relayed conditions as relayed rather than Owner-approved and marked
      twenty-publisher coverage open. An earlier claim to the Owner, that Linux jobs record durations on every push to
      `main`, was wrong: the integration and E2E jobs run on no push, and no Linux CI job runs the bursts by default.
    - Stop reason: `re-entered`. The return covers what the runs record, how limits derive from it and what counts as
      clear (F1 to F8); no `Novel` ratchet and no boundary change.
    - Kept files: prompt `439aa53b3d99dfeb5539e4aaa591bbcf442032c7a47babad502a50199da690e2.md` and report
      `ea2060c78d4841bff4394b29decaee98ebc3e43abc7d6bd14a3130b176d3f77a.md`; reviewed versions: draft
      `9de240adc8ae7cd4e70213bdd41e645457d6436a98c16c6529236ee47faad28b.md`, meta
      `40d828decc387728d6c108f4a64cf6861183e1cc6dac67bdbeb96c7b3c33cae5.md`, inbound
      `2d1e72fb7d9cb08cc13332a8da4f21b6a50beedc868995949109c03cab514a78.md`.

## Reshaping, 2026-12-15

- **Before:** `main` taken in at `6cbd97ad8e` (Owner, 1:56 pm CT). The old build's `arc save` and recovery audit each
  lost their projection lease after about five minutes; the new build saved in a second (capture `843d209c`).
- **Owner decisions (2:33 pm CT, "I agree with all your leans here, as proposed"):** a generous fit with five named
  settings approved in the first derivation's reviewed diff; Linux durations from a Linux leg in the nightly, outside
  its verdict; a night counts only when its record is whole; four lifted-run outcomes, a per-shard record written as it
  goes, and a follow-up dispatch; a limit a test checks keeps its literal value; a declaration that registers many cases
  takes its slowest case's class; helpers and per-test hooks follow the case they run in; suite-level hooks are measured.
- **Agreed with `ci-cross-platform-hardening` (2:30 pm CT):** no collision with its check or verification; whichever
  unit lands second merges. Its hang-routing conditions are cited from its spec § 9 rather than as a relay.
- **Author's refinements, shown to the Owner before approval:** the lifted run uses tenfold, the factor that unit's
  raised-limit run uses; a helper's default ends just inside the running case's limit, read at run time; the follow-up
  dispatch splits by case where a file will not fit a job; the marker for a limit a test checks is the lint rule's
  disable comment.
- **Owner's planning pass (2:39 pm CT, "yes, agreed as proposed"):** `50c6764f` and `2697995b` folded as own-work
  coverage; `ce3ed151` folded as evidence under `6bd28353`.

## Draft review, loop 2

- **Pass 1 of 2** (2026-12-15; `Class` `Heavy`): one fresh headless Codex pass through the host's review route on a
  disposable clone at `main` `6cbd97ad8e`, with the draft, meta, inbound list, the cohort's sibling records and the
  route-out neighbors' specs copied in. Same rubric as loop 1, with loop 1's findings as labeled context only.
    - 6 critical, 9 major, 3 minor in 718 s; all 18 verified against source, none refuted. F14 regraded from major to
      minor: arc-homelab's backlog holds all four placement entries, and the finding recurs because arc-homelab is
      outside the review clone. Recorded with `arc review adversarial record` (`draft-readiness`, record 2).
    - Origins: F1 to F8, F10 to F12, F13 and F15 in the 2026-12-15 reshaping, which the author wrote from leans the
      Owner approved in one turn; F6 and F7 in the author's own refinements; F3 in a success-signal rewrite the Owner
      was not shown. F9, F14, F16 and F17 in the original draft. The measurement design drew most findings in both
      loops' first looks.
    - Approved (Owner, 3:04 pm CT, "ok, agreed"): return to shaping on which measurement mechanisms a generous hang
      detector needs (F1 to F12), worked question by question; F9's `store-cross-call-sharing` sentence, F14 and F15
      corrected in place; F16 to F18 cut; F13 left to the build; the original success signal restored, made checkable
      (every night in order at its first attempt, a rerun night passed over). Fix check declined.
    - Stop reason: `re-entered`.
    - Kept files: prompt `adcc5ea5be6b0c207e42a83d6e784c433f69fd70325cb66cbdd56fe011d635ca.md` and report
      `6d5f2f40e194d883dfd77dc697c5f6080d56a8d338b7b44267dc88304affa74a.md`; reviewed versions: draft
      `dd4b26a85f88efd0b4395428bfded451bb03ddddc57b522b63d3941d99d706c4.md`, meta
      `40d828decc387728d6c108f4a64cf6861183e1cc6dac67bdbeb96c7b3c33cae5.md`, inbound
      `2d1e72fb7d9cb08cc13332a8da4f21b6a50beedc868995949109c03cab514a78.md`.

## Reshaping, 2026-12-15, second

Worked with the Owner one question at a time, each wording shown before it counted as settled:

- **What the derivation reads (3:08 pm CT, timeouts added 3:21 pm CT):** each case's passing runs from the JSON reports
  the nightlies already write, and a timeout as a sample of at least its limit; other failures, skips and unloaded files
  contribute nothing. A class rises on one sample and falls only after several nights, never while a timeout is among
  the nights read. The whole-night rule, the custom reporter and the per-shard records are gone.
- **What the lifted run lifts (3:11 pm CT):** only files holding a case with no passing run, tenfold, each lifted limit
  capped to fit a job, jobs planned for the worst case; its own JSON reports are its record.
- **How its failures become hangs (3:13 pm CT, wording 3:21 pm CT):** `ci-cross-platform-hardening`'s
  `TestTimeLimitError` or Vitest's case-timeout error, with a session read for a long failure carrying neither; a case
  ended at the cap is unresolved, not proven hung, is not sized from that run, and goes for investigation. Build step 2
  follows that unit's merge.
- **Prior-art research (3:17 pm CT, at the Owner's ask):** one headless Codex research pass, 128 s; it confirmed the
  class-times-factor shape and found no published percentile, margin, window or lowering rule, and it supplied the
  timeout-as-lower-bound correction. Report kept in the runs folder as `research-timeouts/report.md`.
- **Limits outside a case (3:21 pm CT):** inside a case a helper has no limit of its own and passes the case's abort
  signal to its child; a helper names a class only for an earlier stop or where no case runs; suite-level hooks take one
  hook class, with a higher class allowed for heavy setup.
- **Fitting rules (3:38 pm CT, "all sounds reasonable to me"):** the factor from a percentile of per-case ratios above a
  Linux floor; a case's class covers its slowest sample on every platform; classes a fixed ratio apart from today's
  smallest limit; a project default is the bottom class; a shared declaration takes its highest member's class and
  falls only when all allow; a reviewed move stands until the ordinary rule lowers it.
- **Loop exit (3:44 pm CT, "ok, agreed"):** author corrections on the re-read (the lifted-run outcomes merged, the abort
  signal reached through `getCurrentTest()`, the 2 s floor's provenance); helpers pass the signal in build step 1 and
  drop their default limits in step 3. Proportionality `proportionate`; readiness `ready`; `arc check increment`
  selected none of its 25 checks, since no tracked file changed.

## Draft review, loop 3

- **Pass 1 of 2** (2026-12-15; `Class` `Heavy`): one fresh headless Codex pass through the host's review route on a
  disposable clone at `main` `6cbd97ad8e`, with the draft, meta, inbound list, the cohort's sibling records, the
  route-out neighbors' specs and inbound lists, the measurement evidence and the prior-art research copied in. Same
  rubric as loops 1 and 2, with loop 2's findings as labeled context only.
    - 7 critical, 12 major, 2 minor in 755 s; all 21 verified against source, none refuted; the reviewer's window probe
      rerun with the same output. F19 regraded from major to minor: arc-homelab's `BACKLOG.md` holds all four placement
      entries. Recorded with `arc review adversarial record` (`draft-readiness`, record 3).
    - Trend: the measurement design drew most findings in a third consecutive look (loop 1 F1 to F8, loop 2 F1 to F12,
      loop 3 F1 to F13, F16, F17); most attack the exactness of an automatic derivation a generous hang detector does
      not need. F2 traces to the author presenting the abort signal as covering cleanup after the research warned it
      does not; F6 to the author's 3:21 pm timeout amendment.
    - Approved (Owner, 4:02 pm CT, "ok, agreed"): return to shaping one question at a time on deriving upward only (F11,
      most of F12), what a timeout means for sizing (F6), helper cleanup (F2) and the first Linux measurement (F10);
      F1, F3 to F5, F7 to F9 and F12 to F21 corrected in place. Fix check declined.
    - Stop reason: `re-entered`.
    - Kept files: prompt `7eec182ce59732cceaa4bf325586d2b1a18f73130bb6dbde66d589798c24d991.md` and report
      `3acb95722cf4aefbd1231c47f84b7bd18de69d96a2a3dd75ce91e43563eab476.md`; reviewed versions:
      draft `278315d4beeb7226c4f09b253531dbaa9edd7094ded8e8af7d98e0ecb3bd0afb.md`, meta
      `40d828decc387728d6c108f4a64cf6861183e1cc6dac67bdbeb96c7b3c33cae5.md`, inbound
      `2d1e72fb7d9cb08cc13332a8da4f21b6a50beedc868995949109c03cab514a78.md`.

## Reshaping, 2026-12-15 to 12-16, third

The four questions loop 3 reopened, worked with the Owner one at a time, each wording shown before it counted as
settled:

- **Upward only (4:20 pm CT, "ok, agreed - A"):** the derivation raises a class or factor on one sample and never lowers
  one; it lists what could come down, and a session lowers from the list in a reviewed change. The first derivation is
  such a change.
- **Where a suspected hang goes (4:26 pm CT, at the Owner's ask for `project-manager.ARC`'s input, since
  `ci-cross-platform-hardening` closes soon):** per-suspect personal § Errand captures plus known-failures list entries,
  ranked by `project-manager.ARC` (Owner, 4:31 pm CT, "ok, agreed"); the reader is the session running the inbox drain,
  `primary.ARC` by default (4:33 pm CT, "yes, agreed"); both relayed by `project-manager.ARC`. Ends when
  `test-cost-budgets`' `54b6b816` lands.
- **What a timeout means for sizing (7:43 am CT 2026-12-16, "yes, agreed as proposed"):** a timeout never raises a
  class. It flags its case as a suspected intermittent hang when the case's passing runs fit its class with the margin,
  and keeps the case off the come-down list; it replaces the 3:21 pm CT reading of a timeout as a sample of at least its
  limit (loop 3's F6). The success signal's hang exception was brought in line with the 4:31 pm CT routing at the same
  edit.
- **Helper cleanup (7:48 am CT 2026-12-16, "agreed, let's go with A"):** a helper stops its child a named grace period
  before the case's deadline (from `getCurrentTest()`'s start and limit), waits a bounded time for it to exit, and
  throws `ci-cross-platform-hardening`'s `TestTimeLimitError` naming the child, Go `testenv` style; the case's abort
  signal stays the backstop, and a surviving grandchild stays that unit's failed-removal fix. Set aside: the abort
  signal alone with every teardown waiting on registered children, which names no child and lets an abandoned body run
  into the next case. Two consequences written with it: the early stop lands after that unit's merge, and the derivation
  knows a time-limit run by that unit's rule from its shard record.
- **First Linux durations (7:54 am CT 2026-12-16, "yes, agreed"):** dispatch `full-portability.yml` at the branch head
  on separate days once step 1 adds the Linux leg, as many as the nights-read setting, any time after about 5 pm CT
  after checking nothing else is running ("though shouldn't be typically"), overnight being simplest. Set aside: landing
  the leg on main early, a second pull request while delivery is paused. The timing suites stay sized on Windows and
  macOS until `store-cross-call-sharing` adds their Linux leg. All four reopened questions are settled.
- **Owner's pass over `2b7f645d` (7:56 am CT 2026-12-16, "yes, agreed"):** folded as option (i): the four evidence-probe
  `git` callbacks become ordinary helpers under the case's deadline, and `probeBackend` and `probeReceiverLeaseRaces`
  rethrow `TestTimeLimitError` rather than record it; the real-host runs' `hostTransport` callback never throws it. Set
  aside: an earlier named class per call, which nothing shows a need for, and leaving the sites handling their own
  limit, which keeps a hosted limit there invisible to the hang route.
- **Loop exit (7:58 am CT 2026-12-16):** proportionality `proportionate`; readiness `ready` once the inbound list was
  drained. Author grounding found one defect in the 7:48 am CT helper text and corrected it in place: during `afterEach`
  `getCurrentTest()` still names the case, so a cleanup helper would have read a passed deadline; the case's deadline
  now bounds a helper only while `task.result.state` is `run`, and a teardown hook's helper stops by the hook class from
  its own start. `arc check increment` selected none of its 25 checks.

## Draft review, loop 4

- **Pass 1 of 2** (2026-12-16; `Class` `Heavy`): one fresh headless Codex pass through the host's review route on a
  disposable clone at `main` `6cbd97ad8e`, with the draft, meta, inbound list, the cohort's sibling records, the two
  neighbors' specs and inbound lists, the measurement evidence and the prior-art research copied in, and key files
  adding the verdict script, the helpers and the probe sources. Same rubric as loops 1 to 3, with loop 3's findings as
  labeled context only.
    - 9 critical, 13 major, 3 minor in 893 s; all 25 verified against source, none refuted; the reviewer's runner probe
      rerun with the same output, and F5's row confirmed in the five-night data. F25 regraded from minor to major with
      F10. Recorded with `arc review adversarial record` (`draft-readiness`, record 4).
    - Trend: the fourth consecutive loop in which the measurement mechanics drew most findings (18, 21, 25 across loops
      2 to 4); 18 of the 25 loci sit mostly on text added since loop 3. F5 to F8 trace to the author's 7:48 am and 7:56
      am CT recommendations, and the 7:58 am teardown correction did not hold (F6). F10 and F11 trace to the author's
      4:26 pm CT framing to `project-manager.ARC`, which left out § 9's personal-capture tail, and to an end condition
      naming a receiver that had not taken the duty.
    - Approved (Owner, 9:12 am CT, "ok - agreed as proposed, yes"): cut back rather than repair. Helper limits returned
      to the 12-09 rule, a named class times the factor (F6 to F8, half of F2), with `2b7f645d` re-folded as a named
      class at each probe call and its stated loss accepted; hang routing follows `ci-cross-platform-hardening`'s spec §
      9, keeping the drain reader, with entry `4a51788b` routed to `test-cost-budgets` to carry flagged suspects (F10,
      F11, F25); F1, F3 to F5, F9, F12, F17 to F21 and F23 fixed in place; F2's remainder and F13 to F16 handed to
      create-spec as named particulars; F22 left to the build; F24 rejected. No second pass and no fix check.
    - Stop reason: `owner-accepted`.
    - Kept files: prompt `21065a7dfdc6d43d63318a20fe389ca5de0cda0d6c7c4ff0cc2c424d117f9988.md` and report
      `a8ab3252f90c9ca185e098ab25ee19e9da16202986754b518178805f8209316f.md`; reviewed versions, copied after launch from
      unchanged bytes: draft `884003194546d6a0ecddfaeea75838e6ef076db01bf14a35d791694db4a3d8b9.md`, notes
      `900b0cf225b73e39cd80e03df920eef841f8bcaeabf39c949f79fdf925897719.md`, meta
      `40d828decc387728d6c108f4a64cf6861183e1cc6dac67bdbeb96c7b3c33cae5.md`, inbound
      `2d1e72fb7d9cb08cc13332a8da4f21b6a50beedc868995949109c03cab514a78.md`; the copies of all four loops were removed
      after this record.

---

## Spec review, loop 1

- **Pass 1 of 2** (2026-12-16; `Class` `Heavy`): one fresh headless Codex pass through the host's review route on a
  disposable clone at `main` `6cbd97ad8e`, with the spec, draft, meta, inbound list, the cohort's records and the two
  neighbors' specs and inbound lists copied in. Rubric: spec-review at the `detailed` form, proportionality, design
  audit at the spec point and ADR dispositions, under the project's review bar; no prior findings.
    - 2 critical, 19 major, 3 minor in 861 s; all 24 verified against source, none refuted. Recorded with
      `arc review adversarial record` (`spec-finalization`, pass 1).
    - Approved (Owner, 3:05 pm CT, "yes, agreed"): fix all 24, one fix check, no second pass, and the evidence-probe
      weakness (F20) captured as personal Errand `a4a47d03`. F5, F9, F11 and F15 new design, proportionality checked;
      the rest local corrections.
    - Fix check, round 1 (independent, 514 s): 16 findings, 14 major and 2 minor, all on the repairs; all verified, none
      refuted. Trend: the sixth consecutive look in which the measurement mechanics drew most findings, here the
      repairs themselves.
    - Approved (Owner, 3:32 pm CT, "ok, agreed"): cut back rather than another round. The success run counts nights
      green under the known-failures check once it counts time limits, with hidden cases and unseen reruns stated as
      limits; the derivation script fails closed, writing only a uniquely established mapping and one consistent factor
      set in whole milliseconds; short corrections for the rest; the cohort premise's softening rejected. No further
      round.
    - Stop reason: `owner-accepted`.
    - Kept files: prompts `8d0f05fe92ab65aebacdc0fd9d5b09692006743deaea4fec4200b0e3e464f487.md` (pass) and
      `fdfd8b1d43c3306100e01d3bad16878105372fc0a98665d52ed3b93445072951.md` (fix check); reports
      `46a058d06febbd283bf81122e2d008e57b6d52b806cc249179fe40c805057647.md` (pass) and
      `1a1dbe8c9962db4f39bf1d6da93b19218d35d29bba27a8a19ea40f789d8ffb7f.md` (fix check); reviewed versions: spec
      `54df0b7b549bd9186668ee18f84f2e625db18127adf60d69b14341d5e9b8708c.md` and, at the fix check,
      `31b6f78970d58de9f4a8d0760182eb25cdbd0f79deb774027bbcbc8f541b53da.md`; draft
      `6afcdfa8bca35a06aaee9d01909ad424bdac2d845d9cade32de9739cc280718b.md`; notes
      `713ec8cecc2560ed3a0155cbd32645f84294862239287a1e2ff087acbbd1d32c.md`; the copies were removed after this record.

## Task generation, 2026-12-17

Sequencing the spec leaves open, approved at the structural pass (Owner, 10:09 am CT, "yes, agreed as recommended"):

- **Branch-head dispatches start once the Linux leg is pushed.** The first runs the evening Phase 1 is pushed, then one
  each evening, with nothing else running on the workflow, through the conversion; 4.1 confirms them. § 5 allows it,
  the interim table keeps every value, and samples key on file and full name, which the conversion leaves alone. The
  first dispatch is the leg's first real run, so a defect it shows reopens Phase 1.
- **Five dispatches planned:** the nights-read window the measurement used. The first derivation proposes the setting
  itself (§ Open Questions); Linux samples are those five runs plus the task-location dispatch at the branch head.
- **The run reader comes before the lifted run.** § 6's run reading and timeout classification are built first, so the
  lifted run's selection, its reconciliation and the derivation share one classifier; the throwaway planner imports it
  and never reaches `main`.
- **The known-failures contract re-read** at `ci-cross-platform-hardening`'s head `65aafc463d`, unmerged: its A1 makes
  `text` required on every entry once it lands (`9e426a464c`) and turns a scheduled nightly red as cleanup when a listed
  case passed in it and its two predecessors (`f115f1659d`, `cleanupItems` in `src/lib/portability-check/rule.ts`).
  § 13 now states both, and § 10 no longer claims an entry keeps the nightly green for an intermittent suspect before
  the check counts time limits. Spec-review over that footprint: clean.
- **Smaller calls:** the success-run verification Errand is captured during the build and held until landing; the
  conversion's no-change proof compares a throwaway Linux listing of every case's limit at its base and head, while
  helper and hook limits rest on the interim table's value-for-value mapping and review.

## Measurement-task audits

Owner direction, 2026-12-17, 11:22 am CT, at task generation. When the build reaches a measurement task, it runs the
task audit (`arc-task-audit`, full depth) on that task before starting it, against the code as it then stands, focused
on whether the derived numbers would come out right. The measurement tasks:

- the derivation script: 4.3 (reading runs, samples and timeouts), 5.1 to 5.4 (fit and raise, mapping, record and
  replay, the first derivation's rules) and 5.5 (the first derivation itself);
- the lifted run: 4.4 (its plan) and 4.5 (the run and its reconciliation);
- the come-down list and the script's other lists: 6.3.

The focus is the numbers the task produces or consumes: which runs, attempts, reports and rows are read; the
arithmetic, units and rounding from a duration to a class and factor; the margin, ceiling, floors and the lift cap;
which declaration each row's number lands on; and the job budgets of the lifted run. The audit reads the code as it
stands after the known-failures change merges (4.2), since that change's merged code, not § 13's expectation of it,
is what these tasks read. A finding is handled at that task's start, through the amendment gate where it reaches the
spec.

**Cut cases, an input to 4.3's audit and to 5.6** (inbound `1ee102bb`, 2026-12-21). A case cut at its limit keeps
running beside the cases after it in its file. 4.3 decides whether to drop or mark a passing sample that starts right
after a cut case, and whether a case cut there may be flagged as a suspected hang; § 6 today takes every passing row
as a sample, so dropping one is an amendment. 5.6 counts the errors in cases that follow a cut one: any left go to
`project-manager.ARC` as a separate Errand, and none leaves a line in § Stated limits.

Measured that day over the first three branch-head runs and the seven nightlies from `49092206196` to `50469876954`.
Report rows keep their file's order, so a sample's place after a cut case can be read from the reports as they are.
Each run cuts 154 to 268 Windows cases and 0 to 8 macOS cases; the three branch-head runs cut one Linux case between
them. On Windows, a passing sample right after a cut case takes a median 1.36 times that case's median in runs whose
file had no cut (350 samples). Samples before the first cut in the same files take 1.24 times, so most of the slowdown
goes with the slow run, and following a cut case adds about 10% to a sample. Of 199 Windows cases of 1 s or more
sampled both right after a cut and elsewhere, 64 have their slowest sample there by over 25%, and a class covers the
slowest sample.

## Task 4.3's audit, 2026-12-21

Full-depth audit of the half that reads no known-failures code (4.3.a without the shard records, 4.3.b), against the
code at `7b2d5f9c23` and the known-failures change at `b8d13f1440`. Owner, 6:16 pm CT: both fixes recorded in 4.3's
subtasks, the context below carried here, every passing sample kept.

Fixed in the task list: the script matches report artifacts with a name check of its own for all three platforms,
since widening `reportArtifact` would hand Linux archives to `portability-check`'s `readShardRecords` and its
missing-archive check; and the test lists gain the report paths of each runner, a row without `location`, a failed row
whose `meta` holds no limit, the timing report, a file that did not load, attempts and expiry.

Context for the build:

- After 4.2 the shard action uploads `full-portability-record.json` beside `full-portability-report.json` in one
  artifact, so the reader takes the report by file name, as `reportArtifact`'s `fileName` already does.

- A run's artifacts endpoint lists every attempt's archives (ci.yml run `50142161681` lists both `-1` and `-2`), so
  attempt 1 is chosen by the name's last segment. Reports are kept 90 days.

- The known-failures change rewrites `src/scripts/portability-verdict.ts` but leaves `reports.ts` alone. The new code
  carries its own `gh` port, modeled on `PortabilityPort`, and reuses only `reports.ts`: exporting its path function
  there rather than copying it. The modules go under `src/lib/time-limit-derivation/`; the script and its npm script
  wait for 4.2, since both changes edit `package.json`.

- About 170 full names a platform repeat within one file. § 6 "Grouping" already puts their rows in one case, whose
  class covers the slowest.

Samples after a cut case: every passing sample stays, with no amendment. Cut bodies stay on the nightlies the limits
must survive, the effect measured above (§ Measurement-task audits) adds about 10% against a spread whose median is
1.55×, and an extra sample only makes a class more generous. Whether a case cut right after another cut case may be
flagged as a suspected hang is 4.3.c's question, after 4.2: 108 to 142 Windows cut cases a night follow another cut in
their file.

**For 4.2's merge** (`project-manager.ARC`, 2026-12-22): besides the known-failures files, expect conflicts in
`store-ref-projection-timing` (changed on `main` by #1583), `rename-store-command` and `store-ref-errand-uid-cli`. The
known-failures change lands after a third review pass, 12-23 at the earliest, so the lifted run's dispatch (4.5.a)
moves to the first evening after 4.4; 12-24 suits, with the Owner away from about 3 to 8 pm CT.

## Task 4.3's audit, second half, 2026-12-23

Full-depth audit of the rest of 4.3 (4.3.c, reading shard records, the script and its npm script) against the merged
code at `254bb07f5b`, with inbound `1ee102bb` and `6d42736d`'s 4.3.c item as inputs. Context for the build:

- `isTimeLimit` and `matches` are still private to `src/lib/portability-check/rule.ts`, `parsePortabilityRecord` is
  exported, and `records.ts`'s `parseRecord` still takes only Windows and macOS archives and refuses a record whose
  shard differs from its archive's name. A lifted job's record names shard 1 of 1 under a name carrying its job, so the
  reader keeps its own name check and never compares the two.
- The record is a second file in the report's archive (`full-portability-record.json`); `githubDerivationPort`'s
  download reads only the report file today. Runs before `66c4003482`, the timing archives and every report without
  the file take § 6's "Reports without the record" path.
- A record's tasks keep each file's definition order, which is the order its cases ran unless they run concurrently,
  so "the case right after a cut case" is read within one record, one shard attempt. A cut is § 15's: Vitest's case
  or per-case-hook stop as the record marks it, never a helper's limit.
- A suite's or file's own errors hold its `beforeAll` and `afterAll` stops; the record does not name the phase, except
  through the around-hook message and the children's states. 4.5.b reads a lifted suite hook's phases that way.
- Run `51431944110`, started by hand on `main` at `66c4003482` (A2), as 4.3.c's script reads it: Windows 41,086
  samples and 268 failed rows, macOS 41,524 and 7, Linux 24 samples from its timing job. Every failed row joins its
  record's task. The stops: on Windows 153 at the case limit, 15 at a helper's (11 `runScript` stops in
  `verify-integrity.test.ts`, 4 writers in `store-ref-processes.test.ts`) and 1 hook, the file-level `beforeAll` of
  `markdown-file-lint.test.ts`, which blocks 26 cases; on macOS 2 at the case limit. 84 stops follow a cut in their
  file, 12 of them `local-vitest-related.test.ts`'s, whose first case is the one unmarked. None is listed, since no
  entry's text matches a stop's time-limit error. 4.4's plan reads this run.
- **Cut after cut** (inbound `1ee102bb`). A case cut right after another cut case in its file may still be flagged as
  a suspected hang, and the flag names the earlier cut, so whoever writes the hang captures can tell interference from
  a hang while a hang that follows another stays flagged. Who is flagged stays as § 6 says. The entry's 5.6 half is
  § 15's count (A3).
- `6d42736d`'s other items wait at their own tasks (5.1, 5.4, 6.3). Its default polls (`vi.waitFor`, `expect.poll`
  and `vi.waitUntil` without a timeout, about 25 calls) end as ordinary failures, which no timer reading can see, so
  4.3.c has nothing to classify for them. § Limits a test checks already gives a polling deadline a class; that the
  inventory and the rule missed the default ones goes through the amendment gate before 5.5.

## Task 4.4's audit, 2026-12-23

Full-depth audit of 4.4 against the code at `51f9e5732f`, run `51431944110` and the kept reports, focused on which
cases the plan selects and the jobs' budgets. Context for the build:

- Only `51431944110` carries the shard record so far; tonight's scheduled nightly will be the first night that does.
  Read against that run's reports alone, every case it stopped never passed: 171 stops (Windows 153 at the case limit,
  15 at a helper's, 1 file hook; macOS 2). Read against the eight kept nightlies from `49092206196` to `50769072205`
  and the four branch-head runs as well, 74 test stops never passed, all on Windows (66 at the case limit, 8 at a
  helper's), led by `local-vitest-related.test.ts` (13), `verify-integrity.test.ts` (7), `integrate-base-movement.e2e`
  (6) and `candidate-lineage.test.ts` (6); a case added since those runs counts as never passed.
- The reader keeps every report and record of every run it reads in memory, about 40 MB of report a run before
  parsing, so a plan reading a dozen runs reads them run by run or under a measured memory cap.
- A selected name reaches Vitest as a name pattern, so its regular-expression characters are escaped, and it also
  matches a case of the same name in another of the job's files, which the budget counts.
- `main`'s runs have no Linux leg, so no Linux case has a recorded stop and the plan lifts nothing on Linux.
- 84 of the 171 stops followed a cut in their file; a lifted job runs them without a cut body beside them.

## Task 4.5's audit, 2026-12-23

Full-depth audit of 4.5 against the code at `51f9e5732f`, `full-portability.yml`, its shard action and 4.4's plan,
focused on whether each planned case runs as planned and its outcome reads right. Context for the build:

- A planned job runs as the shard step does: its build step, its environment (`ARC_E2E_SKIP_BUILD`,
  `ARC_STORE_BURSTS`, `ARC_STORE_CHECK=full`, `ARC_PORTABILITY_RECORD`) and its reporter flags (`--includeTaskLocation`,
  the JSON report as `full-portability-report.json`), so a selected case runs as it did in the stop run and its rows
  read as 4.3's reader expects. Its timeout stays 150 minutes, and the workflow's concurrency group is keyed by ref, so
  the run shares none with `main`'s nightly.
- 21 selected names hold a single quote and several a non-ASCII arrow, and the longest job's files and pattern come to
  about 1,300 characters. On Windows, `npm run` passes its arguments through `cmd.exe`.
- `main` has moved past `66c4003482`, so a stop in the next scheduled night whose case is not at the throwaway head is
  left out of the plan and listed. That night's estimated limits come from a collection with the lift off.
- An inconclusive case runs again in a job of its own. That takes a second commit on the throwaway branch carrying a
  rerun plan, and a second dispatch.
- 4.5.b reads each case's original limit from the plan's `limitMs`, and a lifted suite hook's phases from its errors and
  its children's states (§ Task 4.3's audit, second half).
- The throwaway commit is made and pushed from a disposable clone with push enabled for that branch alone, and its
  commit and push hooks run there.

## Task 5.1's audit, 2026-12-24

Full-depth audit of 5.1 against the code at `50df43c7b0`, with inbound `6d42736d`'s first item (a case can end before
the helper it waits on) as an input. Three of its fourteen findings reach the spec, as A5 to A7 (§ Amendments A5 to A7),
and `6d42736d`'s first item closes on A7. One goes to 5.2's task: `TIMING_TIMEOUT_MS` in
`store-ref-projection-timing.test.ts` sets the limit at two case calls and four hook calls, which register 19 cases and
six hooks, so a raise written there would move the hooks too. Cut: examples in the spec that later moves made stale,
which change no task, and a repeated name both listed and red, which the known-failures check already turns red and 4.6
stops on. Context for the build:

- **Platform names.** The reader names platforms `Windows`, `macOS` and `Linux`; `effectiveTimeLimit` in
  `src/lib/test-cost/time-limit.ts` takes them as `process.platform` names them and falls back to Linux's factor for any
  other name. Every effective limit the script compares goes through that function with `win32`, `darwin` or `linux` and
  the values as stored, so the fit and the runtime agree to the millisecond.
- **No zero timer.** A passing row can carry a duration of 0, and Vitest's `withTimeout` and the execution helpers treat
  a limit of 0 as none. A factor that is not finite and above zero, or an effective limit that is not a whole
  millisecond above zero, is listed, never written; a factor itself is a multiplier, stored to two decimals (A5).
- **The fit's input.** 5.1 computes over a supplied set of declarations, each with its current class, its kind (case,
  suite, project default, helper or hook), the cases mapped to it, its floors and its ordered pairs; its tests build
  them as fixtures, and 5.2 fills them from the source. Ratios come per case, before cases group by declaration, and one
  test runs from `readDerivation`'s output through the decisions in shuffled input order. 5.2's changed-source check
  needs each run's head commit, which `apiRun` in `github.ts` does not read today.
- **Which limit stopped.** A stop keeps only the first line of its first error (`firstLine` in `timeouts.ts`), so a
  helper's stop inside a setup error loses the message that names its limit. 5.1.c keeps the time-limit error's own
  message, and lists a suite's or file's stop as it lists a helper's whose record does not identify the declaration. A
  time limit among the record's run errors (`runErrors` in `src/lib/portability-record.ts`) names no task, so it is
  listed with its run, archive, source and message. Nothing picks a declaration by duration alone.
- **An unmatched failure.** `setApart` in `timeouts.ts` sets aside a failed report row whose record lacks its name, but
  a failed row whose record holds the name only on a passing test, or on a failed test with no error of its own, or on
  fewer failed tests than there are failed rows, leaves both lists. A5 counts a failed row as explained only by a failed
  test of its name in the same archive's record with an error of its own, one for each row, and 5.1.R builds it.

## Task 5.2's audit, 2026-12-24

Full depth at `50df43c7b0`, by a fresh headless Codex reviewer with the records copied in: 13 major and 3 minor
findings. Four (G1, M1, M2, O1) went to A8 (§ Amendment A8). Nine majors and one minor are build notes for 5.2 below,
with no spec change; two minors are context. The reviewer's probes ran the locked `@vitest/runner` 4.1.12 on small
fixtures and scanned 3,604 test files; counts of source positions are not counts of hosted misattribution.

- **Locations on every row** (U1). `addRow` in `samples.ts` keeps a location only on a failure or a pass with a
  duration, though Vitest's JSON reporter writes one on a skipped row too (`JsonReporter.onTestRunEnd`). Keep the
  location of every row of the locating run, skipped, pending, todo and durationless ones included, apart from the
  samples, so a case behind a suite hook's stop still maps. Never make up a duration or an outcome.
- **A conditional class** (D1). A class argument that is a conditional, or a binding with more than one class call among
  its leaves, is listed with every candidate, kept from any lowering, and never evaluated on the machine running the
  script: `registerCases` in `__tests__/e2e/store-cli-counts.e2e.test.ts` (one `it` choosing 3,000,000 or 2,760,000 ms
  on the same platform), `__tests__/integration/store/projection/removal-archive.test.ts:242`, and the four
  `store-ref-projection-*-fixture.test.ts` initializers, 900 s against 300 s in the checkouts one.
- **One name at two calls** (I1). Rows group by file and full name (`addRow`; `classifyRecord` and `setApart` in
  `timeouts.ts`), so two calls registering one title share a history. The fit's per-case ratios keep that grouping (A5);
  declaration maxima count only rows the mapping attributes, a name the locating run holds at more than one location is
  listed (A8), and every declaration such a row could reach is kept from lowering. An `it.each` with one title at one
  call (`commit-check-config-parity.test.ts:35`) is one location and maps.
- **A default's inheritors, by call** (I2). For a call that declares no limit under a project default, keep the project,
  the default's site in `vitest.config.ts` and the call, so a case that needs more takes an explicit class at its call
  (§ 1.4), every case one call generates coalesced first; a sibling call and the config stay as they are
  (`agenda-handoff-history.test.ts:47` and `:133`). Six projects share three `testTimeout` sites, so a lowering of one
  checks every project and case that inherits it; reread the config with the source.
- **Today's Windows ×3** (I3). 92 calls take `nestedRunLimit(timeLimit(...))` (`__tests__/helpers/call-limit.ts`), three
  times their class on Windows (90 s for `interim30s`, 630 s for `interim210s`). Map each to its class argument and to
  the outer call, with today's effective values by platform, so the first derivation folds the ×3 once, holds an
  unresolved Windows case at today's Windows value rather than a third of it, and leaves no ×3 over a fitted class.
  `NESTED_CALL_LIMIT` in helper options is a separate helper limit.
- **Every use of a shared constant** (I4). Index uses from the source, across importers, re-exports and aliases, hooks
  and helpers included, apart from which rows matched: `LIFECYCLE_TIMEOUT_MS` in `store-lifecycle-fixture.ts` has 39
  case calls in 17 files, `SESSION_COMMAND_TIMEOUT_MS` 23 in six and `ERRAND_TIMEOUT_MS` 14 in four. A declaration with
  a use that is unresolved or cannot be bounded takes no lowering, checked in effective milliseconds under the factors
  to be written; a known mixed binding blocks raises too; a same-spelling constant elsewhere is a different declaration.
- **Fixtures from the runner** (T1). The lint rule (`eslint/time-limit-class.ts`) knows names, not targets. Test the
  mapping on rows the real runner and reader produce from fixture files, through mapping, the fit, the rewrite and a
  second collection: multiline and same-line calls, `.each`, `.for`, `.runIf`, `.skip`, aliases such as `localIt` and
  `sigtermIt` (`gate-qualification.test.ts`), `test`, option and positional limits, a named body, an inherited nested
  suite with an override. Resolve a location by line and column against the binding, assert every untouched neighbour,
  and list a location inside a body or outside the file.
- **The head and the reread** (C1). `apiRun` and `apiNight` in `github.ts` drop `head_sha`, and `selectRuns` keeps only
  the ID. Carry each run's head through scheduled, named, deduplicated and replayed reads, compare the source at the
  locating run's head with the source read, and before writing reread every file read and the table: on a change,
  withhold the dependent edits together and refit; on a partial write, stop and reconcile from a fresh read. `timeLimit`
  reads the table once at load (`__tests__/helpers/time-limit.ts`).
- **A disposition per listed group** (S1). The list says, per group, the origin, file and full name, the source
  candidates, the reason, the measurements and any holds, and the session gives each group a disposition, no edit
  included. A checked literal (`unscaledTimeLimit`, § 1.9) stays as it is, and the inherited-default probe in
  `__tests__/unit/test-timeout-metadata.test.ts` is no declaration.
- **One disposition per input** (C2, minor). As a completion check, every observation, by run, archive, file and row,
  reaches one declaration or one listing, and every declaration has one disposition, compared after the input is
  shuffled.
- **Context** (G2, G3, minor). `main`'s shard action at `66c4003482` passed no location flag, which matters no more once
  only the locating run's locations are read. `conformance-registration.test.ts` imports `registerStoreConformanceSuite`
  and never registers its suite (it throws on invalid declarations first), so counting importers would count one file
  too many.

## Task 5.3's audit, 2026-12-24

Full depth at `628c5db24c`, by a fresh headless Codex reviewer with the records copied in: 15 findings to fix before
starting and 3 to carry, one critical. 5.3 was set aside until the replay contract was settled (A9); the findings below
are grouped by cause, with their dispositions after them. Its probes ran the derivation's code on synthetic reports and
scoped source fixtures; no hosted run was read.

- **The record cannot identify what a replay must read** (G1, U1, C1). `readDerivation` keeps each run's ID, kind,
  attempt, head and platforms but not the archives it read; with every recorded field equal, dropping one Windows shard
  took the Windows factor from 3 to 1, and dropping only its shard record lost a hang flag. A replay also reselects a
  window instead of the runs read, and checks only raises, not the whole table, every declaration's class and the lists.
- **Which source and code a replay runs** (G2, M1, M2, M3). The index reads the working copy; the known-failures list is
  read apart from it; the prior table sits in the tree the result rewrites, so a replay started from the result is
  vacuous; class naming is the caller's and the Vitest defaults are an input, so a different build can name or inherit
  differently.
- **A reviewed input's name missing from the recorded source** (O1, critical; I3). § 8.6 gives a hook's, helper's or
  test body's limit a named binding in the change that records it, but a replay reads the revision before that change,
  where the name does not exist. The config's three hook defaults have no reference the index can see.
- **Inputs the fit does not hold** (I1, I2, I4, I5). The fit takes five of § 1.2's nine settings, with the ceiling in
  milliseconds rather than as the job share; a pair side that is a limit a test checks has no value in the pair API;
  resolving a reference does not yet withhold what a missing one guards; and a project default's case that needs a class
  above the top one carries that class only in its listing, which the rewrite's brief now covers.
- **Six-decimal rounding** (G3, shared with 5.4's G2). Reproduced on the fit's code: `nearestRank(2, 0.50000001)`
  returns 1, `storedFactor` of 1.100000004 returns 1.1, and `coversSample(1200, 1000.0000001, 1.2)` returns true. Each
  error is under a millionth of the value rounded and needs a setting given to more than six decimals or a measurement
  within a millionth of a rounding boundary.
- **A round-trip test** (T1): derive, write the record, then a fresh invocation from the record alone, against an
  independent expected result, with every loss of required evidence stopping without a write.
- **Carried as context:** some descriptions predate the landed reader and conversion (G4); the mapping's unit fixtures
  read live modules against hard-coded interim tables, so they move with the first table replacement in 5.5.b (D1); the
  record is replaced only by an applied derivation, never by a list-only or failed run (S1).
- **Dispositions, 2026-12-26.** G1, U1, C1, G2, M1 to M3 and I1 go to A9; O1 and I3 to A10; I4 and T1 to 5.3.R; I2
  stands in 5.R2.a, which compares a literal side as it stands; I5 landed in 5.2 (`3d5bf855ef`); G3 was fixed in 5.1
  (`6eabedbeac`); G4, D1 and S1 are carried.

## Task 5.4's audit, 2026-12-24

Full depth at `628c5db24c`, by a fresh headless Codex reviewer with the records copied in: 18 major findings to fix
before starting and one minor correction. The brief named inbound `6d42736d`'s three open items as inputs, so the report
carries the `separation-failure` runner label: it counts as an independent pass only on the Owner's acceptance. All
three items are confirmed. The findings below are grouped by cause, with their dispositions after them.

- **Lowering in the first derivation** (M1, M2, S1, S2, U1). A case with a timeout among the runs read can take a class
  below today's value, since the fit sees only passes. Folding in the Windows ×3 can shorten a helper on Windows
  (`NESTED_CALL_LIMIT` from 90 s to 67.1 s at a Windows factor of 2 and a class ratio of 3.2), and a factor below 1 can
  shorten macOS. A declaration mixing passing and skipped cases sizes on the passes alone. The hook class is bounded by
  every lifted suite hook that finished, yet the run read only selected hook phases, while its passing cases show setups
  that finished under a 600 s limit on Windows. And the raise planner keeps the old classes and fills only above them,
  so a first replacement needs a fresh ladder and a check of the whole result.
- **Waits no class covers** (G1, G3, G4). 25 default polls in 10 files (22 `vi.waitFor`, 3 `expect.poll`) give up after
  Vitest's 1 s; three watchdogs use bare values (`true-race.ts`, `git-ref-transaction.test.ts`,
  `store-process-time-limits.test.ts`); and `batch-reader.test.ts` reads its limit after switching `process.platform`.
- **Sites the mapping does not reach** (I1, C2). `declarationSites` indexes registrations, bindings and project
  defaults, not every class call: Windows cleanup guards, generated child limits, parameter defaults and inline
  watchdogs have no row and no edit, yet retiring the interim names breaks each of them.
- **Constraints the ladder cannot meet** (U2, U3, O1). A fixed or non-sample need can exceed the highest class the
  ceiling allows on some platform; a class ratio barely above 1 makes the ladder loop without end; and a collision of an
  ordered pair is listed in 5.4 while the pairs are found and set only in 5.R2.
- **Named-run evidence** (C1). A named run with no attempt-1 archives reads as empty, so a missing lifted run could look
  like an empty floor set. The first derivation's runs are four branch dispatches, the nights, the locating dispatch and
  the corrected lifted run `51613506052`, excluding `51599563685` and `51431944110`.
- **A replay of the first derivation** (I2) shares 5.3's O1, and **six-decimal rounding** (G2) shares 5.3's G3.
- **Carried as context:** the live fixtures and tests tied to the interim form move with the first replacement in 5.5.b
  (D1, as 5.3's D1); the nested registrations break down as 34×30 s, 46×60 s, 4×90 s, 4×120 s, 3×150 s and 1×210 s (D2).

Recorded outcome the audit read from § Lifted-limit run: 73 Windows passing samples, two ordinary failures, 26 hidden
cases and no unresolved case that needs a floor.

- **Dispositions, 2026-12-26.** M1, M2, S1, U2, I1 and C2 go to A11; U1 and S2 to 5.4.R; T1 to 5.3.R's round trip; G1,
  G3, G4 and I2 to A10; C1 to A9; O1 to the order 5.R2.a before 5.4.R; G2 and U3 were fixed in 5.1 (`6eabedbeac`); D1
  and D2 are carried.

## Lifted-limit run

**The plan** (4.4, planned again before the dispatch), at `51f9e5732f` with the lift on: every class-routed limit
becomes ten times its value, at most 60 minutes (`TIME_LIMIT_LIFT = { cap: 3_600_000 }`), and each job's planned share
is 120 of its 150 minutes, setup included. Stops come from `51431944110` and the scheduled nightly `51553991889` at
`main`'s `6449b0b37e`; passes from both, the eight nightlies from `49092206196` to `50769072205` and the four
branch-head runs. The setup budget comes from `51431944110`'s shard jobs.

- **Windows:** 101 cases in 28 files: 67 stopped at the case limit, 8 at a helper's, and 26 that
  `markdown-file-lint.test.ts`'s file-level `beforeAll` blocks, the one hook stop, in both stop runs (the plan's hook
  stops list it once for each run; its cases and hooks are budgeted once). 219 stops are left out because their case
  passed on Windows in some report read, none because it is listed, and every selected case is present at the
  throwaway head. 34 limits are estimated from a lift-off collection of the selected files (`verify-integrity.test.ts`'s
  7 at 30 s, `store-ref-processes.test.ts`'s 1 at 90 s, the 26 blocked cases at 30 s); for the 67 the collection agrees
  with the limit each stop names.
- **What the nightly adds:** one case, `session-envelope-compat.e2e.test.ts`'s `session envelope wire compatibility
  locks the primary Orient/materialization assembly arm`, at its 30 s. No other case, limit or file split changes.
- **Jobs:** 13, budgeted at 96.8 to 116.8 minutes each: 6.8 minutes of setup (the longest observed, 1.8, plus 5), the
  selected cases at their capped lifted limits, and every suite hook their files run, the removal sweep's 15 minutes a
  file among them. `local-vitest-related.test.ts` splits 6 + 6 + 1 across three jobs and `markdown-file-lint.test.ts`
  18 + 8 across two. Each job runs `test:full` with `--shard=1/1`, its files and one anchored name pattern of its full
  names. The launcher's listing selects exactly each job's planned cases on Linux, and job 5's on Windows, whose names
  hold single quotes and arrows. Job 13, run whole on Linux, passes exactly its 5 planned cases, and 4.3's reader joins
  every row of its report to its record, which names shard 1 of 1.
- **macOS:** none, since all 11 of its stops passed on macOS in some report read. **Linux:** none.
- **Not counted:** suite hooks registered inside helper functions, left with per-test hooks and upload to each job's
  last 30 minutes.
- **Under the lift**, the unit tier passes with one test adjusted: `time-limit.test.ts`'s case that every interim class
  keeps its value now expects the lifted value.

**The run** (4.5.a): `51599563685`, dispatched 2026-12-24 on `throwaway/lifted-limit-run` at `20000fbbdf`, a single
commit on `51f9e5732f` that carries the lift, the plan above, the planner and the job launcher. Its 13 jobs upload
`full-portability-report-Windows-<job>-1`. Its check job does not know the planned jobs' shard names, so the run
concludes failure whatever its cases do; 4.5.b reads the jobs' reports and records, not the conclusion.

**What it showed, and why it does not stand** (4.5.b): the 13 jobs ended within about 20 minutes, and every planned
case appears once in its job's report, with no unplanned case run: 69 passed, 6 failed an assertion, and 26 were
skipped behind `markdown-file-lint.test.ts`'s file-level `beforeAll`, which ended at its capped lifted limit of 100 s in
both its jobs, its teardown then failing on `EBUSY` removing the fixture. The launcher started the tier script without
the `node_modules/.bin` directories `npm run` puts ahead of PATH, so `arc` was missing wherever a case or a fixture's
hook looks for it there. Four of the six failures are that alone: `verify-integrity.test.ts`'s clean-install cases end
on `exec: arc: not found`, and on Linux without `arc` on PATH the first launcher fails the same four the same way
while the fixed one passes all seven. A fixture's installed pre-commit hook that finds no `arc` skips `arc check
pre-commit`, so a pass whose fixture commits through those hooks may have run short or passed only for that. The run is
kept as raw evidence; the measurement is the second dispatch, `51613506052` at `8bada63965`, the whole plan again with
the launcher giving its child the PATH `npm run` gives `test:full`. Read from the first run, for the second to confirm
or correct:

- `session-envelope-compat.e2e.test.ts`'s added case ran 42 s, past its 30 s, and failed its golden on three paths
  written with backslashes (the compaction seed's and `WORKING-MEMORY.md`'s), so on Windows it fails, not hangs.
- `store-ref-processes.test.ts`'s four-writer case ran 70 s and failed on a write refused as `lock-held` after the
  store's own 10 s lock wait, which the lift does not reach.
- `markdown-file-lint.test.ts`'s setup copies part of the tree into a temporary root with `node_modules` linked as a
  junction and runs `git add .` there with no ignore file; Git walking the junction on Windows would explain a setup
  past 100 s and a teardown that finds the fixture still held; the per-file queue's `a105b969` found the same in
  `markdown-fix.e2e.test.ts`'s copy of this setup.
- All 13 `local-vitest-related.test.ts` cases passed, at 147 to 287 s against their 90 s.

**The second run** (4.5.b), `51613506052`: every job's report and record came back, the records naming shard 1 of 1
with no run errors, and every planned case appears once in its job's report, with no unplanned case run.

- **Sized:** 73 cases passed, each one sample: the first run's 69 and `verify-integrity.test.ts`'s four clean-install
  cases, which pass with `arc` on PATH. 14 finished inside their original limit. Against the first run, a pass's
  duration runs from 0.54 to 2.00 times its first, median 0.94.
- **Failing an assertion:** the two the first run read. `session-envelope-compat.e2e.test.ts`'s case (40 s, past its
  30 s) on the same backslashed paths, and `store-ref-processes.test.ts`'s four-writer case (78 s, inside its 90 s) on
  the same `lock-held` refusal after the store's 10 s lock wait. Both go to the known-failures process.
- **The selected suite hook:** `markdown-file-lint.test.ts`'s file-level `beforeAll` again ended at its capped lifted
  limit of 100 s in both its jobs, and its teardown again failed on `EBUSY` removing the fixture: a suspected hang in
  setup, routed under § 10. The jobs' logs name only the hook's line and the two errors, not the step setup was in.
- **Hidden behind the hook** (A4): the 26 cases it blocks, skipped behind it in both runs, so none has a Windows
  sample from the lifted run: the four `refuses the explicitly excluded path …` cases (`WORKING-MEMORY.md`,
  `nested/USER-INBOX.md`, `nested/INBOX.USER.md`, `.arc/temp-probe.md`); `refuses a mixed included and excluded
  selection before partial linting`; `lints included and untracked files with a repair continuation`; `retains native
  lint findings for included files`; `reads an ignored explicit file only with the requested option`; the seven
  `keeps read boundaries with --allow-ignored for …` cases (`.arc/user/andrew/nested/WORKING-MEMORY.md`,
  `.arc/.hidden/temp-probe.md`, `.git/administration.md`, `docs/git-admin-link.md`, `../outside.md`,
  `docs/directory-link.md`, `docs/escaping-link.md`); `keeps contained symlink lint reads available with
  --allow-ignored`; `lints a contained regular-file symlink`; the two `refuses a symlink with an invalid read target …`
  cases (`docs/directory-link.md`, `docs/escaping-link.md`); `refuses an ignored pattern-character filename and lints
  it after repairing its ignore`; `lints only the exact tracked and untracked filenames containing pattern characters`;
  the two `refuses a new nested selector and resumes after repair` cases (`Git-ignored=false`, `Git-ignored=true`);
  `refuses an untracked executable config before native lint runs`; and `audit:tables` and `audit:emphasis`'s `…
  rejects a final symlink and audits its regular target`.

Each file's sized cases in the second run, with the original limits its planned cases carried (the plan is
`lifted-run-plan.json` at `20000fbbdf`):

| File                                                   | Passed | Seconds | Original limits (s) |
| ------------------------------------------------------ | -----: | ------: | ------------------- |
| `e2e/candidate-lineage-settlement.e2e.test.ts`         |      2 |   66–73 | 30                  |
| `e2e/delivery-position.e2e.test.ts`                    |      3 |  78–378 | 30, 60, 240         |
| `e2e/errand.e2e.test.ts`                               |      1 |      59 | 60                  |
| `e2e/integrate-base-movement.e2e.test.ts`              |      6 |   29–85 | 30                  |
| `e2e/publication-spine.e2e.test.ts`                    |      3 |   25–99 | 30, 120             |
| `e2e/review-candidate-supersession.e2e.test.ts`        |      1 |     128 | 120                 |
| `e2e/review-protocol.e2e.test.ts`                      |      3 |   39–61 | 30                  |
| `e2e/session-init.e2e.test.ts`                         |      1 |      62 | 30                  |
| `integration/candidate-lineage.test.ts`                |      6 |   50–77 | 30                  |
| `integration/ci-check-plumbing.test.ts`                |      1 |     113 | 30                  |
| `integration/local-vitest-entry.test.ts`               |      1 |     195 | 60                  |
| `integration/local-vitest-related.test.ts`             |     13 | 109–227 | 90                  |
| `integration/pre-publication-correction-proof.test.ts` |      2 |  42–100 | 30, 60              |
| `integration/review-fan-out-lifecycle.test.ts`         |      2 | 172–177 | 120                 |
| `integration/review-status-base-movement.test.ts`      |      4 |  31–154 | 30, 180             |
| `integration/review-status-native-defaults.test.ts`    |      3 |  68–100 | 60                  |
| `integration/scripts/verify-integrity.test.ts`         |      7 |   13–17 | 30                  |
| `integration/store-ref-follow-copy-answers.test.ts`    |      1 |      34 | 30                  |
| `integration/store-ref-follow-copy-end.test.ts`        |      4 |   32–55 | 30                  |
| `integration/store-ref-follow-copy-handoff.test.ts`    |      2 |   36–46 | 30                  |
| `integration/store-ref-follow-copy-off.test.ts`        |      2 |   32–35 | 30                  |
| `integration/store-ref-leave-source.test.ts`           |      1 |      35 | 30                  |
| `integration/store-ref-remote-ended.test.ts`           |      1 |      66 | 60                  |
| `integration/store-selection-tracked-state.test.ts`    |      1 |     238 | 90                  |
| `integration/store-tracked-history.test.ts`            |      2 |   41–49 | 30                  |

**Routing** (4.6): the known-failures change has landed and its verification Errand is open, so a suspected hang goes
to its per-file queue. `markdown-file-lint.test.ts`'s file-level hook enters `portability-known-failures.json` as a
Windows `file` entry with `cause` `per-file` and `text` `Hook timed out in`, the part of its message that stays the same
from run to run. The queue already holds it as the project inbox's `a105b969`, next for the Codex runner, with the
cause above confirmed in `markdown-fix.e2e.test.ts`'s same setup, held 130 s in `git add` alone until `node_modules`
went into the fixture's `.git/info/exclude`; the fix changes only that setup. Once it lands, the base merge that brings
it drops this file's entry, and the 26 cases take their Windows samples from the runs after it; until then the hook
stays unresolved. The queue also has both lifted runs, `main`'s runs where it stops at 10 s (`51431944110`,
`51553991889`) and its 26 hidden cases. Neither assertion failure needs routing: the
four-writer case fails on the text of its listed `per-file` entry, and the backslashed envelope paths are the
redacted-separator mismatch `main` fixed in `c2e2290887`, which also took that file's Windows entries off the list.

## Task-list review, loop 1

- **Pass 1 of 2** (2026-12-17; `Class` `Heavy`): one fresh headless Codex pass (gpt-6.3-astra, xhigh) through the
  host's review route on a disposable clone at `main` `6cbd97ad8e`, with the spec, task list, notes and meta copied in
  and `ci-cross-platform-hardening`'s current spec and unmerged branch (`65aafc463d`) readable. Rubric: `task-audit` at
  full depth with `source-grounding`, coverage against the spec, and executability under the task-list formatting
  strategy and the task loop, with the project's review bar (a) to (c); no prior findings. About 14 minutes.
    - 23 major, 4 minor; all 27 verified against source, none refuted. F24 (which hook phase timed out) regraded from
      major to minor, since no decision needs the phase; F25 (reading of "family") regraded from major to minor.
    - Shared causes: `restated-rules` (F6, F9, F10, F11, F16, F17, F18), task bodies paraphrasing a spec rule and
      dropping a qualifier the spec states; `merged-contract` (F1, F3, F7, F8, F12), the known-failures change's code
      narrower than § 13 expected; `conversion-reach` (F2, F13, F14), limits reaching past the named sites.
    - Approved (Owner, 11:17 am CT, "yes - agreed as recommended"): 26 fixes, all local corrections, with Phases 4 to
      6's behavior lists cut back to cite the spec rule each tests; F24 rejected, left to the build. One fix check, then
      no second pass.
    - Recurrence: the measurement mechanics drew most findings in the spec's pass, its fix check and this pass, so the
      cut-back replaces paraphrase rather than repairing it.
    - Kept files: prompt `5a9fc50976f0494c0ffe758df5e8ea7c3fdf1e5a14771a7c018db40e08c805c4.md`, report
      `6e1fbe72502884dbb827b70b68aac1dc35e015d664195ef2fe844d959f44f319.md`; reviewed versions: task list
      `2871e943c73862978934ae1c8cf5d5e2ca42a261a92291f9c59c8a5ce41e74f3.md`, spec
      `914bfde60824e20b902ee4b1630451ca3ba02738f8b4e882fa1c7b99328dcc49.md`, notes
      `3856d00d3137b907be32d79105ecf85e89cc0b3ac5eb18a5b0904895a4c401de.md`.
    - Grounding the folds: F5's fix corrected spec § 2 and § 8.6, so a reviewed input records the source revision its
      change was made against (spec-review over the two passages clean), and the third success criterion follows.
      The Owner's measurement-task audits (11:22 am CT) went into § Measurement-task audits with a pointer in Phases
      4 to 6.
- **Fix check, round 1** (gpt-6.2-sol, xhigh, fresh disposable clone, about 10 minutes): 13 findings, all graded
  major. Verified: 2 major, 7 minor, 4 not supported; they are labelled F1 to F13 in the round's own order.
    - Fixed, all local corrections: F1, the reason check moved into a rule of its own, since a directive naming the
      limit rule suppressed the rule's report on that directive in block and same-line form (the reviewer's probe,
      rerun on the installed ESLint); F2, each lifted job uploads under an artifact name of its own, since every
      lifted record names shard 1 and a run refuses a second artifact of one name; F3, spec § 9 promises the limit on
      each row of a case that runs (spec-review clean); F9, a missing or unreadable report is listed as unread.
    - Rejected, left to the build and its measurement-task audits: F4 (the verifier's script run writes the tree), F5
      (named-run workflow and head), F6 (a name filter matching in another file of the job), F7 (the binding check
      going stale between read and write) and F8 (the duplicate-name stop at 5.6 and 6.6, which the check's own red
      makes). Not supported: F10, F11, F12 and F13, each ruled by spec § 6, § 8.3, § 8.4 or § 10.
    - Approved (Owner, 11:41 am CT, "yes, agreed as proposed"), with the stop: no further round and no second pass.
      The measurement mechanics had drawn findings in four straight looks (the spec's pass and fix check, this pass
      and this round); the measurement-task audits read those tasks against the merged code instead.
    - Kept files: prompts `1ca4ba38efeeecc497c077201004efc73a5e1a4fdd603cc109649a6c1c603a82.md` (brief) and
      `f4dab7b7f289774dee5bb7a9ac4595368f2e596e2c971b9adb7ff45996b0680e.md` (account), report
      `6df6029cf7e2b798ac5205737fb2cc97e2c2a94b01f66e6d608a9098e14777fd.md`; versions checked: task list
      `86f849c24f9eaddedbfd5d6f0321aa61200f79625cd967815e3a22953565cb1f.md`, spec
      `15c23be4b7f5a03111fa6092f36e7a0007deb1af5a8ad2f8f97405d3d8a1fa0b.md`, notes
      `4004acfb1e73dd41e62da66a92f3cd99b0aec6ffa418c92d3e8df599da76a60c.md`.
- **Stop:** `owner-accepted` after pass 1 of 2.

## The Linux leg's shard count, 2026-12-17

Six shards (Task 1.1). The burst project's three files each take a shard of their own, and only while there are more
shards than burst files, so three shards take the rest of the suite.

- **Input:** the Linux record nightly `50019012247` snapshotted (`full-portability-duration-input`), 3,071 files:
  unit 409 s, e2e 5,913 s, integration 14,013 s, the store suites' 9,056 s of it included; about 20,300 s in all.
- **Workers:** about three. The Linux store jobs of `main` push run `49919888259` took about 53 minutes across six
  shards for 9,056 s of recorded store time, which puts the whole record at about 113 minutes of wall time on one
  hosted Linux runner.
- **Fit, estimated:** three shards at about 38 minutes each, plus setup and build, come to about 43 minutes by the
  Linux calibration. The same arithmetic, applied to the Windows and macOS shards of nightlies `50019012247`,
  `49762407521` and `49507402249`, falls 1.3 to 1.6 times short of their measured minutes, which would put a Linux
  shard near an hour; either way it stays well under the 150-minute job. Two shards would come to one to one and a
  half hours and one to two hours or more, too near the limit for a source whose hosted runs vary between attempts; a
  shard that times out writes no report, so its samples are lost. The first branch-head dispatch gives the measured
  minutes.

---

## Branch-head dispatches

| Run           | Head         | Date       | Notes                                    |
| ------------- | ------------ | ---------- | ---------------------------------------- |
| `50179838413` | `7b2d5f9c23` | 2026-12-17 | The Linux leg's first run; Phases 1 to 3 |
| `50407519430` | `7b2d5f9c23` | 2026-12-18 | Second run, same head                    |
| `50551771228` | `7b2d5f9c23` | 2026-12-19 | Third run, same head                     |
| `50921587025` | `7b2d5f9c23` | 2026-12-21 | Fourth and last run (A1), same head      |

`50179838413`: all six Linux shard reports, each burst file alone in shards 1 to 3 (3, 9 and 5 minutes), the other
three shards 41 to 44 minutes, 3,078 Linux files with no failure. Every row on all three platforms carries `meta`, and
all but about 4,900 a platform carry `location`. The unlocated rows are the 18 store conformance files', as § 4
expects, plus 107 a platform that helper modules register: `registerDeliveryPositionSuite`'s and
`registerCandidateLineageSuite`'s cases in six files, and `registerProjectionBurstSuite`'s 26 in the two projection
burst files. That last helper is on the wrapper list, which maps a row through its location (8.5), so the entry maps
none of them. This is a finding for the mapping task's audit: the Owner, 2026-12-18 at 7:28 am CT, sent it to the
amendment gate (`arc-amend-design`) at the start of 5.2's audit.

Windows and macOS failed 1,306 cases, 1,199 of which `main`'s nightly `50019012247` also fails. No case shared with
that nightly records a different limit on Windows or macOS. The other 107 (100 Windows timeouts, 4 other Windows
failures, 3 macOS timeouts) each end at a limit the source declares before and after the conversion. 66 failed in at
least one of the four nightlies before it. The run's passing Windows cases took a median 5 to 14% longer than those five
nightlies', so cases near their limits tipped over.

`50407519430`, 2026-12-18 at 5:07 pm CT: all six Linux shard reports, the burst files alone in shards 1 to 3 (3, 5 and
5 minutes), the other three shards 31, 30 and 52 minutes, 3,078 Linux files with no failure. `meta` and `location`
stand on the same row counts as in `50179838413`.

Windows and macOS failed 1,312 cases. `main`'s nightly `50264924094`, at a commit the branch does not have, also fails
1,256 of them; `50019012247`, at the branch's base, also fails 1,219. No case shared with either records a different
limit. Of the 56 the newer nightly does not fail, 54 are Windows timeouts; 44 failed in at least one of the five
nightlies before it, and the other 12 are all Windows timeouts. The two that are not timeouts also fail on `main`:
`markdown-indexed-configuration.test.ts`'s `EBUSY` cleanup error on Windows, on three of those nights, and macOS
`store-ref-processes.test.ts`, "retains four writers' 25 writes across 1 surfaces" in the separate layout, where a
write did not return `ok`, in `49092206196` at the same assertion. The 13 `local-vitest-related.test.ts` cases failed
on Windows with the recorded texts.

Both branch runs used one shard plan: every file sat in the same shard on every platform, where two of `main`'s
nightlies share about 8 to 10% of files on Windows. `full-portability.yml` restores the newest
`arc-test-durations-Linux-` cache, and a branch's own caches come before `main`'s, so both runs restored the one this
branch's Phase 2 dispatch `50142161681` saved. Any `ci.yml` run on the branch can save another. Neighbors change
durations: `errand-promote-store-cli.test.ts` took 383 and 378 s on Windows in the two branch runs and 322 s in
`49254464210`, the three runs where it ran beside `local-vitest-related.test.ts`, and 117 to 184 s in the other five
nightlies.

`50921587025`, 2026-12-21 at 5:07 pm CT, the last of four (A1): all six Linux shard reports, the burst files alone in
shards 1 to 3 (3, 6 and 8 minutes), the other three shards 48, 53 and 30 minutes, 3,078 Linux files, and `meta` and
`location` on the same row counts as before. It restored `main`'s duration cache (`50899731573`'s); 307, 540 and 1,014
files sit in the same Windows, macOS and Linux shards as in `50551771228`.

Linux failed one case at its 30 s limit: `integrate-base-movement.e2e.test.ts`, "a shipped singleton whose publication
an overlapping base merge left stale keeps the Candidate over unrelated staged work, then resumes publication from
readiness after a deliberate re-root", which passed in 19.5, 14.4 and 21.7 s in the three earlier runs.

Windows and macOS failed 1,296 cases, 1,208 of which `main`'s nightly `50769072205` also fails; no shared case records
a different limit. Of the other 88, 57 are timeouts (55 Windows, 2 macOS). 23 are the Windows worktree failures `main`
fixed in #1557 and 3 the `close-head-lock.test.ts` cases it fixed in `69a3136e78`. Five
`publication-spine.e2e.test.ts` cases fail with `ProjectIdentityError`, as most of that file did on `49762407521`. The
rest, Windows `EPERM` and `EBUSY` cleanup errors in `check-runner-request-control.test.ts` and
`markdown-indexed-configuration.test.ts` and macOS `store-session-personal-reconcile.e2e.test.ts`, each failed on four
of the seven nightlies read. No case fails in three or more of the four branch runs and on none of the seven
nightlies. The 13 `local-vitest-related.test.ts` cases failed on Windows with the recorded texts.

Owner, 2026-12-18 at 7:43 pm CT: the branch's saved Linux duration caches go, so each remaining run splits by `main`'s
newest set, and the two runs so far still count. Both caches (`50142161681`'s and `50128159372`'s) were deleted that
evening. Before each remaining evening run, delete any `arc-test-durations-Linux-` cache on the branch's ref: `gh
cache list --ref refs/heads/<branch> --key arc-test-durations-Linux-`, then `gh cache delete <id>`.

`50551771228`, 2026-12-19 at 5:07 pm CT: all six Linux shard reports, the burst files alone in shards 1 to 3 (3, 6 and
5 minutes), the other three shards 36, 60 and 44 minutes, 3,078 Linux files. `meta` and `location` stand on the same
row counts as before. The branch had no duration cache to delete, and the run restored `main`'s (`50431223276`'s), so
its shard plan is a new one: 290 of 3,078 files sit in the same Windows shard as in `50407519430`, 536 in the same
macOS shard and 966 in the same Linux shard.

Linux had its first failure: `candidate-lineage-settlement.e2e.test.ts`, "review-bearing integration checkpoint and
merge executes the persisted plan idempotently against the durable review records", stopped at its 30 s limit. It
passed on Linux in 21.9 and 26.2 s in the first two runs, and times out on Windows in all three branch runs and on
macOS in the first two. This run gives it no Linux sample.

Windows and macOS failed 1,288 cases, 1,205 of which `main`'s nightly `50469876954`, at a commit the branch does not
have, also fails. No shared case records a different limit. Of the other 83, 56 are Windows timeouts, 23 are Windows
worktree failures ("Filename too long") that `main` fixed in #1557, three are `close-head-lock.test.ts` cases that
`main` fixed in `69a3136e78`, and one is `store-ref-processes.test.ts`'s writer stopping at its 60 s helper limit, as
on five earlier nightlies. 68 of the 83 failed on at least one of the six nightlies before it; the other 15 are
Windows timeouts. No case fails in all three branch runs and on none of the seven nightlies. The 13
`local-vitest-related.test.ts` cases failed on Windows with the recorded texts.

With the new plan, `errand-promote-store-cli.test.ts` no longer ran beside `local-vitest-related.test.ts` and took 193
s on Windows, against 383 and 378 s before.

## Amendment A1: four branch-head runs, 2026-12-21

Owner, 7:01 and 7:03 am CT: the branch-head runs end with the evening of 2026-12-21's, four instead of five.
Superseded text: § 5's "on separate days, as many as the nights-read setting"; 4.1's goal, "Five whole-suite runs at
the branch head", stands as written; 5.5.b's "When the nights-read default proposed here exceeds the branch-head
dispatches run, the difference is dispatched first".

Why four is enough: five was the window the first measurement used, not a requirement. The first derivation also reads
Linux samples from the head's dispatch (5.5.a). What a fifth run would have caught is a slower Linux sample: too few
understate a case's slowest Linux time, which can leave a Linux limit tight and makes the Windows and macOS factors
larger, not smaller. After landing, `main`'s nightlies give Linux samples every night, and a later derivation raises
what they need.

Depth `low`. Sweep: § 6's window and § 8.3's run list read the runs by ID and state no count; § 12 and
the Cost and Rollout notes state none; no success criterion states one. Phase 1's preamble and 5.5.b named the old
count and changed with this.

## Amendment A2: a run started on `main` for the lifted run's cases, 2026-12-21

Owner, 2:05 pm CT in `project-manager.ARC` ("yes, agreed" to letting this unit use a run started by hand on `main` if
the known-failures change misses a nightly), and the exact wording here at 6:12 pm CT. Reason: the Owner works double
days on 12-22 and 12-23 and is away 12-24 to 12-27, which the lifted run can use unattended, so 4.5.a's dispatch is
planned for the evening of 12-23 once the known-failures change merges on the night of 12-22. Superseded text: § 7
"When", "after at least one nightly on `main` carrying the shard record"; "What it lifts", "From the window's nights
that carry the shard record:"; 4.4's note, "The run needs at least one nightly on `main` carrying the shard record."

A run started by hand writes the same shard record: at that change's head `b8d13f1440`, the shard action sets
`ARC_PORTABILITY_RECORD` on every run and uploads the record beside the report. The run only chooses cases. A night,
the window and the first derivation's runs stay as they were, and § 6 already reads a dispatch only by its run ID.
Depth `low`; sweep: § 6, § 8.3 and § 13 unaffected, no success criterion names the nightly.

Used: the known-failures change merged at 2:32 pm CT on 12-23 (#1603, `66c4003482`), after that night's nightly had
started. `project-manager.ARC` started run `51431944110` on `main` at that commit at 2:33 pm CT, so no second run was
started; the lifted run's plan reads it.

## Task 4.3 before 4.2, 2026-12-21

Owner, 6:12 pm CT: the half of 4.3 that reads no known-failures code goes ahead before 4.2: fetching a run's report
artifacts and turning rows into samples (4.3.a without the shard records, 4.3.b). Its full-depth task audit runs
first, over the code as it stands now, and stops with its findings before any build; the audit of the rest, the
record, timeout classification and the npm script, follows 4.2 as planned. The cut-case question (inbound `1ee102bb`)
is part of this audit.

## Known Windows timeouts in the branch's runs, 2026-12-17

Owner, 4:04 pm CT, after Phase 2's platform dispatch `50142161681` failed them on both attempts: the 13
`local-vitest-related.test.ts` cases that time out on Windows, with `EBUSY` temp-directory cleanup errors beside the
timeout, are known failures already on `main`, whose nightly `50019012247` fails them the same way. They wait for the
lifted-limit run (4.4, 4.5) with no change now. A later run on the branch that fails them the same way needs no stop;
a change in how they fail does.

## Phase 4's platform run, 2026-12-24

Phase 4's 186 changed and importing test files at `50df43c7b0`, on the Windows and macOS pair. One dispatch
(`51628984851`) planned a single shard a platform from recorded times that covered 24 of the files and ran past the
60-minute job limit on both, so the files went again as a first third and three re-split batches, one at a time.

- **macOS** passed in all four, apart from one `integrate-base-movement.e2e.test.ts` timeout in batch 1.
- **Windows, first third** (`51640027123`, 62 files): cancelled at the job limit, so those files have no Windows result.
- **Windows, batch 1** (`51649747590`, 41 files): ten failures that `51431944110`, the run started by hand on `main`,
  shares, two in `hook-manager-push.e2e.test.ts` whose text differs from `main`'s only in a temporary directory's random
  name, and four `integrate-base-movement.e2e.test.ts` timeouts. Its non-time-limit failures leave it outside the rerun
  rule.
- **Windows, batch 2** (`51654886452`, 42 files): time limits only, rerun once; the same cases failed again. Six match
  `main`'s nightly, `markdown-file-lint.test.ts`'s setup hook is the listed one, and two passed in that nightly:
  `git-ssh-prompt-precedence.test.ts`'s 2 s Git command limit and one `pre-publication-correction-proof.test.ts` case's
  60 s limit, both unchanged from `main` but for their class names.
- **Windows, batch 3** (`51660192676`, 41 files): eight time limits, rerun once; the rerun failed 37, 30 of them cases
  that passed on one attempt and failed on the other at the same head.
- **Reading.** Every Windows failure the branch could own is a time limit at today's value: the failure this unit
  derives limits for. Batch 3's varied between attempts, while batch 2's failed the same cases twice. The cases that
  failed twice go to the Owner under the rerun rule.
- **No further Windows batches** run this phase. Every Windows failure the branch could own is a time limit at today's
  values, the failure the derived limits address, so the first third's 62 files keep no Windows result here, and Phase
  4's Windows evidence comes from `main`'s scheduled nightlies and from 5.6's dispatch at the derived limits.

## Limits raised on `main` before the next base merge, 2026-12-26

`review-orchestration-right-sizing` raises three limits in `9aa2d15bb5`, expected on `main` before this unit's next base
merge, each from measured hosted durations.

- **The settled-copies setup in `store-cli-counts.e2e.test.ts`**, its `beforeAll` (`SETTLED_COPIES_TIMEOUT_MS` there),
  from 360 s to 600 s: setup medians of about 158 s and 173 s, an estimated 405 to 430 s on a slow hosted runner, and
  timeouts at 360 s in hosted runs `51676685174` and `51699259875`. It conflicts with this branch's
  `FIXTURE_COPIES_TIMEOUT_MS = timeLimit("interim360s")`, which both of the file's setup hooks take. The merge keeps
  that setup at 600 s or more through a class of that value, which the interim table does not yet hold. The script never
  sizes a hook (1.5), so the first derivation carries it as an evidenced move (1.8) and lowers nothing (A11).
- **Two Windows limits:** `cliTimeout` in `__tests__/helpers/hosted-admission-e2e.ts`, a file the merge brings, to
  120 s, and one case in `review-older-history.e2e.test.ts` to 180 s, which that unit is still measuring.

## Interim classes

Task 2.1.a, at `fce9843b53`. A syntax scan of `__tests__/` (fixtures aside) and `vitest.config.ts` read every case,
suite and hook limit, every `timeout`, `timeoutMs`, `testTimeout` and `hookTimeout` property, every `timeout` or
`timeoutMs` parameter default, every `AbortSignal.timeout` argument and every constant named `*TIMEOUT*` or `*LIMIT*`,
evaluating literals, in-file constants, `CALL_LIMIT`, arithmetic and `nestedRunLimit`'s base value. Watchdog timers
are not visible to it; 3.2.a finds them, and a batch that meets a value missing here adds a class.

One interim class per value, each named for it, every factor 1:

| Class          | Value (ms) | Where it stands today                                                        |
| -------------- | ---------- | ---------------------------------------------------------------------------- |
| `interim250ms` | 250        | one unit case (`version.test.ts`)                                            |
| `interim1s`    | 1,000      | child-process and `AbortSignal` limits in helpers and integration cases      |
| `interim2s`    | 2,000      | case limits, child-process limits, `AbortSignal` limits                      |
| `interim3s`    | 3,000      | one evidence-probe Git call (`store-ref-host-lease-races.test.ts`)           |
| `interim5s`    | 5,000      | Vitest's inherited case limit; child-process and probe limits                |
| `interim10s`   | 10,000     | Vitest's inherited hook limit; `nestedRunLimit(10_000)`; helper defaults     |
| `interim15s`   | 15,000     | case limits and helper constants                                             |
| `interim20s`   | 20,000     | case limits and helper constants, `DEFAULT_READY_TIMEOUT_MS` among them      |
| `interim29s`   | 29,000     | two `runArc` limits in `session-init.e2e.test.ts`                            |
| `interim30s`   | 30,000     | `CALL_LIMIT`, the integration and E2E case defaults, about 770 sites         |
| `interim35s`   | 35,000     | one case (`git-executor-cancellation-stdin.test.ts`)                         |
| `interim40s`   | 40,000     | case limits                                                                  |
| `interim45s`   | 45,000     | case limits                                                                  |
| `interim60s`   | 60,000     | the E2E hook default, `startRefWriter`'s default, about 800 sites            |
| `interim90s`   | 90,000     | case limits and helper constants                                             |
| `interim120s`  | 120,000    | case limits, helper constants, `nestedRunLimit(120_000)`                     |
| `interim150s`  | 150,000    | case limits and constants                                                    |
| `interim180s`  | 180,000    | case limits and constants                                                    |
| `interim210s`  | 210,000    | one case (`vitest-shard-store-empty.test.ts`)                                |
| `interim240s`  | 240,000    | two cases                                                                    |
| `interim300s`  | 300,000    | one case (`review-fan-out-lifecycle.test.ts`)                                |
| `interim900s`  | 900,000    | the burst suites' limits (`BURST_TIMEOUT_MS`, `PROJECTION_BURST_TIMEOUT_MS`) |

Left out, for 3.1 to settle as limits a test checks or as product inputs a unit test passes: `7_319` and `8_413`
(`test-timeout-metadata.test.ts`), and the sub-second and other values that appear only as `timeout` or `timeoutMs`
arguments to the code under test (0.05, 1, 5, 10, 20, 25, 30, 100, 200 and 500 ms, and 1,800,000 ms in the review
await tests). A value among them that turns out to be a test's own limit takes a class in its batch.

## Limits a test checks

Task 3.1, at `d6f05b1dd6`. The rule each batch applies: a limit stays literal, through `unscaledTimeLimit` under
`arc/time-limit-class`'s disable comment with its reason, when it is not a limit on the test itself but the behavior
under test or data about it:

- a timeout the test hands the code under test and whose expiry or value it then checks: a timed-out result, a
  fake-clock await, the limit a result reports;
- a timeout-keyed value in fixture data or in an expected value, such as a test-cost row's `timeout`, a harness
  hook's `timeout` in seconds, or a `toEqual` or `toMatchObject` expectation;
- a case limit the test asserts promptness against.

Everything else takes a class: a case's, suite's or hook's own limit, a helper's or child process's limit, a
`runInNewContext` or `AbortSignal` guard, and a watchdog. Where a site reads both ways, it takes a class, since a
scaled guard never changes what the test checks.

Two refinements, settled when the conversion lanes first stopped:

- A wait the code under test applies, which the test only configures, is not a limit on the test: a lock budget
  handed to the store's lock or to `acquireAdvisoryLock` (`maxWaitMs`), an expiry window handed to a review source, a
  deadline set through an environment variable. It keeps its value; in a rule position it passes through the unscaled
  constructor with its reason. § 3's inventory converts limits passed positionally to test helpers, not inputs to the
  code under test.
- A guard the test applies to its own wait (a watchdog timer, a polling deadline, a `Promise.race` against a delay, a
  child's self-exit backstop) takes a class, and the interim table gains an exact class for any such value in use
  (`interim100ms`, `interim1500ms`, `interim8s`, `interim25s` among them). A bound set against another value in the
  test so that scaling it would let a wrong result pass, as `anchored-sequence.e2e.test.ts`'s 9 s against its 12 s
  hold, is a limit the test checks. A limit that differs by platform through a conditional keeps the conditional,
  each branch naming its class, for the first derivation's mapping to list.

Known sites, by owning batch:

- **3.3, unit tier:** `test-timeout-metadata.test.ts`'s `7_319` and `8_413`, which the test reads back. The
  `timeout` and `timeoutMs` properties and `AbortSignal.timeout` arguments the following files hand to the code
  under test or assert on, by the first two readings (sites per file):
    - `scripts/review-gate/hosted/await.test.ts` (18)
    - `scripts/review-gate/hosts/github/checks-await.test.ts` (16)
    - `scripts/review-gate/checks-await.test.ts` (9)
    - `git/remote-ref-reader.test.ts` (9)
    - `scripts/review-gate/failed-check-logs.test.ts` (7)
    - `scripts/review-gate/bounded-wait.test.ts` (7)
    - `scripts/review-gate/hosted/await-config.test.ts` (5)
    - `scripts/review-gate/hosts/github/failed-check-logs.test.ts` (4)
    - `commands/active/in-flight.test.ts` (2)
    - `test-cost-run.test.ts` (1)
    - `test-cost-capture.test.ts` (1)
    - `scripts/review-gate/policy/hosted-reservation-store.test.ts` (1)
    - `scripts/review-gate/lane-progress-hosted-native.test.ts` (1)
    - `scripts/review-gate/lane-progress-hosted-await.test.ts` (1)
    - `scripts/review-gate/hosted/gh-process.test.ts` (1)
    - `scripts/review-gate/hosted/coderabbit-rate-limit.test.ts` (1)
    - `scripts/review-gate/hosted/coderabbit-generation.test.ts` (1)
    - `scripts/review-gate/core/review-command-envelope-native-references.test.ts` (1)
    - `handlers/review-checks-await.test.ts` (1)
    - `git/worktree-sync.test.ts` (1)

  Two unit-tier sites are the test's own limits and take a class: `portability-build-selection.test.ts`'s 30 s child
  process and `git/process-executor.test.ts`'s 2 s real `execa` call. `version.test.ts`'s 250 ms case limit is the
  case's own; its 5 ms argument to `checkLatestVersion` is positional, which neither the rule nor the type check
  reaches.
- **3.4, E2E:** `anchored-sequence.e2e.test.ts`'s 2 s step (`timeout: 2_000`); its 12 s hold and 9 s bound sit in
  the child's script and an assertion, outside any limit position. `review-cli-surfaces.e2e.test.ts`'s 2 s run limit
  is the test's own.
- **3.7.d:** `native-hook-commit.test.ts`'s `timeoutMs: 1000`, under which a 2 s hook must time out, and
  `review-fan-out-lifecycle.test.ts`'s `timeoutMs: 100` handed to `awaitHostedReview`.
- **3.7.e:** the harness hooks' `timeout: 30`, in seconds, in `harness-hooks/claude-code.test.ts` (two) and
  `harness-hooks/codex-cli.test.ts` (three). Not millisecond limits at all, so they keep their literals under the
  disable comment without the unscaled constructor.
- **3.2.a:** the 20 ms and 100 ms `maxWaitMs` lock budgets the store fixtures hand the real lock
  (`store/ref-fixture.ts`, `store/in-repo-fixture.ts`, `store/in-repo-remote.ts`, `store/personal-fixture.ts`,
  `store/sync-fixture.ts`), whose refusal the contention tests assert. `maxWaitMs` is outside the rule's positions, so
  they stay plain numbers; a sub-second class would scale them and the lifted run would lift them tenfold.

Not limits: the `*_LIMIT_MS` percentile thresholds in `benchmarks/session-envelope-validation.ts`, which no limit
position reads. A batch that finds a site outside this list applies the rule and names it in its report.

## From the draft (migrated at create-spec, 2026-12-16)

Supplemental context the retired draft carried; the spec holds every binding decision.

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

### Inbound dispositions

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

### Dropped from the 2026-08-10 draft

Left out of the 2026-08-10 draft on purpose: contention as the cause, which the spec's Introduction replaces;
reproducing contention with concurrent suites, whose local half `local-gate-admission` holds; the choice among
serializing suites, contention-aware scheduling and sized limits, settled as derived limits; the audit of non-timeout
failures, which `ci-cross-platform-hardening` owns. Its rule against loosened assertions stays, in the spec's § 14.

## Amendment A3: a cut case's state kept out of later cases, 2026-12-22

The known-failures change's second code-review pass found eight places where a case Vitest cuts at its time limit can
change what a later case in its file reads, and deferred them here as inbound `9c741a69`, which replaces `1ee102bb`'s
line making a general stop a separate Errand. The Owner agreed to the deferral in that change's session (4:16 pm CT)
and to drafting A3 with an independent review (4:33 pm CT).

- **Gate:** the design arm, at step 4: § Non-Goals ¶1 leaves "a failure that is not a time limit" to the known-failures
  list, and ¶2 says this change "alters no product code, Git process use or fixture". A3 also adds Goal 6. The
  purpose holds, since a cut is what a time limit does and this change owns every limit, so the Owner took it as an
  amendment rather than a separate unit.
- **Depth:** `medium`, a bounded set of decisions to compose: the three mechanisms, the sites they cover, their tests,
  the count and the conditional default. `Class` stays `Heavy`.
- **Superseded text,** § Non-Goals: ¶1 "Fixing a failure that is not a time limit, including a failed removal of a
  temporary tree after a timeout. Those are fixed against the known-failures list (§ 13), not here." ¶2 "This change
  alters no product code, Git process use or fixture". Both keep their text, each with an `Amended` line.
- **Measured, nine nightlies `49092206196` to `50769072205`:** Windows cut 154 to 268 cases a night, macOS 4 to 8.
  11 to 16 Windows cases a night start right after a cut case in their file and fail with an error other than a time
  limit, and none on macOS; some of those fail on their own, which is why the count reads each against its cut case.
- **Why the general default waits:** `runWithPath`, `runHandlerAt` and `runInProcessAt` drop a waiting turn only when
  the caller passes its case's signal, which about 174 calls in 40 files do not. Defaulting to the running case's
  signal would also cancel the shared template builds the queues run, which outlive the case that starts them, and a
  failure caused by a cut case need not come from a waiting turn at all, so only a failure traced to one brings it to
  the amendment gate.
- **Where the count reads:** 5.R lands before 5.5, so 5.5.a's dispatch runs the fixes under the interim limits, which
  still cut cases; the derived limits' dispatch cuts few by design. Both read Windows and macOS only.

**Independent review, pass 1** (Codex, 4:47 pm CT; report `a3-review-pass1-report.md` in the unit's run files): one
critical, seven major and two minor findings, each checked at source. The Owner approved the dispositions at 4:56 pm
CT:

1. Critical, reads outside a turn and the template's store override: fix, the rule covers dependent reads, a file-load
   copy for reads outside a turn, and templates given their store.
2. Major, `initializedRepository`'s template built under the wrong store: fix, added as a site.
3. Major, cleanup registered after an await, and file-wide cleanup lists: fix, the third mechanism.
4. Major, a count that can pass without a cut: fix, a controlled-overlap test per mechanism, and the count also reads
   5.5.a's dispatch.
5. Major, an attributed failure does not show a missing signal: fix, the default only on a traced waiting turn, other
   mechanisms fixed at their site, unresolved recorded as unresolved, and the running body a stated limit.
6. Major, 5.6 at 5.5's head without 5.R: fix, 5.R moves ahead of 5.5.
7. Major, the count's source: fix, Vitest's cuts only, read from the shard records in run order, the timing job
   excluded. Duplicate titles and skipped rows are left to the build.
8. Major, the log row's trigger: fix, `4.2 door`.
9. Minor, the fallback file's timing and Vitest's names: the wording fixed; `it.each` against `it.for` left to the
   build, since the build meets it at the first context it needs; naming Vitest's internals cut.
10. Minor, 7.2's note that this change alters no fixture: fix, it now says the change speeds up none.

A grounding correction in that fold dropped the temporary-directory stub in `integration-landing-link-native.test.ts`
as a site; fix check 1 showed it wrong, since that case awaits a temporary root before it stubs and registers its
cleanup, and it was restored.

**Fix check 1** (Codex, 5:06 pm CT; report `a3-fixcheck1-report.md`): seven major findings, each checked at source. The
Owner approved the dispositions at 5:08 pm CT, with § 15 cut back to its rules and the files they apply to, since both
looks found new places inside the named files and the known-failures change is still revising them; 5.R.a lists every
place at the merged head:

1. Fallback setup inherits the cut case's settings: fix, the first mechanism covers every program launch and what a
   child inherits.
2. The dropped temporary-directory stub: fix, restored.
3. Late allocations without an owner: fix, the code that created a late resource removes it, and Errand's case bodies
   are covered.
4. No missing-evidence outcome: fix, a platform without complete shard records is recorded as not counted, only
   nightlies carrying the record stand beside the count, and the claim that 5.5.a cuts as many cases as a nightly is
   gone.
5. The count lost its platform boundary: fix, Windows and macOS only.
6. The lifted run's assertion failures had two routes: fix, § 7 sends one traced to a cut case here.
7. A helper deadline does not stop its command: fix, a helper's limit is not counted because it fails its own case
   without cutting it, and its program may still run.

**Fix check 2** (Codex, 5:18 pm CT; report `a3-fixcheck2-report.md`): three major and two minor findings, each checked
at source. Cleanup ownership and the count's evidence had then drawn a finding in three looks running, so each
disposition cut text back rather than repairing it again. The Owner approved them at 5:19 pm CT and stopped the loop
without a third round:

1. A resource arriving while cleanup runs: fix by cutting the late-resource clause; with no shared cleanup list a later
   case never reads it, and § Stated limits names the leftover.
2. A shard that never ran passes record coverage: fix by one rule, a platform whose records do not show its cases ran
   is not counted.
3. The lifted run's exception covered assertion failures only: fix, § 7 takes any failure traced to a cut case,
   whatever its outcome.
4. A helper deadline can be an expected result: fix by cutting the explanation; a helper's limit is not a cut.
5. Goal 6 and the stated limit overstated the count: fix, both say it sees the failure of the case that runs next.

The post-settle reread then corrected three overstatements in place: the Testing line, the log row's summary, and §
15's sites, which reviews of both changes found. Stop reason: `owner-accepted`.

### The places, at `11e4a6760d`

Read from the twelve files § 15 names at the merged head, by a syntax scan for every change or read of a process
setting, program launch, call to a queue, template build, value a file's cases or registering functions share, and
cleanup registration, then at each one's source. The mechanism comes first, then the lines, what the case or helper
changes, builds or shares, and whether the rule holds there. A read or launch that depends on no setting a case in its
file changes in-process, such as a `git` run with hooks disabled or a fake program built on a `PATH` nothing in the file
sets, is not listed.

In 34 places cases keep a resource in a variable of their own and remove it in their own `finally`, without registering
it on the test context: 30 in `errand.e2e.test.ts`, two in `candidate-lineage-suite.ts` (L1701–1751, L1765–1850), and
one each in `init.test.ts` (L820–858) and `wu-reconcile.e2e.test.ts` (L334). No later case reads or removes such a
resource.

`helpers/handler.ts`:

- 1, L19–34 and L47–75: `processTurn` orders the `runHandlerAt` and `runInProcessAt` calls and drops a waiting turn
  whose signal aborted, and `captureHandler` sets only its own turn's environment, working directory and exit code and
  restores them. Holds wherever the caller passes the case's signal; it does not order against `runWithPath`.

`helpers/in-repo-store-override.ts`:

- 1, L7–24: the override is a process environment key that `useInRepoStore` (L29–32, restored when its case finishes),
  `withInRepoStore` and `withoutInRepoStore` (L39–54, around one operation) and `useInRepoStoreForEach` (L59–63, in the
  block's hooks) set and restore outside any turn. Breaks: every caller's change, and what depends on it, runs outside a
  turn.
- 3, L5 and L31: the module's `overrides` stack holds every caller's restore across the file's cases, and
  `useInRepoStore` registers its restore through the imported `onTestFinished`, so a caller past its first await
  attaches it to whichever case is running. Breaks: a cleanup list the file's cases share.

`helpers/initialized-repository.ts`:

- 2, L57–66: `initializedRepository` keys its template on the process's override (L58), and the build's `arc init` (L40)
  and committing `git` (L43), which runs the repository's hooks, inherit whatever override is set when it runs. Breaks:
  the build is not given the store it is keyed on.

`helpers/candidate-lineage-suite.ts`:

- 1, holds: each case's signal is kept in `caseSignal` (L170), every helper calls `stopIfCut` before it starts anything,
  `runArc` and `runArcWithStdin` pass the signal to `runHandlerAt` (L192, L231), `inRepository` passes it to
  `runInProcessAt` (L2270–2273), and `suiteMode` (L159) is set once when the file registers its cases.
- 2, L409–423, holds: the template build names its store in `arc init`'s environment and runs outside any case's signal.
- 1, L2791: the registration wrapper calls `useInRepoStore` for the 14 in-repo subjects (L2763–2778) outside a turn, and
  `onStore` (L405–407) reads it to choose the template, again in `fixture` after an await (L472). Breaks.
- 1, L976–991: `mockPrivateOrigin` reads `PATH` and stubs it with a fake `gh` through `vi.stubEnv` after its awaits,
  outside a turn, for the handler turns that launch it. Breaks.
- 1, L190 and L229: in E2E mode `runBuiltArc` and `runBuiltArcWithStdin` spawn the CLI outside a turn, and it inherits
  the override and the `PATH` stub from `process.env` when it starts. Breaks.
- 3, L397, L432–434, L462 and L1179: the module's `roots` is a cleanup list the file's cases share, emptied by
  `afterEach`, which `fixture` and one case push to after an await. Breaks.
- 3, L990: `mockPrivateOrigin` registers the stub's removal through the imported `onTestFinished` after its awaits.
  Breaks.

`helpers/delivery-position-suite.ts`:

- 1, L293–298 and L327–333: `runArc` and `runArcWithStdin` call `runHandlerAt` with no signal, so a cut case's waiting
  turn still runs. Breaks.
- 1, L386–388: `useInRepoDeliveryEntry` sets the override outside a turn, from `memberReviewFixture` (L977) and eight
  cases (two registered by the loop at L1040, and L1291, L1377, L1981, L2391, L3240, L5101), whose handler turns,
  template choice (`onStore`, L378–380) and built-CLI launches (L2887–3032, L3191–3230) depend on it. Breaks.
- 1, L399 and L772: the template build and `positionFixture` read `PATH` outside a turn to build fake programs, while
  another case's running turn may hold its own. Breaks.
- 2, L391–413: `initializedTemplate` keys on the process's override (L392), and its `arc init` (L395) runs in a handler
  turn that is not given that store, so it reads whatever override is set when the build runs. Breaks.
- 3, L250, L429–431, L467, L723, L2707 and L3890: the module's `roots` is a cleanup list the file's cases share, emptied
  by `afterEach`, which `positionFixture` and two cases push to after an await. Breaks.

`integration/integration-landing-link-native.test.ts`:

- 1, L84–106: `landed`'s `host` sets `PATH` to a fake `gh` outside a turn (L93), and its `run` changes the working
  directory outside a queue around `handleIntegrationMerge`, which launches it. Breaks.
- 1, L123: one case sets the override with `useInRepoStore` outside a turn before `landed` composes its store and `run`
  reads it. Breaks.
- 1, L239–243: one case stubs `TMPDIR` or `TEMP` after an await, outside a turn, for the cleanup it then runs. Breaks.
- 3, L40, L82, L95, L240 and L242: cleanups registered through the imported `onTestFinished` after an await. Breaks.

`integration/review-status-errand-fallback.test.ts`:

- 1, L140–196: the case sets `PATH` and the working directory in its body (L144–145), outside a turn, around the
  handlers and host launches it runs, and restores them at its end. Breaks.
- 1, L107 and L138: the in-repo block sets the override through `useInRepoStoreForEach`, and `fallbackErrand` reads
  `PATH` outside a turn for its fake host. Breaks.
- 3, L32–35, L43 and L62: the module's `roots` is a cleanup list the file's cases share, emptied by `afterEach` and
  pushed to after an await. Breaks.

`integration/init.test.ts`:

- 3, L62–96 and L506–806: the first block's hook writes four module variables, and six later blocks' hooks a block
  variable, after their awaits, and each `afterEach` removes the folder the variable names. Each case copies the values
  in its first statement, which holds, but a cut hook's late write lands in the next case's variable. Breaks for the
  hooks.
- 3, L755–767: the join case reads `joinRecipe` after an await. Breaks.

`integration/start-dispatch.test.ts`:

- 3, L205–209: the block's `h` is written by `beforeEach` after its await and read by all 25 cases after theirs, the
  pushes to `h.spawned` and `h.cleanupPaths` included. Breaks.
- 3, L131–140: `setup` registers its cleanup on its test context after its first await. Breaks.
- 1: 17 cases call `useInRepoStore` (L212 to L952) outside a turn before the `git` launches and handlers that depend on
  it, and 13 `runHandlerAt` calls pass no signal (L301, L336, L381, L401, L424, L452, L503, L562, L578, L770, L796,
  L939, L984). Breaks.

`e2e/wu-reconcile.e2e.test.ts`:

- 1, L44: the first block sets the override through `useInRepoStoreForEach`, outside a turn, and every built CLI and
  hook-running `git` its cases launch inherits it from `process.env` when it starts. Breaks.
- 3, L47–85: the first block's hook writes four block variables after its await, and cases copy them in their first
  statement. Breaks for the hook.
- 3, L516–518: the store block's cases assign the block's `repo` after an await and read it after later ones, and
  `afterEach` removes it. Breaks.

`e2e/errand.e2e.test.ts`:

- 1, L931, L978 and L2086: three blocks set the override through `useInRepoStoreForEach`, outside a turn; their CLI
  launches inherit it, and `designateStateRemote` (L142–146) reads it. Breaks.
- 2, L437–447: the review-response block's template names no store and is built in `beforeAll` under whatever override
  the process holds; no earlier block sets one. Breaks by the rule's letter: its `arc init` is not given its store.
- 3, L435, L453 and L461–462: the review-response block's `dirs` is a cleanup list its cases share, emptied by
  `afterEach` and pushed to after an await; L1966 and L2083, two blocks' `roots`, are pushed to by `beforeEach` after
  its await. Breaks.
- 3: twelve blocks' hooks write `createdTmpDir` or `createdRepository` after their awaits, and cases copy it in their
  first statement. Breaks for the hooks.

`e2e/delivery-plan.e2e.test.ts`:

- 1, L263: the second block sets the override through `useInRepoStoreForEach`, and its CLI launches inherit it. Breaks.
- 3, L50 and L265: two blocks' hooks write `createdRepository` after their awaits, and cases copy it in their first
  statement. Breaks for the hooks.

### § 15's count

Read by the procedure in § Task 5.5's audit (U2): attempt 1's shard records, every shard showing execution, Vitest's
case and per-case hook cuts in each file's run order, and each cut's next case that ran, by the kind of its errors.
Every platform below was counted: each run's shard records cover all 14 Windows and 9 macOS shards. All cuts are case
cuts; no per-case hook cut appears.

| Run                   | Head         | Windows cuts | next passed | next cut | next other error     | none after | macOS cuts | next other error |
| --------------------- | ------------ | -----------: | ----------: | -------: | -------------------- | ---------: | ---------: | ---------------- |
| `52632778017`, 5.5.a  | `c538e6679b` |          148 |          54 |       80 | 0                    |         14 |          4 | 0                |
| `51553991889`, `main` | `6449b0b37e` |          185 |          66 |      101 | 2 ordinary           |         16 |   not read |                  |
| `51761829993`, `main` | `47ee7e5956` |          149 |          62 |       64 | 1 ordinary, 1 helper |         21 |   not read |                  |
| `51927156129`, `main` | `47ee7e5956` |          128 |          52 |       58 | 0                    |         18 |   not read |                  |
| `52086982440`, `main` | `037c6ebed5` |          170 |          71 |       79 | 1 helper             |         19 |          6 | 0                |
| `52265229629`, `main` | `037c6ebed5` |          203 |          65 |      114 | 1 helper             |         23 |          4 | 0                |
| `52489873174`, `main` | `12fb57e26d` |          183 |          71 |       94 | 0                    |         18 |          4 | 0                |
| `52719776381`, `main` | `dc69946a76` |          148 |          59 |       74 | 0                    |         15 |          0 | 0                |
| `52811966120`, 5.6    | `e562439cf2` |           12 |           4 |        8 | 0                    |          0 |          0 | 0                |

- At 5.5.a's head, with 5.R's fixes, no case after a cut fails with an error that is not a time limit, on either
  platform, so no cause comes to § 15's remedies. The interim limits still cut 148 Windows cases.
- 5.6's first dispatch of the derived limits, before any remedy or rerun, cuts 12 Windows cases and none on macOS.
  Ten of the cuts are in `integration/local-vitest-related.test.ts`, and the eight cut cases that follow a cut are
  all its own; no case after a cut fails with an error that is not a time limit, so no cause comes to § 15's
  remedies.
- On `main`, without 5.R's fixes, three such cases appear across the seven nights:
    - in `e2e/publication-spine.e2e.test.ts`, a record-version rejection;
    - in `e2e/session-envelope-compat.e2e.test.ts`, an envelope mismatch;
    - in `e2e/session-init.e2e.test.ts`, a missing reopen message.
- The helper limits after a cut are all in `e2e/candidate-lineage-settlement.e2e.test.ts`, which `main` has since
  deleted, and in `e2e/review-candidate-supersession.e2e.test.ts`; both are CLI invocations at their own limit.
- The macOS nights before `52086982440` were not downloaded for this count.

## Amendment A4: a case a hook hides in both lifted runs, 2026-12-24

§ 7 sent a case inconclusive twice to the session's read of the job's log and left how it then closes unsaid.
`markdown-file-lint.test.ts`'s 26 cases met it: the file's `beforeAll` ended at its capped lifted limit of 100 s in all
four of their jobs across `51599563685` and `51613506052`, so none ran. Such a case now closes as hidden behind the
hook: no lifted-run sample, its declaration derived by 8.3 from its samples on the other platforms, proven once the
hook's fix lands, and the hook routed as a suspected hang. Depth `low`; sweep: 4.6 already routes the hook, 5.4's rules
already cover a declaration sampled only elsewhere, success criterion 7 and the stated limit for hidden cases agree, and
5.6 closes it.

Set aside: a third run at the same lift, which repeats the hook's stop; lifting the hook further, which breaks the
tenfold test both hang calls share; and timing setup's steps on Windows now, which is the hang fixer's diagnosis.
Accepted risk: on Windows the 26 keep a limit derived from other platforms' samples until the hook's fix lands and the
nightlies run them.

## Amendments A5 to A7: the fit's arithmetic, the ceiling and ordered limits, 2026-12-24

Found by 5.1's audit. Depth `medium`: a contained set of decisions the fit needs before it is built.

- **A5, the fit's arithmetic and reading** (spec-depth; work in 5.1.R). § 1.1 named the percentile and the margin but
  not how either applies, and the same samples gave different numbers under readings the text allowed: the 75th
  percentile of the ratios 1 and 3 is 3 by nearest rank and 2.5 interpolated, and a 20% margin over a 1,000 ms sample
  needs 1,200 ms if it multiplies the sample and 1,250 ms if it reserves a share of the limit. Nearest rank keeps each
  factor a measured ratio; the margin multiplies the sample, equality counting; a factor is stored rounded up to two
  decimals, so the reviewed diff reads plainly and rounding only raises. A class's value is the bottom class's times the
  class ratio to its power, rounded up to a whole millisecond: a fractional value (100 × 3.83⁵ is 82,412.648 ms) would
  let `effectiveTimeLimit`'s six-decimal normalization round a product down (208,504 ms at a factor of 2.53, where
  208,505 is its ceiling), and rounding each class from the one below drifts (82,426 ms against 82,413 at the fifth
  step, enough to move a case to another class). § 6 compared a case's stop with its class, which a raise within the
  window can move above the limit the stop met, so an old stop at a since-raised limit would read as a hang; the stop is
  now read against the limit its message names. In a report with a record, a failed row counts as explained only by a
  failed test of its name in the same archive's record with an error of its own, one for each row; any other is read as
  a failure no record classifies, which keeps it off the come-down list and holds it at today's limit in the first
  derivation. Set aside: an interpolated percentile, a margin as a reserved share of the limit, and a ladder rounded
  step by step.
- **A6, a declaration too slow for the ceiling** (design; work in 5.1.R2). It supersedes, in § 8.2 ¶2, "one set of
  factors under which every class it writes covers its samples with the margin and every floor, the ceiling and every
  ordered helper pair hold, in whole milliseconds (1.1)", which § 1.7's "keeps the top class and is listed as too slow
  to fit" contradicted for a declaration below the top. Such a declaration now takes the highest class the ceiling
  allows and is listed as too slow, the one write that does not cover its samples, in a raise and in the first
  derivation (§ 8.3) alike. Too slow counts from that class, so a case needing more than it but less than the ceiling,
  where the next class would break the ceiling, is too slow as well. A time limit it still reaches has no evidenced move
  or hang listing to meet it, since no higher class is legal and the case is not hung, so it goes on the known-failures
  list under its too-slow capture, which also lets 5.6's dispatch run again. Set aside: leaving it unwritten, which
  keeps a lower limit it would end at every night until a session acts.
- **A7, limits in a set order** (spec-depth; work in 5.R2). § 1.6 kept only helper pairs in order. The readiness case in
  `race-process-time-limits.test.ts` waits for `readOnlyGitEndpoint`'s 5 s readiness limit to reject; sized from passes
  of about 5.1 s it could land in the helper's class and end before the rejection it checks. The 90 s `afterAll` in
  `removal-sweep.ts` has to outlast the 60 s `SWEEP_BUDGET_MS`, so the sweep names each path still in use, and rounding
  both up could give them one class. The other way round, the classed 8 s preparation poll in
  `gate-qualification.test.ts` has to end before its unscaled 10 s controller deadline, which a class of 25.6 s would
  pass. So a pair is any two limits a test needs in a set order, each side classed or a limit a test checks, compared on
  every platform its test runs; a literal side is compared as it stands, since a case with no sample on a platform has
  nothing there to keep it above a fixed wait. The pairs join the helper pair as reviewed inputs in the table, and 5.R2
  finds the rest by a search of the source in both directions. The come-down list and a session's lowering check every
  pair too. Set aside: listing every case whose class falls below any helper it calls, which needs a call graph the
  script does not have. Accepted risk: a hang inside such a helper ends at the case's limit and is flagged as a
  suspected hang, not listed as the helper's.
- **Sweep.** 5.1.R builds A5; 5.1.R2 builds A6 in the fit, and 5.4's § 8.3 rules carry it into the first derivation, 5.6
  into its remedies; 5.R2 builds A7, and 6.3's § 8.4 list carries the pair check into what could come down. 5.2 lists a
  limit shared with a hook, suite or helper, gives a declaration with an unresolved use no lowering, and rereads the
  source and table before writing; 5.3 stops when a file the script reads differs from the revision it records. Success
  criteria 12 to 14, mirrored in the task list beside A4's criterion 11, check the amendments, and 5.6 revalidates all
  three.
- **Independent pass 1** (amendment rubric, a fresh headless Codex reviewer, against `50df43c7b0` with the records
  copied in): nine major and five minor findings. Fixed: a guard that rejected fractional factors; fractional class
  values; A6's exception missing from § 8.3 and criterion 12; A7's undefined result for a literal inner limit; a
  lowering that could break a pair; an unmatched failure the spec did not protect; a shared declaration written while
  one of its uses was unresolved, or after its source changed; time limits among a record's run errors; the corrective
  work placed in ordinary tasks instead of corrective ones; § 14's stop wording; and a miscount of `TIMING_TIMEOUT_MS`'s
  uses. Cut: three descriptions of today's code in older text that change no task.
- **Independent pass 2** (the same rubric and reviewer, over the repairs): seven major and three minor findings. Three
  causes had then drawn a finding in three looks running, across the audit and both passes: the ladder's rounding, what
  explains a failed row, and which limits form a pair. Each was settled in one rule rather than patched again: the power
  formula for class values, a failed test with an error of its own for each failed row, and a pair as any two limits in
  a set order, classed or literal on either side. Also fixed: a capped case's remedy at the dispatch, a replay that
  could read an uncommitted known-failures entry, the new criteria missing from the task list, and § 6's promise that
  samples always raise. Cut again: the same three descriptions of today's code. Stop reason: `owner-accepted`.

## Amendment A8: one locating run, unlocated wrapper rows and durable references, 2026-12-24

Found by 5.2's audit. Design arm, superseding part of § 8.5 ¶1; depth `medium`, three decisions the mapping needs before
it is built.

- **One locating run** (M1, M2). § 8.5 read each row's location from its own run and listed a row whose file changed
  since. All four branch-head dispatches carry their own locations, and 389 test files changed between them and
  `50df43c7b0`; at 57 old call positions a differently titled test now sits, so the old locations would map samples to
  the wrong calls, while listing every changed file would leave every sample from those files out of the fit. Each row
  now maps through its file's and full name's rows in one locating run, which the table records for replay: a run the
  session names, as the first derivation names the whole-suite dispatch at the edited head and a derivation before the
  change lands on `main` (6.6) names a dispatch at its head, since `main`'s shard action passes no location flag until
  then (at `66c4003482`); otherwise the newest night. Because no other run's location is read, whether an older run
  requested locations no longer matters. A name whose rows there do not share one location, a located and an unlocated
  namesake included, is listed and every declaration it could reach kept from lowering. Before writing, the head and the
  whole test tree and Vitest config are checked against the head read, since rereading only the files read misses a new
  importer; a moved head after 5.5.a's dispatch costs another dispatch. Superseded, in § 8.5 ¶1: "A row from a run
  without locations matches a located row by file and full name. A row with no location, a row whose file or wrapper
  source changed since the run that located it, and a row whose call the script does not recognize are listed for the
  session instead of edited." Set aside: each row's own location with a changed-source check, and old locations
  re-anchored by text, which would bridge a rename or a moved call by guesswork.
- **A one-limit wrapper's unlocated rows** (G1; the Owner sent it to the gate on 2026-12-18). Vitest gave none of the 26
  projection-burst cases a location (`findTestFileStackTrace` accepts only a frame in the test file, and the suite's
  cases register later), so the wrapper list mapped none. A wrapper entry now maps an unlocated row only in a file whose
  one registration is a single call to that wrapper, which registers every case under its one declaration. The mixed
  helpers stay listed every run: `registerDeliveryPositionSuite` and `registerCandidateLineageSuite`, in six files (one
  delivery file mixes 30, 60 and 240 s), beside the conformance rows, at one read per family; § 8.2's "expected rarely"
  now says so. Set aside: a file-wide fallback, which would collapse a mixed file's limits.
- **Durable references** (O1). Floors and ordered pairs must survive the first bulk edit's line shifts. The table names
  a named constant by its file and binding, an unnamed call by its file and its cases' full names; a limit with neither,
  as the `afterAll` in `removal-sweep.ts`, the watchdog in `read-only-git-remote.ts` and the poll inside
  `gate-qualification.test.ts`'s test are, takes a named binding in the change that records it. A reference that
  resolves to no declaration or to more than one stops the change it guards and is listed. Set aside: a source position,
  which one inserted import moves.
- **A disposition for each listed group.** 5.5.b's "the session edits each row the script lists" cannot hold for a
  renamed or deleted case, which has no call, or a limit a test checks, which stays fixed, so each listed group takes a
  recorded disposition in the diff, an edit or no edit with its reason (the audit's S1).
- **Sweep.** 5.2.R builds all three rules and the head check. 5.5.a's dispatch is the first derivation's locating run,
  5.5.b records a disposition for each listed group, and 6.6 names its dispatch as its locating run. 5.3 records the
  locating run among the runs it records, and 5.3, 5.4, 5.R2 and 6.3 read declarations through 5.2.R's references, so
  their text stands. Criterion 15, mirrored in the task list, checks A8, and 5.6 revalidates it with A5 to A7.
- **Independent pass 1** (amendment rubric, a fresh headless Codex reviewer, against `9b97aea404` with the records
  copied in): one critical, five major and seven minor findings. Fixed: a reference rule that could not name a hook's, a
  helper's or a test body's limit; no locating run for a derivation before the change lands on `main`; a located and an
  unlocated namesake; 5.5.b's edit of every listed row; a reread that misses a new file; and three numbers in these
  notes. One major predates A8: the Phase 5 exit criterion and 5.6's goal allow only listed suspected hangs at the
  repeat dispatch, though A6 lets a too-slow case reach its limit under a known-failures entry; it changes
  pre-commitment text, so it is put to the Owner. Cut: four descriptions of today's code in older text that change no
  task (the conformance inventory case's location, the suite limit's overrides, the barrier constant's file, and § 8.2's
  rare-listing estimate).

## Amendments A9 to A11: the replay's record, names first, and a first derivation that lowers nothing, 2026-12-26

Found by the audits of 5.3 and 5.4. Each at depth `medium`, a contained set of decisions to compose; `Class` stays
`Heavy`.

- **A9, what a replay reads** (spec-depth; work in 5.3.R). § 8.6 had a replay reproduce the raises from the prior table,
  the reviewed inputs, the revision and the runs, but said neither which reports, which source nor which script. 5.3's
  audit showed the record could not tell (G1, U1, C1): with every recorded field equal, dropping one Windows shard took
  the Windows factor from 3 to 1. The table now records each report archive read by name and digest, each run's kind and
  the run that located the rows, and a digest of the script's own output: the table, the class it wrote at each
  declaration and its lists. A replay checks out the recorded source revision clean, runs that revision's own script on
  the record alone, with all nine settings and the reviewed inputs the result records, and compares its whole output
  with that digest. The result differs from that output only by the session's edits, which the reviewed diff names, so
  the record names none. A missing, expired or changed report stops it before it writes. The first read takes the same
  stop, so a named run with no reports never reads as an empty one (5.4's C1). Set aside: a replay at the current head
  with the recorded inputs, which a later change to the script or to Vitest's defaults would move (5.3's M1 to M3); and
  naming the session's edits in the record, which an edit at an inline call, an inserted class or a factor has no
  reference for.
- **A10, names before the derivation** (design; work in 5.R3). It supersedes, in § 8.6 ¶1, A8's "a limit with neither, a
  hook's, a helper's or one inside a test body, takes a named binding in the change that records it." A replay reads the
  source the record names, the revision before that change, where such a name does not exist yet (5.3's O1). Such a
  limit, and a project's hook default (I3), now takes its name in a commit of its own that changes no limit's value,
  before a derivation reads the source: 5.R3 is the first, before 5.5.a's dispatch, and 6.6 and later evidenced moves
  take the same path. The same commit closes two gaps from 5.4's audit. The 25 default polls in 10 files (22
  `vi.waitFor`, 3 `expect.poll`), and one in child code that `focused-test-runtime.test.ts` generates, give up at
  Vitest's unscaled 1 s and sit in no rule (G1; inbound `6d42736d`'s fourth item, which 5.4's `_Note:_` sent to the
  gate): each takes an explicit class at today's 1 s, the generated one through a class its test passes in, and the lint
  rule rejects a poll given no timeout, so a new one cannot wait on the unscaled default. Three watchdogs on bare
  values, in `true-race.ts`, `git-ref-transaction.test.ts` and `store-process-time-limits.test.ts`, and
  `batch-reader.test.ts`'s limit, read after it switches `process.platform`, are conversion misses that § 1.6, § 4 and
  criterion 2 already rule out (G3, G4), so 3.2, 3.3 and 3.7 point forward to 5.R3. A binding that reaches another's
  class call takes a class call of its own at the same value: `NESTED_CALL_LIMIT` reaches `CALL_LIMIT`'s through
  `nestedRunLimit`, so a reference to either resolves to the one call, though the two need different first classes. Set
  aside: stating default polls as a further loss in § 4, which would leave them at an unscaled 1 s on Windows.
- **A11, a first derivation that lowers nothing** (design; work in 5.4.R). It supersedes § 1.8 ¶2's "The first
  derivation is such a change: it sets each declaration's class from its samples, below today's value where they allow
  (§ 8.3)", § 8.3 ¶1's "It may set a class below today's value, as a reviewed lowering (1.8)", and § 8.5 ¶1's "The
  script rewrites the class at each declaration, upward only outside the first derivation, to the highest any of its
  rows needs." 5.4's audit found a first lowering going wrong four ways (M1, M2, S1): a case with timeouts among the
  runs read sized on its passes alone; a helper shortened on Windows once the ×3 folds into the factor
  (`NESTED_CALL_LIMIT` from 90 s to 67.1 s at a factor of 2 and a class ratio of 3.2); macOS shortened by a factor below
  1; and a declaration mixing passing and skipped cases sized on its passes. Now each declaration, helper, project
  default and other class call takes the smallest class that meets § 8.3's rules and whose effective limit on every
  platform is at least today's, the ×3 included; a factor below 1 stays 1; where keeping today's would break the
  ceiling, the script writes nothing and lists it (U2); and every class call under the tests is found, one no row
  reaches written by the no-sample rule, so no interim name is left (I1, C2), while a call that only states another
  declaration's expected class follows that declaration. The raise planner keeps the old classes and fills only above
  them, so 5.4.R builds a fresh ladder and checks the whole result (U1), and `planSourceEdits` accepts a rename at an
  equal value. The hook class keeps § 1.5's bound (S2): the lifted run's passing cases show suite setups that finished
  under their lifted limits, a 600 s one on Windows among them, so the hook class is at least that there; a setup counts
  as finished when a case under it passed, and no teardown counts. Lowering comes only from the come-down list (8.4), as
  Goal 3 already asks. The cost: no hang is caught sooner than today until the list lowers its limit, Windows limits
  rise by the derived factor, and a nested helper rises on Linux to keep Windows at its ×3. The floors (1.8) stay; no
  first-derivation write can go below one, and the lifted run left none to record. Set aside: settling each lowering
  finding on its own, which would need a further audit round; and a factor below 1 met by raising every class instead,
  which raises Linux too.
- **The A6 line.** A8's pass 1 put one finding to the Owner: the Phase 5 exit criterion and 5.6's goal allowed only
  listed suspected hangs at the repeat dispatch, though A6 lets a too-slow case end at its limit under a known-failures
  entry. The exit criterion keeps its sentence and gains an Amended line, and 5.6 points to 5.1.R2.
- **Sweep.** Forward: 5.3.R builds A9 beside 5.3's list. 5.R3 builds A10 after 5.R2.b's search, since the pair sides
  need names, and before 5.3.R's round trip and 5.5.a. 5.4.R builds A11, with 5.R2.a before it so the fit already keeps
  every pair (5.4's O1), and 5.R2.b's first-derivation test lands with it. 5.5.b stands, the session's edits now named
  in the record, and 6.6 takes A10's commit before its derivation. Backward: 5.2's `planSourceEdits` loses its
  first-derivation lowering in 5.4.R, so 5.2 points to it, and 3.2, 3.3 and 3.7 point to 5.R3. Checked and unaffected:
  § 1.4's project defaults, which no factor at or above 1 lowers; § 1.5's hook class; § 8.4's lists; and criteria 1 to
  15. Inbound `6d42736d`'s second and third items close on A11 and its fourth on A10; its fifth waits at 6.3. Criteria
  16 to 18, mirrored in the task list, check the three, and 5.6 revalidates them.
- **Settled with them:** 5.1's rounding (5.3's G3, 5.4's G2 and U3) in `6eabedbeac`, and no further Windows batches for
  Phase 4 (§ Phase 4's platform run).
- **Independent pass 1** (amendment rubric, a fresh headless Codex reviewer, against `6eabedbeac` with the records
  copied in, also checking A8's pass-1 fixes): twelve major and four minor findings. Fixed: a replay with no target to
  compare its lists or the session's edits against, settled by recording a digest of the script's own output; a night
  that is also the locating run; the rounding rule, stated at last in § 1.1, the fifth look on rounding, as a rule
  rather than another patch; the hook class's bound from setups the lifted run shows finished (5.4's S2, misread in
  these notes); a default poll in code a test generates; two names that reach one class call; class calls that only
  state an expected default; a rename at an equal value refused as a lowering; no round trip with a floor (5.4's T1,
  left out of the placement); and a misstatement in § Phase 4's platform run. Not changed: a lifted job's report lost
  before discovery (unusual; under A11 it can only leave a limit at today's, and the run recorded no unresolved case);
  an ignored file appearing mid-run (contrived, and never committed); and three wordings that change no task (the older
  summaries of listed rows that A8's specific rules govern, a count of unlocated rows, and criterion 12's fitted factor
  beside A11's applied one). Most findings fell where no earlier look had been, so the loop stops here rather than
  running a second pass, and the task audits before 5.3 and 5.4 start check these fixes against the code. Stop reason:
  `owner-accepted`.

### 5.R3's list, at `b711394cf3`

Found with the source index (`declarationSites`) for sites and bindings, a syntax-tree scan of the tests for timers and
delays given a literal, and a search of template strings for generated code. 5.R2.b's search for ordered pairs ran
first, since the pairs' sides are among what takes a name; the pairs go into the table once their sides are named.

- **Ordered pairs** (5.R2.b's search, each a limit a test needs in a set order): P1, the readiness case in
  `race-process-time-limits.test.ts` (10 s) over `readOnlyGitEndpoint`'s 5 s readiness limit in
  `helpers/store/read-only-git-remote.ts`; P2, the 90 s `afterAll` in `helpers/removal-sweep.ts` over `SWEEP_BUDGET_MS`
  (60 s); P3, the 8 s preparation poll in `gate-qualification.test.ts` under its fixed 10 s controller deadline; P4,
  `BARRIER_WAIT_TIMEOUT_MS` (30 s) over `DEFAULT_READY_TIMEOUT_MS` (20 s) in `e2e/true-race.ts`, the helper pair; and
  P5, `refWriter`'s 60 s limit in `helpers/store-process-time-limits.test.ts` over the 5 s bound its malformed-report
  case waits within, which checks the rejection comes long before that limit. The helper-limit tests that hold a child
  open for a fixed time pair only with limits they check (§ 1.9), which no class moves.
- **Names needed**, a limit a pair names with no binding a reference can name: P1's 5 s readiness limit, inline in
  `readOnlyGitEndpoint`; P2's `afterAll`; P3's 8 s poll and 10 s controller deadline, both in the test body; and P5's 60
  s limit and 5 s bound, both in the test body. The config's three hook defaults (`vitest.config.ts` lines 77, 81 and
  153) take theirs through a helper's binding. Every helper site the index sees, 18 of them, already has a binding, and
  no floor or evidenced move exists yet.
- **A binding that reaches another's class call:** only `NESTED_CALL_LIMIT`, through `nestedRunLimit` over
  `CALL_LIMIT`'s call at `helpers/call-limit.ts:11`.
- **Default polls**, given no timeout: 25 direct calls in 10 files (22 `vi.waitFor`, 3 `expect.poll`, no
  `vi.waitUntil`): `release-commit.e2e.test.ts:302`, `build-generation-lifetime.test.ts:18`,
  `git-ref-update-session.test.ts:139`, `scripts/verify-integrity.test.ts:136`, `store/projection/engine.test.ts:252`,
  `store/projection/refresh.test.ts:193`, `build-ownership.test.ts` (100, 209, 266), `local-test-admission.test.ts`
  (201, 235, 238, 282, 289, 292, 330, 369, 374, 416, 638, 661, 664), `store/projection/lock.test.ts:188` and
  `store/projection/stat-observations.test.ts` (35, 55); and one in the child code `focused-test-runtime.test.ts`
  generates, at line 54.
- **Deadlines and watchdogs on bare values:** in test code, the 2 s early-failure window in `e2e/true-race.ts:150` and
  P5's 5 s bound at `store-process-time-limits.test.ts:109`; in generated code, the 45 s release deadline in
  `dev-build-replaced.test.ts:36` and the 5 s lock-release watchdog in the child `git-ref-transaction.test.ts:41`
  spawns. The 1 s limits in the cases and hook `helpers/deny-read.test.ts` generates are limits its test checks, and
  stay unscaled. Every other literal timer is a delay, a hold-open timer, a fake operation or a fake-timer window, which
  sets no limit.
- **`batch-reader.test.ts`:** its 100 ms limit (line 71) is read after the test sets `process.platform` to `darwin`
  (line 52), so it takes macOS's factor on every platform.

## Grounding audit of 5.3 and 5.4, 2026-12-26

Grounding-only audit of 5.3 and 5.4 as A9 to A11 and their pass-1 fixes left them, against the code at `6eabedbeac`, by
an independent headless Codex reviewer; it checks those fixes, as A9 to A11's pass record says. Six major and six minor
findings, each verified at source.

- **Fixed.** A pair's fixed side, the 10 s `unscaledTimeLimit` controller deadline under `gate-qualification.test.ts`'s
  8 s poll, resolved to no declaration, since `resolveReference` returns only class sites: 5.R3.b resolves it to its
  unscaled value in the source (G1). A generated CLI in `dev-build-replaced.test.ts` gives up at a bare 45 s that lint
  and the sweep cannot see: 5.R3 takes in deadlines in generated code, and `deny-read.test.ts`'s generated limits, which
  its test checks, stay unscaled (G3). A night recorded with no reports made its own replay stop: the replay now checks
  each archive the record names (G2).
- **Settled.** An archive lost before its run's first read reads as fewer samples, the cause's fourth look (5.3's audit,
  5.4's C1, pass 1's F5, G2). It is a stated limit: under A11 the loss leaves a limit unraised and lowers none. 5.5.b
  checks that the lifted run's first read names all 13 Windows archives 4.5 read, since its samples exist nowhere else.
  Set aside: a job-level completeness check before every first read, new code for an expected-rare loss.
- **Not changed.** A concurrent writer, or an ignored module under the tests (G4): contrived, the only ignored file
  there being a Vite cache JSON, and the same cause as pass 1's F10; 5.3's task text already stops on a difference in
  any file the script reads, the known-failures list and the script included, which `gitSourceTree` covers only for the
  tests and config today. A replay in a clone without the locating commit (G5): unusual, and `gitSourceChanges` already
  stops with a fetch remedy. Nights out of order or repeated across pages (G6): contrived, since run IDs grow with time,
  which `locatingRun` relies on, and a window's nights lie on the first page. C1 to C6 change no task.
- **For the 5.3 build.** The ceiling is a share of the 150-minute job, 9,000,000 ms: take the share's integer
  ten-thousandths times 900, since a floored product falls short on 294 of 10,000 four-decimal shares (at 0.6658 the
  exact ceiling is 5,992,200 ms). Bind each archive's digest to the archive as read, its record included, leave the
  output digest's own field out of what it hashes, and fix the order it hashes in. `checkRaisePlan` checks changes from
  a prior state and skips pairs and floors that state already breaks, so the round trip's refused later lowering checks
  the protected values and every final limit.
- **Confirmed.** The lifted run's finished setups bound the hook class at 600,000 effective ms on Windows;
  `NESTED_CALL_LIMIT` needs 214,750 ms on Windows at a class ratio of 3.2 and a factor of 2, which A11 forces.

## Task 6.3's audit, 2026-12-26

Full depth at `dc5414848e`, by a fresh headless Codex reviewer with the records copied in and no session files loaded:
13 major findings to fix before starting and two minor ones to carry. Each was verified at source: D1 and G2 on the live
tree, and the reviewer's synthetic probe reproduced U1, S1, M1, G1 and G2.

- **What blocks 5.5** (A12, work in 5.R4).
    - **D1.** The tests that check the project defaults read the three case bindings in `project-time-limits.ts` as
      expected values: `vitest-project-time-limits.test.ts` and `test-timeout-metadata.test.ts`, and since 6.1
      `native-vitest-config.test.ts` and `cli-help-examples.e2e.test.ts`. `LimitUses.useAt` counts each such read as
      another use, so `SiteTable.addBinding` classes every binding as a mixed helper, `settle` lists each row that
      inherits it as mixed with no credit, and the later planner's `sizing` skips helpers. No default could be sized,
      and the 21,468 cases that inherit the case defaults (15,723 unit, 5,025 integration, 720 E2E) would be listed.
      `prepareFirst` restores a default's kind but cannot recover the lost credits. Since the reads sit in several
      projects' tests, the fix works where a use is classed, not file by file.
    - **G2.** `classifyTimeLimits` returns the time limits that ended no test as `runErrorLimits`, which only
      `describeReading` shows. Neither planner's lists carry them, so a Windows or macOS helper or hook limit reached
      outside a test never reaches the session. They are listed as their own item, attributed to nothing.
- **To one amendment of § 8.4** (S1, S2, M1, M2), with these recommendations.
    - **S1, whose passes count.** § 8.4 takes a lowering's passes "over the nights read" but its exclusions from every
      run read, so a named run's slower pass can rule out what the nights allow: a 400 ms night pass fits 500 ms at a
      margin of 1.2, where an 800 ms dispatch pass needs 960 ms. Every run read counts.
    - **S2, lower than what.** The baseline is the table and declarations as the run leaves them, after its own raises,
      and each lowering is tested alone with everything else fixed; the combined recheck stays the session's (1.8).
    - **M1, the factor's candidate.** `chooseFactor` drops a fit at or below the current factor and `fittedFactors`
      clamps a first write's fit below 1 to 1, so no lower factor survives to be listed. The candidate is 1.1's fitted
      factor itself, listed only when it is below the current one and every case the factor reaches still fits with
      the margin; since some families never map, it will often be withheld, with its reason.
    - **M2, the hook bound after the first derivation.** Only the first planner holds the hook class to the lifted
      setups' bound (`finishedSetupBound`, through `prepareFirst`), so a later lower factor could take a hook default
      under it: a 320,000 ms hook class gives 640,000 ms on Windows at a factor of 2 and 576,000 ms at 1.8, under the
      600,000 ms the lifted setups finished within. The first derivation records the bound as a reviewed floor on the
      hook defaults, which the come-down list then holds (§ 8.4).
- **On 6.3's task** as notes, within what its text already asks: a declaration listed only when every case it reaches
  has a qualifying pass and no hold (U1); every case over the ceiling listed, not only the deciding one (G1); every
  derivation command printing every category, empty ones included (I1); hand-enumerated expected lists and a replay
  with the archives reversed (T1); a stopped run keeping its diagnostics, marking what it could not compute and offering
  no lowering (A1); and an unresolved use of a shared limit holding every declaration it could reach, which none of the
  28,385 registrations at `dc5414848e` makes, so a fail-closed test covers it (G4).
- **Carried as context.**
    - **O1.** The build tests with fixture tables for the first, repeat and replay paths, since the live table has
      empty settings and no derivation; the live check is 6.6's. For 5.5's audit: with today's smallest class, 100 ms
      in `batch-reader.test.ts`, today's largest, 3,000,000 ms in `store-cli-counts.e2e.test.ts`, a class ratio of 3.2
      and a Windows factor of 3, the first rung at or above 3,000,000 ms, 3,518,438 ms, comes to 10,555,314 ms on
      Windows, over the whole 9,000,000 ms job, and the probe stopped at `site-over-ceiling` with a highest legal base
      of 1,099,512 ms. It tests the refusal and predicts nothing of 5.5's settings or factors.
    - **O2.** Some completed tasks' descriptions predate the final reference rules: `computeDerivation` now calls
      `mapRows`; `referenceOf` prefers a binding even for a hook, helper or default, and refuses those kinds as unnamed
      calls; `resolveReview` accepts an unscaled fixed side for a pair and refuses one for a floor, helper or move. The
      build names what a printed proposal affects by those rules.
- **Cut.** G3, adding each row's measurements to a mapping listing: the session reads them from the reports.

- **Dispositions, 2026-12-28.** D1 and G2 to A12 and 5.R4; S1, S2, M1 and M2 to the amendment of § 8.4, which 6.3's
  build waits for; U1, G1, I1, T1, A1 and G4 to notes on 6.3; O1 and O2 carried; G3 cut.

## Task 5.R4's grounding audit, 2026-12-28

Grounding-only, at `8919f91b26`, by a fresh headless Codex reviewer with the records copied in and no session files
loaded, as A12's depth asks: four major findings and five minor ones, each verified at source.

- **Fixed in 5.R4's text.** Two of the default checks read the bindings into local objects, `unit` and `integration`,
  which only then reach `toEqual`, so a rule that saw only matcher arguments would leave D1 in place (G1). 5.R4.a covers
  a value that reaches an assertion through a local, keeps a binding mixed when any read also sets a timer, and tests
  the two integration projects with no case of their own through a made-up one (G2). The run-error reader keeps each
  message's first line and the carrying error's (`firstLine`, `outerLine`), not the whole message, which
  `execa-with-time-limit.ts` builds over several lines; 5.R4.b names those two lines, and the session reads the rest
  from the run's archive (G5).
- **Not changed.** A limit read through a namespace import inside a timer, or one binding set as both a project's case
  and hook limit, is not seen as a second use (`SourceModules.declared` returns `namespace`; `ProjectReader` reads the
  config apart), so after 5.R4 such a binding would be credited with no hold (G3). Neither form occurs: the tests
  import limits by name and each project option has its own binding. The loss would be a shortened timer that stops
  and is listed (§ 6).
- **For 5.5's audit.** Once credited, an inheritance check, a case asserting its `task.timeout` is its project's
  default, could take an explicit class from a slow sample and then fail (G4). Those cases take milliseconds, the
  failure would show in the derivation's reviewed diff, and 5.5.b's disposition of a limit a test checks drops the edit.
- **Carried.** Diagnostics lost when a run stops after reading (G6) and the planners', record's and replay's separate
  outputs (G7) are 6.3's, under its A1 and I1 notes. Cut: a count that moved with the tree (G8) and outdated
  descriptions in completed tasks (G9).

## Amendment A13: what could come down, 2026-12-28

From Task 6.3's audit (S1, S2, M1, M2), at depth `medium`, a contained set of decisions to compose; `Class` stays
`Heavy`. Superseded, § 8.4's first item: "declarations, project defaults and factors whose samples over the nights read
would fit something lower with the margin". § 8.3's last rule and § 1.8's floor item gain the hook defaults' floor,
§ 8.6 says what a run that changes nothing leaves for a replay, and § 6's record of the runs read and § 12's store
forecast follow.

- **Every run read** (S1). A pass from a named run is as real as a night's, and a lowering the nights allow can be ruled
  out by one: a 400 ms night pass fits 500 ms at a margin of 1.2, where an 800 ms dispatch pass needs 960 ms. Set aside:
  nights for eligibility with named runs only as a veto, which would keep off the list a declaration whose case only a
  named run measured, though that pass is as real as a night's.
- **From the run's result, one at a time** (S2). The baseline is what the run leaves after its own raises, so a factor
  it raised is the one a class lowering is tested under; each lowering is tested alone, since two that each fit can
  break together (500 × 2 and 1,000 × 1 each cover 720 ms, 500 × 1 does not), and § 1.8 leaves the combined recheck to
  the session. Set aside: today's values as the baseline, which lists nothing a raise has just made possible, and a
  combined search, which is the session's reviewed call. The fit alone cannot see a member with no pass, since `addRow`
  adds no sample for a skipped or durationless row, so every case a declaration, default or factor reaches needs a
  passing sample of its own, which § 8.4 states rather than a task note.
- **A factor at its fitted value** (M1). The candidate is the measured percentile itself, not any smaller value that
  still covers, so a listed factor is always a measured ratio; an empty fit, which `platformFactor` returns as 1 with no
  ratio counted, offers nothing. Only cases that ran on the platform count, with any the known-failures list hides
  there: the 132 store cases skipped on Windows every night would otherwise keep the Windows factor off for good. A case
  at a limit a test checks (1.9) is not a factor's either, since nothing scales it; the unscaled metadata cases, which
  run every night and which `reachOf` lists rather than maps, would otherwise withhold every factor. Since some families
  never map, a factor will often be withheld, with its reason. A lower factor also shortens every classed limit on the
  platform that no sample measures, such as a helper's, and the item says so for the session's recheck. A floor on each
  would keep every factor up for good, so only the hook defaults carry one (M2). What a stop at one shows is in § 6 and
  § Stated limits.
- **Hidden cases.** § Stated limits keeps a case hidden behind a listed file or suite failure at its derived limit until
  the failure's fix lands and the nightlies run it. The list reads that state where it is kept, the checkout's
  known-failures list, which `readCheckoutKnownFailures` already reads for derivations and replays, beside `isListed`,
  which matches an entry to a stop: a case under a file or suite failure listed on a platform, with no passing sample
  there from the nights the nights-read setting selects, which `selectNights` marks as kind `night` and `recordRuns`
  keeps, is left out, holding its declaration and that platform's factor. A pass from a run that is only named still
  sizes the case but does not release it, since only the nightlies prove the fix. A pass from a night before the failure
  began, or the entry's removal with its fix before a nightly runs the case, releases it early, which § Stated limits
  states: telling when a failure began or when its fix was proven needs history the list does not keep. Set aside:
  telling a hidden case from the reports read, which cannot see a failure once its reports leave the window or its
  shard's report is missing.
- **A run that changes nothing.** `prepareRaises` returns it with the prior record and writes none, as 5.3's audit
  settled, so its lists fall outside the replay; it prints the runs and attempts it read beside its lists, and a session
  that lowers from them names those runs in its reviewed diff, which rechecks the lowering (1.8). Not settled: a table
  edit landing while such a run reads its reports is not checked against them, since one session runs derivations and
  floors land only in reviewed changes, and a lowering a new floor forbids is refused by the session's reviewed change
  and stops the next derivation.
- **The hook bound as a floor** (M2). § 1.5 holds the hook class's effective limit at or above the lifted bound on each
  platform, but only the first planner enforces any of it, and only the setups' part: `finishedSetupBound`, through
  `prepareFirst`, reads `beforeAll` and `aroundAll` with a passing case in scope. A later lower factor could undercut
  it: a 320,000 ms hook class gives 640,000 ms on Windows at a factor of 2 and 576,000 ms at 1.8, under the 600,000 ms
  the lifted setups finished within. The session reads § 1.5's whole bound, teardowns included, from the lifted run's
  outcomes and records it as a reviewed floor on each hook default with the first derivation's other reviewed inputs,
  and the come-down list lists no factor lowering under it (§ 8.4); no code records it, and 6.3.R tests that the list
  holds it.

Accepted when the amendment's review stopped: its last repairs, which align wording with § 8.4 and cut descriptions
of built behavior, were checked by a reread rather than a further review.

---

## Task 5.5's audit, 2026-12-29

Full depth on 5.5.a to 5.5.c, against the base merge `add563b3c9` (`main` at `c8cdf18f03`, the merge that brings
`review-orchestration-right-sizing`), by a fresh headless Codex reviewer with the records copied in and no session
files loaded. It found 14 findings, 10 to fix before starting and 4 to carry, with the fit arithmetic and run
selection holding up. The session reran its probes at the same tree and checked each finding at source. None reaches
the spec: the rows it shows uncredited are the ones § 8.5 lists for the session, and A6 routes a too-slow
declaration's stops as 1.7 states. The fixes are 5.R5 and lines in 5.5.a to 5.5.c, each marked with its finding's ID.

- **5.R5** (O1, D1): the merge brings helpers and pairs 5.R3 never saw. In `helpers/hosted-admission-e2e.ts`,
  `cliTimeout` is a platform switch whose binding resolves to two sites, so a reviewed reference to it would stop the
  derivation. In `helpers/landing-review-matrix.ts`, one `caseTimeout` binding sets both the eight landing files'
  `beforeAll` and their 107 cases.
- **5.5.a** (O2): a pair names the readiness case by full name, so a locating run that lacks its row stops the whole
  plan, and a source change after the dispatch withholds that file's rows.
- **5.5.b** (U1, I1, M1, A1): `readReports` accepted 12 of the 13 lifted archives in a probe. A listed row credits no
  declaration, so a session edit sizes it or it keeps today's class. In probes with simulated unlocated rows,
  `delivery-position-suite.ts`'s 240 s call came out at 247,857 ms beside a lifted pass of 377,658 ms. A limit chosen
  by platform reaches both arms and is listed, so its arms are sized by hand. With a class ratio of 2, a run was ready
  with a pair out of order and `interim8s` left in use.
- **5.5.c** (S1, M2): stops from nights before the merge still flag cases in the file `main` deleted,
  `e2e/candidate-lineage-settlement.e2e.test.ts`. A sibling of a too-slow declaration whose own passes fit goes under
  that declaration's capture, never flagged.
- **Cut:** G1, which § 8.5 already states, and G2, a misdescribed figure in a 5.5 note that changes no derivation.

**Context for 5.5:**

- **§ 15's count** (U2). `classifyRecord` marks `followedCut` only on a case right after a cut one, so a cut followed
  by a skipped row hides its successor. Count from attempt 1's Windows and macOS shard records, and mark a platform
  uncounted unless every shard shows execution. Walk each file's test occurrences in order, skipping those that did not
  run. Take a case's timer from its first error with `timeLimitTimer` (`src/lib/portability-check/rule.ts`), counting
  case and per-case hook cuts only, and record each successor with the kind of its errors. A cut with no successor still
  counts as a cut. The count stands before any remedy and is compared with the window's nights and 5.6's first
  dispatch. Nights `51553991889`, `51761829993` and `51927156129` had 185, 149 and 128 Windows cuts, with 2, 1 and 0
  successors with ordinary errors.
- **The whole hook bound** (A2) is 900,000 effective ms on Windows: lifted job 4 finished the 90 s teardown in
  `helpers/removal-sweep.ts` at 10 times its value, with no parent or run error. `finishedSetupBound` reads only setups,
  whose largest finished budget was 600,000 ms. The bound goes on each of `INTEGRATION_HOOK_TIMEOUT`,
  `UNIT_HOOK_TIMEOUT` and `E2E_HOOK_TIMEOUT`.
- **What moves with the interim form** (T1), beside the mocks 5.5.b names:
    - `unit/helpers/time-limit.test.ts`, which pins the interim table;
    - `unit/helpers/call-limit.test.ts`, which imports `nestedRunLimit`;
    - `integration/time-limit-source-index.test.ts`, which expects interim bindings and nested registrations;
    - `unit/lib/time-limit-derivation/source-index.test.ts`, with its location fixtures;
    - the `limit-sources`, `limit-uses`, `source-edits` and `row-mapping` unit tests, which read the live nested
      helper.

  The 2,000 ms mock in `integration/helpers/execa-time-limits.test.ts` must still reach `runCiProducer` once
  `helpers/ci-build-fixture.ts`'s nested call is replaced.
- **What the settings must admit** (A1). The ladder starts at 100 ms, and the long-idle case in
  `e2e/store-cli-counts.e2e.test.ts` needs 3,000,000 ms. The first rung B at or above that needs B times the largest
  factor within 9,000,000 ms times the ceiling share, so a factor above 3 cannot hold it. The Linux preparation poll in
  `gate-qualification.test.ts` needs a rung from 8,000 to 9,999 ms under its fixed 10,000 ms controller deadline; a
  ratio of 2 gives 6,400 then 12,800.

- **5.5.a's locating run** is `52632778017`, a whole-suite `full-portability.yml` dispatch at `c538e6679b`, after the
  base merge `add563b3c9` and 5.R5. `main`'s next merge waits until 5.5.b has read it, so it stays the last base
  merge before the locating run.
    - It located every row it ran: 138,309 rows across its 32 report archives. At its head, every reviewed reference
      resolves to one declaration on its rows: all twelve sides of the six pairs, `CONTROLLER_DEADLINE` as a fixed
      10,000 ms. The table has no floors yet.
    - The mapping lists 5,897 rows, nearly all in the families 5.5.b reads as one each:
        - 4,881 unlocated, all in the store conformance, delivery-position and candidate-lineage families;
        - 824 at a call the index does not recognize, mostly the conformance assertion registrars and
          `reviewLandingMatrix`;
        - 65 mixed and 45 unmapped bindings, and 38 with two candidates, the platform switches in four review E2E
          files among them;
        - 33 at no call, 6 unresolved and 5 at a checked limit.
    - Its red items outside time limits:
        - the eight `landing-review-*` files on Windows, at the snapshot helper's `tar` fault;
        - `time-limit-source-index.test.ts` crashing its macOS worker, the heap 5.7 fixes;
        - `store-ref-push-listing.test.ts`'s lock-held refusal on Windows, which also fails on `main` in `51927156129`
          and `52489873174`;
        - three of this branch's own unit files on Windows:
            - `time-limit-derivation/table-file.test.ts`, whose byte-identical write meets the CRLF checkout of
              `time-limits.json` under `* text=auto`;
            - `location-fixtures.test.ts` and `rewrite-path.test.ts`, each of which starts a nested Vitest that the
              unit launch guard catches launching a process on Windows. The suspected launch is Vite's Windows `net
              use` probe.
- **The next base merge** brings the Errand `landing-review-tests-by-reach` from `main`, expected 2026-12-29. It gives
  the `landing-review-*` E2E files their own check and job, and moves half the cases of four of them into
  `*-two-reviewers.e2e.test.ts` files that share the same helper and limits. Two edits go with it:
    - add `packages/arc-framework/__tests__/helpers/test-timeout-metadata.ts`, a Vitest setup file no import shows, to
      the `widening` of the new `packages/arc-framework/__tests__/reach/landing-review-suites.json`, as in
      `store-suites.json`;
    - in `__tests__/integration/reach-check-shards.test.ts`, keep both tests, giving the new one's plain `180_000`
      `timeLimit("derived221684ms")`, the smallest class at or above it.
- **A local Windows reading for 5.5.c.** On the desktop's Windows runner, recording a stop's findings through
  `arc review respond -` took 34.3, 31.8, 28.8 and 27.4 s in four cases of `landing-review-singleton-after-reads`.
  Two of the four failed at the 30 s per-command limit; at 240 s all four passed. It is local evidence, not a hosted
  sample, for an evidenced move should the runs read stop there.

- **The source index's memory.** After the base merge, the index over the whole test tree (29,762 registrations)
  holds 1,147 MB once collected, and `time-limit-source-index.test.ts` crashes its worker at a 2,048 MB heap. It passes
  at 4,192 MB. It has never run on hosted CI. Node takes a quarter of physical memory as its heap by default, so about
  1.75 GB on hosted macOS's 7 GB machines and 4 GB on hosted Linux and Windows. Nothing sets a heap for the tests or
  for `time-limits:derive`. Task 5.7 holds the index to 1.5 GB.

### 5.5.b's settings, measured at `c538e6679b`

The window: `main`'s five newest nights, `51761829993` to `52489873174`, the four branch-head dispatches, 5.5.a's
dispatch and the lifted run, each at attempt 1; the reading names the lifted run's 13 Windows archives. Every fit
below ran the whole first derivation in memory, with the hook bound as a 900,000 ms Windows floor on each hook default,
and wrote nothing.

Windows runs much slower than Linux, against the cohort's premise of 2.6 times macOS. Of the cases above a 500 ms
Linux floor, the median Windows ratio is 5.66 and the 90th percentile 8.81; macOS's are 1.81 and 3.02. The factors at
other percentiles:

| Percentile | Windows factor | macOS factor |
| ---------: | -------------: | -----------: |
|       0.02 |           1.31 | 0.84, kept 1 |
|       0.05 |           1.87 | 0.97, kept 1 |
|        0.1 |           2.49 |         1.09 |
|        0.2 |           3.48 |         1.30 |
|        0.5 |           5.66 |         1.81 |

The first derivation lowers nothing (A11), so each class is at least today's limit on Linux and every Windows limit
rises at least by the Windows factor. At the median, today's three longest limits leave the ceiling: the long-idle
cases in `store-cli-counts.e2e.test.ts` (2,760,000 and 3,000,000 ms), `review-result-readings.e2e.test.ts`'s
1,800,000 ms and the landing matrix's 1,200,000 ms Windows arm. A percentile of 0.1 or less fits, each case's class
then sized mostly by its own Windows samples:

| Percentile | Ratio | Margin | Ceiling share | Result | Classes used | Windows rise, median | Linux rise, median | Default edits |
| ---------: | ----: | -----: | ------------: | ------ | -----------: | -------------------: | -----------------: | ------------: |
|       0.02 |   1.5 |    1.5 |           0.6 | ready  |           23 |                 1.61 |               1.30 |            20 |
|       0.02 |   1.5 |      2 |           0.9 | ready  |           23 |                 1.63 |               1.39 |           114 |
|       0.02 |   2.1 |    1.5 |           0.9 | ready  |           14 |                 1.73 |               1.32 |            27 |
|       0.02 |     3 |    1.5 |           0.9 | ready  |           11 |                 2.39 |               1.82 |             0 |
|       0.05 |   1.5 |    1.5 |           0.9 | ready  |           23 |                 2.30 |               1.25 |             2 |
|       0.05 |   2.1 |    1.5 |           0.9 | ready  |           14 |                 2.48 |               1.32 |             9 |
|        0.1 |   1.5 |    1.5 |           0.9 | stops  |              |                      |                    |               |
|        0.1 |   2.1 |    1.5 |           0.9 | ready  |           14 |                 3.30 |               1.32 |             1 |

- Each ready fit has no conflict and no interim class, keeps every pair in order, and lists 82 suspected hangs and 61
  helper or hook stops. Its come-down list holds 1,231 to 1,611 declarations.
- A rise is the new effective limit over today's on that platform. The default edits are cases inheriting a project
  default that need a class of their own.
- A class ratio of 2 cannot hold the Linux preparation poll under its 10,000 ms deadline; 1.5, 2.1 and 3 each give a
  rung there (8,650, 8,577 and 8,100 ms).
- The 0.1 fit at ratio 1.5 stops on the long-idle cases: 2,525,117 ms is the highest class within the ceiling there.

### 5.5.b's first derivation, at `879fd79b4c`

The derivation ran at `879fd79b4c`, after the settings commit `ce28184e30`. That head also fixes the source editor: the
first write gave an `it.for` case its class after the body, which a `for` call does not take, and the type check refused
it; the class now goes in the call's options. The record names every run at attempt 1:

- `main`'s five newest nights, `52719776381` to `51927156129`, 26 archives each. The window moved by one night since
  the settings were measured: `52719776381`, at `main`'s `dc69946a76`, replaced `51761829993`, and the Windows factor
  comes out at 1.33 against the measured 1.31;
- the four branch-head dispatches, 31 archives each, and 5.5.a's locating run `52632778017`, 32 archives;
- the lifted run `51613506052` at a 3,600,000 ms cap, its 13 Windows archives named once each.

The write is ready. Its factors are 1 on Linux and macOS and 1.33 on Windows, its 27 classes run from 100 to 3,787,676
ms, and its hook class is `derived748183ms`, 995,084 ms on Windows, over the 900,000 ms floor. It has no conflict and no
interim class, keeps every pair in order, and changed 713 files. Its lists: 1,514 that could come down (1,511
declarations and 3 withheld factors); 76 suspected hangs (52 with no pass, 24 intermittent) and 53 helper or hook stops,
for 5.5.c; no run error; 1,558 held; 20 default cases it gave a class of their own; and the class argument in
`unit/helpers/time-limit.test.ts`, which tests the class function.

**The listed rows** (I1, M1, D1) are 7,742 in 303 groups. The check reads every case the head registers, listed or not.
A collection of the written head, 3,348 modules and 46,104 cases, gives each case's effective Linux limit; Windows is
that times 1.33 and macOS that, except at a platform switch, whose arms were read at the source and whose Windows arm is
never below its other arm times 1.33. Every pass in the window, lifted passes included, times the margin of 1.5, is held
against the case's limit on its platform. After the five edits below, every one of the 44,132 cases with a pass is
covered. The 1,602 cases with no pass anywhere are skipped on every platform or among 5.5.c's suspected hangs.

- 141 groups hold only cases the head does not register. Of their rows, 1,333 come from `52719776381` alone, cases `main`
  added after the base merge; the rest come from earlier runs, cases the base merge renamed or removed. No edit.
- 15 groups are files deleted at the head, `e2e/candidate-lineage-settlement.e2e.test.ts` among them, whose flags 5.5.c
  retires (S1). No edit.
- 90 groups are listed at a declaration: 46 bindings that limit both a case and a call inside one, and 45 whose uses
  the mapping cannot tie to cases. Every case at the head is covered. No edit.
- 57 groups hold cases at the head, one row each below. Passes and limits are in seconds; a share is the largest pass
  times 1.5 over the case's new limit, so under 1 is covered. The old limit is Linux's, as the locating run recorded it.

| Group                                                                 | Cases at the head       | Longest pass, L / W / M | Old limit       | New limit  | Share, L / W / M   | Disposition                            |
| --------------------------------------------------------------------- | ----------------------- | ----------------------- | --------------- | ---------- | ------------------ | -------------------------------------- |
| declaration integration/store-ref-projection-timing.test.ts:50:27     | 19                      | 176.1 / 646.0 / 336.1   | 900.0           | 1,122.3    | 0.24 / 0.65 / 0.45 | covered                                |
| family registerCandidateLineageSuite                                  | 19                      | 23.9 / 98.2 / 36.2      | 30.0–120.0      | 43.8–147.8 | 0.47 / 0.90 / 0.75 | 2 raised at the call, the rest covered |
| family registerDeliveryPositionSuite                                  | 28                      | 83.9 / 377.7 / 104.5    | 30.0–240.0      | 43.8–498.8 | 0.25 / 0.90 / 0.37 | 3 raised at the call, the rest covered |
| family registerStoreConformanceSuite                                  | 3727                    | 4.7 / 31.1 / 12.4       | 90.0            | 5.8–98.5   | 0.07 / 0.36 / 0.19 | covered                                |
| family useInRepoStoreForEach, registerStoreConformanceSuite           | 1107                    | 2.2 / 19.8 / 5.7        | 90.0            | 43.8–98.5  | 0.03 / 0.23 / 0.09 | covered                                |
| file e2e/check-runner-abandoned-copies.e2e.test.ts                    | 4                       | 10.3 / 0.0 / 0.0        | 60.0            | 60.0       | 0.26 / 0.00 / 0.00 | covered                                |
| file e2e/cli-help-examples.e2e.test.ts                                | 1                       | 0.0 / 0.0 / 0.0         | 7.3             | 7.3        | 0.00 / 0.00 / 0.00 | covered                                |
| file e2e/delivery-plan.e2e.test.ts                                    | 2                       | 2.8 / 0.0 / 5.2         | 30.0            | 43.8       | 0.10 / 0.00 / 0.18 | covered                                |
| file e2e/errand.e2e.test.ts                                           | 2, 2 not at the head    | 7.6 / 0.0 / 14.2        | 30.0            | 43.8       | 0.26 / 0.00 / 0.49 | covered                                |
| file e2e/landing-review-errand-after-limits.e2e.test.ts               | 12                      | 69.8 / 182.5 / 116.7    | 360.0           | 498.8      | 0.21 / 0.41 / 0.35 | covered                                |
| file e2e/landing-review-errand-after-reads.e2e.test.ts                | 18                      | 76.8 / 203.5 / 105.1    | 360.0           | 498.8      | 0.23 / 0.46 / 0.32 | covered                                |
| file e2e/landing-review-errand-before-limits.e2e.test.ts              | 10                      | 62.7 / 232.9 / 102.0    | 360.0           | 498.8      | 0.19 / 0.53 / 0.31 | covered                                |
| file e2e/landing-review-errand-before-reads.e2e.test.ts               | 14                      | 39.3 / 138.6 / 89.5     | 360.0           | 498.8      | 0.12 / 0.31 / 0.27 | covered                                |
| file e2e/landing-review-singleton-after-limits.e2e.test.ts            | 12                      | 195.3 / 303.5 / 240.7   | 360.0           | 498.8      | 0.59 / 0.69 / 0.72 | covered                                |
| file e2e/landing-review-singleton-after-reads.e2e.test.ts             | 17                      | 63.5 / 263.0 / 108.5    | 360.0           | 498.8      | 0.19 / 0.59 / 0.33 | covered                                |
| file e2e/landing-review-singleton-before-limits.e2e.test.ts           | 10                      | 91.8 / 302.6 / 138.4    | 360.0           | 498.8      | 0.28 / 0.68 / 0.42 | covered                                |
| file e2e/landing-review-singleton-before-reads.e2e.test.ts            | 14                      | 88.4 / 183.9 / 127.7    | 360.0           | 498.8      | 0.27 / 0.42 / 0.38 | covered                                |
| file integration/check-runner-local-lifetime.test.ts                  | 1                       | 0.0 / 0.0 / 0.0         | 15.0            | 15.0       | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/check-runner-local-preparation.test.ts               | 1, 1 not at the head    | 0.4 / 0.0 / 0.0         | 15.0            | 15.0       | 0.04 / 0.00 / 0.00 | covered                                |
| file integration/init.test.ts                                         | 1                       | 0.6 / 0.0 / 1.2         | 30.0            | 43.8       | 0.02 / 0.00 / 0.04 | covered                                |
| file integration/native-vitest-config.test.ts                         | 1                       | 0.0 / 0.0 / 0.0         | 7.3             | 7.3        | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/store-in-repo-conformance.test.ts                    | 1, 85 not at the head   | 0.0 / 0.0 / 0.0         | 30.0            | 43.8       | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/store-ref-conformance-reads.test.ts                  | 1, 38 not at the head   | 0.0 / 0.0 / 0.0         | 30.0            | 43.8       | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/store-ref-conformance-records.test.ts                | 1, 34 not at the head   | 0.0 / 0.0 / 0.0         | 30.0            | 43.8       | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/store-ref-conformance-sync.test.ts                   | 1, 13 not at the head   | 0.0 / 0.0 / 0.0         | 30.0            | 43.8       | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/store-ref-push-source-binding.test.ts                | 12                      | 1.9 / 10.4 / 3.8        | 60.0            | 65.7       | 0.04 / 0.18 / 0.09 | covered                                |
| file integration/store-ref-separate-conformance-reads-1.test.ts       | 1, 128 not at the head  | 0.0 / 0.0 / 0.0         | 30.0            | 43.8       | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/store-ref-separate-conformance-reads-2.test.ts       | 1, 127 not at the head  | 0.0 / 0.0 / 0.0         | 30.0            | 43.8       | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/store-ref-separate-conformance-reads-3.test.ts       | 1, 129 not at the head  | 0.0 / 0.0 / 0.0         | 30.0            | 43.8       | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/store-ref-separate-conformance-reads-4.test.ts       | 1, 129 not at the head  | 0.0 / 0.0 / 0.0         | 30.0            | 43.8       | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/store-ref-separate-conformance-records-1.test.ts     | 1, 96 not at the head   | 0.0 / 0.0 / 0.0         | 30.0            | 43.8       | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/store-ref-separate-conformance-records-2.test.ts     | 1, 96 not at the head   | 0.0 / 0.0 / 0.0         | 30.0            | 43.8       | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/store-ref-separate-conformance-records-3.test.ts     | 1, 95 not at the head   | 0.0 / 0.0 / 0.0         | 30.0            | 43.8       | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/store-ref-separate-conformance-records-4.test.ts     | 1, 94 not at the head   | 0.0 / 0.0 / 0.0         | 30.0            | 43.8       | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/store-ref-separate-conformance-subset.test.ts        | 1, 1 not at the head    | 0.0 / 0.0 / 0.0         | 30.0            | 43.8       | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/store-ref-separate-conformance-sync-1.test.ts        | 1, 34 not at the head   | 0.0 / 0.0 / 0.0         | 30.0            | 43.8       | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/store-ref-separate-conformance-sync-2.test.ts        | 1, 36 not at the head   | 0.0 / 0.0 / 0.0         | 30.0            | 43.8       | 0.00 / 0.00 / 0.00 | covered                                |
| file integration/store-ref-separate-conformance-sync-3.test.ts        | 1, 36 not at the head   | 0.0 / 0.0 / 0.0         | 30.0            | 43.8       | 0.00 / 0.00 / 0.00 | covered                                |
| file unit/delivery/fingerprint.test.ts                                | 4                       | 0.0 / 0.0 / 0.0         | 5.0             | 5.8        | 0.00 / 0.00 / 0.00 | covered                                |
| file unit/lib/store/conformance-async-registration.test.ts            | 39, 2 not at the head   | 0.0 / 0.0 / 0.0         | 90.0            | 5.8–98.5   | 0.00 / 0.00 / 0.00 | covered                                |
| file unit/lib/store/conformance-direct-exclusions.test.ts             | 655, 17 not at the head | 0.0 / 0.0 / 0.0         | 90.0            | 5.8–98.5   | 0.00 / 0.00 / 0.00 | covered                                |
| file unit/lib/store/conformance-project-provenance.test.ts            | 6                       | 0.0 / 0.0 / 0.0         | 90.0            | 98.5       | 0.00 / 0.00 / 0.00 | covered                                |
| file unit/lib/store/conformance-reference.test.ts                     | 1, 85 not at the head   | 0.0 / 0.0 / 0.0         | 5.0             | 5.8        | 0.00 / 0.00 / 0.00 | covered                                |
| file unit/lib/store/kinds/entry-fields.test.ts                        | 12                      | 0.0 / 0.0 / 0.0         | 5.0             | 5.8        | 0.00 / 0.00 / 0.00 | covered                                |
| file unit/lib/time-limit-derivation/source-edits.test.ts              | 15                      | 0.0 / 0.1 / 0.0         | 5.0             | 5.8        | 0.01 / 0.01 / 0.01 | covered                                |
| file unit/test-timeout-metadata.test.ts                               | 2                       | 0.0 / 0.0 / 0.0         | 7.3–8.4         | 7.3–8.4    | 0.00 / 0.00 / 0.00 | covered                                |
| file unit/vitest-project-time-limits.test.ts                          | 1                       | 0.0 / 0.0 / 0.0         | 7.3             | 7.3        | 0.00 / 0.00 / 0.00 | covered                                |
| site e2e/review-change-request-open.e2e.test.ts:22:19                 | 8                       | 18.2 / 84.8 / 26.8      | 300.0           | 332.5      | 0.08 / 0.29 / 0.12 | covered                                |
| site e2e/review-continuations.e2e.test.ts:40:19                       | 2                       | 44.2 / 112.8 / 44.3     | 300.0           | 332.5      | 0.20 / 0.38 / 0.20 | covered                                |
| site e2e/review-read-counts.e2e.test.ts:36:22                         | 3                       | 14.8 / 80.9 / 23.9      | 120.0           | 147.8      | 0.15 / 0.62 / 0.24 | covered                                |
| site e2e/review-result-readings.e2e.test.ts:28:20                     | 1                       | 21.6 / 34.7 / 18.6      | 900.0           | 1,122.3    | 0.03 / 0.03 / 0.02 | covered                                |
| site e2e/store-cli-counts.e2e.test.ts:141:10                          | 10                      | 378.4 / 0.0 / 0.0       | 2,760.0–3,000.0 | 3,787.7    | 0.15 / 0.00 / 0.00 | covered                                |
| site integration/store-ref-projection-checkouts-fixture.test.ts:20:28 | 3                       | 53.3 / 492.8 / 162.0    | 300.0           | 332.5      | 0.24 / 0.50 / 0.73 | covered by the Windows arm             |
| site integration/store-ref-projection-lifecycle-fixture.test.ts:11:28 | 4                       | 4.2 / 38.0 / 11.7       | 90.0            | 98.5       | 0.06 / 0.43 / 0.18 | covered                                |
| site integration/store-ref-projection-windows-fixture.test.ts:19:28   | 2                       | 7.5 / 66.3 / 20.1       | 90.0            | 98.5       | 0.11 / 0.76 / 0.31 | covered                                |
| site integration/store-ref-projection-workload-fixture.test.ts:17:28  | 4                       | 5.5 / 53.4 / 24.3       | 90.0            | 98.5       | 0.08 / 0.61 / 0.37 | covered                                |
| site integration/store/projection/removal-archive.test.ts:244:3       | 1                       | 5.8 / 34.3 / 8.8        | 30.0            | 43.8       | 0.20 / 0.88 / 0.30 | covered                                |

The four families are one read each. The store conformance families (4,834 cases) and the eight `landing-review-*`
files are covered, at most 0.36 and 0.53 of their Windows limits; the landing files' Windows share is taken at Linux
times 1.33, below the matrix's own Windows arm. Five cases of the other two pass on Windows only in the lifted run and
end at their limit there every night, so each takes the class that covers its lifted pass:

| Case                                                                                                        | Lifted Windows pass | Class before                  | Class now         | Windows limit |
| ----------------------------------------------------------------------------------------------------------- | ------------------: | ----------------------------- | ----------------- | ------------: |
| candidate-lineage: "fails closed on a substituted checkpoint handle"                                        |              49,569 | the default, `derived43790ms` | `derived65685ms`  |        87,362 |
| candidate-lineage: "reports a work unit with no recorded publication boundary as blocked"                   |              52,396 | the default, `derived43790ms` | `derived65685ms`  |        87,362 |
| delivery-position: "re-enters and acknowledges a settled review-fix verification after response loss"       |              78,304 | the default, `derived43790ms` | `derived98527ms`  |       131,041 |
| delivery-position: "returns settled review and closes shipped publication refresh after terminal rebind"    |             154,064 | `derived65685ms`              | `derived221684ms` |       294,840 |
| delivery-position: "drives a registered review correction through superseded verification to hosted review" |             377,658 | `derived332526ms`             | `derived498789ms` |       663,390 |

**What moves with the interim form** (T1):

- `helpers/call-limit.ts` keeps `CALL_LIMIT` and `NESTED_CALL_LIMIT` at their derived classes and drops `nestedRunLimit`
  and its Windows factor; `unit/helpers/call-limit.test.ts` goes with the function. The CI producer's limit takes a
  name there, `CI_PRODUCER_CALL_LIMIT` at `derived147790ms`, so `execa-time-limits.test.ts`'s 2,000 ms mock still
  reaches `runCiProducer`.
- `helpers/time-limit-fixture-helpers.ts` holds the nested helper's and the project defaults' source at interim
  classes. The derivation's unit tests and `fixtures/time-limit-project-defaults.ts` read it in place of the live
  files, so a later derivation's renames leave their fixtures alone.
- The location fixtures name derived classes, since they collect under the live table. The `source-index`,
  `row-mapping`, `rewrite-path` and `integration/time-limit-replay` tests take those names; the last two scale their
  durations so they still raise one class to an existing rung and one to a new rung.
- `unit/helpers/time-limit.test.ts` pins that every class is named for its Linux value, and
  `integration/time-limit-source-index.test.ts` names its bindings' derived classes and expects no nested limit.

### 5.5.c's routing, at `db893fc6e6`

The first derivation's 76 suspected-hang items are 31 cases, counted by case and platform, 29 of them registered at the
head, in 15 files. The known-failures change has landed and its verification Errand is still open, so a hang goes to
its per-file queue (§ 10). None of the 15 files is in the queue's sets P1 to P4, and no capture holds one of their
cases except `integration/candidate-lineage.test.ts`'s, which `project:615ef867` already holds with that file's other
Windows time limits. Each other file has its own capture in the project inbox, labeled `Find out` and `Tests and CI`,
waiting on this unit's landing. Each capture carries its cases, each stop's run and report archive, and the passes on
every platform against the limit. Each of the nine cases with no pass has a `portability-known-failures.json` entry,
kind `test` with text `Test timed out in`, that cites its capture, all on Windows; the twenty intermittent cases are
held by their captures alone until the check counts time limits (A14).

| File                                                    | Platform | Cases | Kind         | Stopped at (ms) | At the head (ms) | Capture          |
| ------------------------------------------------------- | -------- | ----: | ------------ | --------------: | ---------------: | ---------------- |
| `e2e/init.e2e.test.ts`                                  | Windows  |     1 | intermittent |          30,000 |           58,241 | `f692bdcf`       |
| `e2e/review-protocol.e2e.test.ts`                       | Windows  |     2 | no-pass      |  30,000, 60,000 |   58,241, 87,362 | `bcba6d7f`       |
| `e2e/singleton-owed-read.e2e.test.ts`                   | Windows  |     1 | no-pass      |         240,000 |          442,260 | `5e8c5943`       |
| `e2e/stale-build-guard.e2e.test.ts`                     | Windows  |     1 | intermittent |          30,000 |           58,241 | `6b45b609`       |
| `e2e/store-errand-inbox.e2e.test.ts`                    | Windows  |     1 | intermittent |          90,000 |          131,041 | `34e8a80a`       |
| `e2e/teardown.e2e.test.ts`                              | Windows  |     1 | intermittent |          30,000 |           58,241 | `5f3026c6`       |
| `integration/candidate-lineage.test.ts`                 | Windows  |     1 | no-pass      |          30,000 |           58,241 | `615ef867`, held |
| `integration/handoff-read-session-cli.test.ts`          | Windows  |     2 | intermittent |          30,000 |           58,241 | `65bd0bad`       |
| `integration/inbox-cli-repair.test.ts`                  | Windows  |     1 | intermittent |          30,000 |           58,241 | `bb5bc3b9`       |
| `integration/store-holder-reuse.test.ts`                | Windows  |     9 | intermittent |          30,000 |           58,241 | `b84a29ce`       |
| `integration/store-ref-follow-copy-layout.test.ts`      | Windows  |     1 | no-pass      |          30,000 |           58,241 | `34b590df`       |
| `integration/store-ref-follow-restart.test.ts`          | Windows  |     1 | intermittent |          60,000 |           87,362 | `9a9fe8fc`       |
| `integration/store-ref-withdraw-entry-encoding.test.ts` | Windows  |     4 | no-pass      |          30,000 |           58,241 | `98ef0f9c`       |
| `unit/lib/store/ref-metadata-read.test.ts`              | Windows  |     1 | intermittent |           5,000 |            7,671 | `cfddc710`       |
| `unit/lib/store/selection-override.test.ts`             | macOS    |     2 | intermittent |           5,000 |            5,767 | `d972d182`       |

- **No pass** marks a case that stopped at its limit in every run read that recorded it there: 9 cases in 5 files.
  `store-ref-withdraw-entry-encoding`'s four cases and `store-ref-follow-copy-layout`'s one stop at 30 s in all six
  recorded Windows runs, while their slowest macOS passes take 16 to 24 s and Linux's 6 to 8 s at the same limit.
- **Intermittent** marks a case that stopped in one or two runs while its other passes there fit the limit with the
  margin: 20 cases in 10 files. One case apart, each one's slowest pass on its platform takes 43 to 67 percent of the
  limit it stopped at, and its limit now is two to four times that pass. They take no entry until the check counts
  time limits (A14): nine of them passed in all three nights a scheduled nightly reads, so their entries would turn the
  first nightly after landing red as cleanup.
- **Too slow to fit:** none. The ceiling holds every declaration's samples, so no case takes a too-slow capture and
  M2's check of a too-slow declaration's stops does not arise.
- **Retired (S1):** the flags and listings on cases the head does not register take no capture or entry.
  `e2e/candidate-lineage-settlement.e2e.test.ts`, which `main` deleted and the base merge `add563b3c9` brought, had two
  suspected hangs at 120 s with no Windows pass (nights `51927156129`, `52086982440`, `52265229629`, `52489873174`) and
  two stops at the E2E helpers' 30 s CLI limit (`52086982440`, `52265229629`). The case
  `e2e/review-candidate-supersession.e2e.test.ts` › "Candidate review usage across supersession keeps two settled…",
  stopped at that limit in night `51927156129`, is no longer registered in its file.

**The stops list** (§ 8.4) names the helper and hook limits a stop reached, for an evidenced move. It takes no move
here. A move needs the stopped call's measured durations, and the runs read time only whole cases. Each helper's class
already covers today's limit times Windows' 1.33, so every stop below is at a lower limit than the head now gives it.

| File                                   | Cases | Limit stopped at                     | At the head, on Windows             | Runs |
| -------------------------------------- | ----: | ------------------------------------ | ----------------------------------- | ---: |
| `e2e/errand-review-fix-closure`        |     1 | 25 s, the closure helper's CLI limit | 38,827 ms, `derived29193ms`         |    2 |
| `e2e/landing-pass-past-ceiling`        |     4 | 30 s, the E2E helpers' `CALL_LIMIT`  | 58,241 ms, `derived43790ms`         |    1 |
| `e2e/review-cli-surfaces`              |     1 | 2 s, a `runCli` call's own limit     | 3,409 ms, `derived2563ms`           |    3 |
| `e2e/sync-purity`                      |     2 | 10 s, `runCli`'s default             | 17,257 ms, `derived12975ms`         |    1 |
| `integration/scripts/verify-integrity` |    11 | 10 s, `runScript`'s default          | 17,257 ms, `derived12975ms`         |    1 |
| `integration/store-ref-processes`      |     4 | 60 s, the ref writer's default       | 87,362 ms, `derived65685ms`         |  4–5 |
| `integration/markdown-file-lint`       |  hook | 100 s, the file-level `beforeAll`    | the hook default's 900,000 ms floor |    7 |

- `errand-review-fix-closure`'s "keeps the approval pending until its extra pass is held" has no Windows pass. Its
  stopped call waits on a review lock, which this head gives 17,257 ms (`derived12975ms`, 10 s before), inside a CLI
  limit of 38,827 ms. It stopped in the locating run `52632778017` and in night `52719776381`, so it is the stop most
  likely to recur in 5.6's dispatch. Its case limit, 442,260 ms, holds every other platform's passes.
- `landing-pass-past-ceiling`'s four cases each passed once on Windows, in 159 to 196 s. The local Windows reading
  above puts `arc review respond` at 27 to 34 s, inside 58,241 ms.
- `verify-integrity`'s 11 stops all come from night `51927156129`, before #1649's speedup, after which the file's
  Windows cases take 3.1 to 7.4 s (run `52006417727`). The derivation sizes the file from its runs as read, at most a
  raise, and its declarations can come down once those runs leave the window.
- `store-ref-processes`'s four burst cases end at the writer's limit in four or five runs each, and their Windows
  passes take 51 to 60 s. The file's two `per-file` entries hold other cases' refusal text, not this stop.
- `markdown-file-lint`'s hook stays under its `per-file` entry and `project:a105b969`, P3b in the per-file queue
  (#1628).
- `landing-grid-singleton`'s "reads a singleton's approved fix…", outside the lists, now has 442,260 ms
  (`derived332526ms`) against its Windows passes of 145 and 186 s.

### 5.R5's list, at `add563b3c9`

Found by 5.R3's method over the 149 test files the merge added and the 282 it changed, with the source index for sites
and bindings.

- **One ordered pair:** the competing-admission case in `integration/review-pass-allocation.test.ts` (30 s) over its
  300 ms observation window, on every platform. With admission serialized, the second admission waits until the window
  ends and the test releases the first. Both sides take names, and the pair is recorded at the commit that names them,
  so its sides resolve at its recorded revision (§ 8.6).
- **Left out by rule:**
    - A fixed deadline the test expects to fire, inside a classed limit that waits through it, holds by the fit. That
      limit's samples include the wait, and no class or move changes a fixed value. Examples: the 1 s and 1.5 s request
      deadlines in `e2e/review-accepted-stop.e2e.test.ts`, `unit/handlers/review-hosted-store.test.ts` and
      `integration/review-status-errand-base-movement.test.ts`, as in `review-fan-out-lifecycle.test.ts` and
      `review-status-errand-correction.test.ts` before the merge.
    - A helper's deadline inside the case that calls it, such as any `runCli` timeout, is ordinary nesting and no pair.
    - The held-pass case in `e2e/errand-review-fix-closure.e2e.test.ts`, whose 25 s CLI watchdog in
      `helpers/errand-review-closure-e2e.ts` must outlast a fixed 10 s advisory-lock wait in product code. No table
      entry can name that wait. The watchdog is a helper limit, which only an evidenced move changes, and leads by
      15 s today.
- **The landing matrix** (D1): `helpers/landing-review-matrix.ts`'s `beforeAll` takes `setupTimeout` at
  `caseTimeout`'s values, 1,200 s on Windows and 360 s elsewhere, so the case sites carry case uses alone.
- **Helper and hook limits:** the derivation writes each at its own call site (`scanClassCalls`) and needs a name only
  where a table entry names it. None does, so none takes one. The merge's 8 unnamed helper sites are the
  platform-chosen CLI limits in four review E2E files, and `helpers/hosted-admission-e2e.ts`'s `cliTimeout` still
  resolves to two sites. 14 explicit hook limits have no binding, one from the merge
  (`e2e/store-cli-counts.e2e.test.ts:157`).
- **Default polls, bare deadlines and bindings that reach another's class call:** none new. The timers the scan found
  are delays, fixture inputs or matched command text, and the 29 s and 10 s values two tests check stay as § 1.9 keeps
  them.

## Amendment A14: only a suspect that never passes is listed before time limits count, 2026-12-30

From 5.5.c's routing, at depth `low`, one routing condition and no new mechanism; `Class` stays `Heavy`. Superseded,
§ 10 ¶2: "The capture carries the case, its runs and logs, and its passing durations against its limit, and a
known-failures entry cites it." § 13's list bullet follows.

- **What the entries cost.** Night `52719776381`'s check, replayed with the list at `c4a99a3064`, is red with nine
  cleanup items, where `main`'s list leaves it green. A scheduled nightly reads its two predecessors, and those nine
  cases passed at attempt 1 in all three nights (`52719776381`, `52489873174`, `52265229629`), so the first nightly
  after landing would be red; the other eleven intermittent suspects would follow once they pass three nights running.
  Until the check counts time limits an entry excuses nothing, so an intermittent suspect's entry only turns nights
  red, and those nights would cost the known-failures change's verification Errand its three green nights in a row.
- **What holds instead.** The nine suspects with no pass on their platform keep their entries: they stop every night,
  so the cleanup rule never reaches them, and their entries are in place when time limits count. Each of the twenty
  intermittent suspects is held by its capture alone, and its entry goes on with the change that makes the check count
  time limits, which also sets how the list marks a hang (§ 13).
- **Set aside:** keeping every entry as § 10 stated, which turns the first nightlies after landing red for cleanup
  alone; and counting a capture as a listing in the landing and verifier dispatches, which would narrow the first
  success criterion. Those criteria, Phase 5's exit criterion and Tasks 5.6 and 6.6 stay as written: an intermittent
  suspect that stops in one of their dispatches fails it and returns through the amendment gate with its data.

## Amendments A15 to A17: linked dependencies, raises without a dispatch, and 5.6's remedies, 2026-12-30

From 5.6's two dispatches, `52811966120` and `52834541244`, both at `e562439cf2`: each at depth `low` (one line per
fixture, one relaxed bullet, and the design's own remedies), so `Class` stays `Heavy`.

**A15.** Superseded, § Non-Goals ¶2: "This change alters no product code, Git process use or fixture; the store-suite
profile (§ 11) captures each fix as a separate Errand".

- **The cause.** `makeNativeBuildFixture`, which `makeFocusedVitestFixture` builds on, and
  `markdown-file-lint.test.ts`'s `beforeAll` link the checkout's `node_modules` into a temporary repository as a
  junction and stage the whole tree. Git for Windows takes the junction for a directory and stages every file behind it,
  where Linux and macOS stage one link. A probe on a Windows desktop: `git add -A` took 99.6 s and staged 19,114 files
  from behind the junction, no link among them, and took 0.27 s and staged one file with `node_modules` in
  `.git/info/exclude`.
- **What it cost.** Where they passed in 5.6's dispatches, the `local-vitest-related` cases took 201 to 293 s on hosted
  Windows, against at most 5 s on Linux and 8 s on macOS, and 12 of them ended at their limits across the two runs;
  `local-vitest-entry`'s one staging case took 242 and 162 s, its other cases 11 to 15 s. `markdown-file-lint`'s ten
  Windows failures read a file under `node_modules`. A dry derivation over both dispatches raised ten declarations in
  the two `local-vitest` files to `derived332526ms` (442,260 ms on Windows) and flagged two of their cases as
  intermittent suspects, cut at 196,561 ms in both runs.
- **With the exclude**, on the Windows desktop and so direction only: `local-vitest-entry`'s staging case went from
  131.9 s to 28.4 s beside its other cases' 19 to 20 s, the `local-vitest-related` cases ran in 23 to 40 s, and
  `markdown-file-lint` went from ten failures to 26 passes. On Linux all 44 cases pass, the `local-vitest-related` ones
  in 2 to 3 s.
- **Set aside:** the Non-Goal's own route, an Errand extending the open `markdown-file-lint` fix (#1628) to the two
  `local-vitest` files, landed on `main` before this change. With the exclude alone that file's setup still stops at
  `main`'s 10 s hook limit on Windows, so the fix could not be shown there first, and this change would meanwhile raise
  limits from the staging or wait.
- **Not in scope:** `ci-check-plumbing.test.ts` links the whole package the same way and took 79 and 98 s on Windows
  against 5 s on Linux, within its limit and with no raise. It goes to an Errand capture.
- **The staging's samples.** The derivation runs after the fixtures change, so the rows in those files are listed for
  the session rather than edited (§ 8.5) and their declarations keep their classes; 6.6's script run reads its own
  dispatch. The two cases the derivation still flags, from cuts among the runs it reads, take no capture, since their
  cause is the staging this change removes. A later run that flags one over samples from after the fix routes it as § 10
  says.

**A16.** Superseded, 6.6 ¶2: "a raise it writes goes into a revision parent of this phase, and the dispatch runs again".
A raise from a passing sample only lengthens a limit, so it cannot fail a case that passed, and the first success
criterion's landing dispatch runs at the verified head. When the script's only writes over 6.6's dispatch are raises,
they are committed and 6.6 closes on that dispatch; any other write, an unlisted time limit or a failure the list does
not hold runs it again. Set aside: up to two further dispatches for raises alone, each about two and a half hours.

**A17.** The derivation reads 5.6's two dispatches (§ 6, a branch dispatch read when its run ID is named), and their
passing samples raise where they need it (§ 1.8, § 8.2).

- **The other raises.** Among them is `review-status-base-movement`'s verification-scope case, which ended at 294,840 ms
  in the first run and passed at 274.2 s in the second.
- **The writers' move.** The `store-ref-processes` four-surface cases stopped in the first run at the writer's 87,362
  ms, `startRefWriter`'s default, which is a helper's limit and takes an evidenced move (§ 6, § 1.8). Their five Windows
  passes ran 51.1 to 84.7 s, 127 s with the margin, against at most 29.5 s on macOS and 15.7 s on Linux:
  `derived98527ms` (131,041 ms on Windows) for that call's writers, and `derived147790ms` for the case, so it outlasts
  them.
- **The list.** The eight no-pass entries leave since their cases passed in both dispatches within their derived limits:
  `withdraw-entry-encoding` in 21 to 34 s at 58,241 ms, `review-protocol` in 22 to 55 s, `follow-copy-layout` in 42 to
  46 s and `singleton-owed-read` in 146 to 180 s at 442,260 ms; a dry run without them flags none (§ 10, A14). The
  `store-ref-processes` one-surface entries' text shortens because the second run refused two writes where `main`'s
  entry names one.

**Swept:** 4.6, 5.5 and 5.R6 take `_Amended in:_` lines and 6.6 its A16 line; 5.6, Phase 5's and Phase 6's exit
criteria, the first success criterion and § 11's Errand route for profile fixes are unaffected. No ADR disposition: the
limit-model ADR's decisions stand, and neither change is architectural.

**Grounding audit of 5.R7 and 5.R8**, at `e562439cf2`: a table pair names a case's call or a binding, so the writers'
limit becomes a named binding; the five-night window moves at the next nightly, so 5.R8.b names the window rather than
5.5.b's nights. Every other referent holds: `ci.yml`'s `portability_files` input, the three fixtures' staging, the hook
and no-pass entries, the list's substring match (`matches` in `rule.ts`), `startRefWriter`'s `TimeLimit` parameter and
default, and the mapping's listing of a file changed since the locating run (`row-mapping.ts`).

## 5.6's and 6.6's dispatch, 2026-12-31

Dispatch `52896532257` at `54081b9159`, after 5.R7 and 5.R8, serves both verifiers. Its known-failures check is green.

- **Time limits.** One, on Windows: `candidate-lineage.test.ts`'s "keeps the checkpoint when the final plan requires
  base reconciliation", cut at 58,241 ms, the suspect with no pass whose entry cites `615ef867`; macOS has none. None of
  the 22 other Windows failures is a time limit, and each is under a per-file entry. The check's two gone entries are
  `main`'s, for a `candidate-lineage` case `main` has since removed.
- **Near-limit list.** `Windows.json`, `macOS.json` and `Linux.json` read every report at the 0.8 share: five Windows
  cases and one macOS case, each raised below. The step that appends them to the job summary passed; no API serves a job
  summary back to read.
- **Linux.** All seven Linux reports are present. The Linux shards run with `continue-on-error`, and the check reads
  only the 14 Windows and 9 macOS shards.

**6.6's derivation** reads the five nights `52719776381` to `51927156129`, the four branch-head dispatches,
`52632778017`, the lifted run `51613506052` at a 3,600,000 ms cap and `52896532257`, locating. It leaves out 5.6's first
two dispatches: with the locating run at the head their `local-vitest` rows would be edited, raising those cases for the
staging 5.R7 removed (A15).

- **Set aside:** the five nights and this dispatch alone, the nightly's own reading. It writes the same raises, but its
  record drops the lifted run and the branch-head runs the classes rest on, so it lists 1,678 items to come down against
  1,523, and flags 54 cases against 21. The extra flags are cases the head no longer registers or skips on Windows,
  `main`'s `local-vitest` stops from before the exclude, and stops on `main` that the dropped runs' slower passes keep
  from fitting.
- **Its writes** are raises from passing samples (A16): 22 declarations in 17 files, among them
  `store-lifecycle-fixture.ts`'s `LIFECYCLE_TIMEOUT_MS`, which its cases share, and the table's record. No class, factor
  or setting changes.
- **Its lists** against 5.R8.b's: its suspected hangs are 5.R8.b's less the two `local-vitest-related` cuts, which came
  from the dispatches left out, plus `init.e2e.test.ts`'s "arc join restores editor documents when joining a fresh
  clone". Its 30 s stop in `52086982440` fits its passes here, at most 14.8 s; the 22.6 and 20.1 s passes that cleared
  it were in those dispatches, and its capture `f692bdcf` holds it. The helper and hook stops are 5.R8.b's less the two
  writer stops 5.R8.a moved. No case is too slow, no time limit ended no test, and there is no diagnostic. The 14 rows
  listed as changed files are older runs' rows of cases the head registers under another file or not at all, so none
  waits on a session edit. Two items on its come-down list would undo raises 5.R8.b made from passes in the dispatches
  it leaves out, which still need them: `base-drift.e2e.test.ts:89:6`, to `derived19462ms`, and
  `review-older-history.e2e.test.ts`'s `historyTimeout`, to `derived65685ms`.
- **The listed rows.** Each passing row of the dispatch records its limit, and each was held against it with the margin.
  Two in the `registerCandidateLineageSuite` family, which the script lists by design (§ 8.2), take a class at their
  call by hand: "fails closed on a substituted checkpoint handle", 82.2 s on Windows, from `derived65685ms` to
  `derived98527ms`, and "converges when an operational-only commit precedes the re-attestation", 43.4 s, from the
  default to `derived65685ms`. Every other row of the dispatch fits. The other runs are those 5.5.b's read held, at
  classes that have only risen since.

## Amendments A18 and A19: a run that writes nothing, and the entries that now pass, 2026-12-31

Both came to verification's pass over this unit's inbound entries, A19 from the project manager's read of 5.6's runs,
and both land before verification resumes. Each is `low`: a determinate correction, with no independent pass.

- **A18, spec-depth.** § 8.4 and 6.3's goal say each run prints the lists, and § 8.7 and § 10 have the inbox drain run
  the script to find new suspects, but only `--write` and `--replay` printed them, and `--write` writes its raises into
  the checkout (inbound `6d42736d`'s fifth item). `computeDerivation` already computes the write without changing a
  file, and `deriveAndWrite` applies it only in `applyPrepared`, so `--lists` stops before that step. It changes no
  limit, so no dispatch reads it.
- **A19, spec-depth.** 17 Windows entries passed in each of 5.6's three dispatches, `52811966120`, `52834541244` and
  `52896532257`, the two removal-sweep entries inbound `e47cb7fa` named among them. In `main`'s nightlies `52719776381`
  and `52938442597`, 12 and 14 of them are unmatched, their cases failing there with other errors, so the derived limits
  are what makes them pass. Left on the list, they turn the third scheduled nightly in a row that passes them red until
  they leave. The landing dispatch reads the list at the verified head, where a removed case that fails again is red and
  unexcused.
- **Checked and unaffected:** the no-pass suspect's entry (`615ef867`), which stays; 5.6's and 6.6's recorded outcomes;
  criteria 1 to 21.

## Store-suite profile

**The ranking** (7.1). Summed from the Windows shard reports of the seven scheduled nightlies `50606616566` to
`51927156129`, at `main`'s heads from `cdb4fe860e` to `47ee7e5956`, first attempts only: each case counts the median of
its passing durations over those nights, and a family sums its cases. A family is the `store-ref-*` files sharing the
first word after `store-ref-`. The 9 cases with no pass in those nights take their passing duration in the lifted run
`51613506052`: 7 in `follow` (4.6 minutes), 1 in `remote` (1.1) and 1 in `leave` (0.6). The 148 families hold 7,844
cases and 1,004.8 Windows minutes. The timing job's suites write their own report and are not counted. 132 cases skipped
on Windows every night have no time: the conformance reads and records files, their separate-store copies,
`store-ref-designation-states.test.ts` and `store-ref-push-hooks.test.ts`. 6 cases that failed every night and are not
in the lifted run are left out: 1 in `store-ref-adoption-existing.test.ts` and 5 in
`store-ref-withdraw-entry-encoding.test.ts`.

| Rank | Family        | Files | Cases | Windows minutes | Share | Cumulative |
| ---: | ------------- | ----: | ----: | --------------: | ----: | ---------: |
|    1 | `follow`      |    20 |   250 |           113.0 | 11.2% |      11.2% |
|    2 | `withdraw`    |    14 |   314 |           112.6 | 11.2% |      22.5% |
|    3 | `projection`  |    32 |   284 |            67.9 |  6.8% |      29.2% |
|    4 | `separate`    |    12 |  1253 |            55.7 |  5.5% |      34.8% |
|    5 | `remote`      |    10 |   178 |            52.2 |  5.2% |      40.0% |
|    6 | `cohort`      |    17 |   325 |            50.7 |  5.0% |      45.0% |
|    7 | `conformance` |     3 |  1193 |            46.4 |  4.6% |      49.6% |
|    8 | `rename`      |     9 |   173 |            37.6 |  3.7% |      53.4% |
|    9 | `review`      |    12 |   103 |            30.3 |  3.0% |      56.4% |
|   10 | `push`        |    21 |   184 |            30.0 |  3.0% |      59.4% |
|   11 | `sync`        |    16 |   111 |            22.0 |  2.2% |      61.6% |
|   12 | `archive`     |    21 |   199 |            21.8 |  2.2% |      63.7% |

Within the top families, a few files hold most of the time. In `follow`, `follow-restart` takes 15.8 minutes,
`follow-transport-failures` 12.7 and `follow-copy-layout` 11.0. In `withdraw`, `withdraw-entry-inverse` takes 28.1 and
`withdraw-later-siblings` 22.6. `projection`'s 67.9 includes 33.3 from the two burst suites, two thirds of it their
per-case fixture rather than the burst they measure (below), and 15.5 from `projection-checkouts-fixture`'s 3 cases.
`separate` and `conformance` run one suite body against the separate and default stores, 102.1 minutes together, in
many short cases, under 3 s each on average. A top family's files take at most 7.0 minutes more than its cases
(`withdraw`, 119.6 against 112.6), so its suite hooks add little beyond its cases.

**The cut**, settled at 7.1's review: the top seven families, `follow` to `conformance`, which hold 49.6% of the time.
`separate` and `conformance` run one suite body, so 7.2 profiles that body once, against both stores.

**The profile** (7.2). A throwaway branch that never merges, `throwaway/store-suite-profile`, timed each case's setup
apart from the behavior under test and counted the Git processes each part started, from Git's own trace, into each
case's report metadata. Its first commit, `57449dcf2d`, counts as setup the suite hooks and the fixture builders a case
calls. Its second, `f84ef590c0`, also counts what a case arranges in its own body before the act it tests, in the files
holding most of that: the heaviest of `withdraw`, `remote` and `follow`, and the conformance suite body. It also lifts
every limit tenfold, to at most 10 minutes, so no case stops early. Four named-file dispatches ran on it:

- `52396629797`: `follow`, `withdraw` and `remote` at the first commit. Tracing pushed 129 Windows cases past their
  limits, so its Windows rows stop early; the fourth run replaces it.
- `52402687372`: `projection` without its burst and timing suites, the conformance suite body and `cohort`, at the
  first commit.
- `52407374474`: the two projection burst suites, at the first commit.
- `52410693944`: `follow`, `withdraw`, `remote` and the conformance suite body at the second commit, every case passing.

Tracing adds 37 to 55% to each family's Windows time against 7.1's nightlies, so the profile rests on its shares, not
its minutes. A family's Git starts per case match on Windows and macOS to within 1%, the same work on both, and case
time follows them: 57 to 98 ms a start on Windows and 11 to 20 on macOS. `cohort`'s and the non-burst `projection`
files' setup leaves out what their cases arrange in their bodies, so their setup shares are lower bounds. The first
run's 45% higher Windows cost per Git start for the separate store's conformance cases did not recur in the fourth, 74
against 67 ms, so it is runner variance.

Rows come from `52410693944`, except `projection`'s and `cohort`'s, from `52402687372` and, for the burst suites,
`52407374474`. Shares are of each family's Windows time; Git starts are per case.

| Family                     | Cases | Setup share | Setup Git starts | Behavior Git starts |
| -------------------------- | ----: | ----------: | ---------------: | ------------------: |
| `follow`                   |   250 |         62% |              351 |                 209 |
| `withdraw`                 |   314 |         51% |              210 |                 207 |
| `projection`, no bursts    |   258 |         63% |              104 |                  53 |
| `projection`, burst suites |    26 |         65% |              211 |                 819 |
| conformance suite body     | 2,320 |         66% |               33 |                  18 |
| `remote`                   |   178 |         39% |              132 |                 214 |
| `cohort`                   |   325 |         43% |               48 |                  90 |

Setup holds most of the top families' cost. Weighting each share by 7.1's minutes, about 280 of their 499 nightly
Windows minutes go to setup, which seven of the eight captures below would share across cases. Each still gives every
case its own copy, so fresh mutable repositories, real Git and every assertion stay.

- **`follow`**: most cases copy a prepared source, then rerun the move from it (`followFixture`'s
  `invokeStoreMigrate`, the follower's pull and its backing pointer). `follow-restart`'s and `follow-copy-layout`'s
  builders start 512 and 396 setup Git processes a case. Capture `a6342e3c`: prepare each file's moved state once per
  source, as `prepareLateFollowFixture` does.
- **`withdraw`**: nearly all its setup is arranged in the case body, two clones writing, pushing, pulling and batching
  to the withdrawal state before the pull that withdraws. Capture `48e73963`: prepare a template's shared leading
  state once per file with `preparedRefSync`.
- **`projection`**: `projection-checkouts-fixture`'s 3 cases each build both projection-timing templates, 6,323 Git
  starts a case and 20.0 of the family's 49.9 profiled Windows minutes outside the bursts. The workload, lifecycle and
  Windows fixture tests start 457, 333 and 733 a case. Capture `b045f914`: build each file's templates once. Each
  burst-suite case adds 19 worktrees, configures and seeds 20 checkouts and starts 20 writer processes before its
  burst. Capture `202381fa`: prepare the seeded checkouts once per file and start the writers per case as now.
- **Conformance suite body**, against both stores alike: the prepared copy a case starts from costs under one Git start,
  and the records it seeds cost 33 a case, 114 in the sync cases; the read cases spend 80% arranging. Capture
  `1b0d3e04`: prepare the commonly seeded states as templates beside each layout's.
- **`remote`**: its setup is mostly arranged in the case body, with `remote-copy`'s `copyFixture` building its own
  destination. Capture `6e01dc4d`, as for `withdraw`. Its acts, moves and migrations, start 214 Git processes a case
  and 476 in `remote-ended`, and `follow`'s acts 209. That is the store's own Git use, with `store-cross-call-sharing`'s
  retained process already in place. Capture `238b8663`: count a move's and a follow pull's starts by command and cut
  the repeated ones.
- **`cohort`**: `cohort-rename-cli`'s, `cohort-lifecycle-cli`'s and `cohort-missing-cli`'s `fixture` start 72, 70
  and 168 Git processes a case. Capture `5fb4bad7`: build each file's fixture once.
