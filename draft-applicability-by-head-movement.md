# Draft: applicability-by-head-movement

- **Origin:** [internal] — extracted from `review-orchestration-right-sizing` on 2026-12-08, by the Owner's boundary
  decision recorded in that unit's draft.
- **Purpose:** State what carries a review across a moved head, by content, and who commits a hand-resolved base
  merge, as the rule `review-orchestration-right-sizing`'s head-bound model applies. Narrowed by the Owner on
  2026-12-08 from restoring ADR-029's division on today's machinery.
- **State:** Draft — maturing; narrowed and under shaping after its first design review (2026-12-08).
- **Created:** 2026-12-08

---

## Grooming Status

- **Readiness:** maturing. Scope is settled; what remains is under Open, each item with a lean and none decided.
  Design review pass 1 (3 critical, 10 major, 1 minor) falsified the first design's reading of the contribution
  proof; the stage returned to shaping at the `high` depth and that loop ended as `re-entered` (the Owner, 12:16 pm
  CT). The fix check of its four local corrections was declined (12:28 pm CT), since shaping rewrote the sections
  they touched.
- **Class:** recorded `Heavy`, on the derivation trigger. After the narrowing the build is small (Size), so `Class`
  is re-read with `classify-work-unit` at the stage gate.
- **Boundary:** stays one work unit, narrowed (the Owner, 12:30 pm CT) to what `review-orchestration-right-sizing`
  consumes and does not own.
- **Resolved (2026-12-08, the Owner):**
    - The rule under Applicability by head movement, and its restatement by unread content (12:30 pm CT).
    - The test for a hand-resolved base merge (11:42 am CT).
    - For the session's own commits after a look (12:28 pm CT): the read always runs; under `incremental` nothing is
      asked; under `full-final` the choice between the earlier complete pass standing and another complete pass
      stays the Owner's, carried in the findings ask. `review-orchestration-right-sizing` builds it.
    - The narrowing (12:30 pm CT) and the wait (12:37 pm CT, "ok, agreed - option 1"). This unit does not remove the
      applicability ask: both stops and working-memory `a5444d78` stand until `review-orchestration-right-sizing`
      lands. The covering test is stated here and built there. Removing the ask under `incremental` only was set
      aside after a trace (What the code does today). What left with the narrowing is under Dropped.
- **Open:**
    1. What Design 1 ships before `review-orchestration-right-sizing` lands. Lean: the ADR amendment only.
    2. Design 1's wording by exact content, with its anchor and covering test. Lean: as written under Design 1.
    3. When a hand resolution's read happens (F9). With the Owner in `review-orchestration-right-sizing`'s session,
       which took the read up; not asked here. Today the read is the stop that already follows the push (Design 2).
    4. A fixed head whose diff base moved (F2). Lean: the rule says so; nothing is built.
    5. Whether the review classifier's path filter stays here. Lean: no; route it to
       `review-orchestration-right-sizing`'s inbound list, where `classifyPathTreatment` survives the Candidate.
    6. How the decided text's "not an intended departure" is worded, given D8.6 (F12). The Owner's.
    7. Pass 1's findings on the dropped parts (F3, F4, F6 to F8, F10) were approved as fixes; proposed to read as
       dropped with the scope. The Owner's.
    8. The vehicle. The build is Errand-sized and Design 1's amendment belongs with the change that implements it
       (`strategy-adr-methodology.md`: an ADR is written "with the implementation, in the change that completes the
       work"). Lean: the hand-resolved merge rule lands as an Errand, Design 1 becomes binding design in
       `review-orchestration-right-sizing`'s draft with its amendment delivered by that build, and this unit retires.
       The Owner's.
    9. Whether to remove the ask under `incremental` here as interim relief (the Owner's question through the
       project manager, 12:50 pm CT). The review-level ask is already absent there for a merge-free range. The
       Candidate-level ask remains, and what blocks deriving it is not the contribution witness
       (`proveReviewDeltaRange` already proves such a range) but what carries verification across a fix, which is
       with the Owner in `review-orchestration-right-sizing`'s session. Lean: the narrowing stands.
- **Next:** the Owner's answers on 1, 2 and 4 to 9.

## Problem / Motivation

After a reviewed head moves, a work unit stops and asks the Owner whether the earlier review still applies. On
`cutover-documentation` (#1433) four of its 33 Owner asks were applicability stops: 69 minutes, 4 hours 3 minutes,
1 minute, and 7 plus 3 minutes. Under `full-final` review terms the stop's `covered` is the Owner declining another
complete pass, which is the Owner's to decide; what made it costly was that it came late, alone and once per stop.
Everywhere else it asks a person to judge whether changed content is covered, which the session cannot do for its
own commits.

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

Two parts of the decided text above no longer hold and are left as written. Its opening line, "restored on the
machinery that exists today": after the narrowing this unit changes neither of today's stops. Its second entry's
choice of `covered` by the agent for a bounded overlap: the restatement has no one judge unread content covered.

Open (2): "content no review has read" does not fit every refusal. In the two-merge history under What the code does
today the proof refuses because reviewed content is gone, with nothing new to read. Design 1 proposes the wording by
exact content.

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
- **Taken hop by hop, the proof accepts what it refuses end to end.** In the two-merge history each hop reads
  accepted, because after the first merge the branch's own contribution is empty; from the reviewed head to the
  final one it reads `contribution-diverged`. So a head that only passed a proof cannot be where the next proof
  starts.
- **Where the proof starts today.** From an attempt's head (`priorHead: attempt.headSha` in
  `earlier-review-attempts.ts`; `input.prior.headSha` in `readCarriedErrandReview`), from a recorded fix response's
  new head (`fixResponse?.newTarget.headSha` in `earlier-review-applicability.ts`), or from the head an Owner
  selection bound (`priorHead: selected.currentHead` in `mechanical-review-applicability-carry.ts`). A search of
  `priorHead`'s sources found none that starts from a head that only passed a proof.
- **Both work-unit stops fire on either refusal.** `classifyReviewContributionApplicability` and
  `classifyCandidateApplicability` each return `decision-required / request-authority` for a bounded residual.
  `composeReviewDischargeIntervention` turns the first into the `covered | review-required` offer that
  `arc review status` returns as `resolve-review-applicability`; the second is the `covered | targeted-check |
  changed` ask at the integration checkpoint and at pre-publication's `candidate-unexplained-delta`.
- **The two classifiers disagree on generated paths.** `classifyCandidateApplicability` filters a divergence only:
  it drops paths its subject marks as not reviewable, keeps any path the subject does not know, and recognizes the
  head when none remain. It never filters a conflict's paths. `classifyReviewContributionApplicability` has no filter
  (`cb00f1db`'s residual of only generated paths). The Candidate's filter reads the Candidate's subject, which goes
  with the Candidate; `classifyPathTreatment` gives a treatment from the path alone. Not checked: whether a residual
  of only such paths still occurs now that work-unit records are stored and not tracked.
- **Both selections are Candidate transitions.** `resolveReviewApplicability` appends
  `review-applicability-selection` and `resolveCandidateApplicability` appends `applicability-selection`.
- **`covered` can close a lane.** Under `full-final`, `deriveVerifiedTerminalSignal` accepts only complete coverage
  at the current head, and `projectHostedReservationDischarge` discharges through a retained clean attempt, so the
  Owner's `covered` is how an earlier complete pass stands for a moved head. Under `incremental` a proved chain of
  fix checks closes the lane.
- **After a plain commit on a published singleton, only `full-final` raises the review-level ask.** Under
  `incremental` the delta check is routed and the lane discharges once it is attested; the Candidate-level ask
  fires under both terms and has to be resolved first ("keeps the published singleton's plain-commit cadence" in
  `pre-publication-correction-proof.test.ts`, both cases run and passing at `a6cb1bece0`). Not established:
  approved fixes under `incremental` on a published singleton.
- **The Candidate-level ask does not read the review terms.** `classifyCandidateApplicability`,
  `candidate-applicability-resolution.ts`, `checkpoint-composition.ts` and `pre-publication-composition.ts` never
  read `retrigger`. It fires for a commit no recorded fix response explains. An approved fix recorded as a
  `review-response` transition does not raise it on a private Candidate: the test fixture `candidateFix` goes
  straight to the fix check. Its choice attests verification as well as review (F3), and pre-publication reads the
  Candidate before any review exists (F4). Not traced: a range holding a base merge under `incremental`.
- **An Errand is never offered `covered`.** At a new head `readCarriedErrandReview` carries the review only when the
  proof is accepted and `reviewCoversCurrentBase` holds for both base moves; otherwise it returns `null` and the
  head takes a new look (`readUnreviewedErrandHead`). At a fixed head whose base moved, `mergeErrand` reduces the
  movement with `reduceEvidenceApplicability`: disjoint or a clean merge carries, a reconcile hands the question to
  the reconciled head, and a bounded overlap returns `applicability-judgment-required / assess-applicability`, where
  the session chooses `supplemental` or `fresh`. Not traced: which inputs reach that last arm, since an overlapping
  movement plans a reconcile first (`composeCheckpointMovementPlan`).
- **A moved stack member stops with no delta check** ("keeps a moved delivery member at its applicability stop
  without a delta check", same test file).
- **The movement check is text, not code.** `assess-evidence-applicability.md` describes it, offers it as the Owner's
  choice, and says it stores nothing.
- **A hand-resolved merge has no path.** `integrate-work-unit.md` Step 10 stops at `conflict / stop`, and
  `DEV-RULES.ARC` § Review-Increment Invariant excepts only "a typed base reconcile", so a hand resolution needs
  approval before its commit (working-memory `3edf4733`). `resolveReviewStatus` rejects a head that differs from the
  observed one as `stale-target`, and the status composition reads the remote ref first.

## Design

Each item is a lean until its Open entry is answered. Each carries its ADR disposition.

1. **What carries a review across a moved head, by content** (Open 1, 2).
    - **Where it is measured from.** The latest head whose content has been read: a look's head, or the end of a
      concluded read whose range starts at such a head. A head that only passed a proof is never that head.
    - **What carries.** The review carries when the current head is exactly that head's change on the current base:
      an accepted contribution proof, taken end to end. Who moved the head does not matter.
    - **What does not.** On any refusal nobody, session or Owner, judges the head covered. The range from that head
      to the current one gets a read: its commits, and for a base merge only where its resolution departs from Git's
      automatic merge. A concluded read makes the current head the next starting point. The reader is given the
      range, so no path list is needed: the 200-path bound falls away (F5), and a conflict needs no residual from
      the proof (F1).
    - **When nothing is left to read.** Where the proof refuses and the range holds nothing to read, reviewed
      content was lost through base, as in the two-merge history. The look no longer describes the head, and the
      head takes a new look.
    - **An unchanged head** (Open 4). The proof is not consulted. Base movement alone is settled by overlap, as
      `mergeErrand` does today: disjoint or a clean merge carries, and anything else makes a new head.
    - **Two consumers.** A review pass, as above. An Owner-accepted stop: an accepted proof from the head the stop
      was accepted at shows the head is still exactly what the Owner accepted. Decided in
      `review-orchestration-right-sizing`'s session (the Owner, 12:38 pm CT): the stop survives a base update that
      makes a new head when the proof accepts that head, and any refusal ends it with one ask.
    - **What ships here** (Open 1). ADR-029's amendment. No workflow or method text changes: the CLI,
      `assess-evidence-applicability.md` and working-memory `a5444d78` still have `covered` offered, and text that
      said otherwise would contradict them until `review-orchestration-right-sizing` removes the stops.
   _ADR: amendment to ADR-029 (item 3)._
2. **A hand-resolved base merge commits without the Owner unless it is a design question,** by the test above.
   `DEV-RULES.ARC` § Review-Increment Invariant's third excepted operation gains the hand-resolved reconcile on the
   typed reconcile's terms, and `integrate-work-unit.md` Step 10 gains the arm. The resolution and the alternatives
   set aside are disclosed at the stop that follows. That stop exists today (Open 3): the pushed head reads
   `contribution-conflicted`, the re-run checkpoint raises its applicability ask, and
   `assess-evidence-applicability.md` already favors the movement check for "a merge whose resolution departs from
   Git's automatic merge". So a hand merge costs one ask where it costs two today, and no route for a read before the
   push is built. Under `review-orchestration-right-sizing` the resolution is a range to read under item 1.
   _ADR: amendment to ADR-029 (item 3)._
3. **ADR-029 takes a dated amendment.** It records item 1's rule, D8.6's decision and reason, and item 2's terms.
   Decision 2 stands as written: it has the agent "select targeted verification, focused supplementation, or
   complete review", which is how much is read, and never offered `covered`; that choice came with D8.6. So the
   rule alters no decision of ADR-029 and an amendment, not a superseding ADR, is its form. _ADR: amendment to
   ADR-029._

Proposed to leave (Open 5): the review classifier's path filter. Its source in the Candidate's subject does not
survive the Candidate, whether its case still occurs is unchecked, and `cb00f1db` is already folded in
`review-orchestration-right-sizing`'s inbound sort.

**Success signal.** `review-orchestration-right-sizing`'s head-bound model cites the amended ADR-029 for what
carries, and states no carry rule of its own; and a hand-resolved base merge at the integration checkpoint reaches
its merge ask with one Owner ask between the conflict and that ask.

## Size

An estimate, not measured: an ADR amendment, one arm in `integrate-work-unit.md`, and one sentence in
`DEV-RULES.ARC`, about 100 to 250 changed lines of Markdown in both copies, with no code. The first design's
estimate is withdrawn with that design.

## Dropped

Named so nothing leaves unremarked. The first design's interim removal of the ask on today's machinery is dropped,
because `review-orchestration-right-sizing` removes the ask with the records that carry it. That takes with it:
routing a read in place of both stops, a derived `covered`, admitting a base merge to the delta check's range proof,
the fallback where no reader is configured, the split by vehicle, and the size estimate made for that design. The
review's findings on those parts (F3, F4, F6 to F8, F10) go with them (Open 7); what they established about today's
code is kept above and was sent to that unit's session.

## Alternatives

- **Sort by who moved the head, read from the proof's result.** The first design. Falsified: the proof does not show
  who moved a head.
- **Walk the moved range's commits to classify each.** Would show who moved the head, which the rule no longer
  needs.
- **Keep the interim removal of the ask here.** A larger build on selections the other unit deletes.
- **Sort hand resolutions by combining against choosing.** Dropped by the Owner for the design-question test.

## Scope

- The rule for what carries a review across a moved head, stated in ADR-029's amendment.
- Who decides whether a hand-resolved base merge commits, and where its resolution is disclosed and read.

## Non-goals

- Removing the applicability ask, either stored selection or the Candidate record:
  `review-orchestration-right-sizing` for the Errand and the singleton, `delivery-rebuild-continuity` for the stack.
- How a review lane closes, the single ask per look, and the Owner-accepted stop, which are
  `review-orchestration-right-sizing`'s.
- A typed continuation for a base merge with substantive conflicts, which is `history-policy`'s inbound entry
  `90907993`. This unit states who decides; the merge is still made by hand until that lands.
- A proof of who moved a head. Nothing here needs one.
- The stack: a moved member keeps its applicability stop until `delivery-rebuild-continuity`.

## Coordination

- The throughline every member works against is in `draft-review-orchestration-right-sizing.md`;
  `cohort-review-right-sizing.md` names it and the order between members. Two of its lines follow from this unit:
  who judges an overlap with base movement (nobody: unread content is read), and when a hand-resolved base conflict
  stops (at a design question).
- The cohort's review posture (fresh-context code review on in the shipped default) supplies the reader item 1
  assumes.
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
