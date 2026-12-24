# Notes: Autonomy Levels

## Planning review history

### Draft, pass 1 of 3 (2026-12-23)

- **Reviewed:** `draft-autonomy-levels.md` at `66140d68261e517dc23a49ca8253660b686e945b8789d897e44356ea0be53e1e`, by an
  independent reviewer in a disposable clone. Verdict: not formalization-ready.
- **Rubric:** draft readiness, proportionality, design audit and source grounding, with this repository's grading bar
  for design reviews.
- **Result:** 28 findings, graded by the reviewer as 8 critical, 16 major and 4 minor, and verified against source as 14
  major and 14 minor. None was refuted. All 28 fixed. Every finding originates in the original draft.
- **Shared causes:**
    - `grant-reads-review` (F1, F5, F6, F7, F9): the draft restated review's rules in its own words. Settled as one
      rule: what review owes is review's own answer, a finding counts at the reviewer's grade, and a riding finding is
      read as a decline the person approved, except that the merge waits and nothing is sent to the host.
    - `confirmed-tier` (F13, F14, F15): the confirmation follows what is handed over. The confirmed tier is
      `merge-ready` and above and an Errand's grant; the ceiling and a personal default treat it as one;
      `implementation` is outside it and shows review's terms.
    - `spend-at-launch` (F2, F8): replay safety covers ARC's own records in one store; two windows ARC cannot witness
      are stated as limits.
- **Tags:** new design for F1, F5, F6, F7, F9, F13, F14 and F15; local correction for the other twenty.
- **Decisions taken with the set:**
    - Part 1's review work (the fix-authorization arm, the reviewer's-grade policy, the riding mark and its readers, the
      limits on passes and fix reads) becomes a design unit of its own, built right after part 1, on size: with the arm
      named, part 1 was forecast at 20 to 26 hours. Until that unit lands, a granted Errand still asks at each review
      round that has findings.
    - ADR-018 is superseded together with ADR-017 by the record written with `interlock-release-refinement`'s build,
      and ADR-030 takes a cross-reference.
    - No return to shaping was offered: both rules state what the draft already implied.
- **Folds outside this unit's draft:** `draft-errand-merge-release.md` (the review condition reads a recorded look at
  the exact head; all 43 replayed merges have one), `cohort-approval-flow-refinement.md` (who builds the arm; the ADR
  anchors), and entry `e965717d` on `unit-scoped-review`'s inbound list (three additions for part 2's spec).
- **Corrections while folding:** the report named `runLocalPrepare`, which does not exist; the fold names
  `prepareLocalReview`. A pointer in § Errands was updated for the inserted bullet, "upper tier" reads "confirmed tier"
  in two more bullets, and § Grooming Status gained one sentence.
- **Folded version:** `3b43582021d5662cbffa408f39e3332c85b9bdc0f593fdafd16ab9841e03d876`.
- **Fix check, round 1:** one independent reader over the folded version. 19 findings, graded by the reviewer as 3
  critical, 15 major and 1 minor, and verified against source as 3 critical, 14 major and 2 minor. None was refuted. All
  19 fixed. Each originates in one of pass 1's fixes; two also rest on a claim the original draft made (F16, F19).
- **Round 1's shared causes:** `host-settlement` (F1, F4): the approved rule named acts on the host that review's
  commands do not admit. `grant-reads-review` (F5 to F8, F13), at its second look: the fixes again restated review's
  rules, so every such sentence in the draft was cut to a pointer. `stated-limits` (F10, F11): a list of limits stated
  as complete. `amend-admission` (F15, F16, F19): a case for lifting the amend refusal argued from claims about
  attribution. Tags: new design for F1 and F3, local correction for the rest. Critical and major findings, those sharing
  a cause counted once: 9 in the pass and 10 in the round.
- **Decisions taken with round 1's set:**
    - A person's word settles each riding finding, and its settlement on the host follows before the merge. That today's
      commands carry this out is not claimed: settling at the merge ask's head is something the new unit adds, and a
      review that blocks the merge keeps its own choice in the merge ask.
    - A path the overlap read matched breaks out. What stays unsettled leads the merge ask and blocks a merge given
      ahead, at the change gate's step too.
    - The grant and its log add to what a divergent sync reads, bounded by a subject's life and by a quarter, and the
      log is one record for each subject.
    - Admitting an amend where state is in the store moves into `interlock-release-refinement` (its inbound entry
      `8d5686fc`), with the two conditions the refusal waits for, and no Errand lifts the refusal sooner.
- **Corrections while folding round 1:** the ask for a pass the lane does not owe is cited as review's own (D2.7, and
  D1.12 for how the choice is held), not as showing a price, which that spec does not state. The sweep replaced five
  more restatements with pointers and deleted one. § Grooming Status follows F2 and F8 in two more lines.
- **Folds outside this unit's draft in round 1:** `draft-errand-merge-release.md` (review's own answer for the head; the
  overlap condition; the 43rd look named), entry `e965717d` on `unit-scoped-review`'s inbound list, and entries
  `35dda44c`, `3674f3ef` and `8d5686fc` on `interlock-release-refinement`'s.
- **Folded version after round 1:** `a3a1a68238c14620f73457931ccea3c4889b152e752f34e6c437522c350f1a5f`.
- **Stop reason: re-entered.** The boundary assessment, run with round 1 as new evidence, returned a cut: three passages
  are placed in the units that build them, the release-wrappers design in `interlock-release-refinement`, the review
  half of part 1 in the new unit `errand-review-release`, and part 2's task mechanics in `unit-scoped-review`. Each is
  another unit's design, settled at that unit's own readiness review. The cut was accepted with the round's set, which
  ends this loop. A second fix-check round was declined, since the cut supersedes most of the round's repairs: those
  that stay get the next loop's first pass, and those that move wait for the receiving unit's readiness review.
  Readiness is run again after the cut, and a fresh loop with a fresh cap is offered with this loop's findings as
  context.
- **Kept look files,** in this unit's `adversarial-review/` scratch folder: the pass's prompt
  `4f4d6966abdd7637b7bf8a18d425d84656e2eb44570da63181140273c50674d0.md` and report
  `12dc6af5b209a251acdebf42c009f615f473b34088953b33dcff9798fa305ce3.md`; fix check round 1's prompt
  `08364ff21d038dde4d3e383201f6ee60868950d7366a0add5ef8e9ede676833d.md` and report
  `3937a3fff7c9ec42a9cefb334b3c8cc443749e6f73e832d0b2abb263e293b027.md`. The stored pass record carries the complete
  sets.

### Draft, second loop, pass 1 of 3 (2026-12-23)

- **Reviewed:** `draft-autonomy-levels.md` at `cb54eec791324f716fb42975f91d6783ee0f24cc954ebb54cbeed7d8d7e648a0`, after
  the second extraction and a re-run of the readiness checks, by an independent reviewer in a disposable clone, with the
  first loop's findings as labeled context. Verdict: not formalization-ready.
- **Rubric:** as the first loop's.
- **Result:** 23 findings, graded by the reviewer as 8 critical, 12 major and 3 minor, and verified against source as 6
  critical, 14 major and 3 minor: F1 and F4 moved to major, the first because another design already states its window,
  the second because it needs a second process inside one read. None was refuted. 15 fixed, 7 deferred to the unit that
  builds the mechanism, and 1 left to the build. Every finding originates in the draft as the first loop left it.
- **Shared causes.** Three have drawn a critical or major finding in every look of both loops, two of them after a
  decision made for them in the first loop's round:
    - `overlap-evidence` (F2 to F5, F21): each look found another way today's overlap read reports nothing without
      having looked. Settled as a rule of three statements in this draft, with what makes the read complete placed in
      `errand-merge-release` and three defects in the read placed in an Errand.
    - `cross-clone-authority` (F1, F6, F7): the replay passage grew at each look. Settled as one statement of what a
      grant guarantees, inside one clone and across clones, one rule that fails closed, and four stated limits.
    - `storage-cost` (F12, F13): each look found the stated bound short. The bound was corrected to what the code does,
      and the growth is removed by narrowing the read that causes it.
    - `span-closure` (F8, F9, F10), `resume-rule` (F16, F17), `mechanics-boundary` (F14, F15) and `preserved-principles`
      (F19, F20) each had one look. F11 and F18 share no cause.
- **Trend:** critical and major findings, those sharing a cause counted once: 9 and 10 in the first loop, 9 in this
  pass. Reading: sustained non-convergence. The draft described mechanisms at a depth their builders' specs settle, so
  each complete pass found new places where its prose and the code part.
- **Tags:** new design for F6, F8, F17 and F18; local correction for the other eleven fixes.
- **Decisions taken with the set:**
    - The overlap rule stays here as three statements: a matched path breaks out; what the read could not settle or
      could not list leads the merge ask; and a merge given ahead passes only on a read that is complete and clean.
    - A grant's guarantee: inside one clone ARC's verbs prove an act landed or refuse; across clones nothing holds
      beyond the last sync, and a grant whose record has an unresolved sync conflict releases nothing. The rest are
      stated limits, each with its loss, how often and its route.
    - A run with no ask closes its span on the word given ahead, by the merge's own record, and the log never shows it
      as a stop the person accepted.
    - A commit setting no one chose does not withhold the commits a grant releases; a value a person or the project set
      does. Set aside: `manual` always withholding, under which a granted Errand at default settings stops at its commit
      and the first success signal fails.
    - Part 1 offers no named exceptions. Until part 2, a person who wants a path left alone inside a granted Errand
      withholds the grant or stops the run.
    - A resume against a changed coordinate the confirmation named is a new raise with a new confirmation.
    - ADR-001 stands unchanged, with each level placed under its P2 as written. Set aside: superseding P2's scope
      clause.
    - Review of this draft ends after one check of these fixes, as an accepted stop: no complete pass has come back
      without a critical or major finding, and the stop accepts that. Each cause is settled or placed with its builder,
      and part 1's spec review is the next complete read, given the list of repairs no independent reader has read
      again. A second complete pass and a return to shaping were both offered and set aside.
- **Deferred, each held in scope by its receiver:** F2 to F5 to `errand-merge-release` (its inbound entry `b3c7b3a7`)
  and to the Errand that repairs today's read (project inbox `eaf24b5e`); F10 to `interlock-release-refinement`
  (`9473b395`); F15 to `unit-scoped-review` (`e965717d`); F19 to `merge-ready-and-design-delegation` (`c970aa62`). F14's
  remaining gap, a sync that pushes a reopened unit's branch ahead of its read, is an Errand capture (`f25f79ad`) for
  after `review-orchestration-right-sizing` lands, since that unit does not guard the push.
- **Left to the build:** F22. The problem statement's summary of today's stops is unchanged, and part 1's spec states
  the baseline exactly: deferred ranges, a push on sync, a commit released inside a deferred range, and a gate for each
  increment of an extended Errand.
- **An earlier decision corrected:** the first loop's round accepted a sync bound of one quarter on a divergent sync. A
  sync that moves a history ref reads every archive quarter before it filters by owner, with or without grants. The read
  is narrowed by an Errand (project inbox `baaa3168`), part 1 relies on it, and its spec brings measured counts for
  approval if that has not landed.
- **Folds outside this unit's draft:** `draft-errand-merge-release.md` (the overlap condition reads complete and clean,
  with what completes the read listed as open), new inbound entries on `errand-merge-release` and
  `merge-ready-and-design-delegation`, and additions to `9473b395` on `interlock-release-refinement`'s list and
  `e965717d` on `unit-scoped-review`'s.
- **Corrections while folding:** the commit-setting rule is scoped to the commits a grant releases, from `phase` up and
  under an Errand's grant, so `task` is unchanged; the interim commit route reads an unset `manual` the same way, the
  confirmation text says which commit rule applies, and § Errands and § The commit boundary each gain a clause for it.
  The sentence that a break-out leaves the grant in force is also in § Detecting a break-out. The no-change close names
  `closeOrdinaryErrand`. § Recovery drops its claim of a bound by the open span, § Open Questions loses the question the
  resume rule settles, a pointer in § Units Taken In follows the renamed passage, and § Grooming Status records the
  pass. The grounding sweep then added five sentences: until the wrappers are streamlined a granted commit also needs
  their opt-in, so at untouched settings a granted Errand still stops at its commit; a grant in conflict is read as
  suspended, so every list that names a suspended grant covers it; the log's entry for a span closed on a word given
  ahead; a span that changed nothing closes on the proof of that, with a report and no gate; and the gap at a sync's own
  push is named with its capture. § Errands' sentence on resolving a break-out speaks of the run going on under the same
  grant, a narrowed one or none.
- **Folded version:** `7dca9308ccb7542a372b1aac74d858499e2d23a37059ef0ec8aae6386fe651e1`.
- **Kept look files,** in this unit's `adversarial-review/` scratch folder: the pass's prompt
  `3aa0f76333287b36600206c0a75f5c10da99a0fcf920a23e004fab0f2b337a16.md` and report
  `ef67a6bf2aaffa2af08bb5b4e8a18bddafcad53d59c8d09fa31ad34a19a6a6a1.md`.

### Draft, second loop, pass 1: fix check, round 1 (2026-12-23)

- **Checked:** the pass's folds, from the reviewed draft
  `cb54eec791324f716fb42975f91d6783ee0f24cc954ebb54cbeed7d8d7e648a0` to the folded one
  `7dca9308ccb7542a372b1aac74d858499e2d23a37059ef0ec8aae6386fe651e1`, with both sides of each route:
  `draft-errand-merge-release.md`, the new inbound entries `b3c7b3a7` and `c970aa62`, the extended `9473b395` and
  `e965717d`, and capture `f25f79ad`. One independent reviewer in a disposable clone, given the account of approved
  actions and corrections and no rationale.
- **Result:** 16 findings, each graded major by the reviewer and each verified at source: 11 major and 5 minor. The five
  moved to minor are a limit's description (F6), a limit's route whose loss is one evaluator run (F7), a record detail
  on a rare path (F9), a capture's wording (F12) and one clause on a mistyped setting (F15). None was refuted. 13 fixed
  and 3 deferred. Five of the pass's repairs withstood the check: F3, F10, F13, F15 and F19.
- **Shared causes.** Each finding is a sibling a repair did not reach, or a receiving record that listed mechanics where
  a rule was needed, so each recurring cause is repaired at its rule:
    - `overlap-evidence` (F2, F3, F4), at its fourth look overall and its first since the rule of three statements.
      `errand-merge-release`'s record now states the rule, positive evidence for every tip this clone can see on one
      observation, with today's shortfalls as its instances, and its first step waits for the Errand that repairs
      today's read.
    - `cross-clone-authority` (F1, F5, F6, F7), at its fourth look overall and its first since the statement of what a
      grant guarantees. Three of the four limits claimed a route to closing they do not have. All four now say what
      would close them, that no unit plans it, and what would show the case happening. What suspends a grant is stated
      once.
    - `storage-cost` (F11), at its fourth look overall and its first since the bound was corrected. The cost paragraph
      states the project's cost rule in place of an account of each read, with three known reads as instances, and part
      1's spec measures every command the rule names.
    - `span-closure` (F8, F9), `zero-pass-stop` (F10), `resume-rule` (F13), `commit-authority` (F14, F15) and
      `preserved-principles` (F16) each at a second look; `sync-push` (F12) at its first.
- **Trend:** critical and major findings, those sharing a cause counted once: 9 and 10 in the first loop, 9 at this
  loop's pass, 8 here. Reading: sustained non-convergence. The count is flat, so the stop below rests on each cause
  being settled or placed with the unit that builds it, and not on the review running dry.
- **Tags:** new design for F13, which the proportionality read passed since the rule loses a distinction and adds none;
  local correction for the other twelve fixes.
- **Decisions taken with the set:**
    - The resume rule covers every authority coordinate. Where one has changed and stays changed, the resume is a new
      raise on the person's explicit word, which names the change; the confirmed tier answers a new confirmation, and
      below it the level's terms are shown again. A lowered ceiling needs no raise.
    - A cut for the interim, on a condition. Part 1 changes neither the wrappers' route nor their check, and the rule
      for a commit setting no one chose takes effect with the always-on commit command. Until that command lands, a
      grant releases a commit only where a person chose both the wrappers' opt-in and a commit setting that releases it,
      so the first success signal does not hold at settings nobody chose. The condition: the always-on commit command
      lands before the first public release, and `draft-interlock-release-refinement.md` no longer allows a release
      without it. Set aside: building that command before part 1's commit boundary, and admitting a granted commit at
      both of today's sites inside part 1, which that unit would then delete.
    - The record that supersedes ADR-016 says where each level stands against ADR-001's P2 and claims no more: `task`
      inside its right range; `phase`, `segment` and `implementation` wider, as the person's level for a unit or their
      own default; `merge-ready` as the bookend pattern; `design-delegated` and `hands-off` past anything ADR-001 names.
      ADR-001 stands unchanged and the personal default through `implementation` stays. Set aside: seeding only `task`
      by default, and superseding P2's scope clause.
- **Premises of the pass's decisions that did not hold,** each corrected above: the overlap record listed mechanics and
  missed three; three limits overstated their route to closing; two things, not one, stop a granted commit at default
  settings, and the wrapper refuses under `manual` whatever set it; the resume rule covered only what a confirmation
  named; and the levels do not all sit under P2 as written.
- **Deferred, each held in scope by its receiver:** F2, F3 and F4 to `errand-merge-release`, in its draft's conditions
  and its inbound entry `b3c7b3a7`.
- **Folds outside this unit's draft:** `draft-errand-merge-release.md` and entry `b3c7b3a7`; one Scope Boundary line in
  `draft-errand-review-release.md`; item 7 of `e965717d` on `unit-scoped-review`'s list;
  `draft-interlock-release-refinement.md`, where the always-on commit command now lands before the first public release,
  and entry `35dda44c` on its list, which also asks whether that command can land alone; the same statement in
  `cohort-approval-flow-refinement.md`; and capture `f25f79ad`. One Errand narrows both archive reads (project inbox
  `baaa3168` and `14bc02d5`).
- **Corrections while folding:** the fourth limit, two clones at work on one subject, is corrected with the three the
  check named. The double start keeps the loss the pass stated, a second landing included. The narrowing proposed with
  the set did not hold: a merge given ahead is bound to no head, a grant covers a typed base reconcile, and a run that
  has landed is no longer in flight for the overlap read to see. § Errands' list of what a grant covers gains the
  interim clause, the confirmation text says before the answer whether commits will still stop, and § Grooming Status, §
  Staging and § Open Questions follow the decisions. In `draft-interlock-release-refinement.md` the sentence on the
  routing field's removal after a release speaks of that removal alone.
- **Stop reason: accepted by decision.** The stop was set with the pass's dispositions, before the check ran: one check
  of the fixes, then no further review of this draft. The signal is sustained non-convergence, and the bar is not met,
  since no complete pass has come back without a critical or major finding. A second complete pass and a return to
  shaping were offered with the pass's set and set aside, and no further round was recommended or run.
- **Repairs no independent reader has read, by who reads them next:**
    - Part 1's spec review, in `draft-autonomy-levels.md`: what suspends a grant and the resume rule (§ The grant,
      invalidation); the four limits and what would show each (§ The grant, what a grant guarantees); the cost rule and
      its three instances (§ The grant, cost); the commit-setting rule, its absent-only clause and the interim (§
      Interlock composition, § The commit boundary, § Errands); the confirmation text's statement on commits (§ The
      grant); the placement of each level against P2 (§ Interlock composition); the log's entries for a span closed on a
      word given ahead and for one closed because nothing changed (§ What a stop hands the Owner); the merge ask under
      an accepted stop (§ Errands, § What a stop hands the Owner); the break-out exemption for an act a grant names (§
      Kinds of stop); and the sentences the first grounding sweep added.
    - `errand-merge-release`'s spec review: the overlap condition as a rule, its instances and the wait for the repairs
      to today's read.
    - `errand-review-release`'s planning: the Scope Boundary line on the merge ask's two answers.
    - `unit-scoped-review`'s planning: items 6 to 8 of `e965717d`.
    - `interlock-release-refinement`'s planning: the condition that its commit command lands before the first public
      release, the question of whether it can land alone, and the addition to `9473b395`.
    - `merge-ready-and-design-delegation`'s planning: entry `c970aa62`. Capture `f25f79ad` is read when it is triaged.
- **Folded version:** `2d3c2d8c5fdcef1962818ad271767a210e1325cbf4baecf8e81e41e104e35ce8`.
- **Kept look files,** in this unit's `adversarial-review/` scratch folder: the round's prompt
  `7311c30d72b34b7a97cf0111ff3fc3189cded48d32b36563c1837f41e7567ea4.md` and report
  `bf515a58608104313131109749efe19babd60af942b67598fe733f5f09ebdb93.md`.

### Draft, capture gate: reread after the review ended (2026-12-23)

- **Read:** the settled draft's design sections, whole, for passages that restate a rule the last repairs changed. This
  reread is the only read the fix check's repairs have had after they landed.
- **Two repairs brought back to what was approved.** The sentence placing the levels against P2 calls `phase`, `segment`
  and `implementation` a departure P2 judges too loose and no longer presents them as the deferred review P2 names; it
  also follows § The grant's own wording on raises. And the double start keeps the loss the pass stated, as the
  fix-check entry records.
- **Five corrections, each a sibling of a rule already settled:** § Grooming Status says the person's answer that no
  review is needed is asked only where there is neither a settled code review nor an accepted stop; its Next line names
  the accepted stop among what the readiness ask carries; § Staging says the first success signal is met in full only
  when `errand-review-release` and the always-on commit command have both landed; § The grant's cost paragraph no longer
  says a projection refresh does not meet an archived grant or log, since it lists them without reading them; and one
  sentence on a lowered ceiling is split in two. Three Errands that have since landed read as landed.
- **Readiness:** every settle-able decision is settled, the success signal stands as first approved, the inbound list is
  empty and each decision carries its record. The cost of added work is stated as the project's rule with three known
  reads, and its measurement is part 1's spec's first obligation before any grant or log is archived. The
  proportionality read over the settled draft found no mechanism without a goal, a boundary or an observed failure
  behind it. Both reads are the author's.
- **The limits' signs, after the route-out check:** the project manager reads each countable sign at each inbox drain
  once part 1 has landed, from a record part 1's spec names. The lost wait's sign cannot be counted today, since nothing
  records a `prepare` that answers for a look already pending, and the draft now says so in place of claiming a count.
- **After the approval:** the draft's readiness line reads formalization-ready. The first two wider-level eval runs
  moved from `workflow-eval-harness` to `unit-scoped-review`, which holds them as its inbound entry `98515d27`, and two
  sentences of § Grooming Status say so. The third run stays with `workflow-eval-harness`.
- **Settled version:** `0d3e4d5b2e06396a6850978e52bd568dfb49b44c0faf01e0b383125c2cf89118`.

### Spec, pass 1 of 3 (2026-12-24)

- **Reviewed:** `spec-autonomy-levels.md` at `bcbd424353836641d21d1896973b33f9041417b59f5ff9c1cceda4bbba852424`, against
  `main` at `b8dca29c5b`, by an independent reviewer in a disposable clone. Verdict: not ready.
- **Rubric:** proportionality, design audit and spec review at `detailed`.
- **Result:** 22 findings, graded by the reviewer as 8 critical, 13 major and 1 minor, and verified against source as 1
  critical, 15 major and 6 minor. None was refuted. All 22 fixed.
- **Shared causes:**
    - `owed-answers` (F1, F13): nothing said that what the person owes an answer to outlives the grant. Settled as one
      rule: the log holds it, and every boundary and acting command reads it first.
    - `approved-terms` (F2, F3, F8): the spec never listed in one place what an answer covers. Settled as one table of
      terms, each with how it is compared afterwards.
    - `dropped-commitments` (F6, F9, F19, F20, F22): decisions of the draft that formalization lost. A sweep of the whole
      draft against the spec found one more, a head movement that breaks out.
    - `cross-clone-authority` (F11, F17) and `storage-cost` (F18), each at its fifth look counting the draft's. Both were
      cut back: a conflict now ends the grant, the limits' signs are places to look and not counts, and the cost section
      states the rule and its measurement without a list of reads.
- **Tags:** new design for F1, F3, F10, F11, F13 and F14; local correction for the rest.
- **Cuts taken with the set:** taking publication or review alone out of a grant; a grant for an Errand opened from
  several entries; a merge given ahead that survives leaving the Errand; resuming a grant after a sync conflict; the
  run's whole log in the recovery reading; a count of how often each limit happens.
- **Set aside:** a return to shaping, and a unit of its own for approval through the queue. Each new rule removes
  something or uses a record that already exists, and a grant taken once an Errand is open saves no ask on a clean run.
- **Corrections while folding:** `arc autonomy set task` also settles a conflict, and the generation rises above both
  sides; a start with a grant opens the Errand before it reads for overlap, so a stop has a log to be recorded in; a
  person who asks for a run is brought a plan then; the new decision record also covers what is owed outliving a grant.
- **Folds outside the spec:** project inbox `6b9c5287` (a projection refresh after a close reads the whole archive
  quarter) and `errand-queue-lists`' inbound entry `1a28da93` (how several approvals combine).
- **Folded version:** `6d7043dbf66a12931300d4046f33834d541eb3191963b3cbbfd89ae56295d400`.
- **Fix check, round 1:** 11 findings by an independent reader, graded by the reader as 3 critical, 7 major and 1 minor,
  and verified as 2 critical, 4 major and 5 minor. None was refuted. All 11 fixed:
    - F1 and F2 (`cross-clone-authority`, sixth look): a general command could discard a sync conflict and revive an
      ended grant, and stop numbers could repeat across two clones. The log now merges entry by entry by ID, as an
      Errand's description does, and decides what stands. This replaces the rule that a conflict ends the grant.
    - F5 and F6 (`owed-answers`, second look): a command told of no grant skipped the log. Every acting command now
      reads the log and the grant itself, and a result that names an act carries the generation it read.
    - F10 (`storage-cost`, sixth look): growth with finished work was both forbidden and approvable. The spec now states
      the project's rule as it is, and the prerequisite names the full rebuild.
    - F3: a merge given ahead needs an act in the log on the exact head, since an older build leaves no trace of a stop.
    - F4, F7, F8, F9 and F11: one or two lines each.
- **Tags, round 1:** new design for F1, F2, F5 and F6; local correction for the rest.
- **Set aside, round 1:** a return to drafting for the grant's rules. Both replacements remove more than they add and
  rest on shipped code. A second critical or major finding in D2.3 to D2.5 or D3.11 reopens the question.
- **Kept, round 1:** a start with a grant opens the Errand before it reads for overlap, and a person who asks for a run
  the session did not recommend is brought a plan first.
- **Folds outside the spec, round 1:** `errand-merge-release`'s inbound list has the same gap in its first step (F3),
  and `6b9c5287` names the full rebuild (F10).
- **Fix check, round 2,** over the spec at `aabf4b0a98baba53fb109d42245d8acc7262d5895a1e5e3ce8f8da478535ffb9`: 8
  findings by an independent reader, graded by the reader as 3 critical and 5 major, and verified as 2 critical, 3 major
  and 3 minor. None was refuted. F1, F2, F3, F6 and F8 are answered in the rewrite below; F4, F5 and F7 are not fixed.
    - F1 and F2 (`cross-clone-authority`, seventh look): entry IDs could repeat across clones, and two differing answers
      could never be settled. One clone runs a granted Errand at a time, named in the grant by its machine ID
      (`getOrCreateMachineId`), and a run moves by leaving and resuming or on the person's word.
    - F3 and F8 (`head-evidence`, second look): the condition that the log holds an act on the exact head is met by the
      newer build's own review, and contradicts a merge given at a change gate, which has no log. Take it out and state
      the limit.
    - F6: the prerequisite on the change request says only the outcome this design needs.
    - F4, F5 and F7: not fixed. F4 equals a change made just after a start. F5, an old confirmation replayed after a
      withdrawal, falls under the limit D2.8 states. F7 is the two file names D2.10 already states, 164 bytes for each
      finished Errand.
- **The loop ended as re-entered** and is recorded as the unit's `spec-finalization` pass 1, with both rounds in its
  report. The grant's rules (D2.1 to D2.6, D3.11) were rewritten around one rule: one clone runs a granted Errand at a
  time. These findings stay here until a fresh loop's first pass has taken them as context, or that loop is declined.
- **Why a run can move by leaving and resuming with no further rule:** an Errand's record, grant and log share one ref,
  so a clone that sees the Errand left has its whole log. Not moving the merge given with a queue's approval to
  `errand-merge-release` was decided with this set, since nothing serious is left open in it.
- **Older builds:** the check for a stop that an older build made was taken out because it did not work, and the limit
  is stated instead (§ Rollout and compatibility). Here a checkout runs the build of its own branch (the package is
  linked into `node_modules`), so an Errand's checkout never runs an older one by itself. The rule that leaving an
  Errand ends a merge given ahead rested on this case alone, so it was dropped and the merge survives leaving and
  resuming.
- **The rounds' files,** with the look files below: round 1's report
  `653f2d0a7d814cf3ed0eb3e7a31ac351d73cebfc307c72417a6f491e18b69b82.md`; round 2's prompt
  `97ca6ebdb04734a01e1f4f036607fefa06f35dcc5627ef5ba421d76edd272b05.md` and report
  `993f6fc966ab8aaf4b14fcaec154b720d1a4a31e999f3f6fb5397dca8ffaacfb.md`.
- **Kept look files,** in this unit's `adversarial-review/` scratch folder: the pass's prompt
  `6588faae995f99a2c32d70a55b121bd17e63c8b6b66b423a049494c04fabec8a.md` and report
  `736bc64caed56879e5d7a5f77d1bb6f5561364f8150a917d17f87738d6fcc25d.md`; round 1's prompt
  `5943017f2ae74685954b060e8a6961628176d43ce6f3f3826d7e74ae20176c07.md`.

### Spec, fresh loop, pass 1 of 3 (2026-12-24)

- **Reviewed:** the spec at `dc8d12546eed3b65fc31f36f817e09133521de4edfa7bdf7dd43b5ac7d6fbb2e`, with `main` at
  `f8579a057f`, by one independent reader. 22 findings, graded by the reader as 5 critical, 16 major and 1 minor, and
  verified as 3 critical, 13 major and 6 minor. None was refuted. Critical and major findings with a shared cause
  counted once: 11. 19 fixed and 3 not.
- **One rule (F4, F12, F13; `no-grant-path`):** with no grant in force, an act goes ahead only on an
  approval the person gave for that act. A suspended, conflicted or unreadable grant holds every act until it is
  resumed, replaced or ended, and ending it always works.
- **One rule (F5, F8, F17; `owed-answers`, third look):** a reversed decision stays owed until its
  correction is logged. An answered question takes no second answer, and a promotion's ask settles what is owed first.
- **Stated limits (F6, F7; `cross-clone-authority`, eighth look):** one left Errand resumed in two clones,
  and a review still running when an Errand is left.
- **Single corrections:** F2, F9, F10, F11, F14, F15, F16, F18, F19, F21 and F22. F19 (`storage-cost`,
  eighth look) states the two file names as an accepted exception.
- **Not fixed:** F1, already decided in the last loop; F3, a chance of about 1 in 86 million at 50 unsynced
  entries, and entry IDs are fixed at eight characters by the list format; F20, since `errand-<uid>.json` is named the
  same way and no work or archive ref holds either name.
- **Look files:** prompt `d4459d1f897a4dde26e67485664e2670186b34f2b963aacb709b327e64d2b982.md`, report
  `54dc6d7d48041bd2969640e3b8dcfc074adc170414655f3057c2305dd8592847.md`.
- **Tags:** new design for F4, F5 and F13; local correction for the rest.
- **Corrections while folding:** the correcting commit of a reversed decision is recorded with `arc autonomy note`; the
  merge ask is composed the same way once a grant has ended, and the log goes on taking answers then; `arc base merge`
  counts as an acting command for an Errand; `init-design-unit` and `session-recover` join the shipped text that
  changes.
- **Partly restored:** the recovery reading requires the approved plan and the open span's log entries, not the run's
  whole log. A merge given ahead again survives leaving the Errand.
- **Fix check, round 1,** over the spec at `883d4b6d37d61e008678de6125db6d19272edcbe4f844006f166207ea65172bf`, with
  `main` at `74a6dc28ca`: 11 findings by an independent reader, graded by the reader as 3 critical and 8 major, and
  verified as 6 major and 5 minor. None was refuted. Critical and major findings with a shared cause counted once: 5. 7
  fixed and 4 not, in the spec at `4c49040b045676c4618fe6c11191b66f6a3b4519444ccc2db90d55b94a038ea5`:
    - F1 (`no-grant-path`): the change gate's answer also covers the review before publication.
    - F6 (`owed-answers`, fourth look): the correcting-commit check is replaced. A reversed decision stays owed until
      the person has seen the result in the next ask, the merge ask at the latest.
    - F4, F8, F9, F10 and F11: one clause each. F10 (`storage-cost`, ninth look) restates the accepted cost as about 250
      bytes for each finished Errand, format entries included.
    - F2, F3, F5 and F7: not fixed. F2 leaves the grant that nobody ended, in one clone. F3 is the same for an Errand
      without a grant today. F5 takes two answers and a promotion at once. F7 is refused by the readiness check
      (`errandHeadRepositoryFacts`).
- **Look files, round 1:** prompt `626ae73c88ad991fa15af866c149aa2566a516d0d48a7124897b654835e5f978.md`, report
  `c87780ac15a5275967a2129eb70af1d3d33b98464e9b60da59fa42fe95e2bb62.md`.
- **Tags, round 1:** new design for F6; local correction for the rest.
- **Corrections while folding round 1:** the session logs a reversal's result as a deviation, and the person's answer
  names the reversal; a start compares only the terms whose change suspends, so the pass ceiling is left out with the
  merge's conditions; a checkpoint's commit goes by its own rule, as its push does; a promotion's answer may leave the
  correction to the design unit; at `design-delegated` each spec of the unit is a term.
- **Fix check, round 2,** over the spec at `4c49040b045676c4618fe6c11191b66f6a3b4519444ccc2db90d55b94a038ea5`, with
  `main` at `74a6dc28ca`: 6 findings by an independent reader, graded by the reader as 2 critical and 4 major, and
  verified as 3 major and 3 minor. None was refuted. Critical and major findings with a shared cause counted once: 2.
  The reading is sustained non-convergence: `owed-answers` has drawn findings in five looks and `no-grant-path` in
  three. 5 fixed and 1 not, as cuts and not repairs, in the spec at
  `c1d0ee3110fe8641e153e7642222844cadbffed6b1de0b44fb1d717a80138697`:
    - F2, F3 and F4 (`owed-answers`): a reversal is direction, like any answer, and nothing is owed after it. The next
      ask leads with what was done about it. The merge's approval at its exact head, the end of a merge given ahead at
      any stop, the close with nothing changed and the promotion's own stop cover what the tracked result did. The
      option to leave a correction to the design unit is withdrawn.
    - F1 (`no-grant-path`): an Errand whose grant ended takes its missed change gate at the next act, and that answer
      covers what the change gate covers today, whichever side of publication the review is on. A merge keeps its own
      ask.
    - F5: round 1's F8 repair is withdrawn. A push of the Errand's own branch is no act and has no entry.
    - F6: not fixed. Whether the commit command lands without the push command is open in `interlock-release-refinement`
      (`35dda44c`), and this spec's contract is both.
    - Set aside: the method's re-entry, a return to discovery over those two sections, since both cuts rest on stops the
      spec already has.
- **Look files, round 2:** prompt `d78052e6c59abcc7ea710a903bdf8f87e41fee298b12be94c3116aae5d8d0f9e.md`, report
  `ea6b9287f5f1f6a76145f7710261af30dabed51ae66ea21c490ce34a28457363.md`.
- **Tags, round 2:** new design for F1 to F4; local correction for F5.
- **Accepted with the round 2 cut, and taken back in round 3:** that a merge given ahead could be repeated in an answer
  that reverses a decision.
- **Fix check, round 3,** over the spec at `c1d0ee3110fe8641e153e7642222844cadbffed6b1de0b44fb1d717a80138697`, with
  `main` at `74a6dc28ca`: 4 findings by an independent reader, graded by the reader as 1 critical and 3 major, and
  verified as 1 critical, 1 major and 2 minor. None was refuted. Critical and major findings with a shared cause counted
  once: 1. All 4 fixed, in the spec at `44944243e1b84bfe3d3b3f1631debceffed53077f3182114721e79ce72ab695d`:
    - F2 and F3 (`owed-answers`): an answer that reverses a decision gives no merge and no promotion with it. The
      correction is made and that ask comes back, leading with what was done. This takes back what round 2 accepted
      about a repeated merge, which could merge the old head with the reversed choice still in it.
    - F1 (`no-grant-path`) and F4: one clause each, in success criterion 10 and in D3.6's interim rule for pushes.
- **Look files, round 3:** prompt `aead2177d1e61e4c282ed6a64d7b39ebb34c4ea692676784e24001cc652907a4.md`, report
  `2819fff08f62bb78c4c96922892dbf106748082b226e8db50f63a762f2348a15.md`.
- **Tags, round 3:** new design for F2 and F3; local correction for F1 and F4.
- **A cut with round 3, the 28th, widened in round 4:** giving an Errand's merge ahead once one of its decisions has
  been reversed. Lost: one ask saved in such a run. The merge ask covers it.
- **Decided for the end of this loop:** one more fix check over round 3's fixes. If it finds nothing critical or major,
  the review ends with no second complete pass, and the spec as amended after `review-orchestration-right-sizing` lands
  takes a complete review pass before its tasks are written. Accepted until then: faults outside the text these rounds
  changed.
- **Fix check, round 4,** over the spec at `44944243e1b84bfe3d3b3f1631debceffed53077f3182114721e79ce72ab695d`, with
  `main` at `74a6dc28ca`: 2 findings by an independent reader, graded by the reader as 1 critical and 1 major, and
  verified the same. None was refuted. Critical and major findings with a shared cause counted once: 1. 1 fixed and 1
  not, in the spec at `7abe9ace03ce5e3b3d98ef45c8328c0c7935f655515c13b15c0cee955bc0d9d7`:
    - F1 (`owed-answers`): once a decision has been reversed, that Errand's merge always takes its own ask. The merge
      command refuses any merge given ahead while the log holds a reversal. This replaces round 3's comparison of when
      each was logged, and covers a merge given at a change gate after a grant ended.
    - F2: not fixed. A later session would have to skip the promotion's own stop, which the workflow holds for every
      Errand today, and a promotion merges and publishes nothing.
- **Look files, round 4:** prompt `3589a123cf374cc36fab3abc735c51a5fa74b86745ce461a1d29b5e6cedff869.md`, report
  `2406f036a0bac76403bede05592e2aae5a36932a5ca1f4cf34e85867010d730d.md`.
- **Tags, round 4:** new design for F1. The end of the loop stands as decided, with a fifth fix check in place of the
  fourth.
- **Fix check, round 5,** over the spec at `7abe9ace03ce5e3b3d98ef45c8328c0c7935f655515c13b15c0cee955bc0d9d7`, with
  `main` at `74a6dc28ca`: 2 findings by an independent reader, both graded major by the reader and verified as minor.
  None was refuted. Nothing from it is in the spec yet. Proposed, one clause each:
    - F1 (`owed-answers`): the merge ask says what was done about each reversal, or that nothing has been yet. Lowered
      because nothing merges without the person's approval of the exact head.
    - F2 (`owed-answers`): once a decision has been reversed, the first step's change gate makes no offer of a merge
      ahead and records none. Lowered because the merge command refuses one anyway.
- **Look files, round 5:** prompt `3100656ecbfd43355aa0ead34ac59de316fd9773b21c31a0c7eb226365d59e2b.md`, report
  `e14894418118a8fb03a656346b65970f06c13beab323d4e614a2803b9146025d.md`.
