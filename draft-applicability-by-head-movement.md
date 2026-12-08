# Draft: applicability-by-head-movement

- **Origin:** [internal] — extracted from `review-orchestration-right-sizing` on 2026-12-08, by the Owner's boundary
  decision recorded in that unit's draft.
- **Purpose:** Restore ADR-029's division of review applicability on the machinery that exists today: the CLI settles
  what recorded state and Git determine, every change the session itself made after a look gets a fresh read the CLI
  routes, and the Owner is asked only for a design question or a costly choice.
- **State:** Draft — rough; returned to shaping after its first design review (2026-12-08).
- **Created:** 2026-12-08

---

## Grooming Status

- **Readiness:** rough. Design review pass 1 (2026-12-08: 3 critical, 10 major, 1 minor) falsified the reading the
  Design section rests on. The stage returned to shaping at the `high` depth, and the review loop ended as
  `re-entered` (approved 12:16 pm CT). The fix check of the four local corrections was declined (the Owner,
  12:28 pm CT), since shaping rewrites the sections they touch.
- **Class:** `Heavy`, on the derivation trigger. The design composes existing parts, so it is not `Novel`.
- **Boundary:** one work unit, read before the review. Open again under the first question below, which may move
  part of this to `review-orchestration-right-sizing`.
- **Resolved (2026-12-08):**
    - The rule under Applicability by head movement, and that it lands before `review-orchestration-right-sizing`
      moves the Errand and the singleton onto one head-bound model (the Owner).
    - The test for a hand-resolved base merge (the Owner, 11:42 am CT), under Restated after the code read. It did
      not depend on the failed reading.
    - For the session's own commits after a look (the Owner, 12:28 pm CT): the CLI always routes the read of their
      range. Under `incremental` nothing is asked. Under `full-final` the choice between the earlier complete pass
      standing and another complete pass stays the Owner's, carried in the findings ask and bound through the
      approved fixes. Under `full-final` `deriveVerifiedTerminalSignal` accepts only complete coverage at the current
      head, so that choice is the Owner declining another complete pass, not a judgment the session could make.
- **Open,** each from the review, in the order shaping takes them:
    1. The cut with `review-orchestration-right-sizing`, worked out on the decision above. Its draft already has
       every approved fix read by default, each look's single ask carrying what follows the fixes, and What ends a
       review lane. What is left here once those are its own, what an unchecked fix followed by a base merge owes,
       and how the Owner's three choices stay reachable (F6, F7, F10).
    2. How the moved range, its base merges and each resolution are established, with the contribution proof kept
       for equality only, and what happens past the path bound (F1, F5).
    3. What applies at a fixed head whose diff base moved (F2).
    4. Whether this unit touches the Candidate-level stop at all, and what establishes that verification carries if
       it does (F3, F4).
    5. What authorizes a routed read and how the Owner declines one (F8).
    6. Whether a hand resolution's read comes before or after the push, and the Errand's fallback with no reader
       (F9).
    7. The rule's second line, open again: the restatement of 11:49 am rested on the reading F1 and F2 falsified.
    8. How the decided text's "not an intended departure" is worded, given D8.6 (F12). The Owner's.
- **Next:** shaping, from the first open question.

## Problem / Motivation

After a reviewed head moves, a work unit stops and asks the Owner whether the earlier review still applies. On
`cutover-documentation` (#1433) four of its 33 Owner asks were applicability stops: 69 minutes, 4 hours 3 minutes,
1 minute, and 7 plus 3 minutes. All four followed commits the session itself had made, three after approved fixes and
one after a fix for findings no look had recorded. ADR-029 gave that judgment to the agent, with disclosure; the
Owner stop arrived a month later with no recorded reason (What the code does today). The stop also asks the wrong
party twice over: the Owner has no better view of a bounded residual than a fresh reader has, and the session cannot
answer for its own commits.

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

### Restated after the code read

Open again (2026-12-08, 12:16 pm CT). The reading that prompted this restatement failed review: the proof does not
subtract every base movement, and a residual is not always the session's own work (F1, F2). The text below stands as
it was approved until shaping settles it.

The second entry above is replaced (the Owner, 2026-12-08, 11:49 am CT: "yes - agreed"). What prompted it: the
contribution proof subtracts base movement before either stop is raised, so no residual of other people's work is
left for the agent to judge (What the code does today). The entry now reads:

- Base movement is other people's work, and the CLI settles all of it that Git merges without a conflict. A conflict
  the session resolves by hand is the session's own work: its resolution gets a fresh read like any other commit,
  and nobody chooses `covered` for it.

The test for when a hand resolution stops for the Owner (the Owner, 11:42 am CT: "what matters is if's the equivalent
of a design fork ... these things could combine in more than one way, with behavior consequences that are
nontrivial"):

- A hand resolution stops for the Owner only when it is a design question: more than one defensible resolution,
  differing in something a user, a test or another unit would see. Whether the resolution combines both sides or
  lets one yield does not decide it; a first cut on that line was dropped because it misfires both ways.
- The session names the alternatives it set aside and why each is strictly worse, as `DEV-RULES.ARC` § Rule Authority
  ("A stop with one answer") already asks. Where it cannot, that is the design question.
- The order keeps it reversible: commit the merge locally, read it, then push. A reader who sees a design question
  the session missed stops it while the merge is unpushed.

## What the code does today

Reviewed as written in design review pass 1. The first entry is false in the cases F1 and F2 name, and shaping
replaces it; the entries on the path filter, the movement check and `0ec3c87a` carry the approved corrections.

- **The proof factors base movement out.** `proveGitDeliveryContribution` re-applies the reviewed contribution onto
  the current base (`readMergeTreeComposition`) and compares the result with the current tree. An equal tree returns
  `mechanical-reapply`, which covers every base merge Git completes without a conflict, shared files or not. A
  conflict returns `contribution-conflicted` with the conflicted paths. Any other difference returns
  `contribution-diverged` with only the paths that differ from the mechanical result.
- **Both work-unit stops fire on either refusal, whoever caused it.** `classifyReviewContributionApplicability` and
  `classifyCandidateApplicability` each return `decision-required / request-authority` for a bounded residual of
  either kind, and each composes its delta with `cause: "member-rewrite"`. `composeReviewDischargeIntervention`
  turns the first into the `covered | review-required` offer that `arc review status` returns as
  `resolve-review-applicability`; the second is the `covered | targeted-check | changed` ask at the integration
  checkpoint and at pre-publication's `candidate-unexplained-delta`.
- **The reducer already sorts by cause, and these stops do not read it.** `reduceEvidenceApplicability` returns
  `fresh` for an approved fix and `carries` for base movement that is disjoint or merges cleanly. Outside tests only
  the Errand's merge (`errand-merge.ts`) reads its `judgmentRequired`.
- **The two classifiers disagree on generated paths.** `classifyCandidateApplicability` filters a divergence only:
  it drops paths its subject marks as not reviewable, keeps any path the subject does not know, and recognizes the
  head when none remain. It never filters a conflict's paths. `classifyReviewContributionApplicability` has no filter
  (`cb00f1db`'s residual of only generated paths).
- **Both selections are Candidate transitions.** `resolveReviewApplicability` appends
  `review-applicability-selection` and `resolveCandidateApplicability` appends `applicability-selection`;
  `reduceReviewApplicabilityAuthority` reads the first back as `owner-covered` or `owner-review-required`.
- **A fresh read of a commit range exists, with two limits.** `proveReviewDeltaRange` proves only a merge-free
  descendant range on an unchanged diff base. `incrementalBasis` returns `delta-check` only for that proof, never for
  a delivery member, and under `full-final` only off the ordinary surface, so a published singleton takes the
  applicability stop instead.
- **The movement check is text, not code.** `assess-evidence-applicability.md` describes it, offers it as the Owner's
  choice, and says it stores nothing.
- **A hand-resolved merge has no path.** `integrate-work-unit.md` Step 10 stops at `conflict / stop`, and
  `DEV-RULES.ARC` § Review-Increment Invariant excepts only "a typed base reconcile", so a hand resolution needs
  approval before its commit (working-memory `3edf4733`).
- **The wording that sent the stop to the Owner.** `2825c67c04` replaced "make Step 2's disclosed
  review-applicability judgment" in `integrate-work-unit.md` with "stops for the named authority's explicit choice.
  Do not infer a selection from the recommendation", and added `selectionPromptText` to `decisionPresentation`.

## Design

As reviewed in design review pass 1, and under re-shaping: findings F1 to F10 reopen decisions 1 to 6 and 8, by the
questions under Grooming Status. Nothing here is settled design until shaping closes them.

Each decision carries its ADR disposition.

1. **The cause is the proof's own result.** `contribution-diverged` is change the session made after the look;
   `contribution-conflicted` is a base conflict the session resolves. No commit walk and no record supplies it. Mixed
   movement needs no precedence rule, because the proof subtracts the base merge first. _ADR: none (obvious from
   code)._
2. **A session-authored residual routes a fresh read, never a choice.** Where either classifier returns
   `decision-required` today, the CLI returns the read as the next action: the fix check after approved fixes, the
   delta check otherwise. Neither `covered` nor `review-required` is offered there. _ADR: amendment to ADR-029
   (Design 7)._
3. **`covered` is derived, not stored.** The CLI recognizes the earlier look at the current head when concluded
   fresh reads cover the residual from the look's head to the current one (`ac017017`). It reads that from review
   progress bound to a head, which `review-orchestration-right-sizing` keeps, and writes no selection. Both
   classifiers' consumers share one covering test; the Candidate's copy goes when the Candidate does. _ADR: none
   (temporary: the head-bound model replaces the carrier)._
4. **A hand resolution's read is a recorded read.** The delta check's range proof admits one base merge, and the
   read's subject is the merge's resolution against Git's automatic merge plus the residual's dependencies on both
   sides, which is what the movement check reads today. It records as review progress, so Design 3 covers it and
   nothing else stores its outcome. The movement check stops being an Owner-chosen option. _ADR: none (tactical)._
5. **A hand resolution commits without the Owner unless it is a design question,** by the test under Restated after
   the code read. `DEV-RULES.ARC` § Review-Increment Invariant's third excepted operation gains the hand-resolved
   reconcile on those terms: its resolution read before the push, and the resolution, the alternatives set aside and
   the read's result disclosed at the final integration interlock. The approval moves there; it is not dropped.
   _ADR: amendment to ADR-029 (Design 7)._
6. **With no independent reader, today's ask stays.** When `delegated-agent` is not among `review.standard_sources`,
   or no subagent can run, the read cannot happen and the session cannot judge its own work, so the existing
   selection is offered to the Owner with the skipped read named. This is the override the cohort's review posture
   implies, and it needs no new setting. A project that wants the Owner asked before any hand resolution commits
   gets that by the same absence. _ADR: covered by the ADR-029 amendment._
7. **ADR-029 takes a dated amendment.** Its Decision 2 gives the agent applicability judgment without excluding the
   session's own commits; ADR-030, four days later, names it "the review domain's instance of the general model",
   whose integrity limb keeps an agent from judging whether a check applies to its own work. The amendment records
   how Decision 2 reads under that model, that the 2026-08-22 Owner stop was not a decision against it, and the
   hand-resolution terms of Design 5. _ADR: amendment to ADR-029._
8. **The Owner's choices stay reachable and unasked.** `changed`, `review-required` and accepting less remain the
   Owner's, through the two `resolve` verbs as they are. A read that finds the change no longer what was reviewed
   recommends one of them in its findings ask; nothing else raises the question. _ADR: covered by ADR-029
   (Decision 3)._
9. **The review classifier takes the Candidate's path filter on the same terms,** so a divergence whose every path
   is known and not reviewable is recognized with no read (`cb00f1db`). A conflict's paths and a path the subject
   does not know are never dropped. _ADR: none (tactical)._

This unit never changes how many complete passes the review terms require. "Covered" here means only that the
earlier look keeps its place in the lane, as `retain-prior-attempt` means today.

**Success signal.** A work unit whose head moved only by the session's own commits and by base merges reaches its
merge ask with no applicability ask, and each such commit range and hand resolution shows a concluded read at the
merged head. Replayed against `cutover-documentation`'s four applicability stops, the count is zero.

## Alternatives

- **Walk the moved range's commits to classify each as own or merged.** Dropped: the proof already separates them,
  and a walk adds Git reads per command.
- **Read the cause from the Candidate's `approved-fix` and `unexplained` producers.** Dropped: they bind
  `candidateId` and `dispositionId`, which the Candidate's removal deletes.
- **Keep the selections and let the agent write them.** Dropped once the code showed no residual is other people's
  work: a session-written `covered` over its own commits is the judgment § Rule Authority withholds.
- **Record the hand resolution's read through the Candidate's `targeted-check` selection.** Smaller now, but the
  review-level selection has no such choice, and the record goes with the Candidate, so the read would be built
  twice.
- **Sort hand resolutions by combining against choosing.** Dropped by the Owner for the design-question test.

## The Owner's decisions at a landing

| What moved the head                        | Today                                       | With this unit            |
| ------------------------------------------ | ------------------------------------------- | ------------------------- |
| Approved fixes after a look                | One applicability ask at each stop reached  | None                      |
| A plain commit after a look                | One applicability ask                       | None                      |
| A base merge Git completes                 | None                                        | None                      |
| A base merge resolved by hand              | Approval before the commit, then one        | None; one at a design     |
|                                            | applicability ask                           | question                  |
| A new start, another complete pass, less   | The Owner's                                 | The Owner's               |

A read's findings still reach the Owner as dispositions; that ask exists today and is not an applicability ask.
On `cutover-documentation` the first two rows were four asks.

## Vehicles

- **The ordinary work unit** takes all of it: both stops, at `arc review status`, pre-publication and the checkpoint.
- **The Errand** is offered no selection today and needs no change in who decides. Design 4 and Design 5 apply to its
  base reconcile as to any vehicle's.
- **A delivery member** keeps today's selection. `incrementalBasis` gives a member no delta check, its fix route is
  the delivery continuation, and `delivery-rebuild-continuity` rebuilds both. The first stack integrates before this
  unit lands, so no stack is designed for here.

## Unknowns and Assumptions

For the spec to ground at source:

- That no Errand path reaches either selection offer. Read here: `readCarriedErrandReview` settles a carried review
  or returns null, and `mergeErrand` returns `applicability-judgment-required` with no selection.
- What `retain-prior-attempt` lets the driver conclude under each `retrigger` value, so the sentence closing Design
  holds under `full-final`.
- Whether the Candidate-level `covered` attests verification beyond the gates the checkpoint already requires at the
  head. Assumed not.
- The exact arms of `incrementalBasis` that return null for a session-authored residual, each of which becomes a
  read under Design 2.
- That deriving Design 3's covering test adds no endpoint observation (`observeEndpoints`) to any command. It reads
  recorded review progress, so none is expected; `2093f48b` counts them and `git-read-reuse` found each must read
  fresh. "Movement check" in that entry means this endpoint observation, not the evaluator's check of a movement.

## Size

An estimate for the build-timing decision, at low confidence until the spec maps the surface. The files named for
applicability hold about 4,950 source lines in 22 files, with about 9,000 lines in the 14 test files that exercise
them directly.

- **Source:** about 800 to 1,500 changed lines, in the two classifiers' consumers, `incrementalBasis` and
  `proveReviewDeltaRange`, the local read's brief, and the status, pre-publication and checkpoint arms.
- **Tests:** about 2,000 to 3,500 changed lines.
- **Text:** `assess-evidence-applicability.md` (mostly cut), `integrate-work-unit.md`, `prepare-work-unit.md`,
  `code-review.md`, `strategy-integration.md`, one bullet of `DEV-RULES.ARC`, and ADR-029's amendment.

## Scope

- Who decides review applicability after the head moves, for the ordinary work unit, and the workflow, method and
  rule text that states it.
- Who decides whether a hand-resolved base merge commits, and the read that follows it. Added 2026-12-08 with the
  restated second line: without it the rule's base-movement entry has nothing left to govern.

## Non-goals

- Removing the Candidate record or its stored selections: `review-orchestration-right-sizing` for the Errand and the
  singleton, `delivery-rebuild-continuity` for the stack.
- The Owner-accepted stop, and a typed reconcile between fix rounds (`7facc33a`), which stay with
  `review-orchestration-right-sizing`.
- A typed continuation for a base merge with substantive conflicts, which is `history-policy`'s inbound entry
  `90907993`. This unit states who decides and routes the read; the merge is still made by hand until that lands.
- How many complete passes the review terms require, and what a delivery member's applicability stop becomes.

## Coordination

- The throughline every member works against is in `draft-review-orchestration-right-sizing.md`;
  `cohort-review-right-sizing.md` names it and the order between members. Design 5 changes two of its lines: "a base
  conflict resolved by hand" leaves its list of stops, since a design question is already on it, and the agent's row
  under Who decides loses "a bounded overlap with base movement".
- The cohort's review posture (fresh-context code review on in the shipped default) is what Design 2 assumes;
  Design 6 is its off case.
- `guidance.ARC` owns edits to `DEV-RULES.ARC` until `naming-conventions` activates. The passage this unit's build
  changes is § Review-Increment Invariant, the third excepted operation.
- Working-memory `a5444d78` (the applicability choice carried in the findings ask) is the interim rule this unit
  replaces, and names this unit in its Remove-when. `3edf4733`'s stop before a hand-merge commit is replaced by
  Design 5; its by-hand steps stand until `90907993` lands. `6f4872a6` and `0c9a1d94` stay with
  `review-orchestration-right-sizing`.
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
