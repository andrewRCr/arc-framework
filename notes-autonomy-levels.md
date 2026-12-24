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
