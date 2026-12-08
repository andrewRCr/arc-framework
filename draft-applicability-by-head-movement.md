# Draft: applicability-by-head-movement

- **Origin:** [internal] — extracted from `review-orchestration-right-sizing` on 2026-12-08, by the Owner's boundary
  decision recorded in that unit's draft.
- **Purpose:** Restore ADR-029's division of review applicability on the machinery that exists today: the CLI settles
  what recorded state and Git determine, the agent settles a bounded overlap with base movement and discloses it, and
  the Owner is asked only for a costly choice.
- **State:** Draft — maturing (2026-12-08). The rule is decided; how today's selection machinery carries it is open.
- **Created:** 2026-12-08

---

## Grooming Status

- **Readiness:** maturing.
- **Class:** `Heavy`, seeded at the extraction on the derivation trigger: how the rule sits on the reducer and the
  selection machinery has to be designed before work starts. This unit's own planning confirms it.
- **Resolved (2026-12-08):** the rule under Applicability by head movement. It lands before
  `review-orchestration-right-sizing` moves the Errand and the singleton onto one head-bound model (the Owner).
- **Open:**
    - Whether a verdict the CLI or the agent reaches is stored as a selection or derived each time (`62d67220` notes a
      derived verdict needs no record), given the selection records go when the Candidate does.
    - Which vehicles it reaches now: a work unit has an attended selection today and an Errand has none.
    - The text that sends the stop to the Owner today (the wording that arrived in `2825c67c04`), and whether ADR-029
      needs any amendment once its division is restored.
- **Next:** this unit's own draft-design pass.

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

From the inbound entries:

- `62d67220`: applicability is computed for every vehicle (`reduceEvidenceApplicability`: `carries`, `supplemental`,
  `fresh`). A work unit gets an attended selection (`ReviewApplicabilitySelectionOffer`,
  `resolveReviewApplicability`); an Errand gets none (`readCarriedErrandReview`). Prior art asks no person: Gerrit
  copies a vote by `copyCondition` over computed change kinds (`NO_CHANGE`, `NO_CODE_CHANGE`, `TRIVIAL_REBASE`,
  `MERGE_FIRST_PARENT_UPDATE`, `REWORK`); GitLab compares pushes by `git patch-id`. A rule's verdict is derived, so it
  needs no stored record.
- `0ec3c87a`: a selection binds `projectionDigest` and `residualDigest` (`review-applicability-resolution.ts`), so any
  base move invalidates it (`stale-bound-input / reclassify`, `current-base-changed`) even when the move touches no
  residual path. The disjoint test exists (`arc base drift`, `movement: disjoint`).
- `ac017017`: when the bounded residual lies inside a settled clean correction review's range at the current head,
  recorded state determines the answer and the CLI should not ask.
- `cb00f1db`: `projectEarlierReviewApplicability` projects every retained producer and
  `projectHostedReservationDischarge` selects the first stopped applicability among historical attempts, so one clean
  complete pass cost two attended choices (#790). A later qualifying complete review supersedes earlier coverage
  authority by proved coverage, not by order. A residual of only generated paths with `judgmentRequired: false` was
  still offered as a choice.
- `2d185d57`: the movement check reads the conflict resolution (`git log --remerge-diff`), the residual's files and
  dependencies across both sides, and stores nothing; a stored selection reads `covered` without naming the check.

## Scope

- Who decides review applicability after the head moves, for the vehicles that ask today, and the workflow and rule
  text that states it.

## Non-goals

- Removing the Candidate record or its stored selections: `review-orchestration-right-sizing` for the Errand and the
  singleton, `delivery-rebuild-continuity` for the stack.
- The Owner-accepted stop, and a typed reconcile between fix rounds (`7facc33a`), which stay with
  `review-orchestration-right-sizing`.

## Coordination

- The throughline every member works against is in `draft-review-orchestration-right-sizing.md`;
  `cohort-review-right-sizing.md` names it and the order between members.
- Working-memory `a5444d78` (the applicability choice carried in the findings ask) is the interim rule this unit
  replaces.

---
