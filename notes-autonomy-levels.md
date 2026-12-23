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
