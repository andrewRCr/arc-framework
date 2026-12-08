# Draft: review-orchestration-right-sizing

- **Origin:** [internal] — routed from `USER-INBOX § Work Unit` at the housekeep drain (2026-07-27);
  captured during `review-protocol-alignment` create-spec. Re-scoped on 2026-12-08 by inbound entry `1cfca760`.
- **Purpose:** Make the path from verification to merge lighter for the person and the agent while keeping a specific,
  repeatable structure: state the few approvals and checks that must hold and the decisions only the agent can make,
  move everything else into the CLI or into detail that arrives when it is needed, and cut what is left.
- **State:** Draft — rough (2026-12-08). Direction is partly agreed; the throughline is not yet written.
- **Created:** 2026-07-27

---

## Grooming Status

- **Readiness:** rough.
- **Depth and Class:** `high`; `Heavy` confirmed on both triggers. Read as composing and cutting from existing
  patterns, so not `Novel`.
- **Boundary fit:** held as one design while the throughline is unsettled. The forecast will very likely cross this
  project's size marks, so the one-unit-or-several decision returns to the Owner once the throughline exists. The
  guidance audit suggests one seam: text that can be cut with no CLI change, apart from the CLI builds.
- **Resolved (2026-12-08):**
    - Scope runs from verification through integration, for work units and Errands alike. One rule set for both
      vehicles is itself a cut (`62d67220`, `b838cc68`).
    - Order of work: the one-page throughline first, then the inbound re-sorted against it, then the boundary.
    - Lighter for the person and the agent is the aim; the CLI growing to achieve it is expected.
    - The verification report is not a decision unless a criterion is unmet or findings need disposing, and those stop
      anyway. Agreed in principle to fold it into the next gate; the mechanism is open (see Open).
    - Publication stays a stop: it is the last one before the work is public.
    - This unit decides which stops exist and what each asks; `autonomy-levels` decides which of the remaining stops a
      level releases. A stop that carries no decision at any level is removed here.
    - The 2026-12-07 disposition rule (`0f143119`) splits by artifact: in a plan, cut trivia; in code, fix minor
      findings (`767b88d8`).
    - Findings and review terms take the shape recorded under Direction So Far, agreed so far and open to revision as
      the throughline is written. The replay's single large landing is not taken as typical.
    - Agent review runs locally and before publication by default, through `delegated-agent`; a fresh context of
      the same model family is acceptable. Hosted review is opt-in and never assumed. The pull request is for people
      and CI. This repository's sources and the shipped default follow (`160d770a`).
    - The frontline lane no longer fits as a core-path concept. Leaning: remove it, since the pre-release posture
      rules out compatibility aliases. Extra review layers are ordered sources and risk-routed rules on the one lane,
      added when a project needs one.
    - The step test for the agent: a step stays with the agent only when the agent adds a judgment, authored text, or
      the Owner's answer. Passing a result back unchanged, re-supplying state the CLI holds, and reads the next command
      could make itself move into the CLI. The records stay; the carrying does not.
- **Open:**
    - The mechanism for folding the verification stop: `DEV-RULES.ARC` § Task interlock is an invariant whose widening
      clause is per instance, and `autonomy-levels` routes the general change through an ADR that supersedes ADR-016.
    - How much detail the remaining text carries and who chooses it (`1cfca760`), now informed by the audit's finding
      that sessions filter 98% of command results.
    - How a design reaches its reviewers (`cb1a25b2`), which also decides whether the head moves after review.
    - Applicability returns to ADR-029's division: the CLI decides what recorded state and Git determine, the agent
      decides a bounded residual when confident and discloses it, and the Owner is asked for material uncertainty or
      a costly choice. The current Owner stop at every bounded residual was not an intended departure; it grew from
      agents choosing more conservatively than the Owner would (`targeted-check` where `covered` fit, `changed` for
      one small isolated fix), which is less common with stronger models.
    - The line for a bounded residual: the agent decides the cheap choices (`covered`, `targeted-check`) and
      discloses them at the merge ask; the Owner decides the costly ones (`changed`, `review-required`).
    - The independent criteria read always runs. Across many work units it has nearly always found something, so it
      is not an offer, and it stays its own lens instead of folding into the code pass. What is open is how it is
      run: against the same head as the code pass, with one disposition ask and one fix round, or before it as today.
    - The Candidate: leaning toward the full cut for a singleton (the Errand's head-bound model), pending the trace
      of what the checkpoint, the merge and delivery read from it. `delivery-rebuild-continuity` is paused and likely
      stale; its re-scope starts from this draft's decision. The project manager session has been told.
- **Candidates under examination (2026-12-08):**
    - **What a singleton would lose without a Candidate.** `mergeErrand` already runs a terminal sequence with none:
      an approved exact head, required checks on that head, the movement plan, a bounded-residual applicability
      result, the merge lock, host admission and the merge. 110 non-test source files reference the Candidate and no
      Errand file does. The checkpoint requires a current Candidate whose recognized revision is the head and whose
      convergence verification is not pending. To compare arm by arm.
    - **The Candidate record.** It holds an attestation, a per-path subject snapshot, transitions for each explained
      head change, applicability selections and lineage attestations (`CandidateManagedRecordV1`), beside a separate
      integration boundary record. Its subject digest covers reviewable paths only, so changes to regenerable and
      evidence-neutral paths do not invalidate it. An Errand has none: its review is bound to its head and carries by
      a mechanical rule (`readCarriedErrandReview`). Three depths to weigh: keep it and restore ADR-029; keep it but
      take subject identity from Git; or give a singleton work unit the Errand's head-bound model and keep only what a
      delivery stack needs. The third unifies the two vehicles and collides with `delivery-rebuild-continuity`, which
      is planning on Candidate evidence now. The readers in the checkpoint, the merge and delivery are not yet traced.
    - **Kinds of look.** Author-run: the author check, the criteria walk, the landing alignment read. Fresh evaluator:
      the criteria companion (offered), the complete pass (required), the fix check and delta check (one instruction
      set apart from a `Closure` axis), and the movement check (offered). The complete pass's rubric already names
      "Intent and scope" and "Verification quality and missing cases" but is not given the success criteria; the
      companion is given the design and task list. `validate-criteria` keeps the two apart as a guard against a
      criteria review growing into a code review. Candidate: the one required pass carries the success criteria, the
      separate companion becomes something the Owner asks for, and the reviewer's brief supplies the stored design,
      which also answers `cb1a25b2`.
    - The `targeted | focused | full` verification scope and the gates it forces, beside `arc check`'s own selection.
    - Preparation and integration as two workflows around a publication transition, once no hosted reservation exists.
    - Three counters for one lane: complete passes, fix-check rounds, and the logical pass number.
    - Phase 2's alignment checks and the always-present completion notes: who reads them.
    - The author check's findings taking a full approval round.
- **Next:** replay recent disposition sets against the candidate rule; check in the policy driver why `85478006`'s
  lane reopened after a pass that found only minor findings; then write the throughline with the Owner.

---

## Problem / Motivation

ARC's process after implementation, verification through integration, is heavier, more rigid and more verbose than
strong models need, and it adds a large amount of work that is not the domain work at hand (the Owner's impression,
2026-11-25 and 2026-12-08). The throughline is still wanted; much of what surrounds it now hinders.

The July capture's seam still holds and is kept as the test for what must survive:

- **Merge-safety core:** request a review at an exact head, lock until that exact head clears, record what the person
  approved. This needs exact-head identity and a reviewer who is not the author.
- **Orchestration layer:** requirement records, admission construction, attestation ceremony, and pass and ceiling
  bookkeeping. Every defect `review-protocol-alignment` found sat on this side.

## Evidence

- **Owner stops.** A clean singleton landing has three marked always-stops: the verification report
  (`verify-work-unit.md` Step 3), publication (`prepare-work-unit.md` § 3) and merge (`integrate-work-unit.md`
  Step 10). The timed landings had about 33 asks (`cutover-documentation`) and about 17 from prepare to merge
  (`cutover-tracked-state-removal`). Sorted by kind, most were finding dispositions, applicability after the head or
  base moved, the choice of the next look, scale and chunking choices, and machinery defects. None of the three timed
  landings is representative: a window day, a review source since dropped, and a 47,650-line chunked change.
- **Text.** The guidance audit's review slice (inbound `d5bc5ad7`, measured at `3803f2b580`) classes 258 KB across 16
  files: 65 KB can be cut now because a command or another passage already says it, 82 KB needs CLI work first, and
  78 KB stays as judgment prose.
- **Results name an action, not a command.** `arc review status` returns an action name and a payload, and only the
  workflow says which command takes it; the checkpoint's and merge's remedies do carry a runnable continuation.
- **Sessions do not read results.** 98% of 5,450 command runs were filtered or redirected.
- **A replay of one landing's disposition sets** (`cutover-tracked-state-removal`, 2026-12-07, from its recorded
  proposals and approvals). Of the complete pass's 62 findings, 37 were fixes that agreed with the reviewer's grade
  and were tagged local corrections; 25 were of kinds that stay the Owner's (11 deferrals, 3 rejections, 10 new-design
  fixes, 1 regrade). The two fix checks had 3 of 8 and 1 of 5 in the first class. No disposition or verified severity
  differs between proposal and approval in any of the three sets. Every look held at least one deferral, so approval
  by exception would have shortened each ask and let fixes start sooner, and removed none. One landing, large and
  chunked; the tags are the session's own reading.
- **The lane after minor-only fixes.** `projectFixConsequence` returns `decided-at-fixed-head` for a singleton whose
  approved fixes are all minor, so a pass that meets `review-model`'s bar does not by itself close the lane; what
  decides at the fixed head is not yet traced (`85478006`).
- **The review copy moves the head.** On a clean singleton the only commit after review is the review copy's removal
  (`integrate-work-unit.md` Steps 7 and 9); completion notes and the archive go to the store.

## Direction So Far

- **What must hold.** Review and merge bind to an exact head. The reviewer is not the author. Every finding is
  verified against source. Declining, deferring or downgrading a finding, and stopping short of convergence, are the
  Owner's. Merge needs the Owner's approval of that exact head. A red gate is never reported green.
- **The stop test.** The Owner is asked when the answer would change something they approved or accept a risk on
  their behalf (`DEV-RULES.PROJECT` § Stop routing). Otherwise the CLI determines the step, or the agent settles it
  and reports it.
- **Vocabulary.** Use `autonomy-levels`' kinds of stop (progress, design, gate, break-out) to sort every remaining
  stop, so a level can later release it without redesign. Add no per-stop skip setting and no override mechanism
  here; those belong to `autonomy-levels`' grant and `rule-overrides`.
- **No new configuration axis.** How much review a change gets already follows its risk routing
  (`classify-review-risk`, `review.standard_max_passes`), and project routing may only raise it
  (`applyProjectPromotion`). Person and team preference follows the autonomy level once it exists.

- **Findings and review terms (leaning, 2026-12-08; not settled).**
    - Each look ends in one ask that carries its dispositions and what follows the fixes: applicability after them,
      the next look, and the choice at the ceiling (`0c9a1d94`). Large sets are shown grouped (`56906d2a`).
    - Review terms come from project policy and are shown at a gate that already exists before review: the last task
      approval for a work unit, the change gate for an Errand. The Owner is asked again only when review would leave
      them.
    - Approval before a fix stays the default. At that same gate the Owner may give it once for the unit, in advance,
      for fixes that agree with the reviewer's grade and stay inside the design. A decline, deferral, regrade, new
      design or scope growth always reaches the Owner. Each fix made this way gets an independent fix check, and the
      recurrence stop (`16043aec`) and scope-growth stop (`a86947b2`, `b572603d`) apply.
    - Compatible with `autonomy-levels`, whose ladder hands in-scope fixes to the agent only at `merge-ready`: an
      advance approval per unit is the Owner's word on that subject, where a silent default would not be.
- **The Owner's decisions on a singleton landing (first cut).** The review terms, once; each look's findings;
  leaving the terms, by another pass or an accepted stop; publication; merge of the exact head. Stops that occur
  whenever their condition does: an unmet criterion, a design question, a red gate, a base conflict resolved by hand.

## Scope

- Verification, preparation, integration and archive for a work unit; the Errand's review and merge path; the review
  methods they reach; the CLI results those steps consume.

## Non-goals

- Replacing the merge-safety core.
- Autonomy levels, the grant, and executor assignment (`autonomy-levels`, `execution-delegation-doctrine`).
- Stack mechanics (`delivery-rebuild-continuity`'s re-scope starts from this draft's delivery boundary) and the size
  bound on a work unit (`decomposition-doctrine`).
- How slimmer workflow text is authored (`composable-workflows`) and the CLI-wide output contract
  (`cli-output-contract`); this draft states what the review commands' results must carry.

## Coordination

- `review-request-contracts` sequenced its `D4` last as the part most exposed if request contracts collapse here;
  `35e0a2b8` is another instance of its `D4.4`.
- `review-source-authority` holds the durable Owner-accepted terminus that several entries here depend on.
- `git-read-reuse` re-checks its third phase against this draft: name any read whose freshness the design depends on.
- **What builds on Candidate or integration-boundary records (project manager, 2026-12-08).** The depth decision on
  the Candidate bears on each:
    - `git-read-reuse`, building soon: its second-phase reader fixes and two per-command targets sit on Candidate
      paths (`privateCandidateGitProof`, `refreshCandidateAuthorization`), measured by the `pre-publication-delta` and
      `review-status-base-movement` suites. Those items wait on this draft's decision so they do not optimize code a
      full cut deletes.
    - `cutover-notes-removal`, the first stack, integrates through delivery's Candidate machinery; a cut that keeps
      Candidates for stacks does not conflict. Its spec-copy question waits on `cb1a25b2`.
    - Planned and not started: `candidate-reroot-recovery-frame`, `review-request-contracts`' `D4.4`, and
      `store-cross-call-sharing`'s `65f7ae1d`.
    - Held captures waiting on the decision: `be7027cd`, `4628d99d`, `ca5d073e`, `4636ef33`, `4ec9e4a5`, `62d1ca52`,
      `7a115f64`, `440a242b`, `7080f5ce` with `8923de3e`, and `6da719f1` with `7d2ad8e4`.

## Provenance

The July capture's "do not start concurrent with the live review-protocol stack" non-goal is dropped: the design half
was moved ahead of that chain on 2026-11-25 (`1cfca760`). Its scale note, that the concern is plausibly larger than
one work unit, is carried in Grooming Status as the boundary question. Its reference to a provisional
`retrospective-right-sizing` wrapper is dropped as no longer bearing on this unit's start.

---
