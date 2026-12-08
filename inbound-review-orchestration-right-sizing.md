# Inbound

## Inbound

### `[ ]` **Give an Owner-directed additional pass a route from the publish-ready mark onward**

- _Shapes:_ `§ Design, After the head moves`
- _Created:_ `2026-12-08`
- _Id:_ `5d49a058`

- _Observation:_ Beside `9021e687`, the same case one step earlier. `review-evaluator-isolation` makes a void the
  existing Owner-directed additional complete pass (`code-review.md` § Convergence) and builds nothing at the
  publication boundary. Its third design review showed four limits of that pass there, each read at fc3d5274b3.
  At a Candidate marked ready to publish, `readAdvancedPrePublicationReentry` refuses a fresh lane judgment before
  anything is recorded, so no documented command can record the decision. Once recorded, `isSettledStandard` counts
  `awaiting-change-request` and `owner-accepted` as settled, so a re-marked Candidate can publish before the pass
  runs. `readReviewReadinessBinding` reads decisions for the `candidate` owner, while a private delivery member's
  decision carries a `delivery-member` lineage. And `integrate-work-unit.md` treats `Integrating` with no pull
  request as its own resumable state, which no rule for a void covers.

- _Approach:_ In the closure this unit reads at the publication ask and at the merge checkpoint, an unconsumed Owner
  decision for an additional complete pass holds the review open on every vehicle, with a command that records it at
  a settled boundary.

- _Scope:_ From the publish-ready mark to merge. Until it lands, a clean run past the mark is re-reviewed only at a
  new head.

- _Captured during:_ `review-evaluator-isolation`'s draft design, 2026-12-08; route confirmed by the Owner at 4:13 pm CT.

### `[ ]` **A cut-back recommendation cuts specification text, never capability**
- _Created:_ `2026-12-08`
- _Id:_ `28907845`

- _Amends:_ `16043aec` (the trend rule) and `0f143119` (the disposition rule), both folded in this unit

- _Decision:_ the Owner, 4:48 pm CT 2026-12-08 ("yes"), after asking whether review guidance is a source of design
  sessions cutting units back until they no longer do what they were meant to (3:42 pm: "which serves... no one").

- _Observation:_ three pieces of review guidance name only shrinking moves as the alternative to another pass, and
  sessions read them as permission to narrow scope:
  - `review-model.md` § Successor passes: a high or flat series of material counts means "say whether splitting the
    change or reworking its design would serve better than another pass";
  - `adversarial-review.md` § Sustained non-convergence offers `assess-boundary-fit`, a split;
  - working memory `c61e28de` ("cut the over-specified text back to what the code does") and `d7a97cf9` ("recommend
    cutting the plan back to its rules instead of another pass"), which meant text and are read as scope.

  On 2026-12-08 `local-review-default`'s spec review recommended stopping after a fix check with counts of 12, 7, 10, 9
  and 11 material findings, citing review-model as pointing "to cutting back, not more passes". Cutting scope is the
  cheapest way to lower the next look's count, and the cut part becomes a non-goal no review reads; nothing in the
  rubric checks shortfall against the unit's purpose.

- _Approach:_ when this unit's trend and disposition rules land, they state that a cut-back recommendation removes
  over-specified text, and that reworking a design is not narrowing it. Dropping behavior the unit's purpose names is a
  separate scope decision for the Owner, put as one, naming where the behavior goes (personal § Work Unit `3e54ee3d`,
  the readiness check that every route-out lands in its receiver's scope). Carry the same sentence into review-model
  § Successor passes beside "splitting the change or reworking its design". Working memory `c61e28de` and `d7a97cf9`
  carry it in the meantime.

- _Captured during:_ `project-manager.ARC`, 2026-12-08.

### `[ ]` **Keep the Owner's request for an additional pass when it is made at a findings ask**
- _Shapes:_ `§ Design, Looks, findings and the ask`
- _Created:_ `2026-12-08`
- _Id:_ `8a9f78da`

- _Observation:_ Beside `5d49a058` and `9021e687`, a third limit of the Owner-directed additional complete pass
  (`code-review.md` § Convergence), found in `review-evaluator-isolation`'s design review. When the Owner asks for
  that pass in a findings ask, nothing stores the request until the fixes land. `reaches` selects an additional-pass
  decision only at its own head and count of completed passes, and the fixes move both, so the decision cannot be
  recorded at the ask. `review-triage.md` keeps disposition approval apart from authorizing the next activity, so the
  approved disposition set does not carry it either. A session that resumes after the response is recorded cannot
  tell that the pass was asked for, and under the `incremental` policy a proved chain can then close the lane. Where
  the Owner approves no fixes there is no fix check to wait for, and the decision binds to the findings run itself.

- _Approach:_ The ask that takes the Owner's choice of another complete pass stores it where a resumed session and
  the closure rule both read it.

- _Captured during:_ `review-evaluator-isolation`'s draft design, 2026-12-08; route confirmed by the Owner at 4:49 pm CT.

