# Draft: applicability-by-head-movement

- **Origin:** [internal] — extracted from `review-orchestration-right-sizing` on 2026-12-08, by the Owner's boundary
  decision recorded in that unit's draft.
- **Purpose:** State what carries a review across a moved head, by the content no review has read, and who commits
  a hand-resolved base merge, as the rule `review-orchestration-right-sizing`'s head-bound model applies. Narrowed by
  the Owner on 2026-12-08 from restoring ADR-029's division on today's machinery.
- **State:** Draft — maturing; narrowed and under shaping after its first design review (2026-12-08).
- **Created:** 2026-12-08

---

## Grooming Status

- **Readiness:** maturing. Scope is settled; what remains is under Open. Design review pass 1 (3 critical, 10 major,
  1 minor) falsified the first design's reading of the contribution proof; the stage returned to shaping at the
  `high` depth and that loop ended as `re-entered` (the Owner, 12:16 pm CT). The fix check of its four local
  corrections was declined (12:28 pm CT), since shaping rewrote the sections they touched.
- **Class:** `Heavy`, on the derivation trigger; a design was authored, so it does not drop with the narrowing. It
  composes existing parts, so it is not `Novel`.
- **Boundary:** stays one work unit, narrowed (the Owner, 12:30 pm CT) to what `review-orchestration-right-sizing`
  consumes and does not own. Four items, under Design.
- **Resolved (2026-12-08, the Owner):**
    - The rule under Applicability by head movement, and its restatement by unread content (12:30 pm CT).
    - The test for a hand-resolved base merge (11:42 am CT).
    - The narrowing, and that the interim removal of the ask is dropped (12:30 pm CT). Named under Dropped.
- **Open:**
    1. `review-orchestration-right-sizing`'s answers on the cut: whether its lane-closure rule holds under
       `full-final` as written, and whether it applies Design 1 as stated here or states it itself.
    2. Whether a hand resolution's read comes before or after the push (F9). `resolveReviewStatus` rejects a head
       that differs from the remote's as `stale-target`, so a read before the push needs a route that does not exist.
    3. What Design 1 says for a conflict, where the unread content is not known from the proof (F1), and past the
       200-path bound (F5).
    4. What applies at a fixed head whose diff base moved (F2).
    5. How the decided text's "not an intended departure" is worded, given D8.6 (F12). The Owner's.
    6. The success signal and a size, once 1 to 4 settle.
- **Next:** shaping, from items 2 to 5; item 1 waits on the other session.

## Problem / Motivation

After a reviewed head moves, a work unit stops and asks the Owner whether the earlier review still applies. On
`cutover-documentation` (#1433) four of its 33 Owner asks were applicability stops: 69 minutes, 4 hours 3 minutes,
1 minute, and 7 plus 3 minutes. The stop asks a person to judge whether unread content is covered, which the Owner
can do no better than a fresh reader, and which the session cannot do for its own commits.

`review-orchestration-right-sizing` removes those asks: it reads every approved fix by default, carries what follows
the fixes in each look's single ask, ends a lane by rule, and deletes the Candidate record that holds both stored
selections. What it needs from this unit is the rule for a moved head and the hand-resolved merge, which are not its
own.

## Applicability by head movement

Decided (the Owner, 2026-12-08). ADR-029's division is restored on the machinery that exists today.

- Applicability returns to ADR-029's division: the CLI decides what recorded state and Git determine, the agent
  decides a bounded residual when confident and discloses it, and the Owner is asked for material uncertainty or
  a costly choice. The Owner stop at every bounded residual was not an intended departure. It arrived on
  2026-08-22 in a review-fix round of the delivery stack work (`2825c67c04`), a month after ADR-029 was accepted,
  and its commit gives no reason against the ADR. The Owner's account: agents chose more conservatively than he
  would (`targeted-check` where `covered` fit, `changed` for one small isolated fix), less so with stronger models.
- The applicability line sorts by what moved the head (the Owner, 2026-12-08; it replaces a first cut by cost,
  and its first entry was restated after the timings were re-read):
    - The session's own commits after a look, approved fixes included, get a fresh read of their range, routed by
      the CLI with no question. Nobody chooses `covered` for them: `DEV-RULES.ARC` § Rule Authority says an agent
      is not the judge of whether a check applies to its own work. On `cutover-documentation` the three long
      applicability asks (69 minutes, 4 hours 3 minutes, 7 minutes) all followed approved fixes, and both
      movement checks run after such fixes returned findings, four at the second. A fix for findings no look
      recorded (`b9194562`) is the same case.
    - Base movement is other people's work. The CLI settles what is disjoint; for a bounded overlap the agent
      reads the residual, chooses `covered` or runs the movement check, and discloses the choice at the merge ask.
    - The Owner decides starting again at a new head (`changed`), another complete pass (`review-required`), and
      accepting less.

Recorded from the design review (2026-12-08, F12): the Owner's explicit selection was a design decision before
`2825c67c04`. The delivery spec's D8.6, in the tree at `38f4bba21c` (2026-08-21), required that a residual "may become
applicable only through an explicit `covered` Owner selection", and gave its reason: "no agent is asked to claim that
arbitrary changes are semantically equivalent." `decisionPresentation` at `5ef83d914c` already said to record only the
operator's explicit selection. `2825c67c04` added the prompt text and the workflow's stop. How the entry above is
worded in light of this is the Owner's, and open.

Recorded from the design review (2026-12-08, F12): the Owner's explicit selection was a design decision before
`2825c67c04`. The delivery spec's D8.6, in the tree at `38f4bba21c` (2026-08-21), required that a residual "may become
applicable only through an explicit `covered` Owner selection", and gave its reason: "no agent is asked to claim that
arbitrary changes are semantically equivalent." `decisionPresentation` at `5ef83d914c` already said to record only the
operator's explicit selection. `2825c67c04` added the prompt text and the workflow's stop. How the first entry above
is worded in light of this is the Owner's, and open.

### Restated by unread content

The first two entries of the sort above are restated as one (the Owner, 2026-12-08, 12:30 pm CT):

- Content no review has read gets a fresh read, whoever put it there. Nobody, session or Owner, is asked to judge it
  covered. Where nothing is unread, the review carries.

What prompted it: design review pass 1 showed the proof cannot say who moved a head, and can say what is unread. A
first restatement at 11:49 am CT, that every residual is the session's own work, rested on a reading that review
falsified and is withdrawn. The third entry stands: a new start, another complete pass and accepting less are the
Owner's.

The test for when a hand-resolved base merge stops for the Owner (the Owner, 11:42 am CT: "what matters is if's the
equivalent of a design fork ... these things could combine in more than one way, with behavior consequences that are
nontrivial"):

- A hand resolution stops for the Owner only when it is a design question: more than one defensible resolution,
  differing in something a user, a test or another unit would see. Whether the resolution combines both sides or
  lets one yield does not decide it; a first cut on that line was dropped because it misfires both ways.
- The session names the alternatives it set aside and why each is strictly worse, as `DEV-RULES.ARC` § Rule Authority
  ("A stop with one answer") already asks. Where it cannot, that is the design question.

## What the code does today

- **The proof compares content.** `proveGitDeliveryContribution` re-applies the reviewed contribution onto the
  current base (`readMergeTreeComposition`) and compares the result with the current tree. An equal tree returns
  `mechanical-reapply`. A conflict returns `contribution-conflicted` with the conflicted paths, before any tree
  comparison. Any other difference returns `contribution-diverged` with the paths that differ.
- **What each result does and does not show,** from four histories rebuilt with the proof's Git arguments:
    - An accepted result shows the head's tree is the reviewed change on the current base. It does not show that
      only a clean base merge happened: a session commit that conflicted with base and was resolved to base's side
      also reads `mechanical-reapply`.
    - A divergence lists exactly what differs from the mechanical result. It does not show who caused it: two clean
      base merges, where base adopts and then reverts the reviewed edit, read `contribution-diverged` with no branch
      commit.
    - A conflict lists only the conflicted paths: a file a later commit added is not among them.
    - A fixed head whose diff base moved into the branch's own history reads `contribution-conflicted` with no
      commit in the range; `comparisonBase` uses the prior base when heads are equal.
- **Both work-unit stops fire on either refusal.** `classifyReviewContributionApplicability` and
  `classifyCandidateApplicability` each return `decision-required / request-authority` for a bounded residual.
  `composeReviewDischargeIntervention` turns the first into the `covered | review-required` offer that
  `arc review status` returns as `resolve-review-applicability`; the second is the `covered | targeted-check |
  changed` ask at the integration checkpoint and at pre-publication's `candidate-unexplained-delta`.
- **The two classifiers disagree on generated paths.** `classifyCandidateApplicability` filters a divergence only:
  it drops paths its subject marks as not reviewable, keeps any path the subject does not know, and recognizes the
  head when none remain. It never filters a conflict's paths. `classifyReviewContributionApplicability` has no filter
  (`cb00f1db`'s residual of only generated paths).
- **Both selections are Candidate transitions.** `resolveReviewApplicability` appends
  `review-applicability-selection` and `resolveCandidateApplicability` appends `applicability-selection`.
- **`covered` can close a lane.** Under `full-final`, `deriveVerifiedTerminalSignal` accepts only complete coverage
  at the current head, and `projectHostedReservationDischarge` discharges through a retained clean attempt, so the
  Owner's `covered` is how an earlier complete pass stands for a moved head. Under `incremental` a proved chain of
  fix checks closes the lane.
- **The movement check is text, not code.** `assess-evidence-applicability.md` describes it, offers it as the Owner's
  choice, and says it stores nothing.
- **A hand-resolved merge has no path.** `integrate-work-unit.md` Step 10 stops at `conflict / stop`, and
  `DEV-RULES.ARC` § Review-Increment Invariant excepts only "a typed base reconcile", so a hand resolution needs
  approval before its commit (working-memory `3edf4733`). `resolveReviewStatus` rejects a head that differs from the
  observed one as `stale-target`, and the status composition reads the remote ref first.

## Design

Four items. Each decided part carries its ADR disposition; what is undecided is under Open in Grooming Status.

1. **What carries a review across a moved head, by unread content.** An accepted contribution proof means nothing
   is unread, and the review carries. A divergence names the unread content, and that content gets a fresh read. No
   one is offered `covered` over unread content. A conflict leaves the unread content unknown (Open 3). This is the
   rule `review-orchestration-right-sizing`'s head-bound model applies at a new head; today's selections stand until
   that unit removes them. _ADR: amendment to ADR-029 (item 4)._
2. **A hand-resolved base merge commits without the Owner unless it is a design question,** by the test above, and
   its resolution is unread content under item 1, so it gets a fresh read. `DEV-RULES.ARC` § Review-Increment
   Invariant's third excepted operation gains the hand-resolved reconcile on those terms, with the resolution, the
   alternatives set aside and the read's result disclosed at the final integration interlock. The approval moves
   there; it is not dropped. When the read happens is Open 2. _ADR: amendment to ADR-029 (item 4)._
3. **The review classifier takes the Candidate's path filter on the same terms,** so a divergence whose every path
   is known and not reviewable carries with no ask (`cb00f1db`). A conflict's paths and a path the subject does not
   know are never dropped. This removes an ask on today's machinery. _ADR: none (tactical)._
4. **ADR-029 takes a dated amendment.** It records D8.6's decision and reason, how Decision 2's agent judgment reads
   under ADR-030's integrity limb (unread content is read, never judged covered by the session), and item 2's terms.
   _ADR: amendment to ADR-029._

## Dropped

Named so nothing leaves unremarked. The first design's interim removal of the ask on today's machinery is dropped,
because `review-orchestration-right-sizing` removes the ask with the records that carry it. That takes with it:
routing a read in place of both stops, a derived `covered`, admitting a base merge to the delta check's range proof,
the fallback where no reader is configured, the split by vehicle, and the size estimate made for that design. The
review's findings on those parts (F3, F4, F6 to F8, F10) go with them; what they established about today's code is
kept above and sent to that unit's session.

## Alternatives

- **Sort by who moved the head, read from the proof's result.** The first design. Falsified: the proof does not show
  who moved a head.
- **Walk the moved range's commits to classify each.** Would show who moved the head, which the rule no longer
  needs.
- **Keep the interim removal of the ask here.** A larger build on selections the other unit deletes.
- **Sort hand resolutions by combining against choosing.** Dropped by the Owner for the design-question test.

## Scope

- The rule for what carries a review across a moved head, and the workflow, method and rule text that states it.
- Who decides whether a hand-resolved base merge commits, and the read of its resolution.
- The review classifier's path filter.
- ADR-029's amendment.

## Non-goals

- Removing the applicability ask, either stored selection or the Candidate record:
  `review-orchestration-right-sizing` for the Errand and the singleton, `delivery-rebuild-continuity` for the stack.
- How a review lane closes, the single ask per look, and the Owner-accepted stop, which are
  `review-orchestration-right-sizing`'s.
- A typed continuation for a base merge with substantive conflicts, which is `history-policy`'s inbound entry
  `90907993`. This unit states who decides; the merge is still made by hand until that lands.
- A proof of who moved a head. Nothing here needs one.

## Coordination

- The throughline every member works against is in `draft-review-orchestration-right-sizing.md`;
  `cohort-review-right-sizing.md` names it and the order between members. Two of its lines follow from this unit:
  who judges an overlap with base movement (nobody: unread content is read), and when a hand-resolved base conflict
  stops (at a design question).
- The cohort's review posture (fresh-context code review on in the shipped default) supplies the reader items 1 and
  2 assume.
- `guidance.ARC` owns edits to `DEV-RULES.ARC` until `naming-conventions` activates. The passage this unit's build
  changes is § Review-Increment Invariant, the third excepted operation.
- Working-memory `a5444d78` names this unit in its Remove-when, and this unit no longer removes the ask; its home is
  now `review-orchestration-right-sizing`'s `0c9a1d94`, which already names it. `3edf4733`'s stop before a hand-merge
  commit is replaced by item 2; its by-hand steps stand until `90907993` lands.
- `review-activity-contracts`' statement that head movement does not by itself void prior coverage (the integration
  part of `D7.4`) and the fourth item of its regression (`D7.6`) land here.

## From the inbound entries

- `62d67220`: applicability is computed for every vehicle (`reduceEvidenceApplicability`: `carries`, `supplemental`,
  `fresh`). A work unit gets an attended selection (`ReviewApplicabilitySelectionOffer`,
  `resolveReviewApplicability`); an Errand gets none (`readCarriedErrandReview`). Prior art asks no person: Gerrit
  copies a vote by `copyCondition` over computed change kinds (`NO_CHANGE`, `NO_CODE_CHANGE`, `TRIVIAL_REBASE`,
  `MERGE_FIRST_PARENT_UPDATE`, `REWORK`); GitLab compares pushes by `git patch-id`. A rule's verdict is derived, so it
  needs no stored record.
- `0ec3c87a`: the disjoint test exists (`arc base drift`, `movement: disjoint`).
- `ac017017`: when the bounded residual lies inside a settled clean correction review's range at the current head,
  recorded state determines the answer and the CLI should not ask.
- `cb00f1db`: `projectEarlierReviewApplicability` projects every retained producer and
  `projectHostedReservationDischarge` selects the first stopped applicability among historical attempts, so one clean
  complete pass cost two attended choices (#790). A later qualifying complete review supersedes earlier coverage
  authority by proved coverage, not by order. A residual of only generated paths with `judgmentRequired: false` was
  still offered as a choice.
- `2d185d57`: the movement check reads the conflict resolution (`git log --remerge-diff`), the residual's files and
  dependencies across both sides, and stores nothing; a stored selection reads `covered` without naming the check.

---
