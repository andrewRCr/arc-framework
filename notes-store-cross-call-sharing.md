# Notes: store-cross-call-sharing

The planning and review history of this work unit.

## Contents

- [Draft review, loop 1](#draft-review-loop-1)
- [Draft review, loop 2](#draft-review-loop-2)
- [Second return to shaping](#second-return-to-shaping)
- [Draft review, loop 3](#draft-review-loop-3)
- [Moved from the draft at its consolidation](#moved-from-the-draft-at-its-consolidation)
    - [The decisions as they were made (1 to 63)](#the-decisions-as-they-were-made-1-to-63)
    - [The places the second review loop reopened](#the-places-the-second-review-loop-reopened)
    - [Problem / Motivation](#problem--motivation)
    - [Evidence from the prototypes](#evidence-from-the-prototypes)
    - [Where commands would land](#where-commands-would-land)
    - [The earlier consolidation's record](#the-earlier-consolidations-record)
- [Create-spec](#create-spec)
    - [Decisions at the spec's entry (74 to 77)](#decisions-at-the-specs-entry-74-to-77)
    - [The landing re-measure (2026-12-09, at `6ba21605e7`)](#the-landing-re-measure-2026-12-09-at-6ba21605e7)
    - [The Windows probes (2026-12-09)](#the-windows-probes-2026-12-09)
    - [After the spec's first write (2026-12-09)](#after-the-specs-first-write-2026-12-09)
    - [Spec review](#spec-review)
    - [The charter, and what has been cut since](#the-charter-and-what-has-been-cut-since)
    - [Fix check, round 1 since pass 1: dispositions](#fix-check-round-1-since-pass-1-dispositions)
    - [Fix check, round 1 since pass 1, rerun: dispositions](#fix-check-round-1-since-pass-1-rerun-dispositions)
    - [Fix check, round 2 since pass 1: dispositions](#fix-check-round-2-since-pass-1-dispositions)
    - [Spec review, pass 2: dispositions](#spec-review-pass-2-dispositions)
    - [Fix check, round 1 since pass 2: dispositions](#fix-check-round-1-since-pass-2-dispositions)
    - [Finalize](#finalize)
- [Carried from the draft at finalize](#carried-from-the-draft-at-finalize)
    - [The draft's `D` numbers](#the-drafts-d-numbers)
    - [For the build](#for-the-build)
    - [Where the neighboring work is](#where-the-neighboring-work-is)
    - [Inbound dispositions](#inbound-dispositions)
- [Task generation](#task-generation)
    - [The task list's review](#the-task-lists-review)
    - [Task-list review, pass 1: dispositions](#task-list-review-pass-1-dispositions)
    - [Fix check, round 1 since task-list pass 1](#fix-check-round-1-since-task-list-pass-1)
    - [Task-list review, pass 2: dispositions](#task-list-review-pass-2-dispositions)
- [Build](#build)
    - [Standing approvals for the build](#standing-approvals-for-the-build)
    - [The first run (2026-12-11)](#the-first-run-2026-12-11)
    - [Phase 1's Windows and macOS run (2026-12-14)](#phase-1s-windows-and-macos-run-2026-12-14)
    - [Phase 2's Windows and macOS run (2026-12-14)](#phase-2s-windows-and-macos-run-2026-12-14)
    - [Phase 3's Windows and macOS run (2026-12-14)](#phase-3s-windows-and-macos-run-2026-12-14)
    - [Phase 4's Windows and macOS run (2026-12-14)](#phase-4s-windows-and-macos-run-2026-12-14)
    - [Phase 5's Windows and macOS run (2026-12-15)](#phase-5s-windows-and-macos-run-2026-12-15)
    - [Phase 3's measurements (2026-12-14)](#phase-3s-measurements-2026-12-14)
    - [Phase 4's measurements (2026-12-14)](#phase-4s-measurements-2026-12-14)
    - [Phase 5's saving (2026-12-14)](#phase-5s-saving-2026-12-14)
    - [Phase 6's counts (2026-12-15)](#phase-6s-counts-2026-12-15)
    - [Phase 6's command timings (2026-12-15)](#phase-6s-command-timings-2026-12-15)
    - [Session start's pull share (2026-12-15)](#session-starts-pull-share-2026-12-15)
    - [Where the pull's work goes (2026-12-15)](#where-the-pulls-work-goes-2026-12-15)
    - [Phase 6's hosted timings (2026-12-15)](#phase-6s-hosted-timings-2026-12-15)
    - [Phase 6's seeded regressions (2026-12-15)](#phase-6s-seeded-regressions-2026-12-15)
    - [Phase 6's segment dispatch (2026-12-15)](#phase-6s-segment-dispatch-2026-12-15)
    - [6.6's second dispatch (2026-12-15)](#66s-second-dispatch-2026-12-15)
    - [6.6's third attempt (2026-12-16)](#66s-third-attempt-2026-12-16)
    - [Hosted macOS at 2,000 units (2026-12-16)](#hosted-macos-at-2000-units-2026-12-16)
    - [Hosted macOS: a fresh copy against the shared one (2026-12-16)](#hosted-macos-a-fresh-copy-against-the-shared-one-2026-12-16)
    - [6.6's closing dispatch (2026-12-16)](#66s-closing-dispatch-2026-12-16)
    - [Merging `main` after Phase 6 (2026-12-16)](#merging-main-after-phase-6-2026-12-16)
    - [6.R2's shared copies (2026-12-15)](#6r2s-shared-copies-2026-12-15)
- [A1 — The fan-out's bound (2026-12-11)](#a1--the-fan-outs-bound-2026-12-11)
- [A2 — Former names and the pull inside a session (2026-12-14)](#a2--former-names-and-the-pull-inside-a-session-2026-12-14)
- [A3 — Session start at 2,000 units (2026-12-15)](#a3--session-start-at-2000-units-2026-12-15)
- [A4 — macOS command bounds (2026-12-16)](#a4--macos-command-bounds-2026-12-16)
- [A7 — What a measured run shows (2026-12-17)](#a7--what-a-measured-run-shows-2026-12-17)
- [A8 — The common Git directory under a session (2026-12-17)](#a8--the-common-git-directory-under-a-session-2026-12-17)

## Draft review, loop 1

- **Pass 1 of 2** (2026-12-08; `Class` `Heavy`): independent, headless Codex through the host's review route on a
  disposable clone at `main` `a6cb1bece0`, with the draft and its untracked upstream records copied in. Rubric:
  `assess-draft-readiness` (divergence), `assess-design-proportionality`, `design-audit`, and `source-grounding` at
  artifact scope. The reviewer loaded no session files.
    - 24 findings, each verified against source. Verified grades: 2 critical, 17 major, 5 minor (the reviewer graded
      5, 18 and 1). None refuted outright; one half of F22 is not supported. Recorded with
      `arc review adversarial record` (`draft-readiness`, pass 1).
    - Shared causes: the read session's opening, ending, membership and guarantee were stated as rules never traced
      through the shipped call paths (F2, F5 to F9); the former-name gaps were listed in the draft's own prototype
      notes while its § Open said nothing waited (F1, F3).
    - Approved (Owner, 3:51 pm CT, "ok, agreed"): 23 fixes, six of them new design and seventeen local corrections,
      and one defer, with the return to shaping and its five choices as recommended. Each finding, its action and
      the decision that carries it:
        - F1 (critical, new design): a missing former-name entry reads as none. Fix, decision 34.
        - F2 (critical, new design): a later delivery fetch against the close rule. Fix, decision 32.
        - F3 (major, new design): former names move no record version. Fix, decision 34.
        - F4 (major, local): the freshness note's narrowing misdescribed. Fix, decision 35.
        - F5 (major, local): an eager probe reads the store. Fix, decision 32.
        - F6 (major, new design): Candidate reads inside the locus probe. Fix, decision 33.
        - F7 (major, new design): one listing, not one state. Fix, decision 33.
        - F8 (major, local): the module-level lookup cache. Fix, decision 33.
        - F9 (major, local): a version read writes a ref. Fix, decision 32.
        - F10 (major, new design): the envelope's required slots. Fix, decision 36; three slots are the Errand's.
        - F11 (major, local): keying a parsed answer. Fix, decision 37.
        - F12 (major, local): what the counters count. Fix, decision 38.
        - F13 (major, local): the long-idle case's warm-up. Fix, decision 38.
        - F14 (major, local): a degraded agenda passes. Fix, decision 38.
        - F15 (major, local): time not enforced off Windows. Fix, decision 39.
        - F16 (major, local): the pull skip's predicate. Fix, decision 40.
        - F17 (major, local): inbox selectors. Fix, decision 41.
        - F18 (major, local): the go/no-go could drop the check. Fix, decision 42.
        - F19 (major, local): the tail's trigger counts unavoidable starts. Fix, decision 43.
        - F20 (minor): the saved tracked-state fact can go stale. Defer to personal capture `66d98e09`; the
          sentence is cut here.
        - F21 (minor, local): the compaction seed's entry point. Fix.
        - F22 (minor, local): one prototype attribution cut; the 2,000-unit control run named. Fix.
        - F23 (minor, local): `arc resume` added to the offered commands. Fix.
        - F24 (minor, local): the E2E job's trigger clause cut. Fix.
    - Fix check declined: the return to shaping supersedes these folds.
    - Stop reason: `re-entered`, over two loci: the read session's contract and former names.
    - Fold grounding (author, fold scope): the delivery fetch was probed on Git 2.55 against a remote with tags and
      a replacement ref and wrote no ref; `readRefContent`'s callers and `readTerminalReferenceAliases`' four
      callers were read to name the parse site and the shared builders; the reviewer's symbol for the historical
      parse was corrected to `historicalRecordState`. One sentence left with decision 35: how a handover between
      identities is bounded, since personal records leave the note.
    - Changed between the reviewed copy and the folds, confirmed in the same approval: decision 31 with both Errand
      carve-outs, the bar's stated limit under concurrent sessions, receivers named in § Scope boundary, and three
      realigned tables.
    - Kept files: the reviewed draft as `7364e7fd….md` under the identity's `reviewed-versions/store-cross-call-sharing/`;
      the prompt `ac84d92e….md` and report `08d5d905….md` under the work unit's scratch `adversarial-review/`.

## Draft review, loop 2

- **Pass 1 of 2** (2026-12-08): independent, headless Codex as in loop 1, given loop 1's findings as context and no
  account of the folds. Rubric as loop 1.
    - 21 findings, each verified against source: 1 critical, 17 major, 3 minor by verified grade (the reviewer
      graded 3, 16 and 2). 18 confirmed whole; F8 and F13 in part, their unread halves marked unverified. Recorded
      with `arc review adversarial record` (`draft-readiness`, record 2).
    - Signal, apart from the stop reason: sustained non-convergence. About 12 of the 18 material findings land on
      decisions 32 to 45, the answers folded after loop 1. The pass contradicts decisions 32, 34, 36, 41 and 43 and
      finds 37 and 38 inconsistent. Seven causes drew findings in both loops: former names, the session's lifetime,
      parse keys, the pull skip, the tail's trigger, inbox selectors and the inventories.
    - Two statements made to the Owner at 3:51 pm were wrong and were corrected in this pass's report: the import
      did write former-name entries, and delivery's fetch can write a replacement ref.
    - Offered: reassess the boundary (recommended), return to shaping, the `Novel` ratchet. Owner, 4:51 pm CT:
      "cutting doesn't solve anything. that kicks the problem down the road; that isn't an answer here. return to
      shaping, and let's sort this out". The boundary stays one unit; all 21 findings are fixes, 12 through shaping
      and 9 corrections folded with it. Fix check and the loop's second pass not run.
    - Stop reason: `re-entered`. The draft's § Open, Shaping lists the reopened places.
    - Kept files: the reviewed draft as `3b9fd36b….md` and notes as `b25196b4….md` under the identity's
      `reviewed-versions/store-cross-call-sharing/`; the prompt `f9d3638d….md` and report `b795637e….md` under the
      work unit's scratch `adversarial-review/`.
- **Shaping rule for this return:** each call path is traced in source before an answer is proposed, and questions
  go to the Owner one place at a time.

## Second return to shaping

- **Former names** (Owner, 4:56 pm CT 2026-12-08, "A, agreed"): the registry is the record, for reports and applies;
  the draft's decision 46. Options weighed: B, history for both read in one batch (blind to imported names, cost
  unmeasured); C, both with a refusal on disagreement.
- **Traced for the next question, the delivery fetch** (decision 32): `spec-git-read-reuse.md` § 1 already says a
  command's own fetch drops the answers it can change and that another process's replacement-ref change may be
  missed. ARC's Git reads honor replacement refs (`sanitizeGitRepositoryEnvironment` removes an inherited
  `GIT_NO_REPLACE_OBJECTS`; nothing passes `--no-replace-objects`). Probed on Git 2.55: with a refspec whose source
  is the exact commit ID, `git fetch --no-write-fetch-head origin <id>` writes `refs/replace/<id>`; with `--refmap=`
  added it writes no ref, tags on the commit included, and still fetches the commit.
- **Delivery's fetch** (4:59 pm, "A - agreed"): it takes `--refmap=`; decision 48.
- **Publishing the session's version** (5:01 pm, "A, agreed"): opening never depends on it; decision 49.
- **A store directory replaced under a session** (5:02 pm, "B, agreed"): the command restarts its report once;
  decision 50.
- **One session a command, and one key for what is kept and counted** (5:06 pm, "confirmed; no change"): decisions
  51 and 52.
- **The user-reference report in a unit's checkout** (5:09 pm, "A - agreed"): derived from the unit's reconcile;
  decision 53.
- **The check** (5:11 and 5:13 pm): the check is the go/no-go; the larger fixture holds 2,000 units as prototyped;
  the workload both carry; decisions 54 to 56.
- **The pull's skip** (5:16 pm, "A - agreed"): in the shared merge for every caller, with three stated differences;
  decision 57. Traced: push captures its own listing after its pull (`capturePushListing`) and retries on a lost
  race; the layout copy passes a no-op lock.
- **The tail's trigger** (6:09 pm, "agree with your leans"): what is removable, and counts decide while Windows
  gates and sizes; decisions 58 and 59.
- **Corrections folded** as decisions 60 to 62 and in place. Since the review, `draft-query-cache.md` was brought
  up to date by its owner; `spec-git-read-reuse.md` § 7 still reads "never across commands", with the narrowing in
  `notes-git-read-reuse.md`.
- **Checked at source before the rewrite** (6:15 pm): decision 47 (`observations` are versions the store checks
  in its admission, `checkRecordObservations`; an observed reference needs its owner's UID); decision 46 (the
  personal reconcile's guarded set holds the transition records; the scratch plan's and paused work's callers
  need only names, and `store.lookup` by lineage origin already reads the registry; decision 34's `aliases` on a
  listed transition record is how readers get the names); decision 57 (the layout copy's caller owns its isolated
  target, so the third case cannot arise there); decision 55 (starts identical at 200, 500 and 2,000 units).
- **Decision 53 replaced by 63** (6:22 pm, "ok, agreed - B"): its basis was a wrong statement of mine at 5:09 pm.
  The unit's reconcile already reports renamed and removed names in the meta's prose; its silence on a decomposed
  name is deliberate (`fd34f0c5be`).
- **The draft's consolidation** (6:24 pm, "A - agreed"): § Decided restated as current decisions `D1` to `D29`, each
  naming the chain numbers it came from; § Design rewritten to state them once; the chain, the first-written
  § Problem, the prototype evidence and the estimate tables moved below, word for word.

## Draft review, loop 3

- **Before the loop** (2026-12-08): readiness assessed ready by the author; proportionality proportionate, with the
  reason for the restart on a replaced store directory written into the draft; `arc check increment` passed after
  the blank lines `arc route` omits were added by hand to `inbound-query-cache.md`. Two captures of `arc route`
  defects went to the personal inbox (`9a76189f`, `addb6241`; Owner, 6:33 pm CT, "yes to the captures").
- **Pass 1 of 2** launched 6:35 pm CT (Owner, 6:33 pm, "yes, go ahead"): independent, headless Codex on a
  disposable clone at `a6cb1bece0`. Supplied: the draft; an extract of these notes holding only the decision
  chain, the first-written problem statement, the prototype evidence and the estimate tables; the upstream chain;
  both ended loops' findings as reported; no account of what changed.
    - Kept files: the reviewed draft as `140c167f….md` and notes as `86973ac6….md` under the identity's
      `reviewed-versions/store-cross-call-sharing/`; the prompt `dd8ec91b….md` under the work unit's scratch
      `adversarial-review/`.
- **Pass 1 returned** 6:56 pm CT: 19 findings (reviewer: 2 critical, 14 major, 3 minor); runner independent. Each was
  verified at source by the primary. Verified: 11 major, 8 minor. Report kept as `6429b089….md`.
- **Dispositions, approved whole** (Owner, 7:11 pm CT: "ok, agreed, and yes to the fix check"). Every action is a fix
  in place tagged local correction; none adds a mechanism. Label, the report's number, verified grade, origin, account:
    - F1 (R2), major, decision 47: the unit apply's observations miss a record that arrives after planning. The limit
      is stated (Q1, option b).
    - F2 (R3), major, decision 46: the personal apply's check runs before its write. Sentence corrected (Q1, b).
    - F3 (R4), major, decision 54: the go/no-go rested on bounds set after the build. **Decision 64** (Q2, option a):
      the check and fixture are built first and the build is not conditional. Lost: skipping the build if the check
      already passed, which 842 against 23,351 starts say cannot arise.
    - F4 (R5), major, decision 56: the fixture's dependency names must each need a lookup.
    - F5 (R6), major, decision 63: the unit reconcile misses a name between underscores. Decision 63 stands with that
      second named loss (Q3, a); Errand capture `2ded3220` for the pattern.
    - F6 (R7), major, decision 48: the session's reader closes before delivery's fetch and reopens (Q4, b).
    - F7 (R8), major, decision 25: the Errand probe's project-wide listing leaves a unit's checkout; its warnings
      show in the primary.
    - F8 (R9), major, decision 49: `version()` returns the computed version; a read at it comes from the capture.
    - F9 (R11), major, the draft's own recommendation: results are shared by reference under read-only types, with no
      freeze claimed (Q5).
    - F10 (R13), major, decision 50: the restart carries the first pull's result (Q6, b).
    - F11 (R15), major, the draft's fold of inbound `915f593c`: view selection's own session is cut; the command's
      session covers the direct caller (Q7).
    - F12 (R1), minor (reviewer: critical), decision 57: the sentence about push is corrected; the skip stays for
      every caller (Q8, a). No lock spans push's pull and its listing today, so the skip adds no outcome.
    - F13 (R10), F14 (R12), F16 (R16), F17 (R17), F19 (R19), minor: over-stated claims cut. F15 (R14), minor: a line
      for the spec. F18 (R18), minor: ADR-043 cited at `d0f7a97d37`.
- **Trend named to the Owner:** sustained non-convergence. Former names and apply guards, delivery's fetch, the
  go/no-go and stated lists each drew a material finding in all three loops; nine of this pass's findings sit in
  text from decisions 46 to 63.
- **Author grounding of the folds:** one correction. The fold for F9 first cited `kinds/meta/line-reading.ts` as a
  parser result holding maps; that type is a table location, not shown to be in the parser's result, so the sentence
  now rests on `RecordParser` returning `unknown`. The same wrong detail was in the report to the Owner.
- **Fix check, round 1 since pass 1,** launched 7:14 pm CT (Owner, 7:11 pm). The pass is recorded with
  `arc review adversarial record` once the round resolves and the Owner decides what follows.
- **The review bar changed** (Owner, 7:21 pm CT, relayed by `project-manager.ARC` and read in the project's in-force
  rules): (a) a wrong or incomplete claim about today's code is material only where a decision would change if it
  were corrected, and is otherwise a correction; (b) a round's trend counts distinct causes; (c) where a rule must
  hold across an in-flight race, the design stops and re-reads instead of writing an exact carry rule, and states the
  stop's expected frequency and cost. It applies from the next triage, pass 1's findings included.
    - **Pass 1 read again under (a) and (b).** Material, 10: F1, F3 to F11. Corrections no decision rests on, 9: F2
      and F12 to F19. Distinct causes among the material, 8: what an apply is bound to (F1); the go/no-go's predicate
      (F3); a fixture that can skip the work it measures (F4); the per-probe account of what a unit's session reports
      (F5, F7); delivery's fetch inside the session (F6); the session's failure paths (F8, F10); shared results
      (F9); a mechanism for a repeat that is not there (F11).
    - **Where (c) bears on folds already approved.** Two read as exact carry rules across a race: the restart that
      carries the first pull's result (D12, F10's fold), and the apply guards (D16's extended version and D17's
      observations, F1's and F2's folds). Both go back to the Owner as questions with the fix check's set; neither
      is changed on the relay alone. `--refmap=` (D9) prevents a write and carries nothing; the pull's skip (D21)
      drops a re-read on stated terms, decided at 5:16 pm.
- **Fix check, round 1 since pass 1,** returned 7:27 pm CT: 10 findings (reviewer: 9 major, 1 minor); runner
  independent; report kept as `942cc128….md`, prompt `a250703e….md`, checked draft `9bded7f3….md`. Verified by the
  primary and read under the 7:21 pm bar: material 6, from 5 causes all named at pass 1; corrections 4. Four of the
  six were defects in the primary's own folds (for F7, F8, F9, F10 and F11).
- **Round 1's dispositions, approved whole** (Owner, 7:36 pm CT: "ok, agreed; yes to teh fix check"). Labels are
  the round's own; X is the report's number:
    - F1 (X1), material: the skip let session start and push see a moved ref. **Decision 66**: the skip stays for
      every caller, and one re-read of the skipped refs after the merge restarts the pull if any moved. Tagged new
      design; the one new rule of the round.
    - F2 (X2), material: store results are not read-only. **Decision 67** replaces the 7:11 pm answer on shared
      results: they are frozen recursively, as the prototype measured, and a kind whose parser result is not
      value-like is not kept.
    - F3 (X4), material, and F7 (X3), correction: the session's `version()` is today's function over its tips; the
      fold's rule that it always returns a computed version is cut.
    - F4 (X5), material: the frame lists the project's Errands itself, so the Errand listing stays in a unit's
      checkout; the fold for pass 1's F7 is cut.
    - F5 (X6), material: an incremental refresh lists twice, so view selection's one capture is restored for that
      path; the cut for pass 1's F11 is reversed.
    - F6 (X8), material: **Decision 65** replaces 50's restart with the typed refusal alone, under the
      stop-and-re-read rule. Fires only when a layout migration runs during the command; costs one rerun.
    - F8 (X7), F9 (X9), F10 (X10), corrections: the dependency assertion names what only a lookup gives; the
      `--refmap=` claim is narrowed to refs the store reads; the underscore loss is stated as narrowly as it is.
    - The apply guards stay as approved at 7:11 pm, with a sentence on how often a guard refuses and what a rerun
      costs. The alternative, one re-list and compare before the write, was put and not taken.
- **Author grounding of round 1's repairs:** names cited by the repairs checked at source
  (`classifyDependencyEdge`, the `dependency-retired` warning, `acquireStoreClaims`, `planOwnerRefresh`,
  `mergeRefSets`' `restart`); the prototype report's own words on freezing read. No correction.
- **Fix check, round 2 since pass 1,** launched 7:39 pm CT (Owner, 7:36 pm). Its brief carries the 7:21 pm bar.
- **Fix check, round 2,** returned 7:51 pm CT: 8 findings (reviewer: 5 major, 3 minor); runner independent; report
  kept as `8669b9f0….md`, prompt `d390bcb4….md`, checked draft `b27704fe….md`. Verified by the primary: material 3,
  from 3 causes, each with three or more looks (the skip, the session's version, view selection); corrections 5.
- **Round 2's dispositions, approved whole** (Owner, 7:56 pm CT: "ok, agreed, and yes to the fix check"). Labels are
  the round's own; Y is the report's number:
    - F1 (Y1), material: the re-read of decision 66 could restart on the merge's own writes. It now leaves those
      out, its cost is stated as two Git starts a pull, and its exact comparison is a line for the spec.
    - F2 (Y3), material: every live listing retains the version today. The session keeps that call by call over its
      tips and remembers a success; a failure refuses one call.
    - F3 (Y4), material: view selection is cut back to its requirement, one capture for the two listings at the
      anchor they share, with the start hook's order and the fan-out's round version named; where the capture is
      held is for the spec.
    - F4 (Y2), F5 (Y5), F6 (Y6), F7 (Y7), F8 (Y8), corrections: path bytes are copied, not frozen, as the prototype
      did; the dependency assertion is cut back to its rule, with the live-alias observable for the spec; the apply
      guards' codes and frequency are corrected; the underscore exception is cut to "some"; the Errand listing's
      scope is corrected.
    - Three status updates for Errand `39a1bb42`, landed as #1483 (`9b622b2c03`), reported by `primary.ARC` at
      7:46 pm and read at that commit: D7, D19's landed figures, and a line for the spec on the cohort-name read.
- **Trend named to the Owner:** sustained non-convergence at three places. The Owner was offered a return to
  shaping for them, the interlock as an accepted risk, or a third round, and took the third round.
- **Fix check, round 3 since pass 1,** launched 7:58 pm CT (Owner, 7:56 pm). Its brief carries the 7:21 pm bar.
- **Fix check, round 3,** returned 8:09 pm CT: 5 findings (reviewer: 2 major, 3 minor); runner independent; report
  kept as `87952637….md`, prompt `6fd8fe74….md`, checked draft `fd42cc8c….md`. Verified by the primary: material 1
  (the skip's re-read, its seventh look); corrections 4. Material across the rounds: 6 from 5 causes, 3 from 3, 1.
- **Round 3's dispositions, approved whole, and no fourth round** (Owner, 8:15 pm CT: "agreeda nd skip the fourth
  round, but no second full pass?"). Z is the report's number:
    - F1 (Z1), material: each skipped ref has one expected final value, its captured tip or the last value this
      merge gave it, absence included; the restart's expected frequency is stated.
    - F2 (Z2), F3 (Z3), F4 (Z4), F5 (Z5), corrections: only a listing that names no version retains the version;
      what a refused call costs is its caller's policy, and the locks that cause it are named; the landed note
      compares all of the cohort's records; the two anchor facts name their functions.
- **The Owner asked why no second complete pass was recommended** (8:15 pm). The primary's answer: it should have
  been. The method's default after the rounds is another complete pass until one finds nothing material; the folds
  changed rules beyond their own places; and no complete pass has yet been graded under the 7:21 pm bar. The earlier
  recommendation rested on cost and on three passes that returned 23, 19 and 16 findings, which are the Owner's to
  weigh. The pass is the Owner's decision; the pass record waits for it.
- **Pass 2 of 2** launched 8:18 pm CT (Owner, 8:17 pm CT: "run it"): independent, headless Codex on a disposable clone
  at `a6cb1bece0` with the landed `9b622b2c03` available. Supplied: the settled draft, the notes extract, the upstream
  chain, pass 1's and the three rounds' reports with what was changed for each by locus, and both ended loops'
  findings as background. Its brief carries the 7:21 pm bar.
- **Pass 1 recorded** with `arc review adversarial record` as `draft-readiness` 3 (`sha256:6e800d8b…`), with its
  three fix-check rounds and no stop reason, since the loop continues. Pass 2's first launch at 8:18 pm did not start:
  the clone's copy of the draft predated the store's stamp line, which the launch's own guard caught; it started on
  the corrected copy the same minute (reviewed draft `62508e50….md`, notes `7b4624ed….md`, prompt `adefc087….md`).
- **Rule (c) of the review bar was scoped** (Owner, 8:29 pm CT, relayed by `project-manager.ARC` at 8:36 pm and read
  in the in-force rules): it reaches what ARC can observe. Where no observation ARC can make witnesses a window, and
  a re-read would have the same window, the design states a limit with its loss, its frequency and its route to
  closing, and a reviewer grades it as a stated limit, checking those three. Pass 2's brief went out at 8:18 pm
  without it, so it is applied at pass 2's triage and carried by any later brief. The draft's stated limits to check
  against it then: a rename before the registry kept former names (D16), a record that arrives after an apply's
  plan (D17), a record created and removed inside the freshness note's window (D19), and a ref that changes after
  the skip's re-read (D21).
- **Pass 2 of 2** returned 8:39 pm CT: 11 findings (reviewer: 9 major, 2 minor); runner independent; report kept as
  `26591c3b….md`, prompt `adefc087….md`, reviewed draft `62508e50….md`, notes `7b4624ed….md`. The session's context
  was compacted while it ran, and ARC's recovery ran (audit `ready`, locus match) before triage. Verified by the
  primary: 9 material from 6 causes, 2 corrections. Pass 1 under the same bar: 10 from 8, and 9 corrections.
- **Pass 2's dispositions, approved whole** (Owner, 9:02 pm CT: "I lean to agree with option 1 as recommended, but
  let's do one full third pass rather than a fix check, then see how that goes under the proposed change ot the
  skip"). Every action is a fix in place, tagged local correction. P is the report's number; each origin follows:
    - F1 (P1) and F2 (P2), material, D16's text from before this loop: the former-name map keeps the rules of
      today's walk (`appendHistoryAliases`): a name equal to the unit's own left out, targets distinct by name.
    - F3 (P3), material, D23's text from before this loop: the fixture's remote is the designated state remote
      holding the same refs, and the session-start case shows the merge examined them.
    - F4 (P4), material, round 1's repair for decision 65: D12's trigger is a change of the store's selected location
      in either direction, detected before the session retains a version; the instant that remains is a stated
      limit. Third look with a material finding on a store moved under a session.
    - F5 (P5), material, D15's text from before this loop: the decode is kept and each call still acquires its trees
      and blobs, as the third prototype measured and `spec-git-read-reuse.md` § 1 requires.
    - F6 (P6), material, decision 66's fold (new design), and F7 (P7), material, D21's text from before this loop.
      **Decision 68** (option 1 of three put to the Owner as a design question; the others were dropping the check as
      a stated limit and moving the skip to its own unit): the skipped refs are checked in the capture the pull
      already takes after each merge (`captureMergeRefs`), which replaces the read decision 66 added, and the skip
      makes the lock's deadline test in process (`refSyncDeadlineExpired`). One difference from today remains, a held
      lock that no longer refuses.
    - F8 (P8), material, decision 63's fold from before this loop. **Decision 69**: on a failed checkout-identity
      probe the personal reference slot follows the published identity, as the three scans moved in #1483 do; the
      alternative named to the Owner was `primaryIdentity`'s stricter gate.
    - F9 (P9), material, D3's text from before this loop: a miss at the large size is attributed before any part of
      it is handed to `query-cache`.
    - F10 (P10), correction, round 2's repair of the version rule: a listing refused at its own admission retains
      nothing, and the session's own keeper update does not end it.
    - F11 (P11), correction, the prototype table: level 6's cells at 200 and 500 units give both run sets' range.
- **Two stated limits completed** under the Owner's 8:29 pm rule, in the same approval: D17's gained its frequency
  and what closing it would take, and D19's gained its frequency.
- **Trend named to the Owner:** sustained non-convergence. The skip drew a material finding in three looks since
  decision 66 and in eight in all, and the complete passes are flat (23, 19, 19 and 11 findings; 10 and 9 material
  under the 7:21 pm bar). Offered with the set: a fix check, a third pass over the limit, an accepted stop, a return
  to shaping on a named place, and moving the skip to its own unit. The primary recommended one fix check and then an
  accepted stop. **The Owner chose a third complete pass in place of the fix check** (9:02 pm, above).
- **Offered and not answered:** an Errand capture of a suspected mismatch in landed code (with a known identity and a
  failed checkout-identity probe, session start omits `inboxState` and `errandSweep` where its schema requires them).
  Held for the Owner's word.
- **Author grounding after pass 2:** one correction. The primary's report to the Owner named `mergePulledRefState` as
  holding the pull's two merges; it is `mergeCapturedRefState`, which the fold names.
- **Pass 2 recorded** with `arc review adversarial record` as `draft-readiness` 4 (`sha256:76ec6b8c…`), with no stop
  reason: the limit is reached and the loop continues by the Owner's decision.
- **Pass 3, over the limit,** launched 9:07 pm CT on the Owner's 9:02 pm approval: independent, headless Codex on a
  disposable clone at `a6cb1bece0` with the landed `9b622b2c03` available. Supplied: the settled draft, the notes
  extract, the upstream chain, both passes' and the three rounds' reports with what was changed for each by locus, and
  both ended loops' findings as background. Its brief carries the 7:21 pm bar as scoped at 8:29 pm.
- **The held capture was approved** (Owner, 9:09 pm CT: "yes") and routed to the personal inbox's Errand section as
  `ea5e814b`. It says the mismatch was read at source and not run.
- **Pass 3, over the limit,** returned 9:28 pm CT: 10 findings (reviewer: 5 major, 5 minor); runner independent;
  report kept as `7360d264….md`, prompt `5efc9e83….md`, reviewed draft `96729699….md`, notes `3bd78626….md`.
  Verified by the primary: 3 material from 2 causes, 7 corrections (two regraded from major). Material by pass under
  the 7:21 pm bar: 10, 9, 3; the reviewer's majors: 16, 9, 5. The pull's skip withstood the pass.
- **Pass 3's dispositions, approved whole, with a fourth pass** (Owner, 10:43 pm CT: "yes, agreed - as recommended",
  then "incl the 4th pass"). Every action is a fix in place, tagged local correction. Q is the report's number:
    - F1 (Q1) and F2 (Q3), material, decision 46's fold. **Decision 70** (option 1 of three put to the Owner as a
      design question on a recurring cause, amending 46 and 47): a transition record's version stays today's, its
      own blob, since a checkout's retirement stamp holds it (`readRetiredOrigin`, `huskEvidenceMatches`) and sync
      compares versions; a change to a unit's former names or current name alone is a stated limit. The options set
      aside were settling the extended version's rules, and binding applies another way, each a return to shaping.
    - F3 (Q5), material, D22's text: every measured command asserts an output only its work gives, the inbox
      selectors a distinct seeded row each. Third pass to find a command missing its assertion.
    - F4 (Q2), correction (reviewer: major): a former name shaped like a UID is not resolved once the fallback goes;
      stated beside the removal and in § Open.
    - F5 (Q4), correction (reviewer: major), and F8 (Q8), correction: two more known differences between the two
      session-context scans. **Decision 63 stands**, with its differences listed as the known ones and not a complete
      list, by the Owner's choice; the read session is named the ref store's.
    - F6 (Q6) and F7 (Q7), corrections to the primary's own pass 2 folds: the migration's window, and a ref changed
      and restored within one merge, each a stated limit.
    - F9 (Q9) and F10 (Q10), corrections: the repeatability fixtures named, two function names.
- **Pass 3 recorded** as `draft-readiness` 5 (`sha256:b5e70fcc…`), with its over-limit approval and no stop reason.
- **Main moved** to `85ab361961`, and `git-read-reuse` landed and is archived. The draft's source claims are at
  `a6cb1bece0`; the spec stage re-reads them on main.
- **Pass 4, over the limit,** launched 10:45 pm CT on the Owner's 10:43 pm approval, on the same runner and clone setup,
  with all three passes' and the three rounds' reports and what was changed for each by locus.
- **Pass 4, over the limit,** returned 11:00 pm CT: 10 findings (reviewer: 5 major, 5 minor); runner independent; report
  kept as `ca254050….md`, prompt `003492b4….md`, reviewed draft `b5ed128c….md`, notes `98a111a3….md`. Verified by the
  primary: 4 material from 4 causes, 6 corrections (one regraded from major). Material by pass under the 7:21 pm bar:
  10, 9, 3, 4; the reviewer's majors: 16, 9, 5, 5. The pull's skip and the session's core withstood the pass. The
  session's context was compacted before the Owner answered, and ARC's recovery ran (audit `ready`, locus match).
- **Pass 4's dispositions, approved whole, with one fix check and then the approval gate** (Owner, 2026-12-09, 6:44 am
  CT: "yes to both, agreed"). Every action is a fix in place, tagged local correction. S is the report's number:
    - F1 (S1), material, D8's text from decision 51. **Decision 72**: the session offers neither `readMany` nor
      `lookupSlugs`, as the shared contract says of a view that pins reads; its callers read item by item from its
      capture and open reader, which starts no Git process. Set aside: offering them, with an exception recorded in the
      contract.
    - F2 (S3), material, decision 47; the third pass to find a gap in what binds an apply (pass 1 F1 and F2, pass 3 F1
      and F2). **Decision 71** (option 1 of two put to the Owner, withdrawing 47): `arc wu reconcile --apply` guards no
      transition record, as today; a transition record that changes in the seconds an apply runs is a stated limit,
      and 47's observations are its route to closing. Set aside: keeping 47 and stating that an apply with nothing to
      write reports unguarded, as today.
    - F3 (S4), material, D22's text; the fourth pass with a material finding on what a measured run proves. Cut back
      to one rule: a measured run passes only when each part it measures ran to completion (the start hook's
      projection start, ending `ready`; the pull and its merge; the command's own work), and a skip, a refusal or an
      unavailable note fails it. The observables are for the spec, with today's known early returns listed there.
    - F4 (S5), material, round 2's line for the spec on the cohort-name read. **Decision 73**: the fixture's current
      unit belongs to a cohort whose document changes in the freshness note's window, a change the note must show.
    - F5 (S2), correction (reviewer: major): the sentence that the published identity leaves out no slot it requires
      is cut. Decision 69 stands; the landed omission is Errand `ea5e814b`'s, and session start's own check of its
      result before printing (`assertSessionInitProbeResult`) shows it fails the command there.
    - F6 (S6), correction to the primary's pass 3 fold: the migration's span is stated as today's limit, which the
      session adds no case to; the route through the `layout` lock is cut.
    - F7 (S7), correction: the session opens when the pull settles, fulfilled or rejected.
    - F8 (S8), correction to decision 70's stated limit: its route to closing is a guard that compares the registry
      entry beside the record's version, as an observation compares conflicts, with no change to the version.
    - F9 (S9), correction: every caller of the shared merge takes the skip, each copy `prepareRefCopy` prepares
      included, with a test in a remote re-copy in § For the spec.
    - F10 (S10), correction: D21's summary, the detailed bullet and the ADR line name both differences from today.
- **Trend named to the Owner:** sustained non-convergence on two causes, what a measured run proves (four passes) and
  what binds an apply (three), each answered by a cut-back. The primary recommended one fix check and then the approval
  gate, naming the residual risk: no complete pass has come back without a major finding. The Owner took that.
- **Author grounding of pass 4's folds:** one correction that carries out an approved action as approved. F9's fold
  also names a leave among the re-copy's callers (`leave-source.ts` calls `prepareRemoteReCopy`), found while grounding
  the remote move and follow. Also folded within the approved actions: F5 names the Errand, F3 moves the per-command
  assertions it cuts into § For the spec, and the header's Readiness line, § Decided's dates and § Continuity's Next
  line are brought current.
- **Fix check, round 1 since pass 4,** launched 6:53 am CT (Owner, 6:44 am): independent, headless Codex on a fresh
  disposable clone at `a6cb1bece0` with `9b622b2c03` available. Supplied: both kept versions of the draft (pass 4's
  `b5ed128c….md` and the settled `f736cf56….md`), the notes extract, the upstream chain, pass 4's report and what was
  changed for each finding by locus. Prompt kept as `5cf12005….md`; settled notes kept as `3a6a2622….md`.
- **Decision 71's route to closing has a home** (Owner, 2026-12-09, 6:56 am CT: "yes", on `project-manager.ARC`'s
  request under the in-force route-out rule): personal § Errand capture `85ae5d05`, "Have `arc wu reconcile --apply`
  observe the transition records its plan relied on", holding decision 47's text, the no-write case and decision 70's
  registry-only limit. The project loses nothing against today and gains the guard when the capture is built. The
  draft names it at D17 and in "What binds an apply" after the fix check returns, as a change the Owner approved.
- **Fix check, round 1 since pass 4,** returned 7:03 am CT: 5 findings (reviewer: 2 major, 3 minor); runner independent;
  report kept as `632f2ede….md`, checked draft `f736cf56….md`. Verified by the primary: material 0; corrections 5, two
  regraded from major. Shared causes named: D21's differences listed one at a time (X2 and X5, with pass 3 Q7 and pass
  4 S10), D12's migration paragraph (X4, with pass 3 Q6 and pass 4 S6), and D22's per-command assertions (X1), each the
  third consecutive look, so each fix is a cut-back to a rule.
- **Round 1's dispositions, approved whole** (Owner, 7:07 am CT: "yes"). X is the report's number:
    - F1 (X1), correction (reviewer: major): each session-start command shows only what its own output carries, the
      status envelope the renames and the agenda the freshness note.
    - F2 (X2) and F5 (X5), corrections (X2 reviewer: major): D21, its detailed bullet and the ADR line state one rule,
      that a skipped ref takes neither the lock's wait nor its re-read and its check moves to the capture after the
      merge, with the known consequences: no `lock-held` refusal or deadline timeout from a held lock, a restart after
      later refs are published, and a ref changed and restored within one merge unseen.
    - F3 (X3), correction: an apply with nothing to write also reports from stale transition records, and the route to
      closing is a check whether or not the apply writes, held by capture `85ae5d05`, which the draft now names at D17
      and in "What binds an apply" (the change approved at 6:56 am).
    - F4 (X4), correction: the migration's limit is cut to what the code does, an exported version the refs a layout
      move captures at its start do not hold.
- **The loop ends** at the stop the Owner set at 6:44 am: one fix check, then the approval gate. Stop reason
  `cap-exhausted`; every fold of the loop is a local correction, so the draft may advance on it. No further round:
  this round's fixes are corrections only. The final-fold residual, these five corrections, is left to the post-settle
  reread.
- **Pass 4 recorded** as `draft-readiness` 6 (`sha256:e250cd10…`), with its over-limit approval, the round's set and
  stop reason `cap-exhausted`. `arc check increment` passed. The review clone and the kept reviewed versions were
  removed; the prompts and reports stay under the work unit's scratch `adversarial-review/`.
- **The draft was approved at the workflow's gate** (Owner, 2026-12-09, 7:10 am CT: "lgtm - approved. after advance,
  let's handoff before create-spec"), with § Open's six items accepted as recommended and `Class` `Heavy`.
- **Post-settle reread** over the settled draft against the readiness bar: the inbound list is empty, every decision
  D1 to D29 carries an ADR disposition, the check is the success signal, and § Open is accepted. Corrections, all
  bookkeeping or wording: the header's readiness state and decision count, § Decided's pointer to the decisions, the
  skip's deadline line (its test at a ref's turn is kept), § Open's and § Continuity's state. `arc check increment`
  passed after them.

## Moved from the draft at its consolidation

Andrew approved restating the draft's § Decided as current decisions on 2026-12-08, 6:24 pm CT ("A - agreed"), with the
full chain kept here. The sections below are the draft's text as it stood before that rewrite, word for word. Their
section and decision references are to that text, and the draft's `D` numbers are not these numbers.

### The decisions as they were made (1 to 63)

Decided 2026-12-08, 12:08 pm CT ("agreed as recommended"), on this draft's first-pass recommendations:

1. **What the 2 s bar covers.** It is stated for Linux, in a checkout holding a current work unit, at 20 checkouts
   and about 200 live records, with the pull's local work included and real network time excluded. Windows and macOS
   get their own measured bounds, as `projectionPerformanceBounds` already gives the fan-out budget.
2. **Which commands the bar binds.** 2 s for `arc agenda session-init` and `arc status --session-init`; 1 s for
   `arc status`, `arc status --project`, `arc locus` and `arc inbox`.
3. **The go/no-go.** The latency build goes ahead once `git-read-reuse` lands, on session start's measured distance
   from the bar. The store-suite part stays tied to that unit's landing re-measure (decided 2026-12-07).
4. **The boundary: stays one work unit.** The Owner leans to stay whole where viable, and it is viable. The latency
   part is this unit's design and build. The store-suite part is a conditional tail: the ref-update session and
   sync-ref capture reuse, written into the spec or dropped at the re-measure, which arrives before this unit's build
   starts. One review can hold it because the tail shares no file with the latency work (`updateRefTransaction` and
   the sync captures against the read session and the session-start probes) and is reviewed as its own chunk; if the
   re-measure says no, it is dropped and the unit is the latency work alone. A cut returns only if the re-measure
   says build and `56c3c8fa`'s Windows probes show the session needs design beyond its six conditions.

The 12:08 pm message adds a requirement: the bar must hold as a project grows. "A 2s target at 200 records is
reasonable … but a real team with a long running project - we need scalability here."

5. **Scale** (12:14 pm CT: "1 with forward compat seams for 2 later, planned"). This unit takes A and D and proves
   them with the check at two store sizes, today's and ten times it (about 2,000 units), holding the same bar at both
   and failing a change whose starts differ between the sizes. The index (C) is planned later work, and this design
   leaves three seams for it, none of them a mechanism of its own:
    - _Question-shaped reads._ Probes ask the read session to resolve a name, select units by placement or return a
      unit's former names, and never scan the store themselves, so the session may answer from a scan now and from an
      index later.
    - _Validity by tips._ What the session decodes is keyed by the tips it was decoded from, as
      `readCapturedLookupTrees`' capture is, which is the validity rule `query-cache` settled.
    - _The trigger._ The check's two sizes report when cost outgrows the bar, which is `query-cache`'s tripwire.

   Not prepaid: no interface without an implementer, no persisted format, no configuration for the index. Two
   proposals left this unit for their owners and were approved (12:16 pm CT, relayed by `project-manager.ARC`):
   `query-cache` moves from deferred to planned with this unit as its dependency, its inbound `ecd9c8ce` recording
   the tripwire and scale figures; and `git-read-reuse`'s decision record scopes "never across commands" to answers
   a command holds in memory.

6. **The check's enforcement** (12:30 pm CT, "agreed"). Two exact counts block every pull request: Git starts and
   records decoded, each within its bound and equal at the two store sizes. Wall time is enforced where the timing
   suites are calibrated and reported elsewhere; a slowdown that changes neither count is caught there, later.
7. **The override** (same message). The bounds live in one checked-in table, and raising one is an ordinary reviewed
   diff. There is no separate waiver mechanism.
8. **A prototype before the spec** (same message). A throwaway prototype of the read session on session start,
   built in a scratch copy with nothing committed to this unit's branch, replaces § Where session start would land's
   estimates.

Decided 2026-12-08, 1:10 pm CT ("yes, agreed - and yes"), on this draft's shaped leanings:

9. **The session's shape.** A read-only `Store` view over one capture, held by the command and passed to its probes,
   with no change to the `Store` contract. Former names ride on the listed lineage record.
10. **What stays live.** The pull, `revalidateLifecycleRecords` and `deliveryPosition`. The checks that compare two
    reads read the snapshot, since none gates a write at session start.
11. **The check's counted unit and fixture.** "Records decoded" counts record contents parsed. The larger fixture
    keeps live state equal and adds ten times the ended units. Accepted with its stated cost: the live-unit slope
    (about 1 ms a unit) is not guarded.
12. **A second prototype before the spec.** The reads sized by need are prototyped on a 2,000-unit store: a
    throwaway in a scratch copy, run on fixture copies only, as the first was.

Decided 2026-12-08, 2:04 pm CT ("agreed as recommended overall, but yes let's see"), on the choices put at 1:33 pm:

13. **How the check counts.** It runs the built CLI as a person does. Starts come from Git's trace, and records
    decoded and units scanned from a diagnostics channel in the same run, in one e2e test file. Held until the
    2,000-unit figures are in: whether records decoded must be equal at the two store sizes.
14. **Linux time.** A Linux leg in both timing jobs.
15. **The latency build's go/no-go as a number.** It goes ahead unless every bound command is inside the bar at
    `git-read-reuse`'s landing re-measure.
16. **The conditional tail's rule as numbers.** The ref-update session at 10% of starts in two of three files, with
    its probes and unresolved behaviors answered; capture reuse only with it, at a further 5%.
17. **Cross-call sharing for the suites is closed now.** This amends the 2026-12-07 rule, which scheduled or closed
    it on the re-measure's numbers. The figure is still reported.
18. **The ADR dispositions** below.
19. **The inbound dispositions** below, and `session-init-performance`'s stub abandoned, citing this unit.

Decided 2026-12-08, 2:33 pm CT ("yes - agreed, go ahead"), on the second prototype's results:

20. **Session start's user-reference preparation does not re-read its acquired records.** This amends decision 10,
    which kept `revalidateLifecycleRecords` live. It guards no write there; `arc user reconcile-references --apply`
    keeps both of its checks.
21. **Records decoded are bounded at each store size, not equal at both.** This amends decision 6. Starts stay
    equal at both sizes, and each unit is decoded at most once a command. The stated limit: cost still grows with
    ended units, about 0.3 ms each, and `query-cache` is what holds the bar past the size that reaches.
22. **A metadata blob is parsed once a command, by object ID.** It bounds command start's catch-up and the registry
    parse a point read repeats.
23. **A third prototype level before the spec** measures decode-once at 2,000 units, in the scratch clone, on
    fixture copies only.

Decided 2026-12-08, 3:08 pm CT ("I'd agree"), on the freshness note:

24. **Session start's freshness note asks only about the entering unit's records.** The resuming identity's
    personal records leave it too. Before the cutover the note listed the unit's own branch commits
    (`compileHandoffFreshness`); the store port (`08cc7cc793`) made it every change in the project.

Decided 2026-12-08, 3:16 pm CT ("yes, agreed; go ahead"), on the choices put at 3:14 pm:

25. **A unit's session start reports on its own unit.** The stale-worktree sweep with its private roster, the
    orphan-branch sweep, paused work and the user-reference report run only in the primary checkout, and the
    in-flight derivation leaves a unit's checkout with them. Raised at 3:08 pm: "a unit session shouldn't be
    reporting on any other session/unit to begin with IMO; it's noise for the agent and the user both. leave that
    stuff to the primary checkout instead".
26. **Decision 22 amended.** The change window's one parse a blob is the Errand `store-replay-linear`'s. This unit
    keeps the session's own parse, the narrowed note, and a long-idle checkout case in the check.
27. **No fourth prototype.** The check's fixture first measures the whole command at 2,000 units. If the build
    misses 2 s there, the larger size's time bound is set at what the fixture measures and reported as
    `query-cache`'s tripwire, by a design amendment, while both counts still block. This amends decision 5's same
    bar at both sizes.
28. **The pull's skip for a ref whose tips match is part of the design.**
29. **What is kept lives in the read session, not the process.** This amends decisions 21 and 22.
30. **The check measures `arc agenda session-init`** with a handoff baseline 250 store writes behind, other units'
    writes among them.

Decided 2026-12-08, 3:23 pm CT ("yes", to `project-manager.ARC`, which relayed it):

31. **Decision 24 is built now, as Errand `39a1bb42`,** first on `primary.ARC`'s queue, and no longer waits for
    this unit's build. The same "yes" covered decision 25's parts if they proved small and separable: the
    stale-worktree sweep, the orphan-branch sweep and paused work are captured as `1d0fb77d` and open folded into
    that Errand. The user-reference report stays in this unit's build, as do the rule and its ADR line. This
    unit's check counts both results.

Decided 2026-12-08, 3:51 pm CT ("ok, agreed"), on the design review's first pass and its return to shaping:

32. **The session's lifetime** (amending decision 9). It opens when the pull resolves, where the locus frame's read
    already waits. Only an event that can move `refs/arc/` or `refs/replace/` ends it: the command's own store
    write or a fetch from the store's remote. Delivery's fetch by commit ID is not one, as probed. Opening saves
    the session's version once, which is not an ending event.
33. **What the session guarantees and who reads it** (amending decisions 9 and 10). One ref listing, as one store
    operation has today, with every session read resolved from it. Session reads keep their own lookup capture.
    Candidate reads inside session start's locus probe read the snapshot; the review commands' own reads are
    unchanged.
34. **Former names** (amending decision 9). The registry's entry serves only reads that report. Paths that write
    on the answer keep the history walk under their lock. A listed lineage record's shape gains `aliases`. The
    spec shows that no admitted store holds a rename without an entry.
35. **The freshness note's membership** (amending decision 24). The entering unit's records as listed at both ends
    of the interval, and its own cohort record; no sibling's. A record created and removed in between is not
    listed, an accepted limit.
36. **The user-reference slot** (amending decision 25). Present in the primary, and in a unit's checkout for its
    session-context part only. The frame keeps its checkout rows.
37. **What is shared by blob** (amending decision 22). Parsed metadata by blob, with the namespace rule applied at
    each use; parsed content by blob and kind; diagnostics at each use.
38. **What the check counts and asserts** (amending decisions 11, 13, 26 and 30). Counts are taken at the two parse
    functions by blob, and a blob parsed twice through the session fails. The long-idle case measures a first
    command with no warm-up. The session-start case asserts the unit resumed, the pull ran, a known in-unit change
    is in the note and a known other-unit change is not.
39. **Where time fails** (amending decisions 6 and 14). The per-command time cases fail on a median over its bound
    on every platform that has one, and the ten-file fan-out case gains the same assertion.
40. **The pull's skip** (amending decision 28). It applies where the ref has no route. Results differ only where a
    held lock would have refused the pull.
41. **`arc inbox`** (clarifying decision 2). The bar binds all three selectors; the check runs `personal` and one
    work unit's.
42. **The go/no-go** (amending decision 15). It gates the read-session build only. The check is built regardless,
    and this unit takes the six-command measure at `git-read-reuse`'s landing.
43. **The tail's trigger** (amending decision 16). The 10% counts ref transactions after the first in each
    operation.

Confirmed in the same message: decision 31's second half, which rested on a relay; that the bar is stated for one
command on an otherwise idle machine; and that § Scope boundary names the receiver of each item it routes out (the
3:47 pm rule relayed by `project-manager.ARC`).

Decided 2026-12-08, 3:57 pm CT ("yes"), on two items this draft left with no receiving unit:

44. **The tracked-state guard's repeated checks at command start are not this unit's.** Accepted as landing with
    no receiving unit; `project-manager.ARC` has since captured them as the Errand `407e5efd`, to run after
    `git-read-reuse` lands.
45. **The live-unit slope decision 11 leaves unguarded is `query-cache`'s to measure,** and its inbound list holds
    the entry (`f0f5c973`). Until that design lands, `project-manager.ARC` reads the live-unit count at each inbox
    drain and brings `query-cache` forward once it passes half the measured crossing, about 250–300 live units.

Decided 2026-12-08, 4:56 pm CT ("A, agreed"), in the second return to shaping, on former names:

46. **The registry is the record of an ended unit's former names** (amending decisions 9 and 34).
    `lineageFormerSlugs` serves reports and applies alike, and no path walks history for them, so the two cannot
    disagree. A transition record's version (`refRecordVersion`) is extended to cover its owner's entry, so the
    guard an apply already runs catches a change to it. A rename made before the registry kept former names
    (2026-10-19) is not seen; no real project's store predates the 2026-11-30 import.

Decided 2026-12-08, 4:58 pm CT ("bind it, agreed"):

47. **`arc wu reconcile --apply` observes the transition records its plan relied on.** They join the record
    versions its write already carries (`observations`), so a transition record or former name that changes
    between its read and its write refuses the write. The command has had no such guard.

Decided 2026-12-08, 4:59 pm CT ("A - agreed"), on delivery's fetch:

48. **Delivery's fetch of a landed commit takes `--refmap=`** (amending decision 32, and § Scope boundary: this one
    argument in `lib/delivery/git-landing-result.ts` is this unit's). The fetch then writes no ref, so it can
    change no answer the session holds and the session lasts the whole command. Probed on Git 2.55 with a refspec
    whose source is the exact commit ID and with tags on the commit; the spec repeats it on Git for Windows at
    ARC's floor. Options weighed: ending the session at that fetch, and accepting the residue.

Decided 2026-12-08, 5:01 pm CT ("A, agreed"), on publishing the session's version:

49. **Opening the session never depends on publishing its version** (amending decision 32). The version is
    computed from the capture (`buildRefManifest`), and the session tries once to retain it
    (`saveCapturedManifest`). If that fails on a held lock, every read still comes from the capture, and only the
    two consumers that need the version resolvable degrade, as they do today: the freshness note reports itself
    unavailable and the compaction seed records no state version. For the spec: whether the note can still
    resolve the version in the same command when only the ref update failed.

Decided 2026-12-08, 5:02 pm CT ("B, agreed"), on a store directory replaced under a session:

50. **The command restarts its whole report once on a fresh session.** Today each store operation restarts itself
    when the directory it bound is gone (`restartOnVanishedStore`), which a session holding one capture cannot do
    without mixing two locations. So the command opens a fresh session on the new location and runs its probes
    again, the pull included. A second disappearance ends in a typed, recoverable refusal to run the command
    again. Options weighed: that refusal at once, and continuing on what was captured.

Decided 2026-12-08, 5:06 pm CT ("confirmed; no change"), on two statements put with their traces:

51. **One session for the whole command, and reads at another version** (amending decision 33). The command's
    context holds the session; after the pull resolves, the store it hands out is the session's view, for the
    status probes and the agenda's compile alike (`commands/agenda/index.ts` compiles through the same context).
    A read that names another version, such as a list at the handoff version or `store.changes` between two
    versions, resolves from that version's manifest as today, through the session's object reader. So every read
    that names no version resolves from the opening listing.
52. **One key for what is kept and what is counted** (amending decisions 37 and 38). Metadata: the schema-parsed
    value is kept and counted by blob, and `parseRefMetadata`'s namespace rule runs at each use, neither kept nor
    counted. Content: the parser's result is kept and counted by blob and kind, and a read with no parser is a
    decode, not a parse. The check fails when the same key is parsed twice through the session. Failure handling
    and diagnostics stay per use.

Decided 2026-12-08, 5:09 pm CT ("A - agreed"), on the user-reference report in a unit's checkout:

53. **In a unit's checkout the report is derived from the unit's own reconcile** (amending decision 36). It covers
    the unit's session context alone, using what the reconcile already acquired for that unit's records: the
    renames `artifactAliasTransitions` resolved, and the removed and decomposed units in the transition-record
    enumeration (`validateTransitionRecordEnumeration`'s groups by origin). It lists no other unit, another unit's
    conflict cannot fail it, and its `authority` carries only transitions for names the unit's own text mentions
    (the result schema requires the array, of any length). The personal files are reported in the primary.
    Options weighed: no slot at all in a unit's checkout, which leaves a stale name in a session context flagged
    by no report; and the slot as it is.

Decided 2026-12-08, 5:11 pm CT ("A, agreed"), on the check with no build:

54. **The check is the go/no-go** (amending decisions 3, 15 and 42). The check and its fixture are built first.
    The read session and the reads sized by need are built unless the check already passes on the code as it
    stands, at both store sizes. This replaces the six-command measure in this repository. On today's code
    session start takes 842 Git starts at 200 units and 23,351 at 2,000, so the build goes ahead. Options weighed:
    keeping the local measure with a waiver of start equality, and requiring both tests.

Decided 2026-12-08, 5:13 pm CT ("A, agreed; confirmed"), on the check's fixtures:

55. **The larger fixture holds 2,000 units, composed as prototyped** (amending decision 11, whose "ten times the
    ended units" reads as 650). Small: 150 live and 50 abandoned or decomposed. Large: the same 150 live, 350
    abandoned or decomposed, and 1,500 completed units archived over 8 quarters. All growth is in ended units.
    The small fixture holds no completed, archived unit, so those are exercised only at the large size.
56. **The workload both fixtures carry.** The same dependency edges among live units, at least the 60 distinct
    dependency names this repository's `arc status --project` resolved. The current unit's records hold at least
    800 distinct slug-shaped words, some of them former names of live units and some of ended units. The check
    asserts results that appear only if the loops ran: the resolved dependency edges in `arc status --project`'s
    output, and the seeded renames in session start's reconcile result.

Decided 2026-12-08, 5:16 pm CT ("A - agreed"), on the pull's skip:

57. **The skip goes in the shared merge, for every caller** (amending decision 40). `mergeCapturedSyncRef` serves
    the pull, push's pull and the layout copy (`migrate-copy.ts`), and all three take the skip. A skipped ref
    differs from today in three cases, each tested in the spec:
    - a lock held past the wait: today the pull is refused `lock-held`; with the skip it completes;
    - the sync deadline expiring at that ref's lock: today the pull times out there; with the skip it carries on
      to its next Git call or lock, which enforces the same deadline;
    - another process changing the ref between the pull's capture and its lock: today the pull restarts and takes
      the change in; with the skip it ends as if it had finished just before that write, and the next pull takes
      it in. The read session captures after the pull, so it sees that state either way. Push captures its own
      listing after its pull (`capturePushListing`) and retries on a lost race; the spec tests a push whose pull
      skipped a ref that then changed.

    The layout copy passes a no-op lock, so the skip removes only its re-read. Option weighed: an option only
    session start's pull passes.

Decided 2026-12-08, 6:09 pm CT ("agree with your leans"), on the tail's trigger:

58. **What the 10% counts** (amending decision 43). A ref transaction is removable when it follows another in the
    same operation, in the same repository, with no required closure between them (a failed transaction, a
    directory event, the scope's end). One `update-ref --stdin` process serves one repository, and the layout
    migration transacts in two. A transaction outside any operation scope is not removable. The share is removable
    transactions over all Git starts of the file. Capture reuse's further 5% is counted in the same three files by
    the same two-of-three rule.
59. **Counts decide; Windows gates and sizes** (amending decision 16's rule as written in § The conditional tail).
    The trigger is counted on Linux. Both probes must pass on Git for Windows at ARC's floor, or the session is
    dropped. One file's Windows timing is reported beside the count as the expected saving in seconds, and
    changes no decision. Option weighed: an estimated share of Windows time in all three files.

Corrections from the second review loop, approved with its dispositions (2026-12-08, 4:51 pm CT) and folded once
shaping settled:

60. **The live-unit threshold is chosen, not measured** (amending decision 45). The slope of about 1 ms a live
    unit and the crossing at 500–600 come from two `arc status --project` runs under different machine load, on
    fixtures that grew live and ended units together. So 250–300 live units is a precautionary threshold for
    `project-manager.ARC`'s watch, not half a measured crossing. `query-cache`'s measure (its inbound `f0f5c973`)
    replaces it with a live-only measurement.
61. **The check runs all three `arc inbox` selectors** (amending decision 41): `personal`, one work unit's, and
    `project`.
62. **Where decision 5's two approvals stand.** `draft-query-cache.md` now reads planned, depending on
    `cutover-flip` and this unit. `spec-git-read-reuse.md` § 7 still reads "never across commands";
    `notes-git-read-reuse.md` holds the narrowing (12:16 pm CT), and `git-read-reuse` carries it into its ADR when
    it writes it. Until then a reader of that spec sees the earlier limit.

Decided 2026-12-08, 6:22 pm CT ("ok, agreed - B"), after decision 53's basis proved wrong:

63. **No user-reference slot in a unit's checkout** (replacing decision 53, amending decision 36). Decision 53 was
    chosen on the statement that nothing else flags a stale name in a session context. That was false: the unit's
    own reconcile (`planReferenceReconcile`) scans every record of the unit, the whole meta included, and reports
    each renamed or removed unit named in prose. The user-reference report's scan of the session context
    (`scanProse`) repeats those and adds one case, a decomposed unit named in prose, which the reconcile has
    skipped on purpose since `fd34f0c5be` ("silence terminal decomposition prose"). So the slot is absent in a
    unit's checkout, the session context stays covered by the unit's reconcile, and the personal files are
    reported in the primary. Neither path edits session-context prose. Options weighed: the same with that one
    advisory added to the reconcile for the meta's prose, and decision 53's derived report.

### The places the second review loop reopened

Nothing waits on a decision. Parts of § Design recommended in this draft and not put as their own choice; the
review of this draft is where they are accepted or changed:

- One supplied checkout observation for `holders`' callers, and view selection's one capture (§ Command start and
  fan-out).
- Identity by composition, and decoded results shared frozen (§ The read session).
- The long-idle checkout in the check is left 250 store commits behind, the freshness note's figure.
- The entering unit's session context stays in the user-reference report in a unit's checkout (§ What a unit's
  session start reports).
- The ADR dispositions of decisions 24 to 63.

Shaping, reopened 2026-12-08, 4:51 pm CT ("cutting doesn't solve anything … return to shaping, and let's sort
this out"; the boundary stays one unit, decision 4). The second review loop's findings, by place:

- **Former names:** settled by decision 46, traced first. A unit's former names are kept in three places: its own
  metadata (`formerSlugs`, in the primary's record version, gone once the unit ends: all 19 ended units' history
  refs here end in an empty tree); the registry's `lineageFormerSlugs` (written at every rename since 2026-10-19,
  by the import and at sync; outlives the unit; in no record version); and the unit's history, which
  `readTerminalReferenceAliases` walks and which holds nothing for an imported unit. `lineageCandidates` and
  `decodeRecord`'s owner check already read the registry's entry.
    - `arc user reconcile-references --apply` re-reads its acquired records under its lock
      (`revalidateLifecycleRecords`), transition records among them, so the extended version binds it.
    - `arc wu reconcile --apply` guards only the unit's own records (`acquired.result`); it reads transition
      records and former names outside that set, so nothing binds them today. Decision 47 adds them to the record
      versions its write carries (`observations`).
    - For the spec: a sync between two sides whose transition record is the same blob with different former names
      must still merge without a conflict (`sync-records.ts` compares versions), ending with the union
      `mergeLineageAliases` gives.
- **The read session:** delivery's fetch, settled by decision 48; a refused version read, settled by decision 49; a
  store directory replaced mid-command, settled by decision 50; who holds the view through the agenda, and the parse
  count's key, settled by decisions 51 and 52; the user-reference slot, settled by decision 63 (decision 53 replaced).
- **The check:** settled by decisions 54 to 56.
- **The pull's skip:** settled by decision 57.
- **The tail's trigger:** settled by decisions 58 and 59.
- **Corrections:** folded. The live-unit threshold, the inbox selectors and the upstream texts are decisions 60 to 62;
  the two inventories read as examples; the checkout observation is stated for the callers it reaches; the
  projection-skip figure is cut.

For the spec's grounding:

- Former names agree with the history walks where a rename wrote them (`renameLineageOwner`). A sync merges the
  entry (`mergeLineageAliases`, under `mergeSyncMetadata` and the two withdraw paths), and no decompose path
  writes one, since a decompose renames nothing. Not compared: a unit renamed before the registry kept former
  names, which the history walk would still find. Decision 34 makes showing there is none the spec's.
- The delivery fetch's probe (decision 32) repeated on Git for Windows at ARC's floor.

### Problem / Motivation

#### The bar and where commands stand

The bar (inbound `6721746c`): session start at most 2 s, other read commands at most 1 s, and a write's projection
fan-out within its 750 ms budget (`tenFileFanOut` in `projectionPerformanceBounds`, which is Linux's row: the same
function gives Windows 6,000 ms and macOS 2,800 ms). Nothing fails today when a command gets slower. § Decided, items
1 and 2, say what the bar covers and which commands it binds.

Measured 2026-12-08 at `a6cb1bece0` with the built CLI: wall time over two or three runs, and Git processes counted
from Git's own trace (`GIT_TRACE2_EVENT`, top-level processes). Linux, Git 2.55.0, 20 registered checkouts, 448 refs
under `refs/arc/` (202 outside `refs/arc/history/`). Load average was 0.6–2.4 for the first six rows of the first
column and 4.7–6.8 for the rest.

| Command                            | This unit's checkout (a current unit) | Primary checkout (no current unit) | Bar |
| ---------------------------------- | ------------------------------------- | ---------------------------------- | --- |
| `arc --version`                    | 0.20 s, 0 starts                      | —                                  | —   |
| `arc inbox personal`               | 0.47 s, 19                            | 0.49 s, 19                         | 1 s |
| `arc status --json`                | 1.16 s, 44                            | 0.83–0.92 s, 30                    | 1 s |
| `arc status --project`             | 2.1–2.2 s, 87                         | 2.0 s, 86                          | 1 s |
| `arc locus`                        | 2.9–4.1 s, 112                        | 2.7–2.8 s, 108                     | 1 s |
| `arc status --session-init --json` | 22.5–22.8 s, 1,995                    | 9.2–9.4 s, 521                     | 2 s |
| `arc agenda session-init --json`   | 26.0–27.2 s, 1,998                    | 9.3 s, 521                         | 2 s |

- Sessions start through `arc agenda session-init`, which runs the same probes. A checkout with a current work unit is
  the common case and costs more than twice the primary.
- These figures are not comparable with `spec-git-read-reuse.md`'s 2,564 starts at `00c64171` or `6721746c`'s 448 in
  the primary: head, checkout and the current unit's records differ. The work-unit column grows with this unit's own
  records, which were 22 KB when measured.
- **Session start has slowed since the morning.** Timed again at 2:57 pm CT in this checkout, two runs each in turn
  at load 2.7–4.0: `arc status --session-init` 29–34 s (2,814–2,849 starts) and `arc agenda session-init` 62–66 s
  (2,879–3,044). This unit's records grew from 22 KB to 86 KB in between. The agenda's extra 32 s is its note of
  state changes since the handoff (§ The change window), which listed 244 changes by then.

#### Where session start spends its time

One CPU profile of `arc status --session-init --json` in this unit's checkout, 21.2 s:

- 6.0 s inside Node's `spawn`, which blocks while it starts a process: about 3 ms for each of 1,993 starts.
- 5.5 s idle, waiting for Git.
- 9.6 s of the CLI's own work, most of it decoding what Git returned: `decodeArchiveFolder` and `parseRefMetadata`
  2.3 s, `lookupCapturedRefTrees` matching 1.3 s, schema parsing 1.2 s.

So process starts are about half the cost and decoding the same captures again is the other half. A design that only
removes Git processes leaves the decoding.

A spawn record of the same command gives two cuts of its 1,993 starts. By the caller that made each start:

| Starts | Caller                                                                                                 |
| -----: | ------------------------------------------------------------------------------------------------------ |
|    819 | Tip listings under `artifactAliasTransitions`, one lookup per alias candidate.                         |
|    353 | `revalidateLifecycleRecords`: 177 tip listings and 176 batch readers, one read per acquired record.    |
|    222 | The store pull's own Git work (`probeStoreUserPull`): 208 ref listings, the `fetch` and 13 others.     |
|     96 | `readTerminalReferenceAliases`' history walks: 32 listings and 64 `rev-list`.                          |
|   ~125 | Tip listings from about 90 other store operations, each its own `withRefOperation`.                    |
|   ~330 | `cat-file --batch` readers (`NativeBatchReader`) those operations open, one per operation.             |
|     23 | `git worktree list` under `scanRegisteredWorktrees`, 14 of them one per unit in `deriveStoreInFlight`. |
|     28 | `findTrackedStateRoots`: 22 from the fan-out's visits to 11 checkouts, two starts a visit.             |

By the probe at the root of each start's stack:

| Probe (root frame)                       | Starts | Store reads behind them                      |
| ---------------------------------------- | -----: | -------------------------------------------- |
| `runCurrentWuReconcileSessionProbe`      |    872 | 821 lookups, 3 listings, 16 history listings |
| `createStoreUserReferencePrepareContext` |    232 | 179 reads, 4 lookups, 17 history listings    |
| `probeStoreUserPull`                     |    248 | 205 sync-ref captures, the fetch, a fan-out  |
| `runStaleWorktreeSweep`                  |     26 | 22 lookups, 3 listings                       |
| `deriveStoreInFlight`                    |     19 | 2 listings, 14 `git worktree list`           |
| `runDerivedLocusStateProbe`              |     17 | 14 lookups                                   |
| `runIdentityScopedWorktreeRoster`        |     15 | 14 lookups                                   |
| `planScratchReconcile`                   |     14 | 9 lookups, 5 reads                           |
| `readPausedWork`                         |      7 | 2 listings, 5 `git worktree list`            |
| Batch readers, caller not recorded       |    504 | one `cat-file --batch` an operation          |

- **The pull's two figures are one count cut two ways.** Its own 222 starts are 205 `readSyncRefs` captures, 3 other
  ref listings, 9 `merge-base`, 2 `update-ref`, 2 `git --version` and the `fetch`. The other 26 under its root are the
  projection refresh it starts (`syncAndNotify`, `flushProjectionFanOut`): 24 of the 28 `findTrackedStateRoots`
  starts, one `git worktree list` and one `log`.
- **What `git-read-reuse` takes.** Its phase 1 batches the first two caller rows: about 1,170 of the 1,995 starts
  here, and about 9.7 of the 21 s by the spans those loops occupy. In the primary there is no alias loop, so it takes
  about 350 of 521 starts.
- **What remains, estimated from this one traced run and to be re-measured at its landing:** about 820 starts and
  10 s or more in a work-unit checkout, and about 170 starts in the primary. Session start stays several times over
  2 s after `git-read-reuse` lands, whatever its Windows re-measure says.
- **Repeated whole-store reads.** `listLifecycleIndex` runs eight times in one session start, from
  `deriveStoreInFlight`, `findMarkerlessWorkUnitCheckouts`, `readPausedWork`, `runStaleWorktreeSweep` and the current
  unit's reconcile, and each run takes its own tip listing and decodes the listing again. Fourteen
  `readClaimedWorkUnit` lookups run, each with its own tip listing.
- **The pull is not a read.** `mergeRefSets` calls `mergeCapturedSyncRef` for every incoming ref, and each call takes
  `withRefLocks` and a `readSyncRefs` capture before it finds the ref unchanged. A pull that changes nothing takes one
  lock and one capture per ref, 197 here. In the traced run the pull occupied 1.6 s of the 21 s, and no other probe
  read `refs/arc/` before it ended.
- **Two remote round trips are a fixed 0.55 s of a 2 s bar:** the pull's `fetch` (0.28 s) and the code remote's
  `ls-remote --heads` under `readRemoteHeadSnapshot` (0.27 s).

#### Where the 1 s commands spend their starts

Git's trace of one settled run each in this unit's checkout at `a6cb1bece0`, grouped by what each start is:

| Command                | Starts | Tip listings | Batch readers | `arc.identity` | Tracked-state checks | Other               |
| ---------------------- | -----: | -----------: | ------------: | -------------: | -------------------: | ------------------- |
| `arc inbox personal`   |     19 |            3 |             3 |              4 |                    6 | 3                   |
| `arc status --json`    |     44 |            6 |            12 |              2 |                    8 | 16, 7 of them notes |
| `arc status --project` |     86 |           65 |             5 |              1 |                    6 | 9                   |
| `arc locus`            |    112 |           26 |            55 |             19 |                    6 | 6                   |

- **`arc status --project`:** 60 of its tip listings sit under `StoreDependencyResolver.resolveName`, one lookup
  for each dependency name.
- **`arc locus`:** its batch readers are one an operation; 14 lookups are `readClaimedWorkUnit`'s, one for every
  checkout it reads, and each operation resolves `arc.identity` again.
- **`arc status`:** no loop. Seven starts read `refs/notes/arc/user/`, one of them an `ls-remote` round trip; that
  code leaves with `cutover-notes-removal`.
- **Every command checks for tracked state three times** (`findTrackedStateRoots`, two starts each): at the start
  hook, at the store's first operation, and once more.
- **A command start that finds pending edits is slower.** The first `arc status --project` after an edit to a
  projected file wrote the edit back and ran a fan-out: 137 starts and 3.1 s against 86 and 2.2 s, with 26
  tracked-state checks, 20 of them the fan-out's visits.

Each is the same shape as session start at a smaller size: one store operation an item, each with its own listing,
reader and identity read.

#### Growth with the store

`git-read-reuse`'s session-start fixtures (its § 5.5: one checkout, no remote, 20 and 200 work units, a quarter renamed
and a quarter abandoned or decomposed) timed at `a6cb1bece0`, three runs each, at load 2.1–2.5 for the first column
and 7.9–8.7 for the second:

| Command                            | 20 units          | 200 units             |
| ---------------------------------- | ----------------- | --------------------- |
| `arc status --session-init --json` | 1.1 s, 212 starts | 3.7–5.2 s, 842 starts |
| `arc status --project --json`      | 0.43 s, 25        | 0.62–0.66 s, 25       |
| `arc status --json`                | 0.50 s, 44        | 0.60–0.67 s, 44       |
| `arc locus`                        | 0.50 s, 34        | 0.57–0.61 s, 34       |

- **Session start grows with every unit the project has ever had:** about 3.5 Git starts a unit, and 9–15 ms a unit
  depending on load. The 200-unit run took 3.7–5.2 s at load 7.9, 2.7–3.2 s at load 5.9 on a copy of the fixture
  (§ Evidence from the prototypes, the first, level 0) and 2.6 s under a profiler on a quiet machine. Most of the
  starts are `readTerminalReferenceAliases`' history walks, one per unit with a rename, abandon or decompose
  transition, in each of two probes; `git-read-reuse` counts them and leaves them.
- **Reads grow even where their starts do not.** `arc status --project` takes the same 25 starts at both sizes and 0.2 s
  longer: about 1 ms a unit of decoding. At that slope it would pass 1 s at roughly 500–600 units. Both figures are
  estimates: the two runs were under different load, and the fixtures grew live and ended units together (decision 60).
- **Measured since, on 500- and 2,000-unit fixtures** (§ Evidence from the prototypes): unswitched, each ended unit
  with a transition record costs session start about ten Git starts and 30 ms, and 2,000 units took 22 minutes.
- So a bar stated at one store size hides the slope. A project that keeps its history needs a command's cost to
  follow what is active (the current unit, open checkouts, the person's own references), not everything recorded.
- The fixture's units are small planned stubs; real units carry larger records, so the real slope is at least this.
- **A first cost model,** from CPU profiles of those runs on a quiet machine (session start 2.6 s at 200 units,
  `arc status --project` 0.41 s at 20 units and 0.51 s at 200):
    - a fixed 0.2 s to load the CLI before any command work;
    - 1 ms a Git start in Node's `spawn` on the fixture and 3 ms in this repository, where the process is larger;
    - 0.25–0.5 ms a unit each time a listing is decoded in full (`listCapturedRecords`, `decodeCapturedRef`).

  One full decode of 2,000 units is therefore 0.5–1 s, most of a 1 s bar. Holding the bar at that size needs the reads
  sized by need (D), not only fewer starts.

#### The change window

`store.changes` answers what changed between two store versions. For each ref that moved, `collectChangeEvents`
gathers every record the ref held at any revision in the window (`changeWindowReferences`), and
`recordWindowStates` then calls `historicalState` for each of those records at each revision. Each call parses that
revision's metadata again (`stateMetadata`, `parseRefMetadata`), so a window costs revisions times records parses.
Three callers reach it on the bar's paths:

- **Session start's freshness note.** `compileStateFreshness`, under `arc agenda session-init`, asks for every
  change since the meta's `State at Handoff`. `arc status --session-init` does not run it: its profile has no time
  in `historicalState`. A profile of the agenda in this checkout, 244 changes after the handoff and taken at load
  18–20, has 38% of its samples in `recordWindowStates`, 95% of those parsing metadata; the timed difference is the
  32 s above. The cost rises with every store write, by any session, until this unit's next handoff.
- **Command start's catch-up.** `refreshProjectionRoot` asks for the changes since the checkout's projection was
  last laid. On the 2,000-unit fixture (§ Evidence from the prototypes), whose checkout was 1,500 store commits
  behind its store, the unswitched `arc status --session-init` took 22 minutes, and 1,020 s of its 1,334 s of CPU
  were this walk. The projection's lease then expired, since the work left no turn for its renewal, and the command
  ran with projection disabled, so the next command pays the same again.
- **The fan-out.** `changesUnreachable` asks for the window from each sibling's projected state to the round's
  version. Its cost is inside the fan-out figures below and is not separated.

The catch-up case was captured on 2026-12-04 (personal inbox `7f8cad9b`), from a checkout left at the 2026-11-30
migration state whose first command held a core for 436 s and lost its lease; six more checkouts sit at that state.
Its three parts are a linear replay, an automatic rebuild past a threshold, and a rebuild on request. `primary.ARC`
takes the first as the Errand `store-replay-linear` (3:11 pm CT 2026-12-08, relayed by `project-manager.ARC`).

The same repeat shows in a point read: `readPointMetadata` parses the registry's whole metadata for each read of a
lineage record, and that blob grows with every ended unit (12 KB at 50 ended units, 62 KB at 350).

#### Write fan-out

From the `write-fan-out-attribution` Errand, whose fix (`5e1de017f7`) landed in #1475 (`248d82c6d2`), after the
baseline above was taken at `a6cb1bece0`:

- A one-record save's fan-out measured 649–696 ms, about 450 ms of it the claiming checkout re-planning from a
  whole-inventory read. With the fix it measured 254–309 ms, inside the 750 ms bar.
- A meta write in an 18-checkout replica measured 1,033–1,095 ms before and 661–717 ms with the fix.
- What is left grows with checkouts: each current sibling costs 20–33 ms, 7–13 ms of it a tracked-state check
  (`findTrackedStateRoots`) that runs on every visit. The write side of the bar is therefore keeping fan-out under
  750 ms as current checkouts increase, which the latency check measures. The personal inbox capture `66d98e09`
  proposes skipping that check while a sibling's `HEAD` has not moved.
- View selection's two listings at one version (`work-item/meta` and `work-item/record`) each capture the same
  177-ref snapshot, about 130 ms apiece and serialized on the batch reader, before 115–190 ms of listing each.
- `6721746c`'s "1.48 s median" is the advisory's recorded nine-sample median (`projectionTripwires`) from writes made
  with more checkouts registered, not a measured write.
- **Under concurrent sessions the fan-out is far over its budget.** With sixteen sessions live on 2026-12-08, the
  same advisory reported medians of 959 ms and 1,006 ms in two unit checkouts at about 3:16 pm CT and 2,714 ms in
  the primary at 3:28 pm, where one record's fan-out had measured 254–309 ms at noon. The cause is not separated:
  processor contention, other sessions' rounds visiting the same checkouts, or both. Session start showed the same
  sensitivity, about 2.5 times slower at load 18–20 than at load 3.

#### Store-suite cost (this unit's first charter)

- _Observation:_ `store-operation-git-access` gives every public store call one operation scope: a shared object
  reader per bound repository, and the parsed answers of its configuration and remote-transport lookup functions
  remembered within the call (one operation is one public call). Its first prototype (2026-10-29, at `f0606e2db`),
  which shared within a call with no refresh rules, cut the four sync-heavy store files' processes by 22–27%; the
  second (at `10d222dd6`), which implements the spec's refresh rules, by 14–25%. What repeats across calls remains:
  in those four files under the first prototype, `config`, `remote` and `ls-remote --get-url` still made 14,652 of
  89,905 processes (16%) and `cat-file` 4,104 (5%), against roughly 15% of store file time. The store suites now run
  on six shards (`9c3616655`), so that is about 1–1.3 min per store job, where four shards made it 1.5–2 min.
  Evidence: `spec-store-operation-git-access.md` § Prototype evidence and § Alternatives & Rationale (operation
  boundary); raw logs (`proto-origins/`) kept outside the repository.
- _Measured 2026-12-07 by `git-read-reuse`:_ in the store suites, identical configuration and remote reads that the
  shipped per-call scope does not already share are 1.8% of `store-ref-follow-copy-handoff`'s starts, 1.5% of
  `store-ref-copy-journal-exits`', and 8.2% of `store-ref-withdraw-entry-inverse`'s without `arc.identity`. The trace
  recorded no public-call or lock boundary, so the figure includes reads a held lock requires fresh.
- _The goal there_ is a green `main` without raised time limits: about 129 store-suite timeouts a night remained on
  hosted Windows (CI run `47789551373`) once the import suites left.
- _Hosted Windows runs the store files at 4–12 times their Linux time._ Against the Linux duration input of CI run
  `41226101032`, three hosted Windows runs (`41168089588`, `41226101032`, `41230108485`) took 1,280–1,898 s against
  155 s for the separate-layout sync conformance file (8–12 times), 1,238–1,492 s against 155 s for records (8–10
  times) and 985–1,688 s against 266 s for reads (4–6 times). macOS took 175–339 s (1–2 times). The cause is not
  measured. One conformance file bounds the hosted Windows pair's wall time, about 31–33 min on six shards.

### Evidence from the prototypes

Throwaway builds in a scratch clone at `a6cb1bece0`, behind a switch, run only on copies of fixtures and never in a
real checkout (decisions 8, 12 and 23). The fixtures are `git-read-reuse`'s two session-start fixtures (20 and 200
units, one checkout, no remote) and two grown from the larger: 500 units, and 2,000 units.

#### The first: one tip listing and one reader

A throwaway prototype of A (decision 8), built in a scratch clone at `a6cb1bece0` behind a switch and run only on
copies of `git-read-reuse`'s two session-start fixtures (one checkout, no remote). Level 1 shares one operation scope
and batch reader across a backend's read operations; level 2 also takes the tip listing once; level 3 also reuses
decoded listings and the lookup capture. Mutating and sync operations close the shared reader and drop what was
remembered, and `revalidateLifecycleRecords` takes one fresh listing of its own. Session start's output equals the
unswitched run's at every level on both fixtures. Three runs each, at load 5.5–5.9:

| Fixture   | Level 0            | Level 1     | Level 2     | Level 3     |
| --------- | ------------------ | ----------- | ----------- | ----------- |
| 20 units  | 215 starts, 0.93 s | 139, 0.79 s | 71, 0.72 s  | 71, 0.66 s  |
| 200 units | 845 starts, 2.76 s | 454, 2.04 s | 251, 1.62 s | 251, 1.56 s |

- **A does what § Where session start would land expected.** One tip listing and one reader take session start from
  845 starts to 251 at 200 units, and from 2.8 s to 1.6 s.
- **What remains is the history walks and a fixed 51.** Of the 251 starts, 200 are `rev-list` under
  `readTerminalReferenceAliases` (`readHistoricalGraph`), two for each unit with a transition; at 20 units they are 20
  of 71. With those read as one batch, session start's starts would not depend on the store's size on this fixture.
- **Time still grows with the store after the starts stop growing.** At level 3 the profile's decoding
  (`decodeCapturedRef`, `parseRefMetadata`, `lookupCapturedRefTrees`' matching, schema parsing) takes about
  0.2–0.3 s more at 200 units than at 20: 1–1.5 ms a unit, or 2–3 s at 2,000 units. A alone does not hold the bar at
  ten times the store; D is required for it, as the cost model predicted.
- **Level 3's effect on time is unresolved.** It removed no starts. Its three runs (1.52–1.70 s) overlap level 2's
  (1.58–1.72 s), and the builder's own medians put it slower than level 2 (2.03 s against 1.56 s). Results are
  returned by reference, so the prototype cloned each one it handed out, but the level-3 profile holds about 1 ms in
  `structuredClone`, so the clone is not what the time went to.
- **Limits.** The fixtures have one checkout, no remote, small records, and exercise neither archived lookups nor a
  read after the command's own write. The prototype resolved the configured identity inside each operation as today,
  so it says nothing about sharing `arc.identity`. It was not run against a real repository, so the figures for this
  repository in § Where session start would land remain estimates. A measurement at this repository's shape needs the
  check's own fixture, with twenty checkouts.

What a real design has to answer, from building it:

- A reader shared across operations must not keep the finished command alive; the prototype dereferenced the
  reader's process and pipes while idle.
- The session sat in the read coordinator of one backend instance (`createRefReadCoordinator`). A command that
  composes several stores gets several sessions unless the command itself holds one.
- `readUidRefRecord` reads a unit's ref by name without a tip listing, so pinning revalidation to one fresh listing
  meant passing that listing into the UID path.
- Decoded results need to be immutable, or cheap to copy, before they can be shared.
- `readCapturedLookupTrees`' module cache holds one capture a checkout, so two identities or a saved-state read evict
  each other.
- The nested store path (`RefOperationScope.wrapStore`) was left on independent operations.

#### The second: reads sized by need

Level 4 (decision 12) adds the three reads sized by need to level 3 in the same scratch clone, with two counters:
calls to `decodeRecord`, and metadata blobs parsed (`parseRefMetadata`). A third fixture, 500 units, is the 200-unit
fixture plus 300 abandoned units, 60 of them renamed first: the same live state, and seven times the ended units
that carry a transition record (350 against 50). Each figure is from fresh copies after one warm-up run, three runs
each. The counts were identical in every run, and each command's output equals the unswitched run's at every level
on both fixtures once checkout paths are set aside. Session start:

| Fixture   | Measure         | Unswitched         | Level 3                | Level 4 |
| --------- | --------------- | ------------------ | ---------------------- | ------- |
| 200 units | Git starts      | 842                | 248                    | 47      |
|           | Time            | 2.5 s              | 1.45 s                 | 0.85 s  |
|           | Records decoded | 1,818              | 1,818                  | 1,221   |
|           | Metadata parsed | 3,190              | 3,190                  | 2,350   |
| 500 units | Git starts      | 3,902              | 1,448                  | 47      |
|           | Time            | 11–13 s (load 2–4) | 7.8–9.4 s (load 11–12) | 1.51 s  |
|           | Records decoded | 2,718              | 2,718                  | 2,121   |
|           | Metadata parsed | 6,730              | 6,730                  | 2,650   |

Times without a load figure were taken at load 1–4 and repeated within 0.04 s. The three 1 s commands took 19, 31
and 21 starts (`arc status --project`, `arc status`, `arc locus`) at levels 3 and 4 on both fixtures, against 25,
44 and 34 unswitched, in 0.42–0.50 s; their decoded records did not change with the fixture.

- **Unswitched, each ended unit costs session start about ten Git starts and 30 ms.** 300 more ended units added
  3,060 starts and 8.6 s. The history walks are most of it.
- **Level 4 makes starts independent of ended units:** 47 at both sizes.
- **Former names agree.** On the 500-unit fixture, `readTerminalReferenceAliases`' history walks and the registry's
  `lineageFormerSlugs` give the same former names for all 350 lineage records, 70 of which have one. This covers a
  unit renamed by `arc rename` and then abandoned. It does not cover an entry written by a sync merge or by a
  decompose.
- **Time still grows with ended units: 0.66 s for 300, or 2.2 ms each.** The level-4 profiles put 360 ms of it in
  `readPointMetadata`: a point read of a lineage record parses the registry's whole metadata (`parseRefMetadata`),
  and that blob grew from 12 KB to 62 KB. The reads are `revalidateLifecycleRecords`'. For the user-reference
  report, `acquireStoreUserReferenceAuthority` lists every work unit's meta and every lineage record, and
  `createStoreUserReferencePrepareContext` then reads each of them again. Session start uses that preparation's
  transitions and surfaces only; the write it would guard belongs to `arc user reconcile-references --apply`, which
  revalidates again under its own lock (`runPreparedUserReferenceReconcile`).
- **Records decoded still grows: 900 more for 300 ended units, three each.** Decision 6's equality at two store
  sizes therefore does not hold for records decoded under this design. It holds for starts.
- **Placement before content saved less than expected.** To keep every listing diagnostic, the prototype still
  validates an excluded record's content and skips only its version digest and the returned record. Skipping the
  parse needs validation facts kept with the blob.
- **Archive metadata on demand was not built.** `captureArchivedFolders` needs every folder's parsed metadata:
  `latestArchivedFolders` picks the latest valid folder for an owner, a malformed later folder must be diagnosed,
  and any unreadable folder can refuse a lookup (`lookupSkippedRefusal`). Names from folder paths would also lack
  former names.

**At 2,000 units.** The third fixture is the 500-unit one plus 1,500 completed units written through the store library
into eight archive quarters, so its refs have this repository's shape: 8 archive refs of about 188 folders and one
`refs/arc/history/work/` ref for each ended unit. Its checkout's projection was 1,500 store commits behind, so these
runs skip projection (`--skip-projection`). Level 5 is level 4 without the user-reference preparation's
`revalidateLifecycleRecords`. Session start, three runs each at load 1–2, output identical at levels 4 and 5 and to the
unswitched run on every fixture (at 2,000 units the unswitched run is the one completed 22-minute run, which differs
only in checkout paths):

| Level                     | 200 units         | 500 units             | 2,000 units           |
| ------------------------- | ----------------- | --------------------- | --------------------- |
| Unswitched, projection on | 2.5 s, 842 starts | 11–13 s, 3,902 starts | 22 min, 23,351 starts |
| Level 4                   | 0.83 s, 41 starts | 1.45 s, 41 starts     | 28–30 s, 41 starts    |
| Level 4, records decoded  | 1,221             | 2,121                 | 12,621                |
| Level 5                   | 0.71 s, 40 starts | 0.81 s, 40 starts     | 2.55 s, 40 starts     |
| Level 5, records decoded  | 1,019             | 1,619                 | 10,619                |

At level 4 the three 1 s commands took 0.74–0.83 s at 2,000 units against 0.40–0.44 s at 200, with 14, 27 and 16
starts at every size. `arc status --project` decoded 1,700 records against 200, and `arc locus` 1,653 against 153:
each decodes every archived unit once.

- **Starts are independent of the store's size** at levels 4 and 5, on all three fixtures.
- **Revalidation is what breaks the bar.** At level 4 it re-reads all 2,000 acquired records one at a time, and a
  read of an archived record locates it by scanning the archive (`readArchivedRecord`, `archiveOwnerTrees`,
  `enumerateRefTrees`), so the cost grows with the square of archived units: 18 ms a unit here. Without it, 300
  more ended units cost 0.09 s instead of 0.66 s.
- **Level 5 still misses the bar at 2,000 units, by 0.55 s.** Its profile is decoding: each archived unit is
  decoded six times, once a listing (`decodeArchivedListing` 0.74 s, `decodeRecord` 0.46 s,
  `captureArchivedFolders` 0.34 s, the prototype's `validateExcludedRecord` 0.23 s). Its decoded-listing reuse does not
  reach these listings. Decoded once a command, at the 0.25 ms a unit the 1 s commands show, session start would
  be about 1.2–1.4 s at 2,000 units. That is a projection, not a measurement.
- **The unswitched build does not survive this size,** and most of its 22 minutes is command start, not session
  start (§ The change window).

What a real design has to answer, from building it:

- When the registry's former-name evidence is complete, across legacy, imported, synchronized and retired
  generations, and how a known empty set differs from missing evidence. The history walk can refuse where history
  is unavailable, malformed or disputed; the registry read has no such refusal yet.
- A lineage record's version covers its own blob, not its owner's entry in `lineageFormerSlugs`, so a change to the
  former names alone moves no version a guard compares.
- Skipping the parse of excluded content needs validation facts tied to immutable blobs, the decoder, the owner,
  the placement and the conflict evidence.
- The name index belongs to the exact set of captured trees, and has to be dropped across ref moves, a fetch,
  prepared overlays and saved states.

#### The third: one decode a unit, one parse a blob

Level 6 (decision 23) adds decisions 21 and 22 to level 5, kept for the life of the process: a parsed metadata blob
by object ID; a record's parsed content by blob; and a built record answer, a validated excluded record, a decoded
archived folder and a historical record state, each by every input it is computed from. Runs skip projection as
above. Two sets of three runs each, the builder's at load 2.2 and a second at load 3.3: the counts were identical
in both, and every command's output is identical to level 5's on all three fixtures. Session start, 40 starts in
every cell:

| Measure                        | 200 units   | 500 units   | 2,000 units |
| ------------------------------ | ----------- | ----------- | ----------- |
| Level 5, time                  | 0.69–0.72 s | 0.80–0.82 s | 2.53–2.67 s |
| Level 5, record answers built  | 1,019       | 1,619       | 10,619      |
| Level 5, metadata blobs parsed | 2,148       | 2,148       | 24,648      |
| Level 6, time                  | 0.61–0.63 s | 0.72–0.73 s | 1.74–1.90 s |
| Level 6, record answers built  | 406         | 1,006       | 4,006       |
| Level 6, metadata blobs parsed | 177         | 177         | 1,677       |

Level 6's times at 200 and 500 units are the first set's; the second ranged 0.65–1.13 s and 0.78–0.87 s.

- **The reads fit inside 2 s at 2,000 units on this fixture, by 0.1–0.26 s,** which is within the spread these
  runs show.
- **That is not the bar.** The command run is `arc status --session-init` with projection skipped, in one checkout
  with no remote. Decisions 1 and 2 bind `arc agenda session-init` with the pull's local work, at 20 checkouts. No
  prototype ran the agenda, a pull, a fan-out or a write, and no fixture's current unit has a handoff baseline. So
  whether session start holds 2 s at 2,000 units is not shown. What is shown is that its reads take 40 starts at
  every size and 1.7–1.9 s at that one.
- **What still grows.** Session start gains 0.32 ms for each ended unit with a transition record and 0.68 ms for each
  archived unit. It builds two record answers a unit and then serves kept results again 29,560 times at 2,000 units
  against 1,060 at 500 (records, excluded validations, folders and historical states counted together), building each
  result's whole key each time. The 1 s commands, which ask once, gain 0.2–0.25 ms a unit: 0.71–0.85 s at 2,000 units
  against 0.39–0.42 s at 200, where level 5 took 0.73–0.84 s. A listing decoded once a snapshot and handed to each
  asker, in place of answers rebuilt record by record, is where a build finds the difference. The 1.2–1.4 s projected
  for that stays a projection.
- **The change window's walk is cheap.** With projection on, a first `arc status` in the 2,000-unit checkout took
  113 s against the unswitched build's 22 minutes, kept its lease, and left the next command at 0.74 s and 31
  starts. Under a profiler `recordWindowStates` took 5 s where it had taken 1,020 s: 1,676 metadata blobs parsed
  and 544,140 parses served again. It still asks for every record at every revision; each ask now costs little.
- **A long catch-up is still long.** What remains of the 113 s is the refresh laying 1,500 changed archived units.
  The profiled run (161 s, at load 5–18) made 3,753 Git starts (2,201 `log`, 1,508 `config`), waited 53 s on Git,
  and scanned the archive for each read (`enumerateRefTrees` 16 s, `archiveOwnerTrees` 7 s, `readArchivedRecord`
  5 s). The process peaked at 574 MB.

What a real design has to answer, from building it:

- The holder. The prototype's maps live as long as the process and are never dropped, which A rules out, and a
  long window keeps a great deal (the 574 MB above).
- A kept record answer is right only while its key names everything `checkRecord` reads: the blob, the full
  reference, the kind's parser and projection, the metadata, the stored path, the conflict references, the
  placement and the decode options. Parsed content keyed by its blob alone, with a listing reused whole, has no
  such list to keep complete.
- Shared results have to be immutable. The prototype froze them, and three write paths that edit parsed metadata
  then needed their own copy.
- A custom record parser whose result is not plain data cannot have it shared.
- A long CPU section holds up the projection lease's renewal whatever is kept.

### Where commands would land

#### Where session start would land (estimates)

In a checkout holding a current unit, at 20 checkouts and about 200 live records. Every row after the first is an
estimate from one traced run. The prototypes confirm the mechanisms on fixtures; the rows for this repository stay
estimates until the check's fixture can measure them. The table is `arc status --session-init`:
`arc agenda session-init` adds the freshness note's change window (§ The change window), which no row counts.

| Step                                                                         | Starts left | Time      |
| ---------------------------------------------------------------------------- | ----------: | --------- |
| Today, at `a6cb1bece0`                                                       |       1,995 | 22.5 s    |
| After `git-read-reuse`'s phase 1                                             |        ~820 | 10–12 s   |
| One tip capture and one reader for the other store operations (A)            |        ~370 |           |
| History walks read as one batch (D)                                          |        ~275 |           |
| The pull skips refs whose tips match                                         |         ~75 |           |
| One checkout observation for `holders`' callers (19 of the 23 scans)         |         ~56 |           |
| Errand `66d98e09`, outside this unit: no check on a sibling's unmoved `HEAD` |         ~33 | 0.8–1.0 s |

- The last row's time is the 0.2 s floor, about 33 starts, one decode of about 200 units, and the probes' own work.
  The two remote round trips add 0.55 s here, outside the bar as decided.
- One cost this table does not remove: matching each alias candidate against the lookup capture
  (`lookupCapturedRefTrees`) took 1.3 s in process for about 820 candidates, and batching the listing does not change
  it. Whether `lookupSlugs` matches through a name index built once is `git-read-reuse`'s build, measured at its
  landing; if it does not, the name index is the first read sized by need here.

#### Where the 1 s commands would land (estimates)

Starts are from the settled traces above; `git-read-reuse` takes nothing off these commands. The time column is an
estimate, not a measurement: each command's time today past the CLI's 0.2 s start, divided by its starts (14 ms a
start for `arc inbox`, 22–25 ms for the others), applied to the starts left. It assumes in-process work falls with
the starts. The first prototype could not test that: its fixtures have one checkout and no dependency edges, so
these loops do not run there (its counts fell from 28 to 22, 47 to 34 and 37 to 24 starts for
`arc status --project`, `arc status` and `arc locus`). The check's fixture measures these.

| Command                | Today          |   A | Identity by composition | Notes code gone | Left | Estimated | Bar |
| ---------------------- | -------------- | --: | ----------------------: | --------------: | ---: | --------- | --- |
| `arc inbox personal`   | 19, 0.47 s     |  −4 |                      −3 |               — |   12 | 0.4 s     | 1 s |
| `arc status --json`    | 44, 1.16 s     | −16 |                      −1 |              −7 |   20 | 0.6 s     | 1 s |
| `arc status --project` | 86, 2.1–2.2 s  | −68 |                       — |               — |   18 | 0.6 s     | 1 s |
| `arc locus`            | 112, 2.9–4.1 s | −79 |                     −18 |               — |   15 | 0.6 s     | 1 s |

Column A is one tip listing and one reader for the command. The tracked-state checks, six or eight starts of each
row's remainder, stay as they are (§ Command start and fan-out).

### The earlier consolidation's record

- **Resolved:** the measured baseline and its attribution; the bar, its coverage and the commands it binds; the
  direction (a command-held read session with reads sized by need, an index later); what stays live; the check, its
  counts, fixture, placement and override; the go/no-go and the tail's rule as numbers; the boundary; every inbound
  entry; and, by prototype, that starts become independent of the store's size while decoding still grows with it,
  and that the change window's repeated parse is what the freshness note and a long catch-up pay; and what a
  unit's session start reports.
- **Open:** § Open.
- **Dropped in this consolidation, deliberately:** the sketch of a scope shared across public store calls (two
  shapes, reader lifetime rules, the configuration-write problem), closed by decision 17 and recorded in
  `spec-store-operation-git-access.md`; the estimate of what the reads sized by need would cost at 2,000 units,
  replaced by the second prototype's measurement; names read from tree paths without parsing metadata, which that
  prototype found the archive's rules do not allow; and the widened conflict window of a revalidation that read live
  after a snapshot, which decision 20 removes at session start.
- **Next:** an integrating rewrite so § Design states decisions 46 to 63, then readiness again and the offer of a fresh
  review loop. Both loops' records are in the unit's notes.

## Create-spec

### Decisions at the spec's entry (74 to 77)

Decided by the Owner on 2026-12-09 between 7:35 and 7:55 am CT, as recommended unless quoted.

74. **The boundary stays one work unit.** The size marks were shown: a draft of 1,073 lines and a forecast of about
    6,000 to 10,000 changed lines with tests, before the tail. The Owner: "I lean one WU with chunked review if needed,
    but we can re-evaluate later if needed". The tail stays in it, reviewed as its own chunk.
75. **The Windows probes run on a portable Git for Windows 2.53.0,** unpacked into a temporary folder on the desktop and
    deleted after the run, since the desktop's own Git is 2.56.0.windows.2.
76. **A retained ref-update process's configuration.** Accepted within one store call, as a stated limit: the same
    configuration staleness the store's per-call scope already accepts for remembered configuration answers. The
    session also closes whenever the call's own Git command changes configuration.
77. **Admission of each transaction in a ref-update session** follows `bindDeadline`'s rule, as `updateRefTransaction`
    is admitted today: allowed while the signal is live, past the clock end included.

### The landing re-measure (2026-12-09, at `6ba21605e7`)

Counted on Linux with `git-read-reuse`'s counter, extended to record the operation scope's store-directory events. Each
file's Git starts from the counter's spawn rows equal its top-level processes in Git's own trace (12,051 and 10,841 for
the first two files).

| File                                       | Starts | Ref transactions | Removable     | Reusable sync-ref captures |
| ------------------------------------------ | ------ | ---------------- | ------------- | -------------------------- |
| `store-ref-follow-copy-handoff.test.ts`    | 12,051 | 1,586 (13.2%)    | 1,362 (11.3%) | 417 (3.5%)                 |
| `store-ref-copy-journal-exits.test.ts`     | 10,841 | 1,489 (13.7%)    | 1,273 (11.7%) | 356–389 (3.3–3.6%)         |
| `store-ref-withdraw-entry-inverse.test.ts` | 33,727 | 2,854 (8.5%)     | 1,934 (5.7%)  | 887–1,981 (2.6–5.9%)       |

- A transaction is removable when it follows another in the same public store call and the same repository with no
  failed transaction, store-directory event or end of call between. No transaction ran outside a store call, none
  failed, and none overlapped another in its call.
- A capture is reusable when an identical one ran earlier in the same call with no ref-moving Git command between and no
  store lock taken in that call since. The rows record acquisitions and not releases, so the lower figure applies the
  lock rule conservatively and the higher one ignores it.
- **The ref-update session clears its count:** two of three files at or above 10%. **Capture reuse is dropped:** no file
  that clears the session's count reaches a further 5%, even ignoring the lock rule.

### The Windows probes (2026-12-09)

Run on the desktop's Windows side through `arc-offload --runner desktop-windows`, with Git 2.53.0.windows.1, on both the
files and reftable ref formats. All six passed, and the portable Git was deleted after the run. The same probes passed
on Linux with Git 2.55.0.

- **One session, other writers.** A second transaction in one retained `update-ref --stdin` process saw another
  process's ref write and a `pack-refs --all`, and committed against them. A third transaction with a stale expected
  value ended the session with exit 128. Replies (`start: ok`, `prepare: ok`, `commit: ok`) arrived line by line over
  the pipes.
- **Hook configuration.** After `core.hooksPath` changed between two transactions, the retained process committed through
  the old hook, and a fresh process was refused by the new one.
- **The empty refmap.** A fetch of an exact commit with a configured refspec mapping that commit to `refs/replace/<id>`
  wrote that ref. With `--refmap=` it wrote no ref under `refs/replace/` or `refs/arc/`, still fetched the commit, and
  still updated tags under `tagOpt = --tags`.

The counter, the probes and their logs are kept in this unit's run folder under `remeasure/`.

### After the spec's first write (2026-12-09)

**The ref-update session's configuration rule, recounted.** Decision 76 was put as "the same staleness the operation
scope already accepts". That premise was inexact: `RefOperationScope.remember` reuses an answer only when it began after
the newest lock the scope holds, and a transaction hook is write admission, which ADR-043's staleness rules for read
answers do not cover. A closure at each lock acquisition would match `remember`'s rule, but nothing that changes
`core.hooksPath` takes a lock the scope sees (ARC sets it only in `configureGitIntegration`, with a plain `git config`),
so it buys symmetry, not protection. The spec keeps decision 76's closure (the call's own configuration-changing
command) and states the hook-path limit as its own; re-confirming decision 76 on that footing is a Gate 1 question.
Recounted on the same recorded rows with `removable.mjs` (`--config`, `--lock`; the rows record lock acquisitions, not
releases, so the lock figures are a floor):

| File                               | Starts | First rule    | With the configuration closure (spec) | Also closing at each lock | Locks | Configuration changes |
| ---------------------------------- | ------ | ------------- | ------------------------------------- | ------------------------- | ----- | --------------------- |
| `store-ref-follow-copy-handoff`    | 12,051 | 1,362 (11.3%) | 1,320 (11.0%)                         | 1,288 (10.7%)             | 324   | 369                   |
| `store-ref-copy-journal-exits`     | 10,841 | 1,273 (11.7%) | 1,249 (11.5%)                         | 1,196 (11.0%)             | 372   | 341                   |
| `store-ref-withdraw-entry-inverse` | 33,727 | 1,934 (5.7%)  | 1,934 (5.7%)                          | 1,118 (3.3%)              | 7,210 | 1,564                 |

Under every variant two of three files clear the draft's 10%, so the session is still built. The figures
`draft-design.TSCH` received at 8:03 am CT were the first rule's; its decision does not depend on them.

**Decisions at Gate 1 (78 to 82).** The Owner, 2026-12-09, 8:30 am CT, on the five recommendations put at the first
Gate 1 stop: "ok, agreed, and yes to the review".

- **78.** Decision 76 stands on its corrected footing: the hook-path limit is its own (write admission), and the session
  closes only at the call's own configuration-changing command, not at each lock (11.0% and 11.5% removable).
- **79.** The store-suite goal is lower store-suite cost; green comes from the derived time limits.
- **80.** One new ADR records both the read session and the ref-update session, and supersedes ADR-043, restating the
  rules that still stand.
- **81.** View selection's shared load is dropped to the spec's Non-Goals and captured for later (personal `2c9b393d`,
  an Errand capture); the supplied checkout observation stays.
- **82.** The independent review pass runs: Codex on a disposable clone, cap 2 at Heavy.

**Agreements with other sessions while the spec was written.**

- `draft-design.FLR` (7:40 am CT): its format floor in `decodeRecord` does not conflict with the read session. The
  session keeps "absent" as an outcome like any other, and the floor also runs on the excluded-record validation that
  placement-before-decoding adds (spec § 3.2). A slug lookup can still resolve an older-format record's name to a
  reference a read finds absent, as today's lookup does.
- `primary.ARC` (7:55 am CT): an optional `limit` on `store.changes` with a recoverable `window-too-long` refusal, for
  the projection-rebuild Errand (personal `7f8cad9b`), does not collide. `limit` stays a field of `ChangesInput`, which
  the session's `changes` forwards whole; `compileStateFreshness` passes none; the check's long-idle checkout, 250
  commits behind, stays under the refresh's 500 (spec § 1.2). Its landing note for #1494 also records that namespace
  validation still parses metadata once per revision and that the end-window scan is synchronous (personal `ea0f10f0`).
- `draft-design.TSCH` (8:03 am CT): neither unit waits for the other. TSCH's derived limits make the store suites green
  on hosted Windows (114 store-suite timeouts at nightly `48270535003`); this unit's store-suite goal is lower cost, and
  TSCH's next scheduled re-derivation lowers the limits after the ref-update session lands.

**Capture IDs the spec leaves out** (the spec states their substance instead):

| ID         | Kind     | What it is                                 | Spec               |
| ---------- | -------- | ------------------------------------------ | ------------------ |
| `56c3c8fa` | inbound  | The ref-update session                     | § 8                |
| `6fc9f9d9` | inbound  | Sync-ref capture reuse within one call     | § Non-Goals        |
| `7086b310` | inbound  | One file's Windows timing beside the count | § Store-suite cost |
| `83957ea2` | inbound  | Configuration answers shared across calls  | § Non-Goals        |
| `65f7ae1d` | inbound  | A write epoch per repository               | § Non-Goals        |
| `915f593c` | inbound  | View selection's two listings              | § Non-Goals        |
| `7f8cad9b` | personal | The projection-rebuild Errand              | § 1.2, § Non-Goals |
| `d33a2488` | inbound  | The handoff probe in the bar and the check | § The bar, § 1.4   |
| `7d3f18f4` | personal | The handoff scan's own fix, an Errand      | § Non-Goals, § 9   |

**Parsers traced for "not kept".** `work-item/cut-map` decodes through `decodeCutMapContent` (a zod wrapper, then
`decodeCutMap`'s `CutMapSchema` output); `review/integration-boundary` through `decodeReviewIntegrationBoundary`
(`parseIntegrationBoundaryLocus` for format 1, `IntegrationBoundaryLocusV2Schema` for format 2). Neither schema file has
a transform, and their `Set`s live inside refinements, so both return plain values. The bounds table starts with no
kind named; the check names any it finds.

**Grounding status (author-run, partial).** Every backticked symbol and file the spec names exists at `1c28661657` (194
checked, none missing); existence is not behavior. Before the spec was written, three delegated slices re-grounded the
draft at `1c28661657` (draft lines 169–317 with 548–577, 318–498, and the rest), and their leads were verified at source
and applied: slice C finished its lines, while A and B reported themselves partial (their reports are recovered beside
the runs as `slice-a-report.recovered.md` and `slice-b-report.recovered.md`). The author re-traced, for the spec's new
text: the operation scope's lock and configuration rules, deadline admission, view selection's inventory read and the
snapshot listing, the compaction seed's store use, the hook-path setter, the session-start gates, `storeAtVersion`, the
session context, and the cut-map and integration-boundary parsers. Still untraced at `1c28661657`:

- the complete set of store writes session start's probes can reach (the writes inventory could not rule out `write`,
  `batch`, `push` or `maintain`), which is why a write through the handle ends the session rather than throwing;
- the call paths behind user-reference reconciliation and husk validation, and layout-move retention (§ 2.6, § 2.8);
- rename, import and sync provenance of former names, and the observation and set-guard edge cases (§ 4);
- the surface-scan exclusions behind § 5's known differences, and the checkout-claim and roster semantics;
- the e2e check's merge-gate mapping and any indirect Linux CI run of the timing files (§ 1.5, § 1.6);
- every former-name builder on the two-ended-unit cases (§ 4), and the agenda's rendering of the seeded output (§ 1.3).

The three delegated inventories (writes, reads and kinds) each reported themselves partial; the spec rests on none of
their claims of absence.

### Spec review

**Pass 1 of 2** (Owner, 2026-12-09, 8:30 am CT, decision 82): independent, headless Codex on a disposable clone at
`1c28661657`. Reviewed spec `38aa038e….md`, draft `7f7fbcec….md`; prompt `bd901708….md`, report `45b08ddc….md` in the
work unit's scratch `adversarial-review/`. The reviewed copies were kept on 2026-12-10, before the first edit; the spec
had not changed since launch. Returned 21 findings (reviewer: 1 critical, 13 major, 7 minor). Each was verified at
source by the primary: 1 critical, 12 major, 8 minor.

**Dispositions, approved whole** (Owner, 2026-12-10, 7:34 am CT: "yes, agreed"). All 21 are fixes in place, origin the
spec's own text. The approval also covers rewording § 3.2's example to the "older format" outcome, after
`draft-design.FLR` reported that its rule changed on 2026-12-09 at 9:45 am CT. It named no fix check and no second pass.

- New design: F3 (a pull through the handle ends the session), F5 (a location check at the session's end, and a move
  stops the whole command), F7 (a decode event), F10 (the projection-start event says replay or rebuild), F11 (the
  decode key), F12 (listed transition records are not parsed again).
- Local correction: F1 (critical: the once-per-key rule spans one session, not the run), F2, F4, F6, F8, F9, F13, and the
  minors F14 to F21. F14 was regraded from major: either checkout count works once stated.
- Shared causes: what counts as one parse or decode (F1, F7, F11, F12); when the session starts and ends (F3, F4, F5);
  completion evidence a degraded run also gives (F6, F10, F13); how each caller handles former names (F8, F9).

**Author grounding of the folds** (author-run, at `1c28661657`). Corrections made while carrying out the approved
actions:

1. F7, F11: the decode event and key also cover the other two decodes the session keeps, an excluded record's validation
   and an archived folder (`decodeArchiveFolder`). Without them, losing the folder cache would show in no count.
2. F11: the key also holds the stored path, which a diagnostic names, and the validation-only mode.
3. F1: a `history` or `changes` call's replay counts as outside the session. It keeps its own memo and parses some
   blobs again for each revision, so a correct build would otherwise fail the rule. § Non-Goals' line on the change
   window said once a window and is corrected.
4. F1, F7: G2 and SC3 now speak of one session and one key. A record read in two modes is decoded twice, from one parse.
5. F5: a session that a write or a pull ends early makes its location check before that write or pull.
6. F8: the kept fallbacks resolve a former name shaped like a UUID from the map, so the spec's stated loss of that case
   is gone.
7. F12: `queryUidDisposition` and the two fallbacks parse transition records again too, and take the same change.
8. F14: the long-idle case has its own copy of the fixture, so the 21 checkouts hold in the main one.

**Handoff probe, timed for inbound `d33a2488`** (2026-12-10, this checkout at `1c28661657`, load 2.4): `arc status
--session-handoff --json` took 7.8 to 8.3 s in three runs, with 207 Git starts and no pull.

**Decisions 83 and 84** (Owner, 2026-12-10, 7:44 am CT: "yes to both").

- **83. `arc status --session-handoff` joins the bar, at 2 s, and the check.** Inbound `d33a2488`, folded into § The bar,
  § 1.2 to § 1.4, § 2.2, § 2.3, § 9 and SC1. Every session runs it at handoff, and nothing would catch its next slowdown.
  Its scan's fix stays with Errand `7d3f18f4`, which lands before the bounds are set. A pull its history reads make goes
  through the context's sync port, so a pull through that port also ends an open session.
- **84. The fix check, round 1 since pass 1, runs,** after decision 83's text so that it is checked too.

**Fix check, round 1 since pass 1,** launched 7:46 am CT on 2026-12-10 (decision 84): headless Codex on a fresh
disposable clone at `1c28661657`. Checked spec `0a3cd996….md` against `38aa038e….md`; notes `bba8800c….md`, draft
unchanged; prompt `6615d791….md`. Supplied: both specs, the draft, the spec stage's record as pass 1 had it, pass 1's
report, the measurement records and an account of each change by locus, with no rationale.

Returned 7:59 am CT, report `9004478c….md`: 11 findings (reviewer: 8 major, 3 minor). Each was verified at source by the
primary: 3 major, 8 minor. Dispositions below.

**Its runner is `separation-failure`, so it does not count as the fix check unless the Owner accepts it.** The supplied
record of the spec stage (`create-spec-record.md`) carries the author's decisions and probe results. Pass 1 was given
the same record and labelled itself `independent`, naming the record in its verdict.

### The charter, and what has been cut since

Kept under the project's rule on cuts (Owner, 2026-12-10, 8:04 am CT, relayed by `project-manager.ARC`): only the Owner
changes a unit's purpose, problem and success signal, and an ask that cuts or narrows opens with them.

- **As first minted** (2026-10-30, `fb3999957e`). Purpose: "Share Git configuration answers and object readers across
  ref-store calls, beyond the per-call operation scope `store-operation-git-access` builds." Problem: in four sync-heavy
  store test files, repeated configuration and remote lookups were 16% of Git processes and object readers 5%, about 1
  to 1.3 minutes a store job. It stated no success signal. On 2026-12-07 the goal was set as a green `main` without
  raising timeouts (inbound `6f21615c`).
- **As changed** (Owner, 2026-12-08, 7:16 am CT: "1 2 and 3) yes, agreed"; inbound `6721746c`). This unit owns command
  speed: fold in `session-init-performance`, and add a command-latency gate, since nothing fails when a command gets
  slower. The bar: session start at most 2 s, other read commands at most 1 s, a write's fan-out within 750 ms.

| Cut or narrowed, each approved                                                                        | Decision | Where it went                                      |
| ----------------------------------------------------------------------------------------------------- | -------- | -------------------------------------------------- |
| Configuration answers and object readers shared across calls                                          | 17       | Closed, no home                                    |
| A green `main` as the store-suite goal, now lower cost                                                | 79       | `test-suite-contention-hardening`                  |
| "Other read commands", now the named ones                                                             | 2, 61    | No home                                            |
| 2 s held at 2,000 units, and decodes equal at both sizes                                              | 21, 27   | `query-cache`                                      |
| A guard on cost that grows with live units                                                            | 11, 60   | `query-cache`, inbound `f0f5c973`                  |
| A slowdown that moves no count fails nightly, not a pull request                                      | 6        | The timing jobs                                    |
| Sync-ref capture reuse, on its measurement                                                            | 16       | Closed, no home                                    |
| View selection's shared load                                                                          | 81       | Personal `2c9b393d`                                |
| A stale personal reference shown in a unit's checkout                                                 | 63       | The primary checkout's session start               |
| The unit apply's guard on transition records (none today)                                             | 71       | Personal `85ae5d05`                                |
| The review commands' reads                                                                            | Draft    | `review-orchestration-right-sizing`                |
| The tracked-state guard's repeats                                                                     | Draft    | Personal `407e5efd` and `66d98e09`                 |
| The draft's three lists for the spec (slug-lookup callers, status and inbox reads, parser exceptions) | 85       | No home: the spec's rules cover them               |
| The check's promise to catch a pull that skips a whole group of refs                                  | 91       | `store-ref-fetch.test.ts`, which already covers it |

### Fix check, round 1 since pass 1: dispositions

**Decisions 85 to 87** (Owner, 2026-12-10, 8:09 am CT: "yes, agreed"), on the set as revised under the rule on cuts.

- **85. Ten fixes and one cut.** Labels are this round's own; the report's number is in parentheses. All ten are local
  corrections.
    - F1 (3), major: the pull event carries the pull's notices, and any notice fails the run.
    - F2 (5), major: replay decodes are counted, and the project identity's and a conflict target's parses are kept and
      counted. First proposed as an exclusion, and not narrowed.
    - F3 (7), major: the long-idle case runs `arc status --json` at both sizes with its own rows, starts equal at both.
      First proposed at 200 units only, and not narrowed.
    - F4 (1) and F5 (2), minor (reviewer: major): a history retry's two moments, and a store moved out and back to the
      same path, are stated limits, each today's behavior. Stopping the command for F4 was set aside.
    - F6 (4), F7 (6) and F8 (8), minor (reviewer: major): the archived folder's key, the handoff's author in the fixture,
      and an excluded record's presence.
    - F9 (9), minor: rejected, and named as a cut of the draft's three lists.
    - F10 (10) and F11 (11), minor: SC7's condition, and `query-cache` named.
- **86. A count must match its row exactly,** below as well as above (new design, § 1.1). What a measured run proves had
  drawn a material finding in four draft passes, spec pass 1 and this round, so the fix is one rule at the cause. The
  listed evidence stays. The counts must be shown steady first.
- **87. The fix check is rerun** over everything changed since pass 1, without the spec stage's record.

Shared causes, each continuing one of pass 1's: what a measured run proves (F1, F3, F7), what counts as one parse or
decode (F2, F6), and when the session starts and ends (F4, F5).

**Author grounding of the folds** (author-run, at `1c28661657`). Made while carrying out the approved actions:

1. F2: the pull parses lineage records directly too, one for each ended unit that has history and no archived folder
   (`observeTerminalEndedTwice`), a cost that grows with the store and that no event showed. The table names it, and
   states the rule behind its list: whatever in the ref store decodes or parses a stored blob publishes.
2. F2: the two checks keep their own key beside the kind's content parse, since each is apart from it on purpose.
3. Decision 86: steady means five runs of each case with the same counts, on a development machine and in CI.

**Fix check, round 1 since pass 1, rerun,** launched 8:12 am CT on 2026-12-10 (decision 87): headless Codex on a fresh
disposable clone at `1c28661657`. Checks spec `558dab1c….md` against `38aa038e….md`; notes `83d9c664….md`, draft
unchanged; prompt `6fcf2d98….md`. Supplied: both specs, the draft, the findings of pass 1 and of the first run as
reported, raw measurement records, and each change by locus. Left out: the spec stage's record and the prototype reports.

**To fold with the rerun's dispositions, once approved:** `draft-design.FLR` reported at 8:14 am CT on 2026-12-10 that it
no longer adds an oldest-format check to `decodeRecord` (it cites the Owner, 8:13 am CT). Its agreement recorded above
lapses. § 3.2's "older format" example and the clause after it are then out of date. The rule they illustrate stands
without them. The spec is left as the rerun is reading it until then.

**The rerun returned** at 8:26 am CT on 2026-12-10, report `1d059f25….md`; runner `independent`, no session files loaded,
so it counts as the fix check. 8 findings (reviewer: 6 major, 2 minor). Each was verified at source by the primary: 3
major, 5 minor. Dispositions below.

### Fix check, round 1 since pass 1, rerun: dispositions

**Decisions 88 to 90** (Owner, 2026-12-10, 8:38 am CT: "ok, agreed").

- **88. Eight fixes.** Labels are the rerun's own, in the report's order.
    - F1 and F2, major, new design: a pull in the middle of a command must leave it where it was. The command goes on
      only if the store's location and version are unchanged, and otherwise stops with `store-moved`. This reverses
      decision 85's F4, which accepted a report that joins two moments on the primary's statement that nothing acts on
      it. The compaction seed keeps that report's data for recovery.
    - F3, major, local correction: the pull event names each ref handed to the merge, compared with all the fixture's
      remote holds. The rule is stated in § 1.3: evidence is whole, never a sample.
    - F4, minor (reviewer: major): one identity owns the unit, wrote its handoff and runs the check. Decision 85's F7
      named the writer, where `readAnchorOwner` reads the Owner.
    - F5, minor (reviewer: major): § 3.3 says the two lineage parsers are one.
    - F6, minor (reviewer: major): only an outcome decoded from acquired blobs is kept. The clause decision 85's F6 added
      to the archived folder's key is cut.
    - F7 and F8, minor: an incremental refresh, and the handoff row's two sample counts.
- **89. § 3.2's "older format" example goes,** for `decodeRecord`'s refusal of a newer format, and § 3.3's "another
  outcome" with it, since `draft-design.FLR` adds no such check.
- **90. Fix check, round 2 since pass 1, runs** on these edits.

**Trend named to the Owner:** sustained non-convergence on three rules: when the session ends, what proves a run did its
work, and what counts as a decode. If round 2 finds another major issue in one of them, the primary recommends returning
that rule to drafting instead of another repair.

**Fix check, round 2 since pass 1,** launched 8:40 am CT on 2026-12-10 (decision 90): headless Codex on a fresh disposable
clone at `1c28661657`. Checks spec `0d54e625….md` against `558dab1c….md`; notes `9b218534….md`, draft unchanged; prompt
`e242d1ed….md`. Supplied: both specs, the draft, the rerun's findings as reported, raw measurement records, and each
change by locus.

**To fold with round 2's dispositions, once approved:** Errand `7d3f18f4` landed as #1501 (`71bd1cb8d0`, 2026-12-10). The
handoff probe's change scan now always asks only for the unit's task list and notes, and `readAnchorOwner` is gone. So
three places are out of date: § Where the cost is (which also still names the handoff's writer, where the code read the
Owner), § Non-Goals with § 9's wait for it, and § 1.2's sentence on one identity. The 7.8 to 8.3 s handoff figure is from
before it. Round 2 reads the spec as it stood at `1c28661657`.

**Round 2 returned** at 8:52 am CT on 2026-12-10, report `d0f1fa84….md`; runner `independent`, 738 s. 7 findings
(reviewer: 5 major, 2 minor). Each was verified at source by the primary: all 7 minor, none material. Dispositions
below. The checkout then moved from `1c28661657` to `71bd1cb8d0` (`main`), where only `restate-store.ts` and
`handlers/status/session.ts` differ among the source files the spec names.

**Handoff, measured again** at `71bd1cb8d0` with #1501 in: 3.2 s in each of three runs at a load average of about 3, and
134 Git starts in each of two, from 7.8 to 8.3 s and 207. It is still over the 2 s bar.

### Fix check, round 2 since pass 1: dispositions

**Decisions 91 to 93** (Owner, 2026-12-10, 10:36 am CT: "yes - agreed").

- **91. Five fixes, one of them a cut, and two findings accepted as they are.** Labels are the round's own, in the
  report's order. All five fixes are local corrections.
    - F1, minor (reviewer: major): rejected, accepted as it is. A history ref that disappears during a mid-command pull
      is not noticed, since no version names it. The ARC operations found that remove one also move a ref a version
      names, or the store itself, so it takes a hand deletion in those seconds.
    - F2, minor (reviewer: major): a cut. The check no longer promises to catch a pull that skips a group of refs, and
      decision 88's "evidence is whole" rule goes. The event's ref names and the no-notices rule stay.
    - F3, minor (reviewer: major): § 1.2's sentence on one identity goes, since #1501 removed the dependency, and the
      other passages #1501 made out of date are updated.
    - F4, minor (reviewer: major): rejected, accepted as it is. It repeats the rerun's F5: no shipped command replaces
      the lineage parser.
    - F5, minor (reviewer: major): a kept decode is whatever it returned, including nothing.
    - F6 and F7, minor: the rerun clause goes, and closing the round-trip limit takes a mark every layout move changes.
- **92. The three recurring rules stay in the spec,** and are not returned to drafting: no finding in them is material on
  the primary's grading. The Owner was told that the reviewer graded five major, and that on those grades all three
  would go back.
- **93. Spec review pass 2 of 2 runs** on the result. No third round: nothing material was fixed.

**Author grounding of the folds** (author-run, at `71bd1cb8d0`). Made while carrying out the approved actions:

1. F2: § 1.1 said an exact count catches a run that skips work "whichever part it skipped". It now says counted work.
2. F3: § Where the cost is gains what handoff's starts are, in place of the scan's bullet: of 135 in one run, 65 object
   readers and 35 tip listings. That run was a third count, so the row reads 134 to 135.

**Pass 1 recorded** with `arc review adversarial record` as `spec-finalization` 1 (`sha256:3dcc36e7…`), with both
fix-check rounds' sets and no stop reason, since the loop continues.

**Pass 2 of 2** (decision 93), launched 10:41 am CT on 2026-12-10: headless Codex on a fresh disposable clone at
`d7ba1f2d66` (`main`). Reviews spec `28392f39….md`, draft unchanged; prompt `d42174bc….md`. Supplied: the
spec, the draft, the upstream chain, raw measurement records, every earlier look's findings as reported, and each change
by locus. Left out: the spec stage's record and the prototype reports.

**Pass 2 returned** at 10:59 am CT on 2026-12-10, report `5b6243b3….md`; runner `independent`, no session files loaded,
1,137 s. 10 findings (reviewer: 4 major, 6 minor). Each was verified at source by the primary: 1 major, 8 minor, 1 not
supported. Dispositions below.

**Found while verifying it.** Every session-start and handoff figure in § Where commands stand comes from this planning
checkout, which has no branch. Its `worktree` and `baseDistance` slots read `detached-head` with remote evidence
`not-applicable`, so those runs left out what a unit on a branch also reads from the code remote.

**The figure D27 asked for,** from the landing re-measure's rows (`6ba21605e7`) through `git-read-reuse`'s
`cross-call.mjs`: configuration and remote reads that repeat an earlier store call's in the same test case are 474 of
12,051 starts (3.9%), 583 of 10,841 (5.4%) and 3,168 of 33,727 (9.4%), in § Store-suite cost's order of files.

### Spec review, pass 2: dispositions

**Decisions 94 to 96** (Owner, 2026-12-10, 11:40 am CT: "yes - agreed").

- **94. Seven fixes and three rejections.** Labels are the report's own order. None is a cut.
    - F1, major, new design: the fixture gets a local code remote, with the unit on a branch that tracks it, and one rule
      covers every part of the two status envelopes: each slot answered, and each that reports on the remote read it.
      Cause: what a measured run proves, which has drawn a finding in all five looks at this spec. The fix is that rule,
      not another assertion for one part. The proportionality check found nothing to revise: the rule reads fields the
      envelopes already carry.
    - F2, minor (reviewer: major): G4 and § 5 name the exception for a unit whose upstream branch is gone, as the draft
      did.
    - F3, minor (reviewer: major): § 5 says the command already fails its own check on a failed checkout-identity probe.
      Errand `ea5e814b` holds the repair.
    - F4, minor (reviewer: major): an open reader that still answers from a removed pack is a stated limit.
    - F5 and F6, minor: what an apply's stated limits cost and detect.
    - F7 and F8, minor: rejected, left to the build. The session reuses `saveCapturedManifest` and `readBatchObjects`,
      which already behave as the findings say.
    - F9, minor: the draft's promised figure on repeated configuration and remote reads is reported in § Non-Goals.
    - F10: rejected, not supported. The spec already says that a rebuild answers both listings from its inventory.
- **95. One fix check of these edits runs,** round 1 since pass 2.
- **96. The spec review ends there if the fix check finds nothing major.** The Owner accepts the named risk: no complete
  pass has come back without a major finding.

The fixes other than F1 are local corrections. Origins: F1, F2, F3, F5, F6 and F9 the spec's own text; F4 the
spec's own text, carried from the draft.

**Author grounding of the folds** (author-run, at `71bd1cb8d0`). Made while carrying out the approved actions:

1. F1: `remoteEvidence` also reads `exact` where the remote holds no such upstream or base
   (`analyzeBaseDistanceSnapshot`), so the rule also requires the seeded states: `worktree` `clean` and `baseDistance`
   `diverged`.
2. F1: the base has moved since the unit branched, since the comparison's two costlier parts run only then
   (`analyzeAvailableBase`). The primary checkout's base is level with the remote's, so the agenda's sync prefix does not
   end in a command.
3. F1: § The bar includes the code remote's local work, as it does the pull's.

**Fix check, round 1 since pass 2** (decision 95), launched 11:43 am CT on 2026-12-10: headless Codex on a fresh
disposable clone at `d439cfc094` (`main`). Checks spec `29463aad….md` against `28392f39….md`, draft unchanged; prompt
`9cdac0f9….md`. Supplied: both specs, the draft, pass 2's findings as reported, raw measurement records, and each
change by locus.

**Round 1 returned** by 11:54 am CT, report `13894fe7….md`; runner `independent`, no session files loaded, 665 s. Six
findings (reviewer: 2 major, 4 minor). Each was verified at source by the primary: 6 minor. Dispositions below.

- The agenda run's code-remote evidence (reviewer: major). Confirmed, and graded minor: the two status runs prove the
  same fixture has the remote and the branch, the agenda composes the same status, and a skipped read lowers its Git
  starts below their exact row. Cause `run-evidence`, now in six looks.
- SC7 on a failed checkout-identity probe (reviewer: major). Confirmed, and graded minor: § 5 and § Testing already say
  what happens there, and no decision changes.

### Fix check, round 1 since pass 2: dispositions

**Decisions 97 and 98** (Owner, 2026-12-10, 11:57 am CT: "yes, agreed"). Labels are the report's own order.

- **97. Six fixes, all minor and all local corrections.** The Owner was told that the reviewer graded F1 and F2 major and
  that decision 96's stop rests on those two grades, and approved both as minor.
    - F1: SC7 names the case that prints no envelope.
    - F2: the agenda run shows the `base-drift` advisory and no `degraded-slot` or `no-upstream` advisory. At the cause:
      § 1.3's rule governs, and its list is the evidence known now, so the build adds evidence for a measured part the
      list does not show.
    - F3: the latency ADR's instructions carry § 5's branch-gone exception.
    - F4: the open reader's limit states its cost, and the sharing ADR records the change to ADR-043's rule 2.
    - F5: the conflict sentence speaks of the version check only.
    - F6: without a branch, session start still reads the code remote and skips only the branch comparisons.
- **98. The spec review ends here,** Owner-accepted, with no further round or pass. Accepted risk: no complete pass has
  come back without a major finding.

Origins: all six, pass 2's fixes.

**Author grounding of the folds** (author-run, at `71bd1cb8d0`). Made while carrying out the approved actions:

1. F1: the case needs a known identity, as § 5 says; with an unknown one the envelope prints and carries no slot.
2. F2: § Testing and SC5 carry the agenda's evidence beside the two status runs'.

**Pass 2 recorded** with `arc review adversarial record` as `spec-finalization` 2 (`sha256:bd107fd7…`), with its fix
check's set and the stop reason `owner-accepted`. The loop has ended, so the kept reviewed versions and the review clone
are removed; every look's prompt and report stays in scratch `adversarial-review/`.

**Author reread before Gate 1** (2026-12-10, author-run): the whole spec was reread for coherence after the last fixes.
No correction.

### Finalize

**Decisions 99 and 100** (Owner, 2026-12-10, 12:03 pm CT: "lgtm. let's finalize and then handoff for task gen once
ready").

- **99. The spec is correct** (Gate 1).
- **100. Finalize runs** (Gate 2), then a handoff, so that task generation starts in a fresh session.

The draft audit found no binding content missing from the spec, and its useful context is in § Carried from the draft at
finalize. The post-settle reread is the author reread above: the spec's text has not changed since.

## Carried from the draft at finalize

Audited on 2026-12-10 against the spec, which holds every binding decision. Where the spec and this history differ, the
spec is right: the Owner's later decisions changed the draft's design in places. What follows is context for task
generation and the build.

### The draft's `D` numbers

Earlier sections cite the draft's decisions by these numbers. The last column is the decisions each came from, which
this file keeps in full.

| Number | Decision                                                         | From                                     |
| ------ | ---------------------------------------------------------------- | ---------------------------------------- |
| D1     | What the bar covers                                              | 1                                        |
| D2     | Which commands it binds                                          | 2, 41 and 61                             |
| D3     | How the bar holds at scale                                       | 5 and 27                                 |
| D4     | The bar is a default with an explicit override                   | 7                                        |
| D5     | One work unit                                                    | 4                                        |
| D6     | The check and its fixture are built first                        | 3, 15, 42, 54 and 64                     |
| D7     | What is built ahead of this unit, or beside it                   | 26, 31 and 44                            |
| D8     | The read session's shape                                         | 9, 51 and 72                             |
| D9     | The read session's lifetime                                      | 32 and 48                                |
| D10    | The read session's version                                       | 32 and 49                                |
| D11    | What the read session guarantees                                 | 33 and 51                                |
| D12    | A store directory replaced under it                              | 50 and 65                                |
| D13    | What stays live beside the session                               | 10 and 20                                |
| D14    | Reads sized by need                                              | 5, proved by the prototypes of 12 and 23 |
| D15    | One decode a unit and one parse a blob, kept in the session      | 21, 22, 29, 37, 52 and 67                |
| D16    | The registry is the record of an ended unit's former names       | 9, 34, 46 and 70                         |
| D17    | `arc wu reconcile --apply` guards no transition record, as today | 47, 70 and 71                            |
| D18    | A unit's session start reports on its own unit                   | 25                                       |
| D19    | The freshness note asks only about the entering unit             | 24 and 35                                |
| D20    | No user-reference slot in a unit's checkout                      | 36, 63, which replaced 53, and 69        |
| D21    | The equal-tip skip, in the shared merge                          | 28, 40, 57, 66 and 68                    |
| D22    | What the check counts and asserts                                | 6, 13, 21, 38 and 52                     |
| D23    | The check's fixtures                                             | 11, 30, 38, 55, 56 and 73                |
| D24    | Where the check bounds time                                      | 6, 14 and 39                             |
| D25    | Cost that grows with live units is not guarded here              | 11, 45 and 60                            |
| D26    | The store-suite tail's rule, as numbers                          | 16, 43, 58 and 59                        |
| D27    | Cross-call sharing for the suites is closed                      | 17                                       |
| D28    | The ADR and inbound dispositions                                 | 18 and 19                                |
| D29    | Where two approvals stand upstream                               | 5 and 62                                 |

### For the build

- **What the prototypes left a build to answer:** the holder, since theirs lived as long as the process; that a kept
  answer is right only while its key names everything `checkRecord` reads; that shared results are immutable; and that a
  parser result that is not plain data cannot be shared.
- **Three write paths edit parsed metadata in place:** `capturedGroupMetadata`, `preserveSiblingLineage` and
  `withdrawComposedMetadata`. A write path does not read through the session, so a frozen result should not reach them.
- **Counts repeat after one warm-up.** At `a6cb1bece0`, on fresh copies of the 20- and 200-unit fixtures, starts were 212
  and 842 every time; the first run added three for the projection's first-run set-up.
- **`git-read-reuse`'s counter** attributes Git starts to their callers. It is that unit's tooling, useful for explaining
  a row that moved, and no part of the check.
- **The two timing jobs** whose matrices gain a Linux leg are also `ci-cross-platform-hardening`'s ground. Read where that
  unit stands before editing `ci.yml` and `full-portability.yml`.
- **The rule files** are `naming-conventions`' to edit until its sweep lands. Task 1.6 changes one phrase of
  `DEV-RULES.PROJECT.md`, so check whether the sweep has landed first.
- **Not measured at the draft's close:** hosted Windows and macOS for commands; any command while other sessions run; the
  agenda, the pull, the fan-out and command start at 2,000 units; how cost grows with checkouts; cost against live units
  alone.

### Where the neighboring work is

| Work                                                                       | Home                                |
| -------------------------------------------------------------------------- | ----------------------------------- |
| A check of the transition records `arc design-unit reconcile --apply` read | Personal Errand `85ae5d05`          |
| The tracked-state guard's repeats at command start                         | Personal Errand `407e5efd`          |
| The fan-out's tracked-state check in each sibling                          | Personal Errand `66d98e09`          |
| View selection's shared load                                               | Personal Errand `2c9b393d`          |
| The schema mismatch on a failed checkout-identity probe                    | Personal Errand `ea5e814b`          |
| A unit name between underscores, missed by the reconcile                   | Personal Errand `2ded3220`          |
| A cheaper read of a cohort by name at a saved state                        | Personal Errand `d1559072`          |
| A record created and removed inside the freshness note's window            | Personal Errand `9245d96a`          |
| A persisted index, and cost that grows with live units                     | `query-cache`, inbound `f0f5c973`   |
| The review commands' reads                                                 | `review-orchestration-right-sizing` |
| Store-suite time limits                                                    | `test-suite-contention-hardening`   |
| `session-init-performance`'s notes items                                   | `seam-locus`                        |

### Inbound dispositions

As the draft recorded them; section and `D` references are to the draft.

| Entry      | Outcome | Fold location, or reason                                                                     |
| ---------- | ------- | -------------------------------------------------------------------------------------------- |
| `6721746c` | fold    | Purpose, § The bar and where commands stand, D1 and D2: this draft's charter.                |
| `6f21615c` | fold    | D6 and § The conditional tail: when the build goes ahead.                                    |
| `915f593c` | fold    | § Command start and fan-out: view selection captures once.                                   |
| `ebece4b5` | fold    | § The read session: replacement refs end or bound the session; no Git memo by argument list. |
| `6fc9f9d9` | fold    | § The pull's skip (its per-ref captures) and § The conditional tail (the rest).              |
| `83957ea2` | fold    | § The read session (identity by composition) and § The conditional tail.                     |
| `7086b310` | fold    | § The conditional tail's rule and § Unmeasured: a Windows figure beside each Linux saving.   |
| `56c3c8fa` | fold    | § The conditional tail: the session, its six conditions, the unresolved behaviors, probes.   |
| `65f7ae1d` | reject  | The epoch outlives a command (§ The conditional tail). Its residual is held, below.          |
| `fcd78bcf` | dismiss | `spec-git-read-reuse.md` § 3.2 commits that unit, now building, to this fix; not yet landed. |
| `83ab318b` | fold    | § Scope boundary: the compaction seed is emitted from session start's own result.            |
| `48147bdd` | dismiss | The stub's pointer to this fold, moved here so the stub could retire; the fold resolves it.  |
| `66d98e09` | errand  | Stays a personal Errand capture (§ Command start and fan-out).                               |

`65f7ae1d`'s residual, the review response port's repeated listings, is held in `review-orchestration-right-sizing`'s
inbound list. `session-init-performance` was folded in whole, and its stub's two entries, `83ab318b` and `48147bdd`, are
in the table.

## Task generation

**Decision 101** (Owner, 2026-12-10, 12:53 pm CT: "keep it whole - yes, agreed. go ahead"). The boundary stays one work
unit, with the ref-update session in it, on the task list's size: seven phases with verification, and an expected 800 to
1,100 lines. The alternative shown was a split of the ref-update session into its own unit. The decision and its reason
are in the spec's § 9.

**The retained process and Git's maintenance.** The operation scope closes its object readers before a `fetch`,
`maintenance` or `gc`, and § 8's conditions do not close the ref-update session there. Checked on 2026-12-10 on both ref
formats, with Git 2.55.0 on Linux and Git for Windows 2.56.0: beside a retained `update-ref` process that had committed
a transaction on a packed object, `repack -ad`, `gc` and a fetch's own maintenance each removed the packs they replaced,
and the process's next transaction committed. So § 8 stands. Closing there as well would have cut the removable starts
to 9.2% and 9.1%, below SC10's 10%.

**The saving with nested store calls apart.** The landing re-measure counted a store call made inside another as part of
the outer one, though each has its own operation scope. In the two files SC10 counts, the only nested call is
`store.version()` in `buildLayoutMove`, with one transaction each time. With those transactions left out and the outer
session closed after each, the removable starts are 1,294 of 12,051 (10.7%) in `store-ref-follow-copy-handoff.test.ts`
and 1,224 of 10,841 (11.3%) in `store-ref-copy-journal-exits.test.ts`.

### The task list's review

**Decision 102** (Owner, 2026-12-10, 1:19 pm CT: "yes, go ahead"). One independent pass over the task list runs. A second
pass is a decision of its own.

**Pass 1 of 2,** launched 1:20 pm CT on 2026-12-10: headless Codex on a fresh disposable clone at `5e2698accd` (`main`).
Rubric: `task-audit` at full depth over the whole list, with the bar's parts (a) to (c). Supplied: the task list, the
spec, the state-storage cohort's document, and the two entries of § For the build that task 1.6 cites. Reviewed versions:
tasks `7d8d490f….md`, spec `e366f204….md`, notes `d4b48ef3….md`; prompt `07776cf8….md`.

The pass finished at 1:36 pm CT with 17 findings, independent; report `33c51d77….md`.

### Task-list review, pass 1: dispositions

**Decisions 103 to 105** (Owner, 2026-12-10, 1:45 pm CT: "yes - agreed as recommended"). Labels are the disposition
report's; the number in parentheses is the finding's place in the reviewer's report.

- **103. Sixteen fixes and one reject.** Verified grades: six major, eleven minor. The reviewer graded all but F17 major.

| #        | Grade | Action                 | What was approved                                                                              |
| -------- | ----- | ---------------------- | ---------------------------------------------------------------------------------------------- |
| F1 (4)   | major | fix, new design, CUT   | The session's captures are read once and not checked again: spec § 2.5, the limits, the ADR    |
| F2 (6)   | major | fix, local correction  | An excluded record's sibling conflicts are still checked                                       |
| F3 (8)   | major | fix, local correction  | Version retention keeps its own update process                                                 |
| F4 (10)  | major | fix, new design        | The ref-update session is an option on `execInput`, as `batchReader` is on `rawExec`           |
| F5 (13)  | major | fix, local correction  | A content's text and its parser's result are kept together, and every run that parses counts   |
| F6 (15)  | major | fix, local correction  | A test that a point read and a slug lookup start no Git process                                |
| F7 (1)   | minor | fix, local correction  | The location check runs before a write or pull that ends the session reaches the live store    |
| F8 (2)   | minor | fix, local correction  | After a pull, history refs are compared too, and only new ones are allowed                     |
| F9 (3)   | minor | fix, local correction  | Closed by F5's fix, with a test                                                                |
| F10 (5)  | minor | fix, new design, CUT   | Closed by F1's rule, with a test                                                               |
| F11 (7)  | minor | reject, leave to build | A listing with a mismatched project ID saves a version before it is refused; one harmless save |
| F12 (9)  | minor | fix, local correction  | Task 5.2.b names the restarts that close the process; a copy's does not                        |
| F13 (11) | minor | fix, local correction  | The fixture's stale name is in working memory; Task 4.1.c seeds its own stale target           |
| F14 (12) | minor | fix, local correction  | Caught-up runs report nothing to apply                                                         |
| F15 (14) | minor | fix, local correction  | The exception for a kind that is not kept covers decodes too                                   |
| F16 (16) | minor | fix, local correction  | SC7 says the command prints no envelope on a failed checkout-identity probe                    |
| F17 (17) | minor | fix, local correction  | Task 1.5.a claims a record of the measurements, not their upload                               |

Shared causes: F1 and F10 (nothing said which captures are checked again), and F5 and F9 (what is kept of a content).
Every finding's origin is the task list as first written, or the spec text it carries (F1, F2, F5, F8 and F10).

**The CUT** (F1, F10): where another process removes an object behind the name index or a kept manifest in the middle of
a command, that command no longer refuses, and the next one does. Nothing in the charter names it. Keeping it would
re-read every directory in the store at each read by name.

- **104. A fix check runs** once the fixes are grounded and the changed spec sections reviewed.
- **105. Pass 2 of 2 runs** once the fix check's rounds are settled.

**Proportionality** of the two new-design fixes: proportionate. F1's rule adds no mechanism and leaves out a re-read;
F4's option follows the object reader's, where a port of its own would change the 29 test files that intercept
transactions at `execInput`.

**Author grounding of the folds, and `spec-review` over the changed spec sections** (author-run, at `5e2698accd`). Made
while carrying out the approved actions:

1. F1: a point read by name takes an archived folder's entries from the lookup capture (`readArchivedRecord`), so § 2.5
   says so. A live unit read by its current name does not refuse on a sibling's missing object today, so § 2.5 says a live
   read can refuse, and Task 2.2.a's test reads an archived unit. A capture that met a missing object is not kept.
2. F5: a lookup by claim parses a claim's ID outside `readRefContent` where its kind has no parser (`storedClaimId`). It
   joins § 1.3's table and the checks § 3.3 keeps. A replay's content read stays a decode.
3. F14: § 1.3's evidence list carries the rule as well as Task 1.4.a.
4. F3: § 8 and Phase 5 no longer say that the ref-update session shares no file with the latency work.
5. F4: § 10 lists the option among the choices that need no ADR.

Checked for F15: the parsed fields of all 21 kinds that have them in this project's store are value-like.

### Fix check, round 1 since task-list pass 1

Launched 1:50 pm CT on 2026-12-10: headless Codex on a fresh disposable clone at `37fc7d6094` (`main`). Checked
versions: tasks `68b3b5c2….md`, spec `b9a4f46a….md`, notes `3c30e2ff….md`; prompt `49bf28b7….md`.

The round finished at 1:59 pm CT with five findings, independent; report `cb432b32….md` in scratch.

**Decision 106** (Owner, 2026-12-10, 2:00 pm CT: "yes, agreed"). Four fixes and one reject, all verified minor; the
reviewer graded all but FC4 major. All four fixes are local corrections to the spec, and their origin is pass 1's fixes.

- FC1: § 1.3's table exempts a replay's content read, which publishes its decode alone, as § 3.3 says.
- FC2: § 3.3's opening rule, § 10's brief for the latency ADR and § Testing carry the exception for a kind that is not
  kept.
- FC3: § 8's fifth condition says that the scope's `refresh` closes the process, which directory events and a restarting
  read, write, pull or push call, and that a copy that restarts keeps it.
- FC4: § 2.5's route to closing its limit includes re-reading a version's whole manifest.
- FC5, rejected. Accept: a reopened reader can pair kept metadata with a record whose blob another process replaced. It
  needs a manual `git replace` of two store blobs during one command, ARC writes no replacement refs, and the loss is one
  read, which a rerun reads whole. ADR-043's rule 2 accepts a missed replacement.

Minor-only fixes end the fix checks.

**Pass 1 recorded** with `arc review adversarial record` as `task-generation` 1 (`sha256:dfb36200…`), with the round's
set and no stop reason, since the loop continues.

**Pass 2 of 2** (decision 105), launched 2:03 pm CT on 2026-12-10: headless Codex on a fresh disposable clone at
`37fc7d6094` (`main`). Reviews tasks `9fa03814….md` and spec `bc557695….md`; prompt `da429646….md`. Supplied as in pass
1, with pass 1's and its fix check's findings and their approved actions as context.

The pass finished at 2:20 pm CT with twelve findings, independent; report `b4475eb9….md` in scratch.

### Task-list review, pass 2: dispositions

**Decision 107** (Owner, 2026-12-10, 2:32 pm CT: "yes - agreed"). Twelve fixes, all local corrections, one of them a
stated limit; a fix check of them; then the review stops instead of a third pass, at its cap of two. Verified: one
major (F2), eleven minor; the reviewer graded ten major.

| #   | Grade | Locus                                           | What changed                                                                                     |
| --- | ----- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| F1  | minor | 1.4.a; spec § 1.3, § Testing                    | The pull names the state refs `fetchRefRemote` fetches for the identity, listed from the fixture |
| F2  | major | 1.5.b; spec § 1.6, § Testing                    | The timed warm-up shows § 1.3's evidence, and each sample passes its output checks               |
| F3  | minor | 2.1.b, 2.4.b, 2.5; spec § 2.1–2.3, § 2.6, § 2.9 | A push through the handle ends the session, and its pull takes § 2.3's rule                      |
| F4  | minor | 2.3; spec § 2.4, § Testing                      | A call arriving during a retention attempt shares it, and retries if it failed                   |
| F5  | minor | 2.8.a; spec § 2.2, § Testing                    | The first read waits for the pull only where the user identity is known                          |
| F6  | minor | 2.8.c; spec § 2.2, § Testing                    | The seed's version is taken before the check at the end                                          |
| F7  | minor | 2.8.e; spec § 2.7, § Testing                    | Only session start's call skips `revalidateLifecycleRecords`; the standalone preview keeps it    |
| F8  | minor | 3.2; spec § 3.2, § Testing                      | An excluded record is checked against the whole of `StoreRecordSchema`                           |
| F9  | minor | 4.3.b; spec § 6, § Testing                      | A quarter skipped in the first merge and rebuilt in the second replaces the same-merge case      |
| F10 | minor | 6.5.a; spec § 8, § 10, limits table             | Reflog times under one retained `update-ref` process: a stated limit                             |
| F11 | minor | spec § Non-Goals                                | The non-goal raises no existing limit; the new cases carry their own                             |
| F12 | minor | 1.6; spec § 1.6                                 | `portability_timing_only`'s input description names Linux                                        |

Shared causes: F5 and F7, a change at a shared function reaching a caller the task did not name; F1, F8 and F9, a task
restating today's code more narrowly than it is, each fixed by stating the rule. Origins: none from pass 1's folds.
Trend: discovering (F2 is a new class in text pass 1 read); material causes, pass 1: 6 → 0, pass 2: 1. No cause reached
three looks. The ceiling choice was put in the same ask, with the stop recommended.

**Author grounding of the folds.** F10 reproduced with Git 2.55.0: two transactions 2.2 s apart in one process logged
the same second. F3's push carried into 2.5.a's location check and spec § 2.6 and § Testing. F2's warm-up evidence
comes from the diagnostics channels' subscriber (§ 1.3).

**Fix check, round 1 since pass 2** (decision 107), launched 2:36 pm CT on 2026-12-10: headless Codex on a fresh
disposable clone at `baebe00c5a` (`main`). Checked versions: tasks `39c19e09….md`, spec `8c4ffb17….md`, notes
`1157c655….md`; prompt `805de00a….md`.

The round finished at 2:44 pm CT with four findings, independent; report `204a294d….md` in scratch.

**Decision 108** (Owner, 2026-12-10, 2:49 pm CT: "yes, agreed"). Four fixes, all local corrections, and a second
fix-check round. Verified: one major (FC1), three minor; the reviewer graded three major. The review's stop at its cap
stands (decision 107).

- FC1 (major; closure of F2): each event has a diagnostics channel of its own. The timed runs subscribe to the
  projection start and the pull alone, so decoding and parsing do no work for them, and each sample shows that evidence
  and passes its output checks (1.1.a, 1.5.b; spec § 1.3, § 1.6, § Testing).
- FC2 (closure of F3): the handle compares when a push returns, after it has published; the push runs as today (2.4.b,
  2.5.b; spec § 2.3).
- FC3 (grounding of F10): the reflog limit covers any store ref with a reflog, whatever `core.logAllRefUpdates` says, and
  the shared time is the process's first entry's (spec § 8, limits table). Reproduced with the setting `false` over a
  reflog already there.
- FC4: the spec's `store-moved` test entry, joined to the read session's by the fold script, is its own again.

Origins: FC1 to FC3 from pass 2's folds; FC4 an editing slip. F2's cause has now drawn findings in two consecutive looks.

**Fix check, round 2 since pass 2** (decision 108), launched 2:51 pm CT on 2026-12-10: headless Codex on a fresh
disposable clone at `d0ffe6ff99` (`main`). Checked versions: tasks `a3212dbc….md`, spec `74898de1….md`, notes
`c4230ca8….md`; prompt `61828417….md`.

The round finished at 2:57 pm CT with two findings, independent; report `1aced5ca….md` in scratch.

**Decision 109** (Owner, 2026-12-10, 3:03 pm CT: "yes, agreed"). Two cut-backs, and the review loop ends with no further
fix-check round. Both findings verified minor; the reviewer graded the first major. Each was the third consecutive look
with a finding on its cause, so the text was cut back rather than repaired again.

- R1 (F3's cause: F3, FC2, R1): the handle offers no push. A push through it throws a programming error, as the view's
  does, and a command that pushes uses the store it composes. The push rule leaves 2.1.b, 2.4.b and 2.5 and spec § 2.1
  to § 2.3, § 2.6, § 2.9 and § Testing. Nothing a bound command does is lost: no bound command's handler calls a store
  push (searched at `d0ffe6ff99`). A bound command that later pushes gets a programming error from its own tests, and
  its author designs the rule then.
- R2 (F10's cause: F10, FC3, R2): the reflog limit says only that an entry a retained process writes can carry an
  earlier time from the same store call, for any store ref with a reflog, closed by one process per transaction (spec
  § 8, limits table). Reproduced on reftable: a process's only reflog entry took its first, unlogged transaction's time.

Trend: discovering at pass 2; material causes, pass 1: 6 → 0, pass 2: 1 → 1 → 0. The loop ends at its cap.

**Pass 2 recorded** with `arc review adversarial record` as `task-generation` 2 (`sha256:350fb182…`), with both fix-check
rounds' sets and stop reason `cap-exhausted`. Every fold is a local correction or a cut-back, so the stage may advance.

## Build

### Standing approvals for the build

- **Phases 1 to 6 run under deferred review, with a commit for each task** (Owner: "yes; you can batch all
  non-verification phases under deferred review with atomic commits along the way, as per the protocol; use /delegate
  where applicable"). Phase 7, verification, is outside it.
- **Every push of this unit's branch is approved** (Owner, 2026-12-15, 7:39 am CT: "all pushes are approved, no need to
  repeat ask").
- **Merging `main` is at the session's discretion between tasks** (Owner: "there won't be another session until
  verificatoin - I'd merge it in in between tasks, at your discretion").
- **Once `frontline-lane-removal` (#1548) lands,** finish or cancel any review in progress before merging `main`: the new
  build refuses stored frontline work and a `frontline` key in `--lanes`. That merge renumbers this unit's ADR-046 and
  ADR-047 to 048 and 049, since #1548 holds those numbers; `lint:adr:numbers` names the targets, and the task list's ADR
  references move with them (project-manager.ARC, 2026-12-16). #1548 merged on 2026-12-16; merge `main` once 6.6
  closes, since 6.6's dispatch runs at the branch's head, and move A4's ADR references to ADR-049 with the rest.

### The first run (2026-12-11)

Where each command stood on code nothing has sped up, after merging `main` through `002ddff2d9`.

**Counts,** at `f1eebfb23e`: the counts file on a Linux runner, five runs a case. Every case's five runs agreed, and no
key repeated in one session, since no command opens a session yet.

| Command                               | Case      | Size  | Starts | Decodes | Metadata parses | Content parses |
| ------------------------------------- | --------- | ----- | -----: | ------: | --------------: | -------------: |
| `arc status --json`                   | long-idle | small |    105 |     503 |             841 |            188 |
| `arc status --json`                   | long-idle | large |    105 |  11,003 |           9,841 |          1,688 |
| `arc agenda session-init --json`      | caught-up | small |    855 |   1,216 |           4,808 |          1,131 |
| `arc status --session-init --json`    | caught-up | small |    840 |   1,094 |           4,779 |          1,020 |
| `arc status --session-handoff --json` | caught-up | small |    152 |     192 |           3,555 |            189 |
| `arc status --session-handoff --json` | caught-up | large |    152 |  70,692 |          72,555 |          1,689 |
| `arc status --json`                   | caught-up | small |     23 |     154 |             608 |            154 |
| `arc status --json`                   | caught-up | large |     23 |  10,654 |           9,608 |          1,654 |
| `arc status --project --json`         | caught-up | small |    348 |     251 |           1,005 |            200 |
| `arc status --project --json`         | caught-up | large |  1,548 |  11,411 |          11,625 |          2,000 |
| `arc locus`                           | caught-up | small |    133 |     175 |           3,537 |            177 |
| `arc locus`                           | caught-up | large |    133 |  70,675 |          72,537 |          1,677 |
| `arc inbox personal`                  | caught-up | both  |     19 |       1 |               3 |              2 |
| `arc inbox timing-active-0000`        | caught-up | small |     16 |       2 |             154 |              2 |
| `arc inbox timing-active-0000`        | caught-up | large |     16 |   3,002 |           3,154 |              2 |
| `arc inbox project`                   | caught-up | both  |     18 |       1 |               3 |              3 |

- The long-idle case started 105 Git processes at both sizes, so its starts are equal. Before the merge it started 103 at
  both: the two added are the replay window's count of changed refs (`changes` with `PROJECTION_REPLAY_LIMIT`), which
  came with `main`'s far-behind rebuild (`82b9585842`). Every other count matched the run before the merge.

**Hosted medians,** CI run `48873919982` at `f1eebfb23e` (`portability_timing_only`): 11 samples on the small store.

| Median (ms)                           |       Linux |         macOS |       Windows |
| ------------------------------------- | ----------: | ------------: | ------------: |
| Ten-file fan-out (bound)              | 1,571 (750) | 1,809 (2,800) | 5,362 (6,000) |
| One-file fan-out                      |         858 |           901 |         2,490 |
| `arc agenda session-init --json`      |       8,728 |        13,818 |       not run |
| `arc status --session-init --json`    |       9,512 |        13,596 |       not run |
| `arc status --session-handoff --json` |       1,864 |         1,459 |       not run |
| `arc status --json`                   |         729 |           548 |       not run |
| `arc status --project --json`         |       3,662 |         5,170 |       not run |
| `arc locus`                           |       1,652 |         1,804 |       not run |
| `arc inbox personal`                  |         499 |           513 |       not run |
| `arc inbox timing-active-0000`        |         506 |           506 |       not run |
| `arc inbox project`                   |         488 |           505 |       not run |

- Hosted Linux's leg failed on the ten-file fan-out alone, at about twice its bound; every timed command sample passed
  its checks. Four local Linux runners measured the same case at 726 to 1,163 ms, and one later run at 726 ms passed.
- Against the bar on hosted Linux: session start at 8.7 and 9.5 s and handoff at 1.9 s (bar 2 s); `arc status` at
  0.73 s, `arc status --project` at 3.7 s, `arc locus` at 1.7 s and each `arc inbox` at about 0.5 s (bar 1 s).
- Windows' command cases never ran. Git hides a linked checkout's `.git` file there, and the fixture copy's rewrite of
  it, which recreated the file, failed with `EPERM`. The copy now rewrites each file in place (`41b111b6c3`); a local
  Windows runner failed the case without that change and passed it with it.

**Repeats.** Two more timing runs, each the free look at the failed bounds. Every timed command sample passed its checks
on all three platforms in both.

| Ten-file fan-out (ms)         | Linux (750) | macOS (2,800) | Windows (6,000) |
| ----------------------------- | ----------: | ------------: | --------------: |
| `48873919982` at `f1eebfb23e` |       1,571 |         1,809 |           5,362 |
| `48880935360` at `41b111b6c3` |       1,557 |         1,294 |           6,563 |
| `48892387081` at `fe58dcfe2a` |       1,431 |         2,303 |           6,820 |

- Hosted Linux missed its bound in all three runs, at about twice it. Hosted Windows missed in the last two. macOS
  passed each time.
- `fe58dcfe2a` moved the native cases back ahead of the commands, as the file ran them before the command cases joined,
  on the reading that timing the commands first had slowed Windows' native cases (start 98 ms in the first run, 123 ms
  in the second). The third run, native cases first, measured 127 ms: the slow runs were the hosted machines, not the
  order, and that commit's message states a cause the third run did not bear out. The order stays, since it is the one
  the bounds were set under.
- The commands on hosted Windows, about 45 minutes of the job's 57:

| Windows, run `48892387081`            | Median (ms) |
| ------------------------------------- | ----------: |
| `arc agenda session-init --json`      |      49,206 |
| `arc status --session-init --json`    |      47,889 |
| `arc status --session-handoff --json` |       6,045 |
| `arc status --json`                   |       1,708 |
| `arc status --project --json`         |      19,343 |
| `arc locus`                           |       5,561 |
| `arc inbox personal`                  |       1,452 |
| `arc inbox timing-active-0000`        |       1,344 |
| `arc inbox project`                   |       1,415 |

### Phase 1's Windows and macOS run (2026-12-14)

- Vitest's changed-file selection named 2,038 files, nearly the whole suite, so the dispatch named 29: the changed test
  files, the tests of changed modules and the tests that read the changed fixtures.
- Run `48901004107` at `fe58dcfe2a` failed three ways. The store suites' reach analysis could not resolve the timing
  fixture's rules-file path, which failed every Linux store shard, the concurrency-guard job and the reach tests
  (`c6b11f6e33`). The new fixture tests ran past limits set from Linux runs on both platforms (`5e15d81d8d`). Three
  `prepared-repository.test.ts` copy cases failed on Windows with `EPERM` recreating a hidden `.git` file, as on
  `main`'s nightly run `48753718503` (`f73818ad64`).
- Run `49306802878` at `5e15d81d8d` passed on Linux, macOS and Windows. Its first Windows attempt failed one case on its
  time limit, `store-ref-pull-archive.test.ts`'s second-clone renumbering in the separate layout, at 30,119 ms against
  30,000; the branch does not change that file, and the rerun passed.
- Hosted Windows took 722 s for the checkouts fixture's three cases and 61 to 97 s for each other fixture file.

### Phase 2's Windows and macOS run (2026-12-14)

Phase 2's selection, at `f980bb9ec8`: its 25 changed test files, the tests of its changed modules and the tests that
read its changed fixtures, 78 files, since the import graph of the store modules reaches nearly the whole suite. CI run
`49370662423` (`portability_files`).

- macOS passed every file. Windows failed 24 cases in one shard that took 57 minutes.
- Pre-existing on `main`: 19 delivery-position cases (16 in `delivery-position.test.ts`, 3 in its e2e file) fail with
  the nightly `49254464210`'s text, one of them differing only in commit and candidate hashes. The files `main` changed
  after that nightly (Errand verbs, the error printer, the slug-reuse rule) lie off the delivery-position path.
- Five time-limit failures at 30 s: two `completed-subject-matrix.test.ts` cases (30.9 and 31.1 s, where the nightly
  took 9.8 and 11 s), two `errand-promote-store-cli.test.ts` cases and one delivery-position e2e case.
- The rerun of the failed job (attempt 2) reached the shard's 60-minute stop and was cancelled with no result.
- A narrow dispatch of the two timed-out files alone, CI run `49395972197`, passed on Windows and macOS. The
  delivery-position files are left to `main`'s nightly, where they already fail.
- That dispatch's Linux E2E shard 4 failed one case on its time limit, `candidate-lineage-settlement.e2e.test.ts` at
  30,106 ms, a shard that passed at the same head in `49370662423`. Its rerun, attempt 2, passed.

### Phase 3's Windows and macOS run (2026-12-14)

Phase 3's selection, at `db8428b1b1`: its changed test files, the tests of its changed modules and the tests that use
its three changed test helpers, 148 files, since the store modules reach nearly the whole suite. CI run `49435147260`
(`portability_files`).

- macOS passed every file. Windows failed 53 cases in one shard that took 32 minutes, each failing on `main` too.
- 45 `readiness-store.test.ts` cases (a `missing-root` diagnostic) and six `store-tracked-listing-failures.test.ts`
  cases (a path printed with `/` where the test expects `\`) fail with the nightly `49254464210`'s text. The files
  `main` changed after that nightly (Errand verbs, error text, the former-slug rule) lie off their paths.
- `store-ref-processes.test.ts`, "retains four writers' 25 writes across 1 surfaces" in the separate layout, failed on
  Windows in each of `main`'s eight nightlies from `47789551373` to `49254464210`, with this run's text in `48514273673`
  and `48753718503` and on its time limit in the rest.
- `session-init.e2e.test.ts`, "reopens substantial integration work to an exact task and recovers without stale
  Candidate authority", reached its 30-second limit at 31.1 s. A dispatch of these two files alone, CI run
  `49441362938`, failed it again at 31.3 s on Windows and at 30.2 s on macOS, where it had passed at 28.2 s; the
  nightly `49254464210` failed it at 31.3 s on Windows and 30.2 s on macOS. It is left to `main`'s nightly with the
  others.

### Phase 4's Windows and macOS run (2026-12-14)

Phase 4's selection, at `19560820a9`: its changed test files and the tests of its changed modules and wire fixtures,
118 files, less those `main`'s nightly already fails. CI run `49454546651` (`portability_files`) reached the 60-minute
shard stop on both platforms: macOS failed one case, with the nightly's text, and ended while uploading its report;
Windows was cancelled with no results. The files went again in two halves.

- **Half A,** run `49462922655`, 59 files. macOS passed. Windows failed 31 cases, in files that fail in the nightly
  `49254464210` too (`store-ref-follow-convergence`, `-follow-copy-end`, `-follow-copy-layout`,
  `-leave-source-restart`, `-remote-ended`, and two `wu-reconcile.e2e.test.ts` cases): 24 with the nightly's text, six
  on their time limit and one with other text (below).
- **Half B,** run `49468948497`, 59 files. macOS passed. Windows failed 39 cases in files the nightly also fails: 20 with
  its text, eight on their time limit and 11 with other text.
- **The 12 cases with other text** report a remote URL with its backslashes doubled, or a refusal from
  `store migrate --leave-source` or `--to`, where the nightly fails the same cases earlier on an `EBUSY` cleanup error.
  On the desktop's Windows runner `store-ref-follow-copy-handoff.test.ts` and `store-ref-follow-copy-off.test.ts` fail
  every case at the merge base with `main` (`575a731235`), with these texts among them: the refusal at the
  `--leave-source` assertion, 15 doubled-backslash URLs, and the refusal of the move off a forwarded source. They also
  fail before Phase 4 (`db8428b1b1`) as after it (`175dc12e61`), where the handoff case's refusal is
  `request-invalid`. The answers file's one such case was not rerun at the merge base; it fails the same remote-list assertion.
- **The time-limit failures** are cases that run near their 30-second limit on Windows. One of them,
  `store-ref-follow-copy-answers.test.ts`'s "accepts a fresh 'off' answer for the same 'original' key after
  'confirmed' publication", passed in the nightly at 23.8 s; rerun on the desktop's Windows runner at `993ea48ea5` it
  passed at 21.5 s, while a sibling case timed out at 31.0 s and the file failed five of eight, as in the nightly.

### Phase 5's Windows and macOS run (2026-12-15)

Phase 5's selection, at `175dc12e61`: its changed test files and the tests of its changed modules, found by search,
since the import graph reached 306 files and most store suites. CI run `49475265634` (`portability_files`), 31 files;
three files the nightly already fails were left to it (`process-executor-environment.test.ts`,
`store-ref-copy-journal-exits.test.ts`, `store-ref-copy-retry.test.ts`).

- Windows and macOS passed every file.
- The run's `e2e` job ran the counts file five times a case, the CI half of § Phase 6's counts.

### Phase 3's measurements (2026-12-14)

Where each command stands once its reads share one session and decode, parse and resolve each thing once, at
`db8428b1b1`, pushed as Phase 3's close.

**Output.** Each measured command ran twice from that build and twice from `5e15d81d8d`, the last commit before Phase 2,
on fresh copies of one small fixture, and the outputs were compared with checkout paths, dates and ages normalized.
Nine of the ten cases print the same bytes from both builds. Long-idle `arc status --json` differs only in the random
token in the names of its 24 aside copies, which differs as much between two runs of one build.

**Counts,** at `db8428b1b1`: the counts file on a Linux runner, five runs a case. Every case's five runs agreed, and no
decode key, metadata blob, or record content for one blob and kind or check repeated in one session, so no kind is
named in the bounds table as not kept.

| Command                               | Case      | Size  | Starts | Decodes | Metadata parses | Content parses |
| ------------------------------------- | --------- | ----- | -----: | ------: | --------------: | -------------: |
| `arc status --json`                   | long-idle | small |     98 |     500 |             689 |            184 |
| `arc status --json`                   | long-idle | large |     98 |  12,500 |           8,189 |          1,684 |
| `arc agenda session-init --json`      | caught-up | small |    263 |     618 |             225 |            260 |
| `arc agenda session-init --json`      | caught-up | large |    271 |  16,218 |           8,025 |          2,360 |
| `arc status --session-init --json`    | caught-up | small |    261 |     601 |             208 |            257 |
| `arc status --session-init --json`    | caught-up | large |    269 |  16,201 |           8,008 |          2,357 |
| `arc status --session-handoff --json` | caught-up | small |     42 |     185 |             162 |            158 |
| `arc status --session-handoff --json` | caught-up | large |     42 |   6,185 |           1,662 |          1,658 |
| `arc status --json`                   | caught-up | small |     14 |     151 |             152 |            150 |
| `arc status --json`                   | caught-up | large |     14 |   6,151 |           1,652 |          1,650 |
| `arc status --project --json`         | caught-up | small |     18 |     200 |             152 |            200 |
| `arc status --project --json`         | caught-up | large |     18 |   5,000 |           1,652 |          2,000 |
| `arc locus`                           | caught-up | small |     16 |     173 |             152 |            154 |
| `arc locus`                           | caught-up | large |     16 |   6,173 |           1,652 |          1,654 |
| `arc inbox personal`                  | caught-up | both  |     13 |       1 |               2 |              2 |
| `arc inbox timing-active-0000`        | caught-up | small |     13 |       2 |             152 |              2 |
| `arc inbox timing-active-0000`        | caught-up | large |     13 |   3,002 |           1,652 |              2 |
| `arc inbox project`                   | caught-up | both  |     13 |       1 |               2 |              2 |

- Each command that does not pull starts the same number of Git processes at both sizes, the long-idle case included.
  Session start's eight more at the large size are the pull's lock on each incoming ref, which Phase 4 takes out.
- These are session start's first counts at the large size: the first run measured it at the small size only.
- Long-idle `arc status`' decodes at the large size rose from 11,003 to 12,500 while its other counts fell, with no key
  decoded twice in a session; its row is set from these counts in Phase 6.

**Hosted medians,** CI run `49429626244` at `db8428b1b1` (`portability_timing_only`): 11 samples on the small store.

| Median (ms)                           |       Linux | Linux, first run |         macOS |       Windows |
| ------------------------------------- | ----------: | ---------------: | ------------: | ------------: |
| Ten-file fan-out (bound)              | 1,344 (750) |            1,571 | 1,415 (2,800) | 4,982 (6,000) |
| One-file fan-out                      |         827 |              858 |           736 |         2,333 |
| `arc agenda session-init --json`      |       2,365 |            8,728 |         3,468 |        12,606 |
| `arc status --session-init --json`    |       2,220 |            9,512 |         3,372 |        12,777 |
| `arc status --session-handoff --json` |         732 |            1,864 |           676 |         1,830 |
| `arc status --json`                   |         498 |              729 |           446 |         1,058 |
| `arc status --project --json`         |         583 |            3,662 |           494 |         1,223 |
| `arc locus`                           |         606 |            1,652 |           564 |         1,356 |
| `arc inbox personal`                  |         353 |              499 |           313 |           857 |
| `arc inbox timing-active-0000`        |         371 |              506 |           321 |           895 |
| `arc inbox project`                   |         358 |              488 |           302 |           845 |

- On hosted Linux every command that does not pull is within its bar: handoff at 0.73 s (bar 2 s), and `arc status`,
  `arc status --project`, `arc locus` and each `arc inbox` between 0.35 and 0.61 s (bar 1 s).
- Session start, which pulls, is at 2.37 and 2.22 s against its 2 s bar, the bar Phase 4 closes on.
- The Linux leg failed on the ten-file fan-out alone, as in every run since 1.5.a (A1, Task 6.R). macOS and Windows
  passed, and every timed command sample passed its checks on all three.

### Phase 4's measurements (2026-12-14)

Session start whole, its pull included, at `19560820a9`, pushed as Phase 4's close.

**Counts:** the counts file on a Linux runner, five runs a case. Every case's five runs agreed and its evidence passed,
and no key repeated in one session. Session start now starts as many Git processes at both sizes:

| Command                            | Size  | Starts | Decodes | Metadata parses | Content parses |
| ---------------------------------- | ----- | -----: | ------: | --------------: | -------------: |
| `arc agenda session-init --json`   | small |    109 |     616 |             224 |            258 |
| `arc agenda session-init --json`   | large |    109 |  16,216 |           8,024 |          2,358 |
| `arc status --session-init --json` | small |    107 |     549 |             207 |            255 |
| `arc status --session-init --json` | large |    107 |  15,849 |           8,007 |          2,355 |

- Against Phase 3, at 263 and 261 starts at the small size and eight more at the large: the user-reference probe gone
  from the unit's checkout, one worktree listing for `holders`' callers, and no lock or listing for each equal ref in
  the pull. Every other command's counts are as in Phase 3.

**The primary checkout.** On the small fixture, `arc status --session-init --json` in the primary reports the seeded
stale personal reference, the working memory's mention of `timing-former-backlog-0000` (`review-rename`), and offers
`arc user reconcile-references`; in the unit's checkout the envelope carries no user-reference slot. Both exit 0.

**Hosted medians,** CI run `49449805878` at `19560820a9` (`portability_timing_only`): 11 samples on the small store.

| Median (ms)                           |     Linux | Linux, Phase 3 |         macOS |       Windows |
| ------------------------------------- | --------: | -------------: | ------------: | ------------: |
| Ten-file fan-out (bound)              | 936 (750) |          1,344 | 2,027 (2,800) | 6,531 (6,000) |
| One-file fan-out                      |       495 |            827 |           975 |         3,056 |
| `arc agenda session-init --json`      |     1,464 |          2,365 |         2,608 |         7,499 |
| `arc status --session-init --json`    |     1,413 |          2,220 |         2,422 |         7,212 |
| `arc status --session-handoff --json` |       763 |            732 |           954 |         2,494 |
| `arc status --json`                   |       529 |            498 |           625 |         1,415 |
| `arc status --project --json`         |       608 |            583 |           698 |         1,620 |
| `arc locus`                           |       649 |            606 |           805 |         1,822 |
| `arc inbox personal`                  |       360 |            353 |           594 |         1,119 |
| `arc inbox timing-active-0000`        |       388 |            371 |           461 |         1,166 |
| `arc inbox project`                   |       368 |            358 |           553 |         1,122 |

- On hosted Linux both session-start commands are within their 2 s bar, at 1.46 and 1.41 s.
- The Linux leg failed on the ten-file fan-out alone and the Windows leg on it alone, at 6,531 ms against 6,000, as
  Windows did in two of the first run's three (A1, Task 6.R). macOS passed, and every timed command sample passed its
  checks on all three.

### Phase 5's saving (2026-12-14)

The ref-update session's effect on the two store files SC10 counts, between `19560820a9`, the parent of the commit that
adds the session (`95fb079e1f`), and `175dc12e61`, where the store's transactions use it.

**Linux,** top-level Git starts from `GIT_TRACE2_EVENT` (a `start` whose `sid` has no parent), each file run twice at
each commit, both runs agreeing:

| File                                    | Before |  After | Fewer | `update-ref` before | `update-ref` after |
| --------------------------------------- | -----: | -----: | ----: | ------------------: | -----------------: |
| `store-ref-follow-copy-handoff.test.ts` | 11,996 | 10,702 | 10.8% |               1,640 |                346 |
| `store-ref-copy-journal-exits.test.ts`  | 10,790 |  9,566 | 11.3% |               1,528 |                304 |

**Windows,** `store-ref-copy-journal-exits.test.ts` on the desktop's Windows runner, as Vitest reports its duration:

| Selection                                   | Before  | After   | Saved  | Passed / failed, both |
| ------------------------------------------- | ------: | ------: | -----: | --------------------- |
| Whole file                                  | 561.5 s | 529.6 s | 31.9 s | 18 / 3                |
| The 17 cases that passed in both whole runs | 468.0 s | 433.0 s | 35.0 s | 14 / 3 and 16 / 1     |

- Three of the file's cases fail on that runner at both commits; on hosted Windows `main`'s nightly `49254464210` fails
  17 of its 21. The result gates nothing.
- The new session and scope cases passed on Linux and on the desktop's Windows runner, in both ref formats and both
  layouts.

### Phase 6's counts (2026-12-15)

**Five runs a case at `175dc12e61`,** on a development machine's Linux runner and in CI's `e2e` job (run
`49475265634`, job `E2E Tests (1)`, dispatched at the pushed head with Phase 5's platform files): in each place every
case's five runs gave the same counts, the two places gave the same counts for every case, and no run decoded or parsed
a key twice in one session. Small and large store, with starts equal at the two:

| Command                               | Case      |    Starts |      Decodes | Metadata parses | Content parses |
| ------------------------------------- | --------- | --------: | -----------: | --------------: | -------------: |
| `arc status --json`                   | long-idle |   98 / 98 | 500 / 12,500 |     689 / 8,189 |    184 / 1,684 |
| `arc agenda session-init --json`      | caught-up | 108 / 108 | 616 / 16,216 |     224 / 8,024 |    258 / 2,358 |
| `arc status --session-init --json`    | caught-up | 106 / 106 | 549 / 15,849 |     207 / 8,007 |    255 / 2,355 |
| `arc status --session-handoff --json` | caught-up |   42 / 42 |  185 / 6,185 |     162 / 1,662 |    158 / 1,658 |
| `arc status --json`                   | caught-up |   14 / 14 |  151 / 6,151 |     152 / 1,652 |    150 / 1,650 |
| `arc status --project --json`         | caught-up |   18 / 18 |  200 / 5,000 |     152 / 1,652 |    200 / 2,000 |
| `arc locus`                           | caught-up |   16 / 16 |  173 / 6,173 |     152 / 1,652 |    154 / 1,654 |
| `arc inbox personal`                  | caught-up |   13 / 13 |        1 / 1 |           2 / 2 |          2 / 2 |
| `arc inbox timing-active-0000`        | caught-up |   13 / 13 |    2 / 3,002 |     152 / 1,652 |          2 / 2 |
| `arc inbox project`                   | caught-up |   13 / 13 |        1 / 1 |           2 / 2 |          2 / 2 |

- Session start's two commands start one process fewer than at Phase 4's close (108 and 106 against 109 and 107), from
  the ref-update session. Every other row is as Phase 4 left it.
- No content parse in a session reported its result as not kept, so the table names no kind: the counts file passes
  with `notKeptKinds` empty, and it fails such a parse of a kind the table does not name.
- These are the rows `storeLatencyBounds` now holds. With one run a case the counts file took 1,012 s on the m4 mini's
  Linux runner, where five runs took 1,438 s; in CI five runs took 2,765 s and held `E2E Tests (1)` for 47 minutes,
  against 10 to 13 for the other three shards. `test-cost-budgets.json` gives the four e2e shards 343 to 413 s each, so
  the file alone is over twice the largest locally, and on hosted Linux likely about five times (an estimate from the
  five-run ratio).

### Phase 6's command timings (2026-12-15)

**The nine command cases at both sizes,** before 6.3.b sets bounds, at `993ea48ea5` with the large cases added, on the
Air's Linux runner and the desktop's Windows runner. Medians of 11 samples in ms, each case on its own copy of the
fixture:

| Command                               | Bar | Linux, 200 | Linux, 2,000 | Windows, 200 | Windows, 2,000 |
| ------------------------------------- | --: | ---------: | -----------: | -----------: | -------------: |
| `arc agenda session-init --json`      | 2 s |      1,008 |        5,241 |        6,512 |         24,608 |
| `arc status --session-init --json`    | 2 s |        949 |        5,086 |        6,206 |         22,905 |
| `arc status --session-handoff --json` | 2 s |        458 |        1,449 |        1,579 |          3,393 |
| `arc status --json`                   | 1 s |        295 |        1,189 |        1,045 |          2,528 |
| `arc status --project --json`         | 1 s |        351 |        1,513 |        1,176 |          3,403 |
| `arc locus`                           | 1 s |        390 |        1,370 |        1,320 |          2,955 |
| `arc inbox personal`                  | 1 s |        213 |          230 |          870 |            893 |
| `arc inbox timing-active-0000`        | 1 s |        226 |          334 |          908 |          1,084 |
| `arc inbox project`                   | 1 s |        218 |          230 |          867 |            883 |

- On Linux the two session-start commands took 5.2 and 5.1 s at 2,000 units against their 2 s bar. Hosted Linux's
  medians from 6.3.b's dispatch decide 6.3.c.
- **Duration.** The file took 1,117 s on Linux, with large cases of 72 to 132 s, and 8,681 s (145 minutes) on the
  desktop's Windows runner, with large cases of 599 to 894 s. One fixture build for both sizes took 40 s on Linux and
  364 s on Windows.
- **The per-case limit is 900 s,** and the desktop's large agenda case took 894 s. About 590 s of each large Windows
  case is copying the fixture and removing the copy: a large inbox case whose samples total about 11 s took 599 s.
- **Hosted Windows, estimated.** Run `49449805878` at `19560820a9` ran the small cases at 0.6 to 0.8 of the desktop's
  time, and its timing job took 32 minutes. At those ratios the large cases add about an hour, putting the job at
  about 100 to 110 of its 150 minutes and its longest case near 600 of 900 s. 6.3.b's dispatch measures both.
- The native case failed on both runners on the ten-file fan-out alone: 754.8 ms against 750 on Linux, and 7,384 ms
  against 6,000 on Windows. It failed the same way on hosted Linux and Windows in run `49449805878` (936 and
  6,531 ms), before this change. 6.R gives the fan-out measured bounds (A1). The 18 command cases passed on both.

### Session start's pull share (2026-12-15)

**For 6.3.c's attribution (§ 1.7), local and before the hosted medians:** the two session-start commands at
`17c7da370f` on the m4 mini's Linux runner, each on a fresh copy, with the state pull on as timed and with
`session.remote_sync: disabled` appended to the checkout's config. Medians of 11 samples in ms, then the last sample's
decodes, metadata parses and content parses:

| Command                            | Units | Pull on | Pull off | Pull's part | Counts on              | Counts off             |
| ---------------------------------- | ----: | ------: | -------: | ----------: | ---------------------- | ---------------------- |
| `arc agenda session-init --json`   |   200 |   1,081 |      611 |         470 | 616 / 224 / 258        | 466 / 169 / 208        |
| `arc status --session-init --json` |   200 |   1,013 |      545 |         468 | 549 / 207 / 255        | 399 / 152 / 205        |
| `arc agenda session-init --json`   | 2,000 |   5,948 |    2,558 |       3,390 | 16,216 / 8,024 / 2,358 | 10,066 / 1,669 / 2,008 |
| `arc status --session-init --json` | 2,000 |   5,720 |    2,316 |       3,404 | 15,849 / 8,007 / 2,355 | 9,699 / 1,652 / 2,005  |

- At 2,000 units the pull is about 57 to 60% of the time, and without it the command still takes 2.3 to 2.6 s against
  its 2 s bar. Both parts miss.
- Turning the pull off removes about 6,150 decodes and 6,350 metadata parses at 2,000 units against 150 and 55 at 200:
  the pull's comparison of every current folder with every incoming one, which grows with the store. The split assumes
  the pull changes nothing the command reads after it; per-phase events or a profile would show that directly.

### Where the pull's work goes (2026-12-15)

**For 6.3.c's attribution, local:** `arc agenda session-init --json` on the 2,000-unit fixture at `17c7da370f`, on the
desktop's WSL runner, three CPU-profiled runs with the pull on and three with `session.remote_sync: disabled`. The pull
took 5.0 s of a 9.1 s median there (4.1 s without it), against 3.4 s on the m4 mini. The fixture's state remote holds
the same refs as the checkout, so the pull merges nothing.

- **Repeated reads inside one pull, about 0.6 s of the 5.0 s.** Before the session opens, each of the 1,500 archived
  units' metadata blobs is parsed four times (6,372 parses of 1,503 blobs) and each of 3,000 archive folders is decoded
  twice (6,009 decodes of 3,009 keys). Metadata parsing adds 0.72 s and folder decoding 0.18 s; one parse and one
  decode would remove about two thirds of that. The pull's folder evidence is kept by quarter ref and tip, not by
  folder.
- **The checks themselves, the rest.** The pull's lifecycle checks (ended twice, pending ends, withdrawals, holds,
  reopens) visit every ended unit's archive folder and history on each pull. The added self time is 1.6 s waiting on
  Git, 0.41 s starting Git processes, about 0.17 s reading lifecycle histories and the rest spread thinly. Skipping
  them when nothing moved would change which standing notices a pull reports, so that is a design of its own.
- **At 200 units** the pull is 470 ms of the agenda's 1,081 ms, and removing its repeats would save about 50 ms.

### Phase 6's hosted timings (2026-12-15)

**Run `49538292999`**, the timing job alone (`portability_timing_only`) at `17c7da370f`. Each cell is the median of 11
samples in ms, then the bound set from it: the median plus a third, rounded up, as the projection timing bounds were
set. The two session-start commands' small-store Linux bounds are held at their 2 s bar, which the rule would pass
(2,195 and 2,041).

| Case                | Units | Linux bar |         Linux |          macOS |         Windows |
| ------------------- | ----: | --------: | ------------: | -------------: | --------------: |
| agenda              |   200 |     2,000 | 1,646 / 2,000 |  3,510 / 4,680 |   5,760 / 7,680 |
| status session-init |   200 |     2,000 | 1,530 / 2,000 |  2,463 / 3,285 |   5,652 / 7,536 |
| handoff             |   200 |     2,000 |   836 / 1,115 |    956 / 1,275 |   1,888 / 2,518 |
| status              |   200 |     1,000 |     545 / 727 |      716 / 956 |   1,098 / 1,464 |
| project             |   200 |     1,000 |     628 / 838 |      688 / 918 |   1,270 / 1,694 |
| locus               |   200 |     1,000 |     647 / 863 |    838 / 1,118 |   1,373 / 1,831 |
| inbox personal      |   200 |     1,000 |     382 / 510 |      453 / 604 |     863 / 1,151 |
| inbox active        |   200 |     1,000 |     385 / 513 |      465 / 620 |     912 / 1,216 |
| inbox project       |   200 |     1,000 |     372 / 497 |      456 / 609 |     877 / 1,169 |
| agenda              | 2,000 |     2,000 | 6,925 / 9,234 | 9,202 / 12,270 | 14,146 / 18,862 |
| status session-init | 2,000 |     2,000 | 6,487 / 8,650 | 9,285 / 12,380 | 13,770 / 18,360 |
| handoff             | 2,000 |     2,000 | 2,336 / 3,116 |  2,254 / 3,006 |   3,929 / 5,239 |
| status              | 2,000 |     1,000 | 1,900 / 2,533 |  2,169 / 2,893 |   2,925 / 3,900 |
| project             | 2,000 |     1,000 | 2,473 / 3,298 |  2,314 / 3,086 |   3,698 / 4,931 |
| locus               | 2,000 |     1,000 | 2,172 / 2,896 |  3,152 / 4,203 |   3,451 / 4,602 |
| inbox personal      | 2,000 |     1,000 |     379 / 506 |      421 / 562 |     920 / 1,227 |
| inbox active        | 2,000 |     1,000 |     579 / 773 |      662 / 884 |   1,116 / 1,488 |
| inbox project       | 2,000 |     1,000 |     380 / 507 |      533 / 711 |     957 / 1,276 |
| ten-file fan-out    |     — |       750 | 1,422 / 1,897 |  2,137 / 2,850 |   6,644 / 8,860 |

- **The jobs:** Linux took 25 minutes, macOS 48 and Windows 116 of its 150. Windows' longest case was the large agenda
  at 617 s of its 900 s limit.
- **What failed:** only the ten-file fan-out, on Linux (1,422 against 750) and Windows (6,644 against 6,000), as in every
  hosted run before it. Its row here is the measured bound that 6.R gives it. All 18 command cases passed with no bound.
- **At 2,000 units on Linux** six commands miss their bar: the two session-start commands at 3.2 to 3.5 times the
  bar, handoff at 2,336 ms, and `arc status`, `arc status --project` and `arc locus` at 1.9 to 2.5 s against 1 s.
  Only the two session-start commands pull. A3 records the attribution.

### Phase 6's seeded regressions (2026-12-15)

**For 6.6:** one throwaway build of `33bfe34f81` carried seven seeds, each in its own measured command and keyed to
that command's arguments, and the count check ran those commands' cases on the m5 Air's Linux runner. Four seeds add
real work. The three removals keep the command's output intact by withholding one count at its source, which is what
the check sees when work is really removed. The seed diffs and both logs are kept in the unit's runs folder.

| Seed                  | Command                               | How                                                    | 200 units       | 2,000 units         |
| --------------------- | ------------------------------------- | ------------------------------------------------------ | --------------- | ------------------- |
| Extra Git start       | `arc inbox personal`                  | `git --version` started as the CLI loads               | 14 against 13   | 14 against 13       |
| Removed Git start     | `arc status --json`                   | one Git process run without Git's trace variable       | 13 against 14   | 13 against 14       |
| Extra decode          | `arc inbox project`                   | the first decode run again outside the session         | 2 against 1     | 2 against 1         |
| Repeated decode       | `arc inbox timing-active-0000`        | the first decode run again in its session              | 3 against 2     | 3,003 against 3,002 |
| Extra metadata parse  | `arc locus`                           | the first metadata blob parsed again outside a session | 153 against 152 | 1,653 against 1,652 |
| Removed decode        | `arc status --project --json`         | the first decode's event withheld                      | 199 against 200 | 4,999 against 5,000 |
| Removed content parse | `arc status --session-handoff --json` | the first content parse's event withheld               | 157 against 158 | 1,657 against 1,658 |

- Every case failed at both sizes as `count-mismatch`, naming the command, case, size, metric, count and the whole row.
  The repeated decode also failed as `repeated-in-session`, naming the key, its session and two occurrences; the extra
  decode outside a session did not.
- The first run placed both Git-start seeds in a spawn path those two commands never use, and their cases passed. The
  rerun put them where the commands start Git (`createExecaGitExec`, `createExecaRawGitExec`).

### Phase 6's segment dispatch (2026-12-15)

**For 6.6:** run `49581026776` at `33bfe34f81`, dispatched with `run_portability_pair=true`, and its failed jobs rerun
once as the timing bounds' free look.

- **Counts.** The `e2e` job passed at the set rows on the first attempt.
- **Time, first attempt.** Hosted Linux missed all 18 command bounds, by 6 to 27%: `arc agenda session-init` took
  2,291 ms at 200 units against 2,000, and `arc status --json` 3,221 at 2,000 units against 2,533. macOS missed one
  (`arc status --json` at 2,000 units, 3,181 against 2,893) and Windows six, by 1 to 3%.
- **The runner, not the build.** Linux work the build does not change was as slow: the fixture build took 1,719 ms
  against 1,182 in the bounds' run `49538292999`, the store layout's read and write medians 42 and 155 ms against 30
  and 108. The merge of `main` changed no store, Git or projection source; its one per-command addition, the review
  root's check, starts Git only in a path shaped like a review root.
- **Time, rerun.** All three timing jobs passed. Linux's medians came back to the bounds' run: `arc agenda
  session-init` 1,583 ms against 1,646 there, `arc status --json` 548 against 545. macOS ran faster than the bounds'
  run (`arc agenda session-init` 1,766 against 3,510).
- **Spread between runs.** Across `49449805878`, `49538292999` and this run's first attempt, hosted Linux's `git
  for-each-ref` start took 6.9, 15.6 and 17.6 ms, and the ten-file fan-out 936, 1,422 and 1,853 ms. A bound a third over
  one run's median does not hold a runner that much slower.
- **Windows' duration.** The timing job took 110 minutes against Linux's 38 and macOS's 48. Each command case copies
  its fixture, settles twenty checkouts and deletes the copy: about 410 s a case at 2,000 units and 48 s at 200, 69 of
  the job's minutes, against 17 minutes of samples. 6.R2 shares the copy.
- **Windows shard 6** failed a different time limit on each attempt, neither in a file this unit changes:
  `removal-archive-persist.test.ts` ('release' lands an opened 'existing' archive file) at 31 s, which takes 7 to 11 s
  elsewhere, and `save-relock.test.ts` (ongoing=true) at 30.5 s, which took 22 s on the first attempt and 18 s on
  `main`'s nightly `49507402249`. Both files passed in that nightly; `portability:verdict` found no per-case report.
- **Lint.** `lint:adr:status` refuses ADR-046 and ADR-047 while they read Proposed: a new ADR merges Accepted.

### 6.6's second dispatch (2026-12-15)

**For 6.6:** run `49676086518` at `9ca9c57219`, with the ADRs accepted and 6.R2's shared copies, dispatched with
`run_portability_pair=true`. Every failure on the first attempt was a timing-bound miss, so its failed jobs were rerun
once under the Owner's rule for timing misses.

- **Passed on the first attempt:** the `e2e` job at the set rows, lint, and all fourteen shards of the Windows and macOS
  pair, Windows shard 6 among them.
- **Windows** passed in 51 minutes, against 110 in run `49581026776`. Its medians sat 1.20 to 1.32 times the bounds'
  run, against bounds at 1.33, on a runner as slow as that run's first attempt: there fresh copies gave 1.25 to 1.38,
  and here each command came within 1 to 5% below it.
- **Linux** missed all 18 command bounds on the first attempt, at 1.49 to 1.67 times the bounds' run. The runner was as
  slow as `49581026776`'s first attempt, which missed all 18 on fresh copies: materialization took 2,085 ms against
  2,095 there and 1,346 in the bounds' run. The rerun passed every command at 0.93 to 1.09 times the bounds' run.
- **macOS** missed 9 on the first attempt and 6 on the rerun. Four missed on both:

| Case                                          | Bound, ms | First attempt |  Rerun |
| --------------------------------------------- | --------: | ------------: | -----: |
| `arc status --project --json`, 200            |       918 |         1,107 |  1,032 |
| `arc agenda session-init --json`, 2,000       |    12,270 |        13,100 | 16,619 |
| `arc status --session-handoff --json`, 2,000  |     3,006 |         3,472 |  3,285 |
| `arc status --project --json`, 2,000          |     3,086 |         3,938 |  3,404 |

- **macOS before the shared copies.** On fresh copies, `49581026776` missed one macOS case on its first attempt and
  none on its rerun. Hosted macOS also moves far between runs on its own: that rerun's no-change start took 30 ms, the
  bounds' run 60, and this rerun 97. On the m4 mini's native macOS the shared copy costs 1 to 4% (§ 6.R2's shared
  copies), a small fraction of these misses; whether hosted macOS pays more for it has not been measured.
- **Per-sample times** on hosted macOS climb or fall within a case: on the rerun `arc status --session-handoff` at
  2,000 units rose from 2,582 to 4,970 ms over its eleven samples, and `arc inbox project` at 200 fell from 1,041 to
  516.

### 6.6's third attempt (2026-12-16)

**Allowed once by the Owner** after the two hosted probes below: run `49676086518`'s macOS timing job rerun a third time
at `9ca9c57219`, bounds unchanged. It missed three cases, all at 2,000 units: `arc status --session-handoff --json` at
3,660 ms against 3,006, `arc status --project --json` at 3,194 against 3,086, and `arc inbox timing-active-0000` at 938
against 884. The first two have missed on all three attempts. Every 200-unit case passed, at 0.8 to 1.1 times the bounds'
run, within or just above the fresh-copy runs' range.

Medians at 2,000 units on hosted macOS, in ms:

| Run                        | Copy   | Handoff | Project | Inbox active | Status at session init |
| -------------------------- | ------ | ------: | ------: | -----------: | ---------------------: |
| `49538292999`, the bounds' | fresh  |   2,254 |   2,314 |          662 |                  9,285 |
| `49581026776`, attempt 1   | fresh  |   2,889 |   3,046 |          631 |                  9,943 |
| `49581026776`, attempt 2   | fresh  |   2,140 |   2,204 |          465 |                  6,949 |
| `49676086518`, attempt 1   | shared |   3,472 |   3,938 |          811 |                 11,456 |
| `49676086518`, attempt 2   | shared |   3,285 |   3,404 |          854 |                 11,658 |
| `49676086518`, attempt 3   | shared |   3,660 |   3,194 |          938 |                 11,532 |
| Bound                      |        |   3,006 |   3,086 |          884 |                 12,380 |

- At 2,000 units the three shared-copy attempts ran handoff, project, the active inbox and `arc status --session-init`
  slower than all three fresh-copy attempts, while the third attempt matched them at 200 units. Every fresh-copy run
  came before every shared-copy one, and the hosted presence probe covered 200 units only. `49581026776`'s first
  attempt, on fresh copies, also ran three 2,000-unit commands about 1.3 to 1.5 times the bounds' run, so the split
  leans toward the shared copy at 2,000 units without showing it. § Hosted macOS at 2,000 units then cleared it.

### Hosted macOS at 2,000 units (2026-12-16)

**For 6.6's stop, after the third attempt:** the presence probe below, run at 2,000 units on one hosted macOS runner in
run `49854798262`, on 6.6's runner image (`20261111.635`). It timed three commands on a fresh copy with no shared copy on
disk, on a fresh copy with one and its snapshot present, and on the shared copy after a reset, over two rounds with the
order of the fresh conditions swapped. Medians in ms, rounds 1 and 2:

| Command                               | Fresh, no shared copy | Fresh, shared copy present | Shared copy after reset | Bound |
| ------------------------------------- | --------------------: | -------------------------: | ----------------------: | ----: |
| `arc status --session-handoff --json` |          3,907, 3,397 |               3,077, 3,976 |            2,354, 2,965 | 3,006 |
| `arc status --project --json`         |          3,382, 3,460 |               2,637, 3,392 |            2,704, 2,749 | 3,086 |
| `arc inbox timing-active-0000`        |              755, 931 |                   561, 696 |                620, 626 |   884 |

- **The shared copy is not the cause at 2,000 units either.** The reset copy, as the timed cases use it, was the fastest
  condition in four of six blocks and under every bound. Fresh copies with no shared copy, as the cases ran before
  6.R2, missed the bound in five of six blocks.
- **A shared copy on disk slowed nothing:** fresh copies with one present ran faster than without in five of six
  blocks.
- **This runner was slow:** the command fixture built in 167 s, against 83 to 134 in the six timing attempts. The split
  between the fresh-copy and shared-copy attempts follows when they ran, not the copy. The misses come from hosted
  macOS's speed varying more between runs than bounds a third over one run's median allow.

### Hosted macOS: a fresh copy against the shared one (2026-12-16)

**For 6.6's stop:** a throwaway branch at `9ca9c57219` added one file to the timing project, run on one hosted macOS
runner through `portability_files` in run `49811219006`. For each case it timed eleven samples on a fresh copy made just
before them, as the cases did before 6.R2, and eleven on the size's shared copy after a reset, with the arm timed first
alternating from case to case. Each size's shared copy was prepared before its first case, and a fresh copy was removed
just before the next was made, so no deletion ran straight before a timed block. Medians in ms:

| Case                                         | First  |  Fresh | Shared | Shared ÷ fresh |  Bound |
| -------------------------------------------- | ------ | -----: | -----: | -------------: | -----: |
| `arc status --project --json`, 200           | fresh  |  1,033 |    897 |           0.87 |    918 |
| `arc agenda session-init --json`, 2,000      | shared | 12,908 | 10,937 |           0.85 | 12,270 |
| `arc status --session-handoff --json`, 2,000 | fresh  |  3,235 |  3,508 |           1.08 |  3,006 |
| `arc status --project --json`, 2,000         | shared |  3,675 |  3,331 |           0.91 |  3,086 |
| `arc inbox personal`, 2,000                  | fresh  |    440 |    488 |           1.11 |    562 |

- **A reset costs nothing measurable against a fresh copy beside it.** The ratio changes sign from case to case, and in
  four of the five the arm timed first was the faster. With one block per arm this rules out the misses' 1.4 to 1.8
  times the bounds' run, not the m4 mini's 1 to 4%.
- **Fresh copies missed too, with the size's shared copy and its snapshot on disk.** The fresh-copy arm exceeded the
  bound in all four cases that missed on both of 6.6's attempts, by 5 to 19%, at about 1.4 to 1.6 times the bounds'
  run, while `arc inbox personal` ran at 1.04.
- **Not shown to be the runner.** The CLI's source is the same at `33bfe34f81`, the head of the fresh-copy run
  `49581026776`, and at `9ca9c57219`: only the two ADRs' status lines and the timing test's copies differ. The five
  timing runs used one runner image (`20261111.635`; the probe ran on `20261207.648`). The work done before any shared
  copy exists ran at like speeds in the runs that missed and those that passed: the command fixture built in 133 and
  127 s against 134, 117 and 83, and the fresh-copy evidence cases came within 7% of the slowest passing run. The
  commands still ran about 1.5 times slower: `arc status --project` at 200 units took 688, 722 and 579 ms in the bounds'
  run and `49581026776`'s two attempts, and 1,107 and 1,032 ms in 6.6's, when only the 200-unit shared copy was on disk.
  Every run that missed had a shared copy and its snapshot on disk, the probe's fresh arm included, and none that passed
  did.
- A fresh 2,000-unit copy took 151 to 190 s to prepare here and a reset 5 to 11 s; the shared copy with its snapshot
  took 227 s. Samples drifted within blocks again: `arc status --project` at 2,000 units on the shared copy ran 2,862 to
  3,541 ms for eight samples and 4,262 to 4,548 for the last three.

**On the m4 mini's native macOS** a throwaway run timed `arc status --project --json` and `arc inbox personal` on fresh
200-unit copies with no shared copy on disk and with one and its snapshot present, alternating over four rounds, and on
the shared copy after a reset. The fresh copies' medians matched within 4 ms in every round, at 333 to 346 ms and 212 to
219, and the reset copy ran 1 to 3% slower on `arc status --project`, as in the pairs below.

**On hosted macOS** the same file ran in run `49830477794`, on 6.6's runner image (`20261111.635`). A shared copy on disk
slowed nothing there either, and the reset copy was the fastest. Medians of `arc status --project --json` at 200 units,
rounds 1 to 4, in ms:

| Condition                        | Round 1 | Round 2 | Round 3 | Round 4 |
| -------------------------------- | ------: | ------: | ------: | ------: |
| Fresh copy, no shared copy       |     760 |     753 |     700 |     750 |
| Fresh copy, shared copy present  |     683 |     726 |     702 |     676 |
| Shared copy after reset          |     680 |     724 |     658 |     658 |

- `arc inbox personal` ran 418 to 551 ms without a shared copy, 419 to 484 with one present and 428 to 493 after a
  reset.
- Every condition came in under the 918 ms bound, which 6.6's attempts missed at 1,107 and 1,032 ms on the same image.
  Neither the shared copy nor its reset accounts for the 200-unit misses. Hosted macOS runs `arc` commands up to about
  twice as slowly on some runners as on others, while the fixture's build and the fresh-copy evidence cases run at like
  speeds on both, so those cases do not show which runner a run drew.

### 6.6's closing dispatch (2026-12-16)

**For 6.6:** run `49898105986` at `2e16e14b2d`, after A4 and 6.R3, dispatched with `run_portability_pair=true`. Every
job passed on its first attempt, the fourteen shards of the Windows and macOS pair among them.

- **Counts.** The `e2e` job ran `store-cli-counts.e2e.test.ts`'s 11 cases at the set rows, in 1,894 s.
- **Time.** Each command's median against its bound, the fan-out's median and bound in ms, and the timing tests' time:

| Platform | Commands     | Fan-out       | Tests   |
| -------- | ------------ | ------------- | ------: |
| Linux    | 0.74 to 0.84 | 1,035 / 1,897 |   733 s |
| macOS    | 0.48 to 0.88 | 1,889 / 2,850 | 1,119 s |
| Windows  | 0.88 to 0.96 | 6,067 / 8,860 | 2,665 s |

- **macOS ran fast**, near or below the bounds' run: the 200-unit agenda took 2,248 ms against 3,510 there, and the two
  commands that had missed on every attempt, `arc status --session-handoff --json` and `arc status --project --json` at
  2,000 units, 2,604 and 2,711 against bounds of 3,006 and 3,086. No median went over its bound, so the report path A4
  added did not run; each command's entry in the report carries its `boundMs`.
- **Windows sat closest:** every command at 0.88 to 0.96 of its bound, `arc inbox timing-active-0000` at 2,000 units the
  highest at 1,424 ms against 1,488.

### Merging `main` after Phase 6 (2026-12-16)

`a40457e66b` merged 121 commits of `main` after 6.6 closed, and `f3c90ab073` renumbered this unit's ADRs to ADR-048 and
ADR-049 after main's ADR-046 and ADR-047. Four files conflicted, each with main's change that keeps an entry list
readable when one entry is malformed: the inbox handler and listing take main's set-aside entries under this unit's
refusal helper and read session, session context takes `readEntryList` beside the store handle, and `readRefContent`
keeps a record whose refused entries are set aside readable while its parse stays memoized once a session. At the
merged head, `store-cli-counts.e2e.test.ts`' 11 cases passed at the set rows on the m4 mini's Linux runner, with the
session-counts suite and the ten other tests that import the four files.

### 6.R2's shared copies (2026-12-15)

**What a timed command's copy costs.** A throwaway probe prepared each fixture's copy, ran the nine caught-up commands
once each on it, and walked the copy after each. Times in seconds:

| Size  | Runner          | Copy | Settle 21 checkouts | Walk | Remove | Entries |
| ----- | --------------- | ---: | ------------------: | ---: | -----: | ------: |
| 200   | m4 mini Linux   |  0.5 |                 7.7 |  0.3 |    0.1 |  11,953 |
| 2,000 | m4 mini Linux   |  1.1 |                  72 |  3.1 |    0.5 |  78,929 |
| 200   | desktop Windows |  4.2 |                  87 |  2.1 |    3.1 |  11,750 |
| 2,000 | desktop Windows |  9.1 |                 601 |   18 |     17 |  76,917 |

- **Settling is the cost**, not copying: `settleTimingCheckouts` projects into all twenty linked checkouts.
- **What each command changes.** Every command rewrites the current unit's projection index and its
  `.arc/system/.local/projection/reference`. The first session start's pull also rewrites two Git indexes and adds the
  pulled refs under `refs/arc-remotes/origin/` (215 at 200 units, 524 at 2,000), which a later command on a copy that
  kept them would read.
- **Size.** The settled 2,000-unit copy holds about 1.2 GB, 1.1 GB of it the linked checkouts' projected files, in
  memory-backed `/dev/shm` on Linux. A byte snapshot beside it ran out of room on the m5 Air.
- **Written in place.** The projection rewrites `.arc/system/.local/projection/reference` where it stands, so a hard link
  to it does not keep its prepared bytes; the projection index is written beside and renamed into place. The snapshot
  therefore copies Git's state (outside `.git/objects/`) and each checkout's `.arc/system/.local/`, and links the rest.
  The projection's change detection compares inode, size and time, which a relinked file keeps.

**A reset copy against a fresh one.** One throwaway run on each runner prepared a shared 2,000-unit copy, ran
`arc agenda session-init` and `arc status --session-init` on it, then reset it before each command below; a fresh copy
of the same template ran beside it. Each command took a warm-up on both, then 11 pairs in alternating order. Medians in
ms, then the median of the pairs' differences (shared minus fresh):

| Command                               | m4 mini Linux: shared, fresh | Difference | desktop Windows: shared, fresh | Difference |
| ------------------------------------- | ---------------------------: | ---------: | -----------------------------: | ---------: |
| `arc status --session-handoff --json` |                 1,593, 1,600 |         −6 |                   3,509, 3,412 |        107 |
| `arc status --json`                   |                 1,322, 1,319 |          4 |                   2,555, 2,524 |         34 |
| `arc status --project --json`         |                 1,713, 1,710 |         12 |                   3,396, 3,396 |         56 |
| `arc locus`                           |                 1,540, 1,544 |          9 |                   3,019, 2,991 |         34 |

- A reset took 3.2 s on Linux and about 17 s on Windows; preparing the shared copy with its snapshot took 94 s on Linux
  (75 s for a fresh copy) and 779 s on Windows (597 s).
- On Windows the shared copy ran 1 to 3% slower in its pairs. The fresh copy was prepared last and may sit warmer in the
  file cache; the difference is a tenth of the bounds' third and of the spread between hosted runs.
- An earlier run of the whole command group on the desktop's Windows, without pairs, put four 2,000-unit commands 35 to
  83% over the desktop's fresh-copy medians in § Phase 6's command timings, and the later ones within 3 to 16%. The
  paired run's medians match that table's, so that run met load on the desktop, not the shared copy.

**All nine commands at both sizes.** 6.6's dispatch missed on hosted macOS and Linux at 200 units, which the pairing
above did not cover, so a second throwaway run paired every command at both sizes on the m4 mini's native macOS and the
desktop's WSL Linux. It made both copies before any command and ran the two session-start commands last, so the fresh
copy had pulled nothing while the others were paired. Median of the pairs' differences, shared minus fresh, in ms and as
a share of the fresh median:

| Command                               | macOS, 200 | macOS, 2,000 | Linux, 200 | Linux, 2,000 |
| ------------------------------------- | ---------: | -----------: | ---------: | -----------: |
| `arc agenda session-init --json`      | 33 (3.4%)  |   56 (1.5%)  |   5 (0.3%) |  −12 (−0.1%) |
| `arc status --session-init --json`    | 25 (2.7%)  |   58 (1.6%)  |   6 (0.3%) |  −34 (−0.4%) |
| `arc status --session-handoff --json` | 13 (3.3%)  |   15 (1.2%)  | −7 (−0.8%) |     7 (0.3%) |
| `arc status --json`                   |  6 (2.1%)  |   11 (1.0%)  |   0 (0.0%) |    39 (1.9%) |
| `arc status --project --json`         |  8 (2.4%)  |   15 (1.2%)  | −9 (−1.3%) |  −31 (−1.2%) |
| `arc locus`                           | 13 (3.8%)  |   14 (1.2%)  | −4 (−0.5%) |  −29 (−1.2%) |
| `arc inbox personal`                  |  0 (0.0%)  |    0 (0.0%)  | −1 (−0.2%) |    11 (2.6%) |
| `arc inbox timing-active-0000`        |  2 (0.9%)  |    3 (0.9%)  | −3 (−0.7%) |   −4 (−0.7%) |
| `arc inbox project`                   |  1 (0.5%)  |    1 (0.4%)  |   0 (0.0%) |     0 (0.0%) |

- **Linux** shows no cost: each command's differences change sign from pair to pair.
- **macOS** shows a small one: the session-start and status commands' differences take the same sign in nearly every
  pair, 2 to 4% at 200 units and 1 to 2% at 2,000, and the inbox commands stay under 1%. The cause is not shown. It
  makes the timed cases slower rather than faster, by under a tenth of the bounds' third, while the hosted cells that
  missed ran 1.4 to 1.8 times the bounds' run.
- A reset took 0.2 s at 200 units and 1.6 s at 2,000 on the m4 mini's macOS, and 0.5 and 3.5 s on the desktop's WSL.

## A1 — The fan-out's bound (2026-12-11)

**Finding.** Tasks 1.5.a and 1.6 fail the timing file on a ten-file fan-out median over `tenFileFanOut` and run it on
hosted Linux. Three hosted runs of the Phase 1 build put Linux's median at 1,571, 1,557 and 1,431 ms against 750 ms, and
Windows' at 5,362, 6,563 and 6,820 ms against 6,000 (§ The first run). No task changes the fan-out, and § Non-Goals keeps
its check in each sibling, so the Linux leg would fail at the verified head and take SC6's run with it. Until 1.5.a the
timing file checked only that each median was finite, so `main`'s green nightly runs never held the fan-out to its
budget.

**Superseded text** (§ 1.6 ¶1 before A1):

> The per-command time cases join `store-ref-projection-timing.test.ts`, whose fixture they extend. They and the
> existing ten-file fan-out case fail on a median over its bound on every platform that has one. Today that file checks
> only that each median is a finite number, and `store-ref-timing.test.ts` asserts its budgets on Windows alone. Each
> timed sample runs with a subscriber to the projection-start and pull channels only (§ 1.3), shows that evidence as
> § 1.3 requires, and passes the checks of its output once its clock stops, so a sample that skipped a part fails rather
> than setting a bound.

**Decision** (approved 2026-12-14). The timing check holds the fan-out to bounds measured on each hosted platform, in the
table that holds the commands' bounds. `tenFileFanOut` keeps the bar's figures as the threshold of the fan-out notice a
checkout reports (`projectionTripwires`), and the latency ADR states Linux's bound beside 750 ms. The fan-out's own cost
stays with personal Errand `66d98e09`, which skips the tracked-state check on a sibling whose `HEAD` has not moved.
Declined: breaching § Non-Goals to make the fan-out faster here, which would need it about halved on hosted Linux with
nothing yet showing that is reachable.

**Depth and review.** Depth `low`, a determinate correction. Spec-review's coherence and grounding slices ran over the
delta, and task-audit's grounding floor over 6.R; no independent pass, which the amendment procedure omits at `low`.

**Sweep.**

| Element                       | Disposition                                                                      |
| ----------------------------- | -------------------------------------------------------------------------------- |
| § The bar, the fan-out bullet | Folded: says the check holds measured bounds, pointing to § 1.6                  |
| § 1.6 ¶1                      | Revised in place (A1)                                                            |
| § 10, the latency ADR         | Folded: it states the gap                                                        |
| SC6                           | Unaffected: the timing cases still fail on a median over bound on all three      |
| SC13                          | Appended                                                                         |
| 1.5 (done)                    | `_Amended in:_ 6.R (A1)`: its bound now comes from the measured table            |
| 1.6 and 1.7 (done)            | Unaffected: the Linux leg and the recorded miss stand                            |
| 6.3.b                         | Unaffected: sets the commands' bounds; 6.R takes the fan-out's from its dispatch |
| 6.4                           | Unaffected text: its ADR holds what § 10 lists, now the gap too                  |
| 6.6 and 7.1                   | Unaffected text: 6.6 re-runs the timing job and closes A1                        |

## A2 — Former names and the pull inside a session (2026-12-14)

**Finding.** Task 3.5 removes the history walk for former names (§ 4). Two headless runs of its build traced every read
in `arc locus` and session start and found the walk the only one that can pull missing history. Locus's remaining reads
use the current capture or archive folders (`readArchivedFolder`), and the one saved-version read, the review
disposition's (`createReviewFactAccess`), takes its version from the command's own capture. Session start pulls before
it captures, and its projection-removal check reads history only through an observation that exposes no pull
(`observeProjectionReads`). Removing the walk took away the pull that 2.6.b's locus case and 2.8.c's two seed cases
exercised: a diagnostic run without it failed exactly those three. The mechanism stays covered on the handle
(`store-ref-handle-pull.test.ts`) and in handoff, whose baseline read still pulls.

**Superseded text** (§ 2.3, its bound paths, before A2):

> - **Two bound paths are known to do this,** each a retry for an ended or saved state whose history objects are
>   missing here.
>     - A review read in the locus probe: the probe passes its store to `inspectRepositoryDeliveryEntry`
>       (`siblingAccess`), and `resolveReviewInvocation` wraps that store in `retryEndedItemHistory`. A read refused
>       for missing history (`state-unresolvable` naming history refs) pulls those refs and runs once more.
>     - The handoff probe's history reads (`deriveStoreRestateCandidates`), which `readStateHistory` retries the same
>       way through the context's sync port.

**Decision** (approved 2026-12-14). Only handoff's history read is a known path that pulls inside a session; the locus
review read keeps its retry but meets no missing history once former names come from the registry. The locus case now
shows the review resolving without its history, with no fetch (SC14). The two seed cases where a pull moves a ref or
the store retire: the seed is written only after the handle reports no move, the path the retained-version case
already shows. Declined: keeping those two cases with a test wrapper that pulls through the handle, which would test a
path production no longer has.

**Depth and review.** Depth `low`, a determinate correction. Spec-review's coherence and grounding slices ran over the
delta, and task-audit's grounding floor over 3.5.R; no independent pass, which the amendment procedure omits at `low`.

**Sweep.**

| Element                               | Disposition                                                           |
| ------------------------------------- | --------------------------------------------------------------------- |
| § 2.3, its bound paths                | Revised in place (A2)                                                 |
| § 2.3, what it costs                  | Folded: `arc locus` no longer pulls mid-session                       |
| § 2.5, a Candidate or review-fix read | Unaffected: the read keeps its retry, which § 2.3 still describes     |
| § 2.9, store writes                   | Folded: session start makes no history pull                           |
| § Testing, the read session           | Revised in place (A2)                                                 |
| SC12                                  | Unaffected text: it holds the revised § Testing                       |
| SC14                                  | Appended                                                              |
| 2.6.b and 2.8.c (done)                | `_Amended in:_ 3.5.R (A2)`                                            |
| 2.4.b, 2.5.b, 2.8.d (done)            | Unaffected: their pulls run on the handle and in handoff              |
| 3.5.a and 3.5.b                       | Unaffected text: they remove the walk; 3.5.R lands with them          |
| 3.6                                   | Unaffected text: it re-runs the counts and comparison, and closes A2  |
| Phase 4                               | Unaffected: its pull is session start's own, before the session opens |

## A3 — Session start at 2,000 units (2026-12-15)

**Finding.** 6.3.b's dispatch (run `49538292999`, § Phase 6's hosted timings) put six commands over their bar at 2,000
units on hosted Linux: `arc agenda session-init` at 6,925 ms and `arc status --session-init` at 6,487 against 2 s,
`arc status --session-handoff` at 2,336 against 2 s, and `arc status`, `arc status --project` and `arc locus` at 1,900,
2,473 and 2,172 against 1 s. The three `arc inbox` selectors stay within 1 s at 2,000 units, and every command holds its
bar at 200. 6.3.b set each 2,000-unit bound from that run's median, and the counts block at both sizes as before.

**Attribution** (§ 1.7).

- **The four that do not pull.** Only the two session-start commands pull: the counts check requires the state pull's
  evidence for those alone (`requireStatePull`). The misses of handoff, `arc status`, `arc status --project` and
  `arc locus` are their reads, the part a persisted index reaches (`query-cache`; § Non-Goals ¶2, Alternative C).
- **Session start, split.** With `session.remote_sync: disabled`, the two session-start commands still took 2.3 to 2.6 s
  at 2,000 units on the m4 mini's Linux runner, and the pull added 3.4 s (§ Session start's pull share). Each part
  misses 2 s by itself.
- **The pull's own work.** On the desktop's WSL runner the pull took 5.0 s of 9.1. About 0.6 s is reads repeated inside
  one pull, each archived unit's metadata parsed four times and each archive folder decoded twice. The rest is the
  lifecycle checks, which visit every ended unit's archive folder and history on each pull (§ Where the pull's work
  goes). No index of records reaches either, since the pull compares every current folder with every incoming one
  before a session opens (`observeSyncEndedTwice`).

**Superseded text** (§ Non-Goals ¶1, its last sentence, before A3):

> A later persisted index validated against the store's tips is what holds the bar past the size this design reaches;
> this design leaves it three seams (§ 2.1) and prepays nothing for it.

**Decision** (approved 2026-12-15). The 2,000-unit bounds stay at what the hosted run measured, and the counts still
block. The reads' part stays with the persisted index. The pull's own work, its repeated reads included, goes to
`state-pull-scaling`, a planned unit in the state-storage cohort. Declined: removing the pull's repeated reads here,
which would save about 0.4 s of the pull's 5.0 s on the desktop's WSL runner and about 50 ms at 200 units, change no
pass or fail, and move the exact count rows 6.2 set.

**Depth and review.** Depth `low`, a determinate record of a measured miss and where its parts go. `_Work:_ none`: 6.3.b
set the bounds as planned, and 6.6's timing run closes A3. Spec-review's coherence and grounding slices ran over the
delta; no independent pass, which the amendment procedure omits at `low`, and no revision tasks for task-audit.

**Sweep.**

| Element                       | Disposition                                                                      |
| ----------------------------- | -------------------------------------------------------------------------------- |
| § The bar, G1 and G2          | Unaffected: the bar holds at 200 units, and starts stay equal at both sizes      |
| § Non-Goals ¶1                | Amended line appended (A3)                                                       |
| § Non-Goals ¶2                | Unaffected: `query-cache` still takes the reads past about 250 to 300 live units |
| § 1.7                         | Unaffected: it already separates the reads' part from the pull's                 |
| § 2.1, the seams              | Unaffected: they serve the reads                                                 |
| § 10, the latency ADR         | Unaffected text: what the larger store grows includes the six misses             |
| § Alternatives & Rationale, C | Folded: the index holds the commands' reads, not the pull's own work (A3)        |
| § Alternatives & Rationale, D | Unaffected: it speaks of the reads' cost                                         |
| SC1, SC2 and SC6              | Unaffected                                                                       |
| SC11                          | Unaffected text: this record is what it asks for                                 |
| 6.3.b (done)                  | Unaffected: its 2,000-unit bounds are the measured ones A3 keeps                 |
| 6.4                           | Unaffected text: its ADR records what the larger store grows                     |
| 6.6                           | Unaffected text: it re-runs the timing job and closes A3                         |

## A4 — macOS command bounds (2026-12-16)

**Finding.** 6.6's dispatch, run `49676086518` at `9ca9c57219`, missed hosted macOS command bounds on three attempts:
nine cases, then six, then three. `arc status --session-handoff --json` and `arc status --project --json` at 2,000 units
missed on all three (§ 6.6's second dispatch, § 6.6's third attempt). Linux passed on its rerun and Windows on its first
attempt. Two hosted probes found the shared copy no slower than a fresh one at either size, and at 2,000 units fresh
copies with no shared copy were the slowest (§ Hosted macOS: a fresh copy against the shared one, § Hosted macOS at
2,000 units). The slow attempts ran commands up to 1.8 times the bounds' run `49538292999` (the large agenda at
16,619 ms against 9,202), while each bound sits a third over that run's median. No task inside the design makes a slow
hosted macOS runner pass, and returning to fresh copies would be slower. Left as it was, any slow hosted macOS runner
fails `main`'s nightly and weekly timing runs and each unit's pair dispatch, and each repeat miss stops for the Owner.

**Superseded text** (§ 1.6 ¶1, its second sentence, before A4):

> They and the existing ten-file fan-out case fail on a median over its bound on every platform that has one.

**Decision** (approved 2026-12-16). On macOS each command time case reports its median beside its bound and does not
fail on it, and the run's log names each median over its bound. Linux and Windows still fail on a median over bound, and
the fan-out still fails on all three. The macOS bounds stay in the table at their values. This holds until timing bounds
are measured against a runner-speed baseline, which `test-cost-budgets` takes (its inbound entry `090d802c`). Removing
the setting, failing macOS command medians again and amending the latency ADR are its inbound entry `c1895987`, which
also carries the fan-out's risk below. Declined: re-setting the macOS bounds from the six attempts now, which is that
entry's work and would still rest on a handful of runs; and rerunning the same head again, which three attempts did not
pass.

**The fan-out on macOS.** Its bound, 2,850 ms, also sits a third over the bounds' run, and A4 leaves it failing. It
held on all six hosted macOS attempts, at 1,384 to 2,699 ms, so a slower runner than these could still fail it.

**Depth and review.** Depth `low`, read over the finding and the gap: one decision, settled at the stop, over a platform
list in the bounds table, one branch in the timing file and the latency ADR's text. Spec-review's coherence and
grounding slices, with both reader checks, ran over the delta and its surrounding text, and task-audit's grounding floor
over 6.R3 against the built code; neither found anything. No independent pass, which the amendment procedure omits at
`low`.

**Sweep.**

| Element                                    | Disposition                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------- |
| § The bar and G1, Windows and macOS bounds | Unaffected: macOS keeps measured bounds                                         |
| § 1.1, wall time and the bounds table      | Unaffected: each bound is still a median bound set from a hosted run            |
| § 1.6 ¶1                                   | Revised in place (A4)                                                           |
| § 1.6 ¶2                                   | Unaffected: the two jobs and their Linux leg stand                              |
| § 10, the latency ADR                      | Folded (A4)                                                                     |
| § Platforms                                | Folded (A4)                                                                     |
| § Testing, the timing cases' assertions    | Unaffected text: the macOS report is one of them                                |
| SC6                                        | Superseded by SC15, dispositioned `[~]` at verification                         |
| SC13                                       | Unaffected: the fan-out still fails on all three                                |
| SC15                                       | Appended                                                                        |
| The task list's criteria                   | SC13, SC14 and SC15 appended: A1 and A2 had appended theirs to the spec only    |
| 1.5 and 6.3 (done)                         | `_Amended in:_ 6.R3 (A4)`: on macOS a slower command shows in the log           |
| 6.3.c (done)                               | Unaffected: it reports Linux's misses of the bar                                |
| 6.R (done)                                 | Unaffected: the fan-out's bound still fails on macOS                            |
| 6.4 (done)                                 | Folded through 6.R3.b, which edits ADR-049's wall-clock check                   |
| Phase 6 exit criterion                     | Read under A4: on macOS the bound that fails the file is the fan-out's          |
| 6.6                                        | Unaffected text: it re-runs the timing job and closes A1, A3 and A4             |
| 7.1                                        | Unaffected text: its walk takes SC15 and dispositions SC6                       |

## A7 — What a measured run shows (2026-12-17)

**Finding.** The verification companion's second pass found eleven ways a measured part can fail inside a slot, surface
or result that reads as complete and still pass its run: a base comparison whose diff or history scan failed, or whose
local base is absent, under a `baseDistance` that reads `diverged`; a rejected tracking update inside the user pull's
result; an inbound-list probe the agenda never renders; archived records left out of project status with only a listing
warning; a refused identity inventory under `arc locus` and under session start's Errand listing; a replay that left a
file unreplaced reporting `replayed`; and the projection end skipped after the command's action. The first pass had
found seven of the kind, each fixed where it stood under the rule that the build adds the evidence of any part it finds
unshown, and the projection start's evidence drew findings at the author check and at both passes.

**Superseded text** (§ 1.3, What a measured run must show, before A7):

> A run passes only when it shows that each part it measures ran to completion. That a part did its work correctly is
> for the functional suites to show. This rule governs, and the list below is the evidence known now: where the build
> finds a measured part that it does not show, the build adds that part's evidence.

and, in the paragraph after the list:

> A part that reports a skip, a refusal or an unavailable note fails the run.

**Decision** (approved 2026-12-17). A measured run shows each listed part's own result and the command's output; what a
part reading as complete holds inside its value is for the functional suites. The counts still fail a counted case whose
failure changes the Git starts, decodes or parses its command makes, and a timed sample has no counts. A failure under a
counted command that leaves its counts unchanged, and any in a timed sample, is not seen. Declined: a structural check
that fails a run on any `ok: false`, any unavailable, refused or failed status, any diagnostic and any stderr outside an
allow-list, anywhere in the output. It is new design, needs allow-lists for the fixture, and still cannot see what the
human-readable `arc locus` output never prints; it goes to the personal inbox as a capture.

**Depth and review.** Depth `low`, read over the finding and the gap: the decision narrows one statement to what the
built code does and changes no code. Spec-review's coherence and grounding slices, with both reader checks, ran over the
delta and its surrounding text. No independent pass, which the amendment procedure omits at `low`.

**Criteria.** A7 adds and supersedes none. It narrows a statement that SC5 already reads true under: SC5 names the
listed parts, the slots and advisories, and fails a skipped or refused part, which the checks still do.

**Sweep.**

| Element                      | Disposition                                                              |
| ---------------------------- | ------------------------------------------------------------------------ |
| § 1.3, the rule              | Revised in place (A7)                                                    |
| § 1.3, the evidence list     | Unaffected: each listed part keeps its evidence                          |
| § 1.3, the skip paragraph    | Revised in place (A7): a part the list names that reports a skip fails   |
| § Testing, the measured runs | Unaffected: a timed sample's skipped start or part still fails its case  |
| SC5                          | Unaffected: it names the listed parts and fails a skipped or refused one |
| 6.R5.a and 6.R5.b (done)     | Unaffected: their checks stand as listed parts' evidence                 |
| 7.1                          | Unaffected text: its walk reads SC5 under A7                             |

## A8 — The common Git directory under a session (2026-12-17)

**Finding.** The verification companion's second pass moved a checkout's Git directory with
`git init --separate-git-dir` during a command, and nothing stopped it. The store's location reads the checkout's Git
directories once and keeps them (`createStoreCheckoutLocation`), so each reselection returns the common Git directory
the command opened with, and the comparison (`checkSameStoreLocation`) cannot differ on it. The same cause drew a
finding at the author check and at the first pass.

**Superseded text** (§ 2.6, Detection, before A8):

> **Detection:** the session records its selected location at opening: the common Git directory and the bound store
> directory, or none (`readRefRepository`). Twice it selects the location again and refuses on any difference: before it
> retains a version, the one write it makes, and at its end. It selects from the context with no repository bound, since
> `readRefRepository` returns a bound one unchanged. A read failure that `storeDirectoryVanished` attributes to the
> bound store is refused the same way, instead of restarting.

**Decision** (approved 2026-12-17). A command keeps the common Git directory it opened with, and the location check
finds a store directory placed or removed. A Git directory moved during one command is not one of § 2.6's triggers,
which name a store directory placed or removed and the default layout taken up or left. No code changes.

**Depth and review.** Depth `low`, read over the finding and the gap: the decision narrows one statement to what the
built code does and changes no code. Spec-review's coherence and grounding slices, with both reader checks, ran over the
delta and its surrounding text. No independent pass, which the amendment procedure omits at `low`.

**Criteria.** A8 adds and supersedes none. The task list's criterion that a store that moves, or a pull that moves the
state, stops a bound command with `store-moved` reads true under it: § 2.6's Trigger names what moves, a store directory
placed or removed and the default layout taken up or left, and a Git directory moved during the command was never among
them.

**Sweep.**

| Element                                 | Disposition                                                 |
| --------------------------------------- | ----------------------------------------------------------- |
| § 2.6, Trigger                          | Unaffected: it names no Git directory move                  |
| § 2.6, Detection                        | Revised in place (A8)                                       |
| § 2.6, A stated limit                   | Unaffected: it covers a store moved out and back            |
| § Testing, `store-moved`                | Unaffected: its cases place and remove a store directory    |
| 2.5 (done)                              | Unaffected: its comparison stands, and SC12's cases with it |
| 7.1                                     | Unaffected text                                             |
| The task list's `store-moved` criterion | Unaffected: see Criteria above                              |

## A10 — A resumed rename's origin after a promotion (2026-12-18)

**Finding.** Standard review pass 1 (`agg-F11`, major): a promotion that keeps the Errand's slug records no former name,
so the unit's first rename records that slug as its only alias. On resume, `renameOrigin` left out a first alias equal to
the promotion receipt's slug, found no origin and refused, so an interrupted rename could not finish its checkout move,
branch catch-up or remote step. A unit promoted from `shared` to `grown` and never renamed, and one promoted as `shared`
and then renamed to `grown`, both carry name `grown`, aliases `[shared]` and receipt slug `shared`, so no reading of the
stored record told them apart. Third look on this cause: the verification passes' 6.R5.c (the history walk) and 6.R6.b
(the promotion's alias, `cb20dc8635`), then this.

**Options.** (a) The promotion receipt names the unit promoted to; small, keeps SC8, adds one optional part to a stored
field. (b) Read the unit's history only in the one ambiguous shape; reverses SC8 for that case. (c) Refuse the ambiguous
resume with manual repair steps; leaves an interrupted rename stuck, which the recovery-complete refusal rule does not
allow.

**Decision** (approved 2026-12-18, option (a)). Both promotion paths write `errand-v1/<slug>/<claim>/<name>`;
`renameOrigin` leaves out the first alias only when it is the receipt's slug and the named unit differs from it, and a
receipt that names no unit keeps the earlier rule.

**Superseded text** (§ Compatibility ¶1, before A10):

> No stored format changes: the registry already holds former names, and the version keeper, the manifest and record
> versions are unchanged.

**Depth and review.** Depth `low`, read over the finding and the gap: the decision was taken at the findings round, and
it adds one optional part to one stored field and narrows one rule. Spec-review's coherence and grounding slices, with
both reader checks, ran over the delta and its surrounding text: § 4's new bullet, § Compatibility, SC8, SC16 and
§ Testing's former-names bullet agree, and the bullet's symbols (`renameOrigin`, `MetaPromotionReceiptSchema`,
`promotionMeta`, `metaOverrides`) are the receipt's only writers and its rename reader. No independent pass, which the
amendment procedure omits at `low`.

**Sweep.**

| Element                        | Disposition                                                          |
| ------------------------------ | -------------------------------------------------------------------- |
| § 4, a resumed rename's origin | Added (A10)                                                          |
| § Compatibility ¶1             | Revised in place (A10)                                               |
| SC8                            | Unaffected: the origin still reads no history                        |
| SC16                           | Appended (A10)                                                       |
| § Testing, former names        | Revised in place (A10)                                               |
| 6.R6 and 6.R6.b (done)         | `_Amended in:_` on 6.R6's Goal; the review fix changes 6.R6.b's rule |
| A6 and A9                      | Unaffected: records of their own increments                          |

## A11 — SC6 and the landing fetch's submodules (2026-12-18)

**Finding.** Standard review pass 1, two minor findings on the design record. `agg-F13`: SC6 still requires the timing
cases to fail on a median over bound on macOS, while SC15, the latency ADR and the tests report macOS command medians
without failing, and A4 superseded only § 1.6 ¶1. `agg-F14`: the Delivery Non-Goal names the empty refmap as the one
change in delivery code, but the landing fetch also passes `--no-recurse-submodules` (6.R6.d, `1825685977`), which A9
recorded as meeting the spec.

**Decision** (approved 2026-12-18). Record only: SC15 supersedes SC6 under A4's decision, and the landing fetch's
submodule skip is named in § 2.3, § Testing and the Non-Goal's `Amended` line. No code changes.

**Superseded text** (SC6, before A11):

> **SC6.** The timing cases fail on a median over bound on Linux, macOS and Windows, and both timing jobs run a Linux
> leg.

**Superseded text** (§ Non-Goals ¶7, its second sentence, before A11):

> The one change in delivery code is the landing fetch's empty refmap (§ 2.3).

**Depth and review.** Depth `low`: both corrections bring the record to what is built and verified. Spec-review's
coherence and grounding slices, with both reader checks, ran over the delta: SC9 and § Platforms stay true, and
`observeGitDeliveryLandingResult` passes `--no-recurse-submodules`. No independent pass at `low`.

## A12 — A resumed rename reads history again (2026-12-18)

**Finding.** Standard review pass 2. `agg-F4` (major): a unit an earlier build promoted under its Errand's own name
carries a receipt that names no unit, so its first interrupted rename still refused, where `main` resumes it. SC16 said
such a receipt "resumes as before". `agg-F12`, `agg-F2` and `agg-F3` are gaps in the same rule and in the receipt's
fourth part: an Errand alias taken for a rename, an in-repository promotion begun on an earlier build, and a receipt
whose last part nothing checks.

**Cause.** 6.R5.c stopped reading history for a resumed rename because SC8 said that no path reads a unit's history for
former names. SC8 was written against the walks at session start, one for each ended unit. The rule that replaced the
read infers a rename from aliases, which a promotion also writes, and it drew a finding in the second verification pass
(6.R6.b), in pass 1 (`agg-F11`) and here.

**Options.** (a) Read the unit's own history on a resumed rename, as `main` does, and take the receipt's fourth part
back out. (b) Keep A10 and state the gap for older receipts as a limit.

**Decision** (approved 2026-12-18, option (a)). `renameOrigin` reads the unit's history, and the receipt keeps
`errand-v1/<slug>/<claim>`. `lifecycle-rename.ts`, `meta-schema.ts`, `promote-runtime.ts` and `promote-store.ts` return
to the merge base's text. No receipt with a fourth part is stored in this project, whose one receipt has three.

**Superseded text** (§ 4 ¶3, its second sentence, before A12):

> No path walks history for former names.

**Superseded text** (§ 4 ¶8, before A12):

> **A resumed rename's origin comes from the unit's own former names** (`renameOrigin`, `lib/store/lifecycle-rename.ts`):
> the last of its `aliases`, less the one a promotion recorded. A promotion that changes the Errand's name records the
> Errand's slug as the unit's first former name, and one that keeps it records none, so the promotion receipt
> (`MetaPromotionReceiptSchema`) names the unit it promoted to, `errand-v1/<slug>/<claim>/<name>`, in both promotion
> paths (`promotionMeta`, `metaOverrides`). The first alias is left out only when it is the receipt's slug and the named
> unit differs from it. A receipt written before names no unit, and keeps the earlier rule: a first alias equal to its
> slug is left out. (A10)

**Superseded text** (§ Compatibility ¶1, its second and third sentences, before A12):

> A promotion receipt gains an optional part, the unit it promoted to (§ 4) (A10). No other stored format changes: the
> registry already holds former names, and the version keeper, the manifest and record versions are unchanged.

**Depth and review.** Depth `low`: the decision was taken at the findings round and returns the code to what `main`
does. Spec-review's coherence and grounding slices, with both reader checks, ran over the delta and its surrounding
text. No independent pass, which the amendment procedure omits at `low`; the fix check reads the change.

**Sweep.**

| Element                             | Disposition                                                            |
| ----------------------------------- | ---------------------------------------------------------------------- |
| § 4 ¶3 and ¶8                       | Revised in place (A12)                                                 |
| § Compatibility ¶1                  | Revised in place (A12): no stored format changes                       |
| § Testing, former names             | Revised in place (A12): the older-receipt case is gone                 |
| SC8, SC16                           | Superseded by SC17 (A12)                                               |
| § Alternatives & Rationale          | Unaffected: its declined walk is the one over every ended unit         |
| ADR-048, former names               | Unaffected: it decides ended units' former names                       |
| 6.R5 and 6.R6 (done)                | `_Amended in:_` on each Goal; 6.R5.c's and 6.R6.b's rules are replaced |
| A6, A9, A10                         | Unaffected: records of their own increments                            |
| Storage-coupling register, receipts | Withdrawn: the receipt's format no longer changes                      |

## A13 — A resumed rename reads an archived unit's history too (2026-12-18)

**Finding.** Pass 2's fix check, `fc3-F2` (minor). SC17, added by A12, says that no path reads an ended unit's history
for former names, and § 4 ¶8 called the rename's read a live unit's. `arc rename` accepts an archived unit, which § 1.2
counts as ended, and a retry of that rename reads the unit's own history.

**Cause.** A12 kept SC8's "no path" and excepted only a live unit's rename. The walks this unit removed were the ones
reports and applies made over every ended unit.

**Options.** (a) State what SC17's first sentence covers. (b) Refuse a resumed rename of an archived unit, which `main`
allows.

**Decision** (approved 2026-12-18, option (a)). SC18 limits SC17's first sentence to reports and applies, and § 4 says
the same. No code changes.

**Superseded text** (§ 4 ¶3, its second sentence, before A13):

> No path walks an ended unit's history for former names (A12).

**Superseded text** (§ 4 ¶8, its third sentence, before A13):

> This is one read of a live unit's history, made only on a retry, and not one of the walks this section removes.

**Depth and review.** Depth `low`: the wording now matches what the code and `main` do. There are no revision tasks to
audit. Each statement in the spec about history or former names was read again against `renameOrigin`, and none
disagrees. No independent pass, which the amendment procedure omits at `low`, and no reviewer reads the change after it.

**Sweep.**

| Element                 | Disposition                                                         |
| ----------------------- | ------------------------------------------------------------------- |
| § 4 ¶3 and ¶8           | Revised in place (A13)                                              |
| SC17                    | Unchanged; SC18 states what its first sentence covers               |
| 3.5 and 6.R5 (done)     | `_Amended in:_` on each Goal                                        |
| SC8's checklist entry   | Its superseding note names SC18 and drops "no path"                 |
| § Testing, former names | Unaffected: its resumed-rename cases stand                          |
| ADR-048, former names   | Unaffected: it decides ended units' former names for lookups        |
| Code                    | Unaffected: `renameOrigin` already reads an archived unit's history |
