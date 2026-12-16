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

---
