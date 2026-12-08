# Draft: review-orchestration-right-sizing

- **Origin:** [internal] — routed from `USER-INBOX § Work Unit` at the housekeep drain (2026-07-27);
  captured during `review-protocol-alignment` create-spec. Re-scoped on 2026-12-08 by inbound entry `1cfca760`.
- **Purpose:** Make the path from verification to merge lighter for the person and the agent while keeping a specific,
  repeatable structure: state the few approvals and checks that must hold and the decisions only the agent can make,
  move everything else into the CLI or into detail that arrives when it is needed, and cut what is left.
- **State:** Draft — maturing (2026-12-08). The throughline is agreed; the inbound re-sort and the boundary remain.
- **Created:** 2026-07-27

---

## Grooming Status

- **Readiness:** maturing.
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
    - The independent criteria read always runs and stays its own lens. Across many work units it has nearly always
      found a gap, so it is not an offer and does not fold into the code pass. Its findings are mostly of the kind
      "met, but not under this condition or on this arm", seldom a core design that fails its criteria (the Owner).
      Leaning, from that: it reads the same head as the code pass by default, with one disposition ask and one fix
      round between them, since real rework that would waste the code pass is uncommon.
    - `delivery-rebuild-continuity` has been paused for some time and is likely stale; its re-scope starts from
      this draft's decision on the Candidate.
- **Open:**
    - The mechanism for folding the verification stop: `DEV-RULES.ARC` § Task interlock is an invariant whose widening
      clause is per instance, and `autonomy-levels` routes the general change through an ADR that supersedes ADR-016.
    - How much detail the remaining text carries and who chooses it (`1cfca760`), now informed by the audit's finding
      that sessions filter 98% of command results.
    - How a design reaches its reviewers (`cb1a25b2`), which also decides whether the head moves after review. Both
      fresh reads need the stored design in their brief, so one answer serves the criteria read and the code pass.
    - **The Candidate cut includes stacks** (the Owner, 2026-12-08: "include stacks - confirm feasibility first"). The
      target is one head-bound model for an Errand, a singleton and a stack member, with the Candidate record
      deleted. Feasibility as read so far:
        - _What goes:_ a third identity (`candidateId`) beside the work unit and the head; the per-path subject
          snapshot and its digest; the stored applicability selections; re-rooting (`arc attest --new-root`,
          `supersedes`); the convergence attestation; publication's Candidate refresh
          (`refreshCandidateAuthorization`); and the checkpoint arms that exist only for the record
          (`candidate-missing`, `candidate-record-moved`).
        - _What stays, because it is not the record:_ the contribution proof, the overlap analysis, path treatment and
          the evidence-applicability reducer, which the Errand path already uses; review progress bound to a head
          (lineage `head-bound`); and the approved disposition record of each response, which is what explains a
          head's movement.
        - _The stack's use of the record is narrow._ Seven files import it. They read an identity to thread through
          publication and the terminal claim, the recognized head (`recognizedRevision`, `durableBaselineTarget`),
          and the transition a review fix appends (`review-fix.ts`). `composeDeliveryTerminalClaim` proves its
          residual over Git coordinates (`proveResidual`), so it needs a recognized head, not the record.
        - _A member's review fix_ appends a `verification-response` transition once its scoped verification is
          acknowledged (`review-fix.ts`), and most of the surrounding code guards that append: one transition per
          authority, replay against the committed record, a verified baseline (`proveVerificationPredecessor`).
          Without the record, the acknowledgement needs a home; the delivery state already holds
          `pendingReviewFixVerification` and is the nearest one. The replay guards protect the record and go with it.
        - _Not read:_ `review-fix-continuation.ts` and `suffix-rematerialization.ts`. No blocker is found in what
          was read; the stack's move stays unproven until `delivery-rebuild-continuity` designs it.
        - _Order (the Owner, 2026-12-08):_ restore ADR-029's division first; this unit then moves the Errand and
          the singleton onto the one model; the stack moves when `delivery-rebuild-continuity` rebuilds it, and the
          record is deleted then. Two models exist only between those two landings.
    - **What binds verification to a head without a Candidate.** The Errand has no verification stage, so its model
      shows only that review can bind to a head. Today `runAttest` is given the unit's name, records a pointer to
      the task list's verification section (`verificationEvidenceRef`) and checks that the pointer was not used
      before; it reads no check result. What the record adds is which tree was verified, by whom and when. Leaning,
      after a proportionality read: add no verification record. The checkpoint reads what already exists at the
      head: `arc check`'s merge-gate evidence for that tree, the hosted run whose `headSha` is the head
      (`2ee5a63e`), and the closed verification task. An approved fix carries by its approved scope and a base merge
      by `arc check new-head`, as now. `arc check`'s pass records are disposable, local to a checkout and keyed by
      the content a check reads (`checkContentKey`), so they are not durable evidence: the checkpoint asks for the
      merge gate at the head, which reuses a pass for identical content or runs. The hosted run is the durable
      witness where a project has one; without it the gate asked at the head is. Which head was verified is named by
      the criteria read's pass record (`codeHead`), which always exists now that the read always runs.
- **Candidates under examination (2026-12-08):**
    - **What the work-unit checkpoint guards that the Errand's merge does not** (a partial trace): a missing
      Candidate; a change no recorded response explains (`candidate-unexplained-delta`); verification owed after a
      fix (`candidate-convergence-pending`); a stale publication (`candidate-publication-stale`); a pending hosted
      reservation; a Candidate record that moved under the checkpoint (`candidate-record-moved`); and an incomplete
      lifecycle. The arms at merge time match: checks pending, failed, head moved, merge method moved.
    - **What the Errand path shares with the Candidate path.** `status-errand.ts` uses the same contribution proof
      (`projectGitReviewContributionApplicability`), overlap analysis (`analyzeRevisionOverlap`) and
      evidence-applicability reducer. What it lacks is the record: the attestation, the per-path subject snapshot,
      the transitions, the selections and the lineage attestations (`CandidateManagedRecordV1`). Its carry is
      all-or-nothing: `readCarriedErrandReview` returns the settled review or null, never a question.
    - **The Candidate record's subject.** Its digest covers reviewable paths only, so changes to regenerable and
      evidence-neutral paths do not invalidate it. Since records left the branch at the storage flip, little that is
      not reviewable remains on a branch, and less still if the review copy goes.
    - **Kinds of look.** Author-run: the author check, the criteria walk, the landing alignment read. Fresh evaluator:
      the criteria read, the complete pass, the fix check and delta check (one instruction set apart from a `Closure`
      axis), and the movement check. The complete pass's rubric names "Intent and scope" and "Verification quality
      and missing cases" but is not given the success criteria; the criteria read is given the design and task list.
      Unexamined: what the author's criteria walk catches that the independent read then does not.
    - A third dispatch table. `run-errand` § Ship repeats 25 of its 47 state and action pairs and 13 of its 17
      commands from the work-unit workflows, and the `arc review changeset resolve` dispatch is written five times
      (`2ee5a63e`).
    - The `targeted | focused | full` verification scope and the gates it forces, beside `arc check`'s own selection.
    - Preparation and integration as two workflows around a publication transition, once no hosted reservation exists.
    - Three counters for one lane: complete passes, fix-check rounds, and the logical pass number.
    - Phase 2's alignment checks and the always-present completion notes: who reads them.
    - The author check's findings taking a full approval round.
- **Next:** re-sort the inbound entries against the throughline; then the one-unit-or-several decision.

---

## Throughline (for mark-up, 2026-12-08)

One page, stated without mechanism, so it reads the same whichever records carry it. Agreed as written by the
Owner on 2026-12-08; the items under Open stay open.

**What must hold**

1. Review, verification and merge each bind to an exact head.
2. A reviewer is never the author, and the session verifies every finding against source.
3. Declining, deferring or regrading a finding, and stopping short of convergence, are the Owner's.
4. Merge needs the Owner's approval of that exact head.
5. A red gate is never reported green.
6. The session never judges whether a check applies to its own commits.

**The sequence for one change, work unit or Errand**

1. The gates and the author's own check at the finished head.
2. Two fresh reads of that head, locally and before publication: the criteria read, which always runs and stays
   its own lens (a work unit only; an Errand has no criteria), and the code pass. Both read the same head.
3. One ask for the findings of both, then the approved fixes, then a fresh read of each fix's range.
4. Publication. The pull request is for people and CI.
5. Checks on the published head. Base movement is handled without the Owner unless it is costly.
6. Merge of the exact head. The archive follows with no stop.

**Who decides**

| Decided by | What                                                                                               |
| ---------- | -------------------------------------------------------------------------------------------------- |
| The CLI    | Which look comes next; what a recorded approval already covers; whether base movement is disjoint; |
|            | the next command and the state it needs. It carries results between steps.                         |
| The agent  | Verifying findings and proposing dispositions; authored text; a bounded overlap with base          |
|            | movement, disclosed at the merge ask.                                                              |
| The Owner  | The review terms, once; each look's dispositions; leaving the terms by another pass or an          |
|            | accepted stop; publication; merge.                                                                 |

Stops that occur whenever their condition does, at any level of autonomy: an unmet criterion, a design question, a
red gate with no in-scope fix, a base conflict resolved by hand, a fix that grows past what was approved, and one
cause drawing findings in three consecutive looks.

**The Owner's decisions on a singleton landing**

| Landing                 | Today                                                             | Proposed            |
| ----------------------- | ----------------------------------------------------------------- | ------------------- |
| Clean                   | Verification report, criteria-read offer, publication, merge      | Publication, merge  |
| With findings in a look | Dispositions; then applicability after the fixes, the next look   | One ask per look    |
|                         | and the ceiling as separate asks                                  |                     |

The review terms are shown at the last task approval (the change gate, for an Errand), which already exists, so they
add no stop. The clean row's proposal depends on the first open item below.

**Open**

- Folding the verification report into the next gate: `DEV-RULES.ARC` § Task interlock is an invariant.
- Whether the Owner may approve in advance, once per unit, fixes that agree with the reviewer's grade and stay inside
  the design.
- Whether a fix that is minor only gets a fresh read by default; today it is offered.
- What the author's criteria walk is for, now that an independent criteria read always runs.
- Where the verification task closes when both reads share one ask.
- How a design reaches both reviewers (`cb1a25b2`), and how much detail the remaining text carries (`1cfca760`).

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
