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
- **Kept look files,** in this unit's `adversarial-review/` scratch folder: the pass's prompt
  `4f4d6966abdd7637b7bf8a18d425d84656e2eb44570da63181140273c50674d0.md` and report
  `12dc6af5b209a251acdebf42c009f615f473b34088953b33dcff9798fa305ce3.md`; fix check round 1's prompt
  `08364ff21d038dde4d3e383201f6ee60868950d7366a0add5ef8e9ede676833d.md`.
- **Fix check, round 1:** approved with the set and launched over the folded version. Its result, the successor-pass
  decision and the stop reason are added here when they are known.
