# Draft: review-orchestration-right-sizing

- **Origin:** [internal] — routed from `USER-INBOX § Work Unit` at the housekeep drain (2026-07-27);
  captured during `review-protocol-alignment` create-spec. Re-scoped on 2026-12-08 by inbound entry `1cfca760`.
- **Purpose:** Make the path from verification to merge lighter for the person and the agent while keeping a specific,
  repeatable structure: state the few approvals and checks that must hold and the decisions only the agent can make,
  move everything else into the CLI or into detail that arrives when it is needed, and cut what is left.
- **State:** Draft — maturing (2026-12-08). Two independent reviews so far; the second's fixes are being settled with
  the Owner and its particulars are carried to the spec.
- **Created:** 2026-07-27

---

## Grooming Status

- **Readiness:** accepted by the Owner for `create-spec` (6:34 pm CT) as not formalization-ready on one gap, the open
  question under After the head moves; the other three criteria of the readiness bar clear. The fresh review loop's
  pass 1 (2026-12-08, 3:19 pm CT) returned 5 critical, 20 major and 3 minor findings, all supported at source. The
  Owner approved, with scope unchanged (3:39 pm CT): 7 fixes settled in five decisions, 14 local corrections, and 7
  deferrals to the spec (Carried to the spec). Its fix check, round 1 (4:32 pm CT), returned 3 critical, 9 major and 2
  minor, all supported; the Owner approved 13 fixes and 1 deferral (4:45 pm CT), with the moved-head rule settled by
  the question under it, since three looks in a row had broken it. Round 2 (5:04 pm CT) returned 1 critical, 6 major
  and 3 minor, all supported; the Owner approved all ten as fixes (5:08 pm CT). Round 3 (5:20 pm CT) returned 8 major
  and 2 minor, all supported, seven of the major in design round 2's repairs wrote; the Owner approved all ten as fixes
  (6:05 pm CT). Round 4 (6:15 pm CT) returned 1 critical, 4 major and 1 minor, all supported, three of them material
  defects in design round 3's repairs wrote, so the stop set ahead fired and no further round ran. The Owner deferred
  those three as one open question, fixed the other three, and chose to advance as an accepted risk (6:28 pm CT): the
  fix check did not pass, and the loop ended Owner-accepted with sustained non-convergence at the moved-head rule named
  (25, 12, 7, 8, 5 material findings across the pass and its four rounds). No further whole-draft pass is planned at
  this stage. The first loop (6 critical, 14 major, 3 minor) ended as re-entered at 1:18 pm CT. The unit's notes hold
  all three.
- **Depth and Class:** `high`; `Heavy` confirmed on both triggers. Read as composing and cutting from existing
  patterns, so not `Novel`.
- **Boundary fit:** `cut-map`, an extraction, decided by the Owner on 2026-12-08: three decided, independently
  landable parts become their own work units and the coupled design stays here. Names are under Boundary. A second
  read of what remained: stays one work unit, by the Owner's decision (12:27 pm CT), with its reason under Boundary.
- **Resolved:** every decision not listed under Open is under Design, by subject.
- **Open:**
    - The question the fix check's fourth round left open, under After the head moves, The rule, was decided at
      `create-spec` (the Owner, 7:09 pm CT), and its hosted half was replaced after a first narrow check broke it (7:37
      and 8:01 pm CT), and corrected after a second and a third (8:29 and 8:51 pm CT). The narrow checks ended at the
      Owner's word after the third (8:51 pm CT): none met its gate, and the last corrections are first read by the
      spec's own review. Round 4's dispositions were read by no reviewer.
    - The stack's move off the Candidate stays unproven until `delivery-rebuild-continuity` designs it.
    - Not measured: how often verification changes tracked files, and what the author's criteria walk catches alone.
    - For the spec: where each workflow file this unit rewrites lands against the read budget (What the CLI carries).
    - For the spec: whether the first chunk can build alongside `frontline-lane-removal` (Coordination).
- **Next:** `create-spec`'s discovery. The boundary returns to the Owner at the spec, as agreed.

---

## Problem / Motivation

ARC's process after implementation, verification through integration, is heavier, more rigid and more verbose than
strong models need, and it adds a large amount of work that is not the domain work at hand (the Owner's impression,
2026-11-25 and 2026-12-08). The throughline is still wanted; much of what surrounds it now hinders.

The July capture's seam still holds and is kept as the test for what must survive:

- **Merge-safety core:** request a review at an exact head, merge only that exact head on the person's approval, record
  what the person approved. The draft-state lock is a separate, optional hold: `merge.lock` defaults to `none`, and a
  push does not re-lock a released pull request (ADR-031). This needs exact-head identity and a reviewer who is not the
  author.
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
  workflow says which command takes it; the checkpoint's and merge's remedies do carry a runnable continuation, as do
  the refusals of `arc review status` that offer a retry (`reviewStatusRetryRemedy`) and the continuations it forwards
  from a pending boundary (`readUnreservedObligation`). The gap is the other ordinary next actions.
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

## Throughline

One page, stated without mechanism, so it reads the same whichever records carry it. Agreed as written by the Owner on
2026-12-08; the open items it left were settled the same day and are under Design. Three lines were reworded that day
(the Owner, 1:01 pm CT), after the rule for a moved head and the test for a hand-resolved merge were decided (After the
head moves): the CLI's and the agent's rows under Who decides, and the list of stops, which no longer names a base
conflict resolved by hand because a design question covers it. Five more were reworded at 2:29 pm CT, after the design
review's findings on the sequence's variants (The sequence up to publication): item 4 of what must hold, steps 2, 4 and
6 of the sequence, and the CLI's row. Item 4 was corrected at 2:45 pm CT to name the push interlock.

**What must hold**

1. Review, verification and merge each bind to an exact head.
2. A reviewer is never the author, and the session verifies every finding against source.
3. Declining, deferring or regrading a finding, and stopping short of convergence, are the Owner's.
4. Landing needs the Owner's approval: a merge, of that exact head; a partial Errand's push, under the project's
   push interlock.
5. A red gate is never reported green.
6. The session never judges whether a check applies to its own commits.

**The sequence for one change, work unit or Errand**

1. The gates and the author's own check at the finished head.
2. Two fresh reads of that head, locally and before publication: the criteria read, which runs by default and stays its
   own lens (a work unit only; an Errand has no criteria; Ground rules names its two exceptions), and the code pass.
   Both read the same head. A project with only hosted sources gets its code pass after publication.
3. One ask for the findings of both, then the approved fixes, then a fresh read of each fix's range.
4. Publication. The pull request is for people and CI. For a partial Errand the push to base is the landing, and
   the sequence ends there.
5. Checks on the published head. Base movement is handled without the Owner unless it is costly.
6. The merge of the exact head, and the archive: before the merge with no stop between under `with-integration`; after
   it, on its own invocation, under `manual`.

**Who decides**

| Decided by | What                                                                                               |
| ---------- | -------------------------------------------------------------------------------------------------- |
| The CLI    | Which look comes next; what a recorded approval already covers; whether a review carries to a      |
|            | moved head, and what is read when it does not; the next command and the state it needs.            |
|            | It carries results between steps.                                                                  |
| The agent  | Verifying findings and proposing dispositions; authored text; resolving a base conflict that is    |
|            | not a design question, disclosed at the merge ask.                                                 |
| The Owner  | The review terms, once; each look's dispositions; leaving the terms by another pass or an          |
|            | accepted stop; publication; merge.                                                                 |

Stops that occur whenever their condition does, at any level of autonomy: an unmet criterion, a design question, a
red gate with no in-scope fix, a fix that grows past what was approved, and one cause drawing findings in three
consecutive looks.

**The Owner's decisions on a singleton landing**

| Landing                 | Today                                                             | Proposed            |
| ----------------------- | ----------------------------------------------------------------- | ------------------- |
| Clean                   | Verification report, criteria-read offer, publication, merge      | Publication, merge  |
| With findings in a look | Dispositions; then applicability after the fixes, the next look   | One ask per look    |
|                         | and the ceiling as separate asks                                  |                     |

The review terms are shown at the last task approval (the change gate, for an Errand), which already exists, so they
add no stop. The clean row rests on the verification report arriving in the publication ask (decided 2026-12-08).

---

## Design

By subject. Each subsection gives its decisions, with their date and the Owner's words where quoted; then, where
there are any, notes read from the code that decide nothing; then what the inbound entries contribute: the facts,
named code and constraints the specs need. The throughline above is what they serve.

### Ground rules

- Scope runs from verification through integration, for work units and Errands alike. One rule set for both
  vehicles is itself a cut (`62d67220`, `b838cc68`).
- Lighter for the person and the agent is the aim; the CLI growing to achieve it is expected.
- This unit decides which stops exist and what each asks; `autonomy-levels` decides which of the remaining stops a
  level releases. A stop that carries no decision at any level is removed here.
- **The stop test.** The Owner is asked when the answer would change something they approved or accept a risk on
  their behalf (`DEV-RULES.PROJECT` § Stop routing). Otherwise the CLI determines the step, or the agent settles it
  and reports it.
- **Vocabulary.** Use `autonomy-levels`' kinds of stop (progress, design, gate, break-out) to sort every remaining
  stop, so a level can later release it without redesign. Add no per-stop skip setting and no override mechanism
  here; those belong to `autonomy-levels`' grant and `rule-overrides`.
- **No new configuration axis.** How much review a change gets already follows its risk routing
  (`classify-review-risk`, `review.standard_max_passes`), and project routing may only raise it
  (`applyProjectPromotion`). Person and team preference follows the autonomy level once it exists.
- Publication stays a stop: opening the pull request puts the change before people and CI. Earlier pushes of the branch
  stay under the push interlock, as now.
- The step test for the agent: a step stays with the agent only when the agent adds a judgment, authored text, or
  the Owner's answer. Passing a result back unchanged, re-supplying state the CLI holds, and reads the next command
  could make itself move into the CLI. The records stay; the carrying does not.
- Fresh-context review is on in the shipped default for planning audits, the verification read and code review,
  each with its own off setting (the Owner, 2026-12-08); `cohort-review-right-sizing.md` holds the posture. For
  this unit: the criteria read runs unless a project sets its audit to `none`, and then the author's criteria
  walk is the only verification and the report says so.
- Local review by default and hosted review as an opt-in are decided in `local-review-default`. The frontline lane's
  removal is `frontline-lane-removal`'s since that unit split out at 3:23 pm CT. This unit lands after the removal
  (`Depends On`; the Owner, 3:15 pm CT, confirmed here at 3:39 pm), since its model assumes one lane.
- What carries a review across a moved head is decided under After the head moves.

### The head-bound model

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
    - _The stack's use of the record is narrow._ Eight delivery files import a Candidate module: five in `lib/delivery`
      and three delivery handlers. They read an identity to thread through publication and the terminal claim, the
      recognized head (`recognizedRevision`, `durableBaselineTarget`), and the transition a review fix appends
      (`review-fix.ts`). `composeDeliveryTerminalClaim` proves its residual over Git coordinates (`proveResidual`), so
      it needs a recognized head, not the record.
    - _A member's review fix_ appends a `verification-response` transition once its scoped verification is
      acknowledged (`review-fix.ts`), and most of the surrounding code guards that append: one transition per
      authority, replay against the committed record, a verified baseline (`proveVerificationPredecessor`).
      Without the record, the acknowledgement needs a home; the delivery state already holds
      `pendingReviewFixVerification` and is the nearest one. The replay guards protect the record and go with it.
    - _Not read:_ `review-fix-continuation.ts` and `suffix-rematerialization.ts`. No blocker is found in what
      was read; the stack's move stays unproven until `delivery-rebuild-continuity` designs it.
    - _Order (the Owner, 2026-12-08):_ this unit moves the Errand and the singleton onto the one model and removes both
      applicability stops with it; the stack moves when `delivery-rebuild-continuity` rebuilds it, and the record is
      deleted then. Two models exist only between those two landings. An earlier order, with the applicability rule
      built first on today's machinery, ended when that unit retired (After the head moves).
- **What binds verification to a head without a Candidate.** The Errand has no verification stage, so its model shows
  only that review can bind to a head. Today `runAttest` is given the unit's name and records a pointer to the task
  list's verification section (`verificationEvidenceRef`); it reads no check result. Only a convergence attestation
  refuses a pointer used before (`verification-evidence-reused`); the first attestation makes no such check. What the
  record adds is which tree was verified, by whom and when. Decided (the Owner, 2026-12-08), after a proportionality
  read: add no verification record. The checkpoint reads what already exists at the head: `arc check`'s merge-gate
  evidence for that tree, the host's required checks at the published head (`2ee5a63e`), and the closed verification
  task. An approved fix carries by its approved scope and a base merge by `arc check new-head`, as now. `arc check`'s
  pass records are disposable, local to a checkout and keyed by the content a check reads (`checkContentKey`), so they
  are not durable evidence: the checkpoint asks for the merge gate at the head, which reuses a pass for identical
  content or runs. The hosted run is the durable witness where a project has one; without it the gate asked at the head
  is. Which hosted run counts (the Owner, 3:49 pm CT, after the fresh loop's findings 5 and 7; this replaces the 2:29
  pm wording): the pull request's run, as it is. For this repository that run checks out GitHub's merge of the head
  into the current base (`github.sha`, `ci.yml`) and tests that commit, at the weight `scripts/classify-change.sh`
  gives the change. It runs the store suites the change reaches, where a dispatched run and every push to `main` run
  them in full (`ARC_STORE_CHECK`). So the witness is a run on the head merged into base as base stood at the run, read
  as required checks are today, on the head. A base move that Git merges cleanly starts no other run (`ci.yml` has no
  trigger for a base-only push) and the earlier run still counts, as the checkpoint already admits a host test merge
  that lags only the base (`testMergeLagsOnlyTheBase`); a project that wants a run on the current base uses the host's
  rule requiring one (the Owner, 4:45 pm CT, after the fix check's finding 4). The store suites rest on their
  per-change form before the merge and the full run on `main` after it, which `DEV-RULES.PROJECT` § Test execution
  already accepts for the local merge gate. `DEV-RULES.PROJECT` § Hosted CI before verification attests changes with
  this unit's build: the hand dispatch at the pushed head goes, and the pull request's run witnesses verification
  before the merge. `code-review` § Findings round changes with it, in the package source and its installed copy: it
  tells the session to dispatch the project's hosted CI once, at the converged head to be verified or published (fix
  check, finding 9). Its condition that a run with a diagnostic input attests nothing stays, for any dispatched run.
  Integration and E2E results then arrive after publication, so a failure there is fixed on an open pull request, and a
  project may run them locally first where that would cost more. No attesting hosted run precedes the publication ask.
  Pushes do: activation pushes the work branch, and a phase close pushes and dispatches a portability run that attests
  nothing (`DEV-RULES.PROJECT` § Platform feedback at phase close). The publication ask covers opening the pull
  request, and an earlier push stays under the push interlock, as now. Turned down: keeping the hand dispatch before
  the ask, which keeps the step this unit removes. Which head was verified (the Owner, 2:06 pm CT, after the design
  review's findings 3 and 4): one binding point and no new record. The CLI, which launches both reads, binds the head
  and the design parts it hands out at that launch, and each read's record takes both from the launch; nothing reads
  `HEAD` afterwards. The author's criteria marks need a witness for the head as well, on every path (design review,
  fresh loop, finding 4): an act the CLI records when the marks are made at a head, which a re-mark with unchanged text
  at a new head also leaves. The store's record history cannot be that act: `lib/store/ref/history.ts` skips a write
  that leaves a record's version unchanged, so a code-head trailer on a task-list save would not show a second marking.
  The spec picks the act, and the session never types a head. Every path then has a witness, the one with no criteria
  read included. Turned down: no witness where no criteria read ran, with the report saying the marks are the author's
  alone, which puts an exception into "verification binds to an exact head". The paths with no criteria read today are
  the declined offer and the skip where no subagent can run; a setting that turns the read off is
  `review-activity-contracts`'.

- **A partial-protection Errand is reviewed before its push to base** (the Owner, 2026-12-08, 12:45 pm CT; `c968060e`).
  The fresh read runs locally on the unpushed commit, and the push to base is the landing. Two terms bind the read to
  what lands (design review, fresh loop, findings 3 and 6). The read's range starts at the head's merge base with the
  remote base's tip, as `pinRemoteBaseHead` fetches it. It never starts at that tip itself, which can hold commits the
  Errand lacks and would show them as deletions (fix check, finding 5), and never at the local base branch: on a
  partial Errand that branch is the one being worked on, so its merge base with the head is the head. And the push
  sends the reviewed commit itself, where `arc release push` sends the branch today, so a commit made after the read
  cannot land with it; a head that moved after the read re-enters the rule under After the head moves. The close path
  keeps that term: where the local head and the remote base differ, `settlePartialErrandAtRuntime`'s remedy tells the
  session to push the branch today, and `run-errand` § Ship — partial protection follows it; both return to the read
  and the exact-commit push, and no continuation pushes the branch (fix check, finding 11). As for the landing: there
  is no pull request, no later merge step and no check on a published head before it lands (`run-errand` § Ship —
  partial protection; `settlePartialErrandAtRuntime` only compares the local head with the remote base afterwards).
  What approves that landing (the Owner, 2:29 pm CT, after the design review's finding 6): no new stop, and the push
  keeps the project's push interlock (corrected at 2:45 pm CT). Where that releases at the change gate
  (`arc.pushInterlock: on-workflow`), a clean read lands under the gate already given; where it is `manual`, the
  shipped default, the push is the Owner's explicit word, as now. On a read with findings, that look's ask also covers
  landing the fixed head once its fixes' reads conclude clean, under the same interlock. The gates that precede the
  push are the project's commit and push gates, as now. Where the push is refused because base moved, the session
  rebases the unpushed commit and the rule under After the head moves decides: where the rebased commit would land what
  the reviewed one would, it pushes, and a difference gets a read and an ask. Turned down: an exact-head ask before
  every partial push, which adds a stop no partial Errand has today. Routing sets the obligation as for any Errand, and
  no branch or pull request is added. The review's records are owned by the checkout's Errand marker (the
  `partial-errand` authority `openOrdinaryErrand` writes) and are discarded at close, so ADR-042's sixth item stands: a
  partial Errand has no stored work-item record. Turned down: a stored record for partial Errands, which reverses that
  item for a side effect; and shipping `branch.protection: full` as the default (the project manager's input), which
  gives every Errand a branch and a pull request, is a decision about protection modes, and leaves `partial` unreviewed
  for a project that chooses it. Until this ships, `local-review-default` states the default's reach in `arc init`.
- **Stored review records cross this unit's landing behind a version boundary** (the Owner, 3:49 pm CT, after the fresh
  loop's findings 11 and 13). This replaces "stored review shapes only gain" (2:45 pm CT), which rested on two claims
  the review refuted: that no unit re-runs a look, and that an older checkout's remedy is to merge base. This unit
  changes stored review shapes where its design needs to: a binding for a singleton without a Candidate, beside
  `candidate`, `errand`, `delivery-member` and `candidate-member` (`ReviewEvidenceBindingSchema`); the accepted stop's
  starting head and what it covers; a cancelled dispatch's record; and what the disposition set holds where no
  verification scope is approved (Carried to the spec). It designs no crossing of its own. `frontline-lane-removal`
  starts with a version boundary for stored review state, whose direction is the Owner's (3:06 and 3:13 pm CT, in that
  unit's planning): a build never resumes review state written in another format, and an older record of a kind whose
  format moved reads as absent. The store already keeps a format version per kind and refuses a record newer than the
  build (`decodeRecord`, `unknown-format-version`); an older record is read by the current decoder today, and that half
  is what that unit adds. This unit raises the format of each kind it changes. The cost: a unit in the middle of its
  review when this lands redoes that review on the new model, since a pass or a stop bound to a Candidate does not
  match a head-bound subject (`core/lane-admission.ts` matches a Candidate subject by `candidateId`). This unit waits
  on that unit, as its `Depends On` records, and on that boundary's design, which is not settled. One case goes to that
  unit as a case its boundary must cover: before this unit lands, an older checkout's cleanup sweep for a shared review
  source can meet this unit's records (`createNativeLocalSourceSweepRecords` parses another owner's pinned in-flight
  record and reads its outcome), and base holds no newer build to merge. That unit's own build has the same exposure.
  Turned down: this unit designing its own crossing, which makes two boundary designs for one store.
- `delivery-rebuild-continuity` has been paused for some time and is likely stale; its re-scope starts from
  this draft's decision on the Candidate.

Read from the code; these decide nothing:

- **What the work-unit checkpoint guards that the Errand's merge does not.** Its refusals in `scripts/integration` that
  the Errand's merge lacks, and what each becomes without the record: `candidate-missing`, `candidate-record-moved`,
  `candidate-publication-stale` and `candidate-publication-boundary-staged` exist for the record and go with it;
  `candidate-unexplained-delta` (a change no recorded response explains) and `bounded-review-residual` become head
  movement since the last look, which the rule under After the head moves routes; `candidate-convergence-pending`
  (verification owed after a fix) becomes the fix's fresh read and its checks; `hosted-reservation-pending` stays for a
  project that opts into hosted review; `lifecycle-incomplete` stays. The arms at merge time match: checks pending,
  failed, head moved, merge method moved. The reason names are read from source; the spec grounds each arm's behavior.
- **What the Errand path shares with the Candidate path.** `status-errand.ts` uses the same contribution proof
  (`projectGitReviewContributionApplicability`), overlap analysis (`analyzeRevisionOverlap`) and
  evidence-applicability reducer. What it lacks is the record: the attestation, the per-path subject snapshot,
  the transitions, the selections and the lineage attestations (`CandidateManagedRecordV1`). Its carry is
  all-or-nothing: `readCarriedErrandReview` returns the settled review or null, never a question.
- **The Candidate record's subject.** Its digest covers reviewable paths only, so changes to regenerable and
  evidence-neutral paths do not invalidate it. Since records left the branch at the storage flip, little that is
  not reviewable remains on a branch, and less still if the review copy goes.

From the inbound entries:

- `c968060e`: under the shipped `branch.protection: partial`, `arc errand open` occupies the primary on the base branch
  with no branch and no stored record, and `run-errand` § Ship — partial protection pushes and closes with no review
  step. `resolveLocalReviewVehicle` refuses there ("No single work unit or Errand is active at this checkout to review
  for"), because `readStoredLiveContext` finds an Errand only through a stored record with a branch. Observed in a
  throwaway project built with the CLI at `a6cb1bece0`.
- `b838cc68`: both terminal paths use `composeCheckpointMovementPlan` and `reduceEvidenceApplicability` but sequence
  them separately (`errand-merge.ts`, `checkpoint.ts`), which let their order diverge once. One sequence: blocked
  plan, reconcile, then applicability for a direct merge.
- `32793de1`: status reports a carried Errand review, but the driver and hosted admission see only current-head
  attempts, so `arc review resolve -` returns `ready / hosted-request` on a carried head and
  `invalidAdditionalPassReason` cannot validate an additional pass there. A carried terminal result, bound to its own
  head and the carry proof, serves as the preceding producer.
- `30d46b61`: a `focused` or `full` fix ran its suite twice, before the `verifiedFix` replay and again at Candidate
  convergence (880,283 ms in `quality-gate-hooks` over a tree differing only in record JSON).
- `3f6e71a0`, `44d27cc6`: a published selection writes the Candidate selection and then the rebound boundary
  (`singleton-publication-applicability.ts`, `candidate-applicability-resolution.ts`); five interruption windows were
  found across looks. No further per-site repair; the design removes the pair.
- `f56a55af`: the checkpoint carries hard-coded-clean signals and a permanently null extension slot while omitting
  review facts prose must remember; status duplicates host reads; hosted discharge is checkout-local despite host
  evidence; three wait policies diverge. Consume `host-policy-evidence`'s host-read shape.
- `2093f48b`, `30b7936f`: the movement checks (`observeEndpoints`) make 906 of 916 repeats of one reader fix in
  `review-status-base-movement`, and each must read fresh: reuse returned `applicable` where a fresh read caught
  `base-moved`. For the new readers: read each exact-head fact once per command and pass it down; key an answer on
  full object IDs and the exact argument list; serve nothing read before a review lock was taken and keep nothing read
  under it; a command's own fetch can change a commit's `^{tree}` through `refs/replace/`. Measured repeats on the
  code being deleted: 44.6% and 55.0% of starts in the two suites.
- `86c2932a` (from `store-cross-call-sharing`; the Owner, 2:04 pm CT there, confirmed here at 2:29 pm CT): the review
  response port lists review records on each call (`createReviewResponsePort`): 582 listings and 1,164 identity
  `config` reads in `review-status-base-movement`, 5.6% of that suite's starts, measured on 2026-12-07 at `00c64171`.
  Invalidating on writes through the ports misses records committed straight to the store (`native-review-successor`
  and `native-terminus-persistence` use `store.batch` and `store.write`), and that unit turned down a write counter
  kept across calls. So the same rule as for exact-head facts: whichever review listings the head-bound model keeps,
  each is read once per command and passed down, fresh under a review lock.
- `cd677b05`: `rev-parse --git-common-dir` repeats 557, 331 and 313 times in three review suites, from each
  `RepositoryGitCommonStatePublisher` a composition builds, `withRepositoryReviewOperationLock`,
  `withRepositoryLocalReviewLock` and `createLocalReviewSourceDescriptor`. When the head-bound commands are composed,
  one publisher per checkout is created where the command starts and passed down, and a counting test over every
  vehicle is the check. The spec lists the sites from the constructors and direct resolvers as they then stand. The
  common directory locates the review lock, so the rule that keeps reads under a lock fresh exempts it.
- `7d37c13d` (left out; see Non-goals): after an overlapping reconcile the same tree is verified twice, by host CI and
  by `arc check new-head --from <pre-merge head>`, which now runs the whole push-deadline set.
- `0151bc32`, `914da12d`: repository-common disposition, operation, outcome and source records have no terminal owner;
  landed residue once blocked an unrelated unit because integration parsed the whole evidence directory before scoping
  by lineage. The Owner's view (2026-10-31): a unit's review records have no value after it ships and go with teardown,
  adversarial passes included; this reverses `seam-delivery-review` § 10.4, which keeps them on the archive ref. The
  machine-local hosted-request owner index (`identity/`) needs a pruning rule. Decided (the Owner, 2:34 pm CT, after
  the design review's finding 16), narrowing that view to what it was about: stored review records stay as they are.
  Outcomes, evidence and decisions belong to the work item on the stored backend (`bindReviewFamilyPorts`) and archive
  with it (`copyArchiveEntries`), and the store refuses to remove an adversarial pass; they cost nothing there and
  block no other unit. Only the in-flight state in the Git common directory gets a terminal owner and goes at teardown,
  which is the residue that blocked an unrelated unit. Turned down: deleting stored review records at archive, which
  needs new delete paths and reverses a store rule.
- `7facc33a` (left out; see Non-goals): a typed reconcile between fix rounds, through the same planner, placed so the
  next complete pass reads the resolution.

### After the head moves

This unit states the rule for a moved head and builds it. The rule was cut out on 2026-12-08 as its own unit,
`applicability-by-head-movement`, and came back the same day. The Owner narrowed that unit to the rule alone and
dropped its interim removal of the applicability ask (12:30 pm CT, "yes, agreed"), accepted that both applicability
stops then stand until this unit lands (12:37 pm CT, "ok, agreed - option 1"), and retired it (12:54 pm CT, "yes"): the
rule is binding design here, and its amendment to ADR-029 is delivered by this unit's build. Working-memory `a5444d78`
stands until then.

**The rule** (the Owner, 4:45 pm CT, "ok, agreed", after the fix check's findings 1, 3 and 10, with its second and third
rounds' repairs approved at 5:08 and 6:05 pm CT; it replaces the wordings of 12:54, 1:45 and 4:14 pm CT; the question
the fix check's fourth round left open at 6:28 pm CT was decided at `create-spec`, between 7:09 and 8:51 pm CT):

- One comparison decides, and it asks whether the last read still describes the change. The last concluded read was
  admitted on a pair: a diff base and a head. The CLI re-applies that pair's change onto the remote base branch's tip,
  as the command observes it, and compares the result with the current head merged into that tip, both as local Git's
  merge composes them. Clean and equal carries the review. Who moved the head does not matter, and the comparison is
  the same at a moved head and an unmoved one. It is a question about review coverage, not a forecast of the tree the
  host lands (the Owner, 6:05 pm CT; the third limit, below), and "would land" in this draft means that composition.
- Each concluded read, of a fix's range or a complete pass, becomes the next starting point: the head it was admitted
  on, and as its diff base that head's merge base with the remote base tip the admitting command observed, the same tip
  the comparison uses (the Owner, 5:08 pm CT). The local base branch is never that base: where it lags the remote, a
  hand-resolved merge that was read clean conflicts again on the next comparison (fix check round 2, finding 1). Today
  local review takes the diff base from the local branch and requires it (`deriveFromCheckout`,
  `assertLocalReviewTargetBase`), and confirming a read derives the whole target again (`confirmLocalReviewTarget`), so
  a move of the local base branch during a read that changes the head's merge base makes it stale. Both change:
  admission records the observed tip's merge base, and confirming a read checks the head only. So a base move during a
  read does not void it and is measured afterwards like any other, while a head that moved during the read is a stale
  target, as now. This settles a concluded local read. An accepted stop is a starting point too, and a hosted read is
  one only where nothing was seen to move under it (An accepted stop's base and A hosted read's base, below). Nothing
  else is kept: no record of what earlier reads covered, and no verdict. A head that only passed the comparison is never
  a starting point.
- Otherwise nobody, session or Owner, judges the head covered, and a fresh read is given exactly what differs between
  the two would-land trees. A re-application that conflicts always gets a read, with the conflicted paths named, since
  a conflict resolved to what Git kept shows no difference. The commits since the last read are context. The reader is
  given a difference between two trees, so no path list is needed and the classifier's 200-path bound does not apply.
- Reviewed content that base has removed, and content no read covered that would now land, both show in that
  difference, and the read takes them: the reader has the whole head and raises a loss as a finding if the change no
  longer stands. No new look is owed for it. The first limit below is the exception.
- Where the current head does not merge cleanly into the tip there is nothing to compare. Base is reconciled first,
  which makes a new head (Where a hand-resolved base merge is read, below).
- The composition is local Git's merge for every merge method, as the merge plan's feasibility read is today
  (`readFinalPlan`, `observeGitMergeFeasibility`). It is not computed per method, and where the host lands another tree
  the third limit applies.
- It is computed, and closure is read, just before every act that publishes or lands, against the base tip observed
  then (fix check, finding 2 of each round). Those acts are the publication, at its ask and when it runs, a resumed one
  included, since `integrate-work-unit`'s push action also resumes a unit that is `Integrating` with no pull request;
  the merge, at its checkpoint and in the command, since `mergeIntegration` plans again before it merges
  (`readFinalPlan`) and `mergeErrand` plans its own; and a partial Errand's push, every time and not only when the push
  is refused, since a push that fast-forwards succeeds after the remote base has moved. Closure there means what the
  unit owes before that act: with only hosted sources the code pass is owed at the merge and not at publication (The
  sequence up to publication). A window stays open at each landing. Between the last observation and the host's own
  merge, `mergePinned` sends the head and the merge method and no base, so a base that moves inside it is not seen. And
  between the last observation and a partial Errand's push, the exact-commit push still fast-forwards where the remote
  tip has moved to an ancestor of the pushed commit (fix check round 3, finding 1). Both are stated as residual races,
  as `strategy-integration` § Terminal Integration Authority already states the first for the approval. A push
  conditioned on the observed tip would close the second; it needs `--force-with-lease`, which the release wrapper
  refuses by design (`DEV-RULES.ARC` § Commit Discipline), so the CLI would have to own that push, and that is not
  taken here (the Owner, 6:05 pm CT). What the project goes without: a base push in the seconds between the check and a
  partial Errand's push is not compared. Nothing planned brings that back. So base moving can end a carry at an unmoved
  head, after a merge approval included. The command then stops with the read as its continuation, and the merge
  approval, which binds the head, is asked again only if the head moves. This replaces the unchanged-head exemption,
  under which base movement alone was settled by overlap measured from the current merge base (`analyzeBaseOverlap`):
  base taking part of the reviewed change and then removing it read as disjoint. What plans a base reconcile does not
  change (`composeCheckpointMovementPlan`); the comparison is added where that plan proceeds.
- A comparison that could not run is neither a carry nor a difference: unverified endpoints, a missing or ambiguous
  merge base, a Git failure, or an unsupported `merge-tree`. The command stops with a retry or a repair and keeps the
  normal path reachable. Where the reviewed commits cannot be recovered, the look no longer describes the head, and the
  ask offers a new look or an accepted stop.
- It has two consumers: a review pass, and an Owner-accepted stop (The Owner-accepted stop, below). The stop has its own
  starting point: the head its approved fixes were made at, where no read concluded; its diff base is the one its ask
  stated (An accepted stop's base, below).
- The first limit: content base already held at the last read is base's (the Owner, 4:45 pm CT). If base later removes
  it, nothing unread lands and nothing is read; the tests named under the second limit are the guard. Base's own change
  is not one: it may have had no review, where code review is off or a stop was accepted at zero passes (fix check round
  3, finding 6). The edge: where base takes one of the change's own commits and later reverts it, the loss is read if no
  starting point was made in between and carried if one was, a stop included. This declines the fresh loop's finding 1
  and does not fix it. Turned down: one reviewed change kept on the first read's diff base, with each read's accepted
  difference added (4:14 pm CT). The fix check showed three ways that bookkeeping fails: a hand-resolved conflict read
  clean is asked again without end, an accepted change that restores a path to its first-base value cannot be recorded,
  and a base move during a read credits the reader with a deletion it never saw.
- The second limit: where Git's own clean merge combines two edits wrongly, both sides of the comparison agree and the
  review carries: a line the review deleted that base moved elsewhere in the file, a `merge=union` attribute, a
  configured merge driver. Tests on the merged tree are the guard, and before the merge nothing need have run them: at
  an unmoved head the pull request's earlier run counts (The head-bound model), so the guard is the base branch's own
  run after the landing, where the project runs one; `strategy-integration` § Terminal Integration Authority has a
  project that omits those legs accept the gap (fix check round 2, finding 4). A host rule requiring a current base
  brings a run on the merged tree before the merge. That is what the limits cost the project: such a loss can reach the
  base branch and be caught there and not before. Nothing planned brings the earlier catch back short of that host
  rule. The overlap planner does not make each such case a new head: once base has absorbed the reviewed edit it
  measures from the new merge base and can read the movement as disjoint (fix check, finding 6). A partial Errand has
  only the gates before its push.
- The third limit: the host may land a tree local Git did not compose (the Owner, 6:05 pm CT, after fix check round 3's
  findings 2, 5 and 6; it withdraws round 2's comparison by merge method). Under `merge.strategy: rebase` the host
  replays the commits, and a replay can conflict where the merge is clean or produce other files: two commits that
  rename a file and recreate the old name, beside a base edit of that file, merge to one result and replay to another.
  And a merge driver configured only in the local repository shapes the local composition and not the host's. The
  comparison sees neither, and this repository's pull-request run tests GitHub's merge of the head (`ci.yml`), not a
  replay, so a current-base rule does not bring the catch forward there. The guard is the base branch's run after the
  landing, as for the second limit. What the project goes without: this repository lands by merge with no local driver
  and loses nothing; a project that lands by rebase or relies on a local merge driver can land a tree that no read and
  no run before the merge saw. No unit is planned to close that and nobody measures it; it returns to the Owner if such
  a project reports one.
- An accepted stop's base (the Owner, 7:09 pm CT, at `create-spec`, answering the question the fix check's fourth round
  left open at 6:28 pm CT: what base a starting point takes where base takes one of the change's own commits while a
  hosted request or an accepted stop's fix response is in flight; kept at 7:37 pm CT, with its base after a refused
  hosted pass stated, corrected at 8:29 pm CT, and made one rule at 8:51 pm CT). A stop keeps the diff base its ask
  stated, and that is always the same one: the merge base of the head it is accepted at with the remote base tip that
  the command composing the ask observed (the Owner, 8:51 pm CT; it replaces the read's diff base of 7:09 pm CT). So a
  stop holds at the moment it is given, whatever base any read took: re-applied from that merge base onto that tip, the
  head is what would land. No read lends its base. Two wordings that borrowed one each ended a stop at the head it was
  given at: an earlier read's base, where the head had since taken a hand-resolved base merge, and a read's base at the
  same head, where base had taken the change's first commit and then revised its path (narrow checks 2 and 3). A stop
  needs a head with one merge base that merges cleanly into the tip its ask observes; otherwise base is reconciled
  first, as for any comparison. Content base already holds at that tip is base's, as at a read (the first limit): where
  base took one of the change's commits before the ask and removes its path afterwards, the stop carries, and where base
  takes it after the ask and removes it, the stop ends (the Owner, 9:03 pm CT). Given with fixes, its head moves to the
  response's head and its base stays. Nothing observes base again when the response is confirmed, so a base move made
  after the Owner's approval is measured like any other and never becomes part of what the stop accepted, and a base
  merge the ask did not cover ends the stop (The Owner-accepted stop). The pinned base observes nothing in flight, so it
  is not a carry across a window ARC cannot witness. The one observation it rests on, of the remote base tip, is made by
  the command that composes the ask, and the ask states the merge base; the stop's record holds neither a head nor a
  base today (`OwnerAcceptedReviewTerminusSchema`). Turned down: the diff base of the read whose ask the stop is given
  in, or of any other read, as above; the base the response's target derives from the local base branch
  (`confirmLocalReviewTarget`), under which a stop given with a fix to a head that holds a hand-resolved merge ends on
  its own fix where the local branch lags; the remote tip's merge base observed when the response is confirmed, which
  takes in a base move made after the approval and carries a hand-resolved merge the ask never covered (fix check rounds
  3 and 4); and ending a stop whenever base took one of the change's commits during the fix response, which costs one
  more ask and changes no outcome at landing, since the pinned comparison already measures that movement.
- A hosted read's base (the Owner, 7:37 pm CT; its third condition, 8:01 pm CT; corrected at 8:29 and 8:51 pm CT). It
  replaces the completion-time base of 7:09 pm CT, which a narrow check broke the same evening, and applies the
  project's rule of 7:21 pm CT: where a rule must hold across a window ARC cannot witness, the design stops and reads
  again. A concluded hosted read is a starting point only where nothing was seen to move under it: the base is the one
  the request was admitted against, which is the configured base for a singleton and a full Errand; the head's merge
  base with that base's remote tip is the same commit when the request is admitted and when its completion is accepted;
  the tip observed at completion descends from the tip observed at the request; and the pull request still targets that
  base. Its pair is then that merge base and the head its request named and its completion confirmed. Its reader is not
  given a pair: a request and its receipt name the head and no diff base (`HostedTargetSchema`;
  `CodexHostedAdapter.request` and `observeSince`; `summaryCompletesHead`), and which diff a provider reads is unknown.
  The rule assumes that a provider read the pull request's own diff, the head against its merge base with base, at some
  moment between the two observations. Both observations of the base tip are new, and so is reading the pull request's
  base at completion. The read that confirms the head today fetches the pull request and keeps only its head (`readHead`
  in `GhHostedReviewPort`), and it runs before the provider is polled (`observeHostedReview`), so it cannot serve
  unchanged: the completion's observations are made after the receipt is observed, and a replayed result uses the facts
  sealed with it, since a replay observes nothing (`readHostedAwaitReplay`). Today a request is admitted only where the
  pull request is open and targets the configured base, or a delivery member's own (`resolveHostedProgressContext`), and
  its head is the one requested (each adapter's `request` calls `readHead`); a completion is accepted only against an
  acknowledged request (`resolveHostedAwaitResult`); and accepting it checks the head only (`observeHostedReview`
  returns `stale-target` for a moved head). There are two stops. Nothing is recorded and no pass is spent where an
  observation cannot be made, at the request or at completion, or where at the request the head has no single merge base
  with the observed tip; the remedy is the existing one for the condition observed: a retry, a base merge for two merge
  bases, or for none, confirming the branch is on the base it belongs to before any join
  (`composeCheckpointMovementPlan` already splits these: `base-unrelated`, with `checkpointUnrelatedBaseRemedy`, and
  `ambiguous-merge-base`). Today local derivation refuses such a head for a change set against the local base branch
  (`deriveFromCheckout` throws `ambiguous-merge-base` and `no-merge-base`), and a delivery member's target is not
  checked (`composeDeliveryMemberTarget`). And a completion is refused as a starting point, its pass spent, where
  anything observed at completion differs: the merge base, which includes none or several where there was one; a tip
  that does not descend; or the pull request's base. That read is not a starting point, and nothing tries to say what it
  covered. A refused completion is still a completed look: its findings are verified and disposed like any look's, and
  it counts against the ceiling, as `recordHostedAwaitAttempt` counts a clean or findings result today (`consumedPass`).
  It gives no coverage: closure reads it neither as the latest complete pass nor as a concluded read, it does not meet
  the lane's bar whatever it found, an earlier starting point stands if there is one, and a fresh read follows by the
  rule above. Where a source can read a difference (`delegated-agent`; `selectDeltaReviewSources`), that is the
  difference from the last starting point. Where only hosted sources exist, or no earlier read stands, it is a complete
  pass at the current head under the lane's own rule: below the ceiling it runs, and at the ceiling the look's ask
  offers another complete pass or an accepted stop (What ends a review lane). A request is admitted only on a pull
  request that targets its base, as today (`classifyCandidates` returns `blocked / base-mismatch` otherwise), so after a
  retarget that stays, the next pass waits until the pull request targets a base admission accepts, and admission stops
  with that remedy. A refused completion does not discharge a held additional complete pass (below). How often each stop
  is expected, and what it costs (narrow checks 2 and 3). Both are expected near never for a singleton or an Errand. One
  cause has an ordinary route: a merge base that moved, which needs base to take a commit the change also holds during
  the pass, as when a branch cut from an unlanded branch is under review while that branch lands by merge. A lower-bound
  count found none in about 700 pull-request landings on `main` from 2026-10-02 to 2026-12-08, counting a landing whose
  merge base with `main` lay off `main`'s first-parent line or that had more than one merge base; it misses a branch
  that later merged base. Every other cause needs the base branch rewritten, replaced or unreachable, or the pull
  request retargeted, during one pass, and none has been seen here. A request that is not admitted costs its remedy and
  no pass. A refused completion costs the pass it spent and one more read once a request can be admitted: the
  difference, read locally with no ask unless it finds something, where a local source exists and an earlier starting
  point stands; otherwise a complete pass, metered where the source is hosted, with one ask where that pass is at the
  ceiling. On a stack these observations are of whichever base the member's request was admitted against, and what the
  two stops cost there is the rebuild's to price (Delivery Boundary). Turned down: the completion-time base, since a
  commit range that shrinks can leave a net diff that grows: where the head adds a path and later removes it, and base
  takes the adding commit during the pass, the landing gains a deletion no reader was shown and that rule carried it
  (narrow check, finding 1); and the merge base at the request, which credits a read with commits base had taken before
  the provider read.
- The fourth limit (the Owner, 7:09 pm CT; reworded at 7:37 pm CT after the narrow check's finding 2, widened at 8:01 pm
  CT, kept at 8:29 pm CT, and stated by its property at 8:51 pm CT): a read made against a base neither observation saw.
  The limit is that property and not a list of histories. Among them: base takes one of the change's commits, the
  provider reads, and base is rewound to where it was; the pull request is retargeted to another base, read there, and
  returned; or the provider began reading before the request, as one set to review each push by itself would, and base
  took one of the change's commits, or the pull request was retargeted, between that start and the request. In each the
  observations agree and the read is a starting point whose pair credits a diff its provider was not shown. Nothing ARC
  observes sees it: a completion is accepted by when it was reported, not by when its read began (`observeSince` in each
  adapter compares the report's time with the request's), and whether either provider reviews a push unasked on a given
  project was not probed. A retarget needs no push, and a host's branch protection may allow a force push or a bypass,
  so no host setting is claimed to prevent the first two. How often: each needs the base branch rewritten or the pull
  request retargeted around one read, or a provider that reads before it is asked while base takes one of the change's
  commits or the pull request is retargeted. None has been seen here; for a singleton or an Errand each is expected near
  never, and how often a stack's retargets fall around a read is the rebuild's to price. What the project goes without:
  where one happens, content can land counted as read that no reviewer saw, and the guard is the base branch's own run
  after the landing, as for the second and third limits. GitHub's schema lists a timeline event for a rewind and for a
  retarget on a pull request (`BASE_REF_FORCE_PUSHED_EVENT`, `BASE_REF_CHANGED_EVENT`); reading them at completion and
  refusing on either would close the histories that fall inside the pass and none that begins before the request, is not
  taken, and when the host emits them has not been probed. The limit stands (the Owner, 8:29 pm CT, on the second narrow
  check's finding 1, which read it as an exact carry rule under the project's rule of 7:21 pm CT): that rule reaches
  what ARC can observe. A hosted receipt is trusted for the pull request's diff where the three observed conditions
  hold, since a second read by the same provider has the same window, and giving a hosted receipt no coverage would end
  review for a project with only hosted sources. Its route to closing is the range a provider says it reviewed:
  CodeRabbit's summary names one, of which `summaryCompletesHead` reads only the right end, and Codex's receipt names
  none. A range closes the limit only if it is bound to the result credited on every result path, and CodeRabbit's
  findings and approval paths extract none today. A probe of that is captured (`a0b86a2b`) and no unit builds it; until
  then the limit returns to the Owner if a project reports a read credited across it.
- The check on those answers (the Owner, 6:28 pm CT). The two bases and the fourth limit have their own narrow
  adversarial check before the rest of the spec leans on them, and no task is generated and nothing is built before it.
  The first check (7:25 pm CT) broke the hosted read's first answer. The second (8:12 pm CT) found the three conditions
  and the pinned stop base holding on every history, and five gaps around them: the fourth limit itself, which stands,
  and four corrected at 8:29 pm CT. The third (8:42 pm CT) found no critical: the three conditions and the limit's
  standing held, and four gaps around them were corrected at 8:51 pm CT by cutting rules and lists back. The rounds
  ended there at the Owner's word (8:51 pm CT). No round met its gate, and those last corrections, the one-rule stop
  base among them, are first read independently by the spec's own review. The cases are the reviewers' histories
  `hosted-pair`, `hosted-move-and-return`, `hosted-moved-base-previous-read` and `accepted-stop-base-move`, round 3's
  accepted-stop control, eight the author added, three the first check added, five the second added and the third's;
  Carried to the spec holds each expected outcome.

**The decisions behind it** (the Owner, 2026-12-08):

- Content no review has read gets a fresh read, whoever put it there. Nobody, session or Owner, is asked to judge it
  covered. Where nothing is unread, the review carries (12:30 pm CT). Starting again at a new head, another complete
  pass and accepting less stay the Owner's. This replaced a sort by who moved the head, which a design review
  falsified: the proof cannot say who moved a head, and can say what is unread. A restatement at 11:49 am CT, that
  every residual is the session's own work, rested on that reading and is withdrawn.
- For the session's own commits after a look (12:28 pm CT, "agree with your leans on both"): the read always runs;
  under `incremental` nothing is asked; under `full-final` the choice between the earlier complete pass standing and
  another complete pass stays the Owner's, carried in the findings ask (What ends a review lane).
- When a hand-resolved base merge stops for the Owner (11:42 am CT: "what matters is if's the equivalent of a design
  fork ... these things could combine in more than one way, with behavior consequences that are nontrivial"). It stops
  only when it is a design question: more than one defensible resolution, differing in something a user, a test or
  another unit would see. Whether the resolution combines both sides or lets one yield does not decide it. The session
  names the alternatives it set aside and why each is strictly worse, as `DEV-RULES.ARC` § Rule Authority ("A stop with
  one answer") already asks; where it cannot, that is the design question.
- The Owner's explicit `covered` selection was a recorded decision, not an accident. The delivery spec's D8.6, in the
  tree at `38f4bba21c` (2026-08-21), required that a residual "may become applicable only through an explicit `covered`
  Owner selection", with its reason: "no agent is asked to claim that arbitrary changes are semantically equivalent."
  `decisionPresentation` at `5ef83d914c` already said to record only the operator's explicit selection, and
  `2825c67c04` (2026-08-22) added the prompt text and the workflow's stop. ADR-029 had not weighed that reason. What
  was not intended was the stop's cost: asked late, alone and once per stop. On `cutover-documentation` (#1433) four of
  33 Owner asks were applicability stops: 69 minutes, 4 hours 3 minutes, 1 minute, and 7 plus 3 minutes; the three long
  ones all followed approved fixes, and both movement checks run after such fixes returned findings.

- The basis (2026-12-08). The rule was reworded three times in a day, each time after a review broke it: the 12:54 pm
  wording (two reviews), the 1:45 pm restatement, which measured against the base the head contains and exempted an
  unmoved head (the fresh loop's review and an adversarial probe), and the 4:14 pm kept reviewed change (the fix
  check). The probe built 40 scratch histories holding 42 decisions; the restatement decided 15 wrongly, and 11 of
  those carried a review that should not carry. In the clearest, base fast-forwards to a commit in the middle of the
  branch that deleted a file the head restores: one file was read and two would land. The author ran the present rule
  on the final decision of each of those histories that has one merge base, 39 of them: it differs from the probe's
  expected outcome on two that are the first limit (`K1`, and `chain`, where the read is given the fix and not the
  earlier loss) and on the five that are the second. On the fix check's eight histories it settles the kept conflict
  and the restored path on the second comparison, reads the deletion when base moves during a read, and carries the
  absorbed same-path edit, which is the second limit. This is the author's reproduction, not an independent
  verification; the fix check's next round is given both sets, and they are the rule's acceptance cases (Carried to the
  spec). The shipped proof differs from the rule in its comparison side and in one more place: `comparisonBase` returns
  the recorded `priorBase` only at an unchanged head and otherwise takes the merge base of the reviewed head and the
  current base, so a history where base absorbs part of the change and reverts it reads accepted today, on an Errand
  (`readCarriedErrandReview`) and on a work unit. The commit that shaped it (`a0886ff5dc`) does not say why it
  recomputes; the spec finds the case it served before removing it. Captured as a deferred Errand so it can be closed
  ahead of this unit.

What this unit decides on that basis:

- The stored `covered`, `review-required`, `targeted-check` and `changed` selections go for an Errand and a singleton,
  with the two functions that record them (`resolveReviewApplicability`, `resolveCandidateApplicability`). Both sit
  behind one public command, `arc candidate applicability resolve` (`handleCandidateApplicabilityResolve`), which also
  takes a delivery member's selection: the cut is made at the request and the vehicle, and the command stays for a
  stack member until `delivery-rebuild-continuity`. The Owner's remaining choices, another complete pass or an accepted
  stop, are made in a look's ask and need a route on every vehicle, a published singleton included; `code-review` §
  Stop line says today that a published singleton takes no new Owner stop.
- Closure reads one chain: the latest complete pass, then every concluded read from its head to the current head, each
  with all findings disposed and their responses performed. A retained earlier attempt does not settle a lane by itself,
  as `projectHostedReservationDischarge` allows today. A hosted completion refused as a starting point is neither that
  complete pass nor one of those reads, and its own findings and their responses are finished like any look's before the
  chain closes (The rule, A hosted read's base). Closure is not the comparison: the chain says whether every look is
  finished, and the comparison says whether the last read still describes what would land.
- An unconsumed Owner decision for an additional complete pass keeps the review open (`9021e687` and `5d49a058`, from
  `review-evaluator-isolation`; the Owner, 3:57 and 4:13 pm CT there, 4:14 and 4:49 pm CT here). Closure reads the
  stored decision wherever closure is read, before every act that publishes or lands (The rule, above). The decision
  belongs to the change and not to a head (the Owner, 5:08 pm CT, after fix check round 2's finding 5): it holds through
  any head movement, the approved fixes' and any other, until a complete pass concludes at the head then current, by the
  route every vehicle has for another complete pass, and a head that moves while that pass runs makes its read a stale
  target, so the pass runs again. A hosted completion refused as a starting point does not conclude that pass, and a
  stop the Owner gives in an ask that names the held pass ends the hold (The rule, A hosted read's base; the Owner, 7:37
  pm CT). The hold gates the acts closure gates for that unit. With only hosted sources the code pass runs on the pull
  request after publication, so publication, a reopened unit's second one included, does not wait on it and the hold
  sits at the merge. Otherwise a reopened unit whose pull request `reopen-work-unit` closed could neither publish nor
  run the pass, since a hosted source needs a pull request (`sourceDiagnostic`; fix check round 3, finding 7). Today
  `reaches` drops the decision at any other head and `invalidAdditionalPassReason` requires the exact target. The
  decision can be recorded after a lane has closed (`code-review` § Convergence names what it carries;
  `ReviewAdditionalPassAuthorizationSchema`). After publication today, where the boundary holds no hosted reservation,
  `readRoutedObligation` awaits `composeNativePublishedStatusGrants`, discards its result and returns
  `readUnreservedObligation`, which reads `candidate-publish-ready` and `publication-pending` as settled from the
  boundary's locus alone. Before publication that unit read four more limits at `fc3d5274b3`.
  `readAdvancedPrePublicationReentry` refuses a new author judgment on the unchanged pre-publication continuation of a
  settled Candidate boundary; `arc review local prepare` can still record a fresh grant there
  (`createNativeLocalPassJudgmentResolver`), and after publication a delivery passes `--additional-pass` on its status
  command while an ordinary singleton's discharge takes none (`integrate-work-unit`). `isSettledStandard` counts
  `awaiting-change-request` and `owner-accepted` as settled, so a re-marked Candidate can publish before the pass runs.
  `integrate-work-unit` treats `Integrating` with no pull request as its own resumable state. And a stack member's
  decision carries a `delivery-member` lineage that `readReviewReadinessBinding`, reading a `candidate` owner, does not
  see. For an Errand and a singleton the first two are Candidate-boundary code that goes with the record, and reading
  closure at publication covers the third. The fourth is the stack's: `delivery-rebuild-continuity` holds it as inbound
  entry `c0af2980`, since a member keeps its Candidate until the rebuild.
- A material fix that a base merge follows before its read: one read covers both, and the look that drew the fix did
  not meet the bar, so the lane rule already asks for another complete pass or an accepted stop. Today that case owes a
  complete pass (`confirmPerformedResponse` rejects a changed diff base and `proveReviewDeltaRange` needs a converged
  predecessor).
- A fix's read runs by default, authorized by the review terms shown once; an accepted stop given with the fix approval
  declines it. `review-model` § Convergence and permission says the opposite today ("Every fix-check round runs only
  with approval"; minor-only fixes end fix checking), `review-triage` separates successor authorization from
  disposition approval, and `incrementalBasis` in `review-next-pass.ts` returns null under `full-final` for a
  converged, nonbehavioral fix. All three change with this decision. Planning review's rounds are not changed here.
- A divergence made only of paths that are never reviewed carries (the Owner, 1:01 pm CT; `ec5588f8`). The filter's
  source is `classifyPathTreatment`, which survives the Candidate. It reads a path together with a context naming the
  owning work unit and the projected paths (`PathTreatmentContext`); without that context the same path reads
  `reviewable`. The head-bound model supplies the context from the vehicle, as `workUnitPathTreatmentContext` does for
  status today, and a divergence carries this way only when every differing path is exempt. A conflict's paths are
  never filtered. Before building, the spec checks whether a residual of only such paths still occurs now that
  work-unit records are stored and not tracked.
- An edit after the gates and before the first look moves the finished head; the look reads the current head and
  nothing stops. The Candidate-level stop that can fire there today (`candidate-unexplained-delta` from
  `composePrePublicationReviewRequest`) goes with the record.
- The Errand already follows the carry half: `readCarriedErrandReview` carries only on an accepted proof with
  `reviewCoversCurrentBase`, and otherwise returns `null`. Its refusal half becomes a read of the difference in place
  of a whole new look, and its proof becomes the would-land comparison.

- What carries verification across a fix (the Owner, 12:48 pm CT). The fix's fresh read is given the success criteria
  with the fix's range and names any criterion the fix could affect. The read checks each criterion it names itself and
  reports what it found, as the independent companion does (`verification-review`), and the author re-marks those
  criteria after it; the read does not wait to confirm the author's evidence (design review, fresh loop, finding 10);
  `arc check` covers the automated checks. The session does not say which criteria a fix touches, since that would be
  judging a check on its own commits. An Errand has no criteria, so nothing changes there. Today `decisionPresentation`
  in `candidate-applicability.ts` recommends `covered` only when review and verification both cover the residual; that
  pairing is what this replaces.
- The marks when the head moves (the Owner, 2:06 pm CT, after the design review's finding 7). Where the rule's
  comparison carries, the marks carry, with the gates run at the new head as now. Where a read of the difference runs,
  it names the criteria, as above. Where no read runs, the session may not choose which criteria a difference touches,
  so it is every criterion or none. Every criterion is re-marked at the new head where reads are off or cannot run, and
  where the head moved between the marks and the first look. None is re-marked under an accepted stop given with fixes:
  the stop accepts those fixes unread and the criteria unconfirmed for them, the ask says so, and the gates still run.
  Turned down: the author re-marking every criterion under a stop.
- Where a hand-resolved base merge is read (the Owner, 12:48 pm CT): locally, before the push. The session commits the
  merge, a fresh read covers only where the resolution departs from Git's automatic merge (the rule's difference, with
  the conflicted paths named), and then it pushes; an unpushed merge is still reversible, and a head-bound read does
  not need the pull request to name that head. The Owner's test (11:42 am CT) decides when it stops: only when the
  resolution is a design question. Today `run-errand` and `integrate-work-unit` Step 10 push the merged head before
  review re-enters, `resolveReviewStatus` rejects a stale target, and an awaiting-merge Errand's
  `matchingOrdinaryErrand` requires the recorded pull-request head, so all three change.

**The hand-resolved merge rule lands ahead, as an Errand** through `guidance.ARC` (the Owner, 12:54 pm CT):

- A hand-resolved base merge commits without the Owner unless it is a design question, by the test above.
  `DEV-RULES.ARC` § Review-Increment Invariant's third excepted operation gains the hand-resolved reconcile on the
  typed reconcile's terms, and `integrate-work-unit` Step 10 gains the arm. The resolution and the alternatives set
  aside are disclosed at the stop that follows.
- Until this unit lands, that stop is today's applicability ask after the push, so a hand merge costs one ask where it
  costs two today. This unit then moves the read before the push, as decided above. Working-memory `3edf4733`'s stop
  before the commit is replaced by that Errand; its by-hand steps stand until a typed continuation ships
  (`history-policy`'s inbound entry `90907993`).

Read from the code by the retired unit's session on 2026-12-08, with four histories rebuilt in a scratch repository
using the proof's own Git arguments. These decide nothing, and this unit's spec grounds each again:

- **The proof compares content.** `proveGitDeliveryContribution` re-applies the reviewed contribution onto the current
  base (`readMergeTreeComposition`) and compares the result with the current tree. An equal tree returns
  `mechanical-reapply`. A conflict returns `contribution-conflicted` with the conflicted paths, before any tree
  comparison. Any other difference returns `contribution-diverged` with the paths that differ.
- **What each result shows.** An accepted result shows the head's tree is the reviewed change on the current base; it
  does not show that only a clean base merge happened, since a session commit that conflicted with base and was
  resolved to base's side also reads `mechanical-reapply`. A divergence lists exactly what differs from the mechanical
  result and not who caused it: two clean base merges, where base adopts and then reverts the reviewed edit, read
  `contribution-diverged` with no branch commit. A conflict lists only the conflicted paths, so a file a later commit
  added is not among them. A fixed head whose diff base moved into the branch's own history reads
  `contribution-conflicted` with no commit in the range; `comparisonBase` uses the prior base when heads are equal.
- **Taken hop by hop, the proof accepts what it refuses end to end.** In the two-merge history each hop reads accepted,
  because after the first merge the branch's own contribution is empty; from the reviewed head to the final one it
  reads `contribution-diverged`. That is why the rule never starts at a head that only passed a proof.
- **Where the proof starts today.** From an attempt's head (`priorHead: attempt.headSha` in
  `earlier-review-attempts.ts`; `input.prior.headSha` in `readCarriedErrandReview`), from a recorded fix response's new
  head (`fixResponse?.newTarget.headSha` in `earlier-review-applicability.ts`), or from the head an Owner selection
  bound (`priorHead: selected.currentHead` in `mechanical-review-applicability-carry.ts`). None starts from a head that
  only passed a proof. The second is a head no read has concluded at unless the fix was checked.
- **Both work-unit stops fire on either refusal.** `classifyReviewContributionApplicability` and
  `classifyCandidateApplicability` each return `decision-required / request-authority` for a bounded residual.
  `composeReviewDischargeIntervention` turns the first into the `covered | review-required` offer that `arc review
  status` returns as `resolve-review-applicability`; the second is the `covered | targeted-check | changed` ask at the
  integration checkpoint and at pre-publication's `candidate-unexplained-delta`. Both selections are Candidate
  transitions (`review-applicability-selection`, `applicability-selection`).
- **The Candidate-level ask does not read the review terms.** `classifyCandidateApplicability`,
  `candidate-applicability-resolution.ts`, `checkpoint-composition.ts` and `pre-publication-composition.ts` never read
  `retrigger`. It fires for a commit no recorded fix response explains, and its choice attests verification as well as
  review. An approved fix recorded as a `review-response` transition does not raise it on a private Candidate: the test
  fixture `candidateFix` goes straight to the fix check. After a plain commit on a published singleton only
  `full-final` raises the review-level ask, while the Candidate-level one fires under both terms ("keeps the published
  singleton's plain-commit cadence" in `pre-publication-correction-proof.test.ts`, passing at `a6cb1bece0`). Not
  established: approved fixes under `incremental` on a published singleton, and a range holding a base merge under
  `incremental`.
- **The two classifiers disagree on generated paths.** `classifyCandidateApplicability` filters a divergence only: it
  drops paths its subject marks as not reviewable, keeps any path the subject does not know, and never filters a
  conflict's paths. `classifyReviewContributionApplicability` has no filter. The Candidate's filter reads the
  Candidate's subject, which goes with the record; `classifyPathTreatment` gives a treatment from the path and a
  context naming the owning work unit and the projected paths.
- **An Errand is never offered `covered`.** At a new head it carries or takes a new look (`readUnreviewedErrandHead`).
  At a fixed head whose base moved, `mergeErrand` reduces the movement with `reduceEvidenceApplicability`: disjoint or
  a clean merge carries, a reconcile hands the question to the reconciled head, and a bounded overlap returns
  `applicability-judgment-required / assess-applicability`, where the session chooses `supplemental` or `fresh`. Not
  traced: which inputs reach that last arm, since an overlapping movement plans a reconcile first
  (`composeCheckpointMovementPlan`).
- **A moved stack member stops with no delta check** ("keeps a moved delivery member at its applicability stop without
  a delta check", same test file). It keeps that stop until `delivery-rebuild-continuity`.
- **The movement check is text, not code.** `assess-evidence-applicability` describes it, offers it as the Owner's
  choice, and says it stores nothing.
- **A hand-resolved merge has no path today.** `integrate-work-unit` Step 10 stops at `conflict / stop`, and
  `DEV-RULES.ARC` § Review-Increment Invariant excepts only "a typed base reconcile". `resolveReviewStatus` rejects a
  head that differs from the observed one as `stale-target`, and the status composition reads the remote ref first.

Turned down:

- Sorting by who moved the head, read from the proof's result. Falsified: the proof does not show who moved a head.
- Walking the moved range's commits to classify each. It would show who moved the head, which the rule does not need.
- Removing the ask on today's stored selections first. A larger build on selections this unit deletes.
- Sorting hand resolutions by combining against choosing. Dropped by the Owner for the design-question test; it
  misfires both ways.

From the inbound entries:

- `62d67220`: applicability is computed for every vehicle (`reduceEvidenceApplicability`: `carries`, `supplemental`,
  `fresh`). A work unit gets an attended selection (`ReviewApplicabilitySelectionOffer`, `resolveReviewApplicability`);
  an Errand gets none. Prior art asks no person: Gerrit copies a vote by `copyCondition` over computed change kinds
  (`NO_CHANGE`, `NO_CODE_CHANGE`, `TRIVIAL_REBASE`, `MERGE_FIRST_PARENT_UPDATE`, `REWORK`); GitLab compares pushes by
  `git patch-id`. A rule's verdict is derived, so it needs no stored record.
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
- `ec5588f8`: `classifyReviewContributionApplicability` has no path filter, so a divergence that holds only
  non-reviewable paths still raises the applicability ask (the residue of `cb00f1db`). `classifyCandidateApplicability`
  filters a divergence by its subject's treatments, keeps any path the subject does not know and never filters a
  conflict's paths, but that source goes with the Candidate.
- `b9194562`: a fix for findings no look recorded is the same case as an approved fix: content no review has read.
- `600cd5ae`: after a clean hosted pass, a test-only fix pushed on an open singleton pull request stopped twice for one
  movement (#1461). `arc review status` returned `candidate-applicability-required` (`covered | targeted-check |
  changed`) and then, once that was resolved, `resolve-review-applicability` (`covered | review-required`) over the
  identical one-file residual, and the first stop's text gave no sign of the second. Both stored selections go for an
  Errand and a singleton, so neither ask remains there.

### The sequence up to publication

- The verification report is not a decision unless a criterion is unmet or findings need disposing, and those stop
  anyway. It folds into the next gate (the Owner, 2026-12-08): the verification task widens to include the two fresh
  reads and closes at the ask that ends the first look. On a clean landing the criteria report and both reads' results
  arrive in the publication ask; with findings they arrive with the dispositions. A work unit's publication ask and an
  Errand's landing ask, its merge ask or a partial Errand's push ask, also show the disclosure line of the change's last
  local review, with the head it reviewed (`9fb29599`, from `review-evaluator-isolation`; the Owner, 8:29 and 9:03 pm
  CT). Each ask reads the line itself, from the receipt of the last local look this unit's records hold for the change,
  since no command result carries it to those stops; it is shown and stored nowhere. The ask says "no local review" only
  where it read the history and found none, says separately that the history could not be read where it could not, and
  renders "disclosure not recorded" for a receipt written before the disclosure existed (Coordination; Carried to the
  spec, Reading the last local review at the landing asks). The task still closes at a structured approval before any
  commit, so `DEV-RULES.ARC` § Task interlock is not amended. One case keeps today's stop: when verification itself
  changed tracked files, that commit needs its approval before the reads can see a head. How often that happens is not
  measured; if it is common, verification's cleanup moves into the last implementation task so that verification only
  reads.
- Two workflows, split at publication (the Owner, 2026-12-08). One runs to the publication ask: gates, author check,
  criteria walk, both reads, the ask, fixes. One runs after it: push, checks, then the archive and the merge in the
  cadence's order. `prepare-work-unit` goes for a singleton and stays for a unit with a private delivery plan until
  `delivery-rebuild-continuity`, since its first step dispatches that plan's private preparation. Release notes and
  completion content are composed before publication, so on a clean landing nothing is authored after review. A fix
  made after publication, to a finding from a hosted reviewer a project opted into, that changes a shipped outcome or
  adds a deferral refreshes the release notes and the pull request's description with it, as `code-review` § Hosted
  settlement already requires of the description, and counts as a deviation under Merge and after.
- Reopening (the Owner, 3:56 pm CT, after the fresh loop's finding 9). A reopened singleton with no task resumes at the
  reads of the first workflow. Review progress is bound to heads, so nothing is reset: an unchanged head keeps its
  reads and its accepted stop, and a moved head follows the rule under After the head moves. Reopening withdrew the
  pull request from review (`reopen-work-unit` closes it, or keeps it as a draft with `--keep-pr`), so putting it back
  before people is a publication and is asked like any other; no stop is added. Reopened with a task, the unit goes
  through execution and verification as now and then the same sequence. Today a no-task reopen returns to
  `prepare-work-unit` in a Candidate-bearing state and resets the integration boundary to `candidate-review-pending`
  (`reopen-store.ts`); both change for a singleton. Turned down: no second publication ask, with the pull request going
  back to ready under the look's ask.
- A full-protection Errand's push moves behind its review. The throughline's second to fourth steps already say so; it
  is named here so no other unit has to hold it (2026-12-08, 3:55 pm CT, under the project's route-out rule). The code
  pass reads the Errand's local head, and the policy target already names a head with `pullRequest: null`. Admission
  still asks the host whether a pull request exists (`resolveLocalPolicyTarget` calls `resolveChangeRequest`, which
  runs `git ls-remote` and `gh pr list`) and accepts none; that read stays, so an unreachable host blocks a local
  review as now (fix check, finding 8). The push and the pull request come at publication, after the look's ask. Today
  `run-errand` § Ship — full protection pushes the branch before it resolves review. A checkpoint pushed when a session
  leaves an Errand early stays under the push interlock, as now.
- The independent criteria read runs by default and stays its own lens; it does not run where a project turns its audit
  off or no fresh reader can run (Ground rules). Across many work units it has nearly always found a gap, so it is not
  an offer and does not fold into the code pass. Its findings are mostly of the kind "met, but not under this condition
  or on this arm", seldom a core design that fails its criteria (the Owner). From that, as the throughline's steps 2
  and 3 have it: it reads the same head as the code pass, with one disposition ask and one fix round between them,
  since real rework that would waste the code pass is uncommon.
- The author's criteria walk stays, slimmer (the Owner, 2026-12-08): a mark and one evidence pointer per
  criterion, made before the reads, with an unmet criterion still stopping there. Its prose report goes; the ask
  after the reads shows the marks beside what the reads found. How often the walk alone catches something is
  not measured: this rests on its two remaining jobs, the marks and the early stop.
- The author check's findings take no approval round (the Owner, 2026-12-08). With the verification task open until the
  ask, the author check becomes the session's own review of unfinished work and takes the in-scope path of
  `DEV-RULES.ARC` § Review finding mutation guard. Two shipped passages change with it: the guard names the author
  check among the formal passes that need complete-set approval, and `verify-work-unit` has its approved fixes land
  before verification's evidence is gathered. A finding the session would not fix goes to the ask.
- A design reaches its reviewers through the brief (the Owner, 2026-12-08; `cb1a25b2`, `995cf79a`). No copy of the spec
  is committed by default: the CLI gives both fresh reads the stored design, both halves of a layered design included,
  so the head does not move between review and merge on a clean landing. For people, the pull request's reviewer notes
  carry the decisions, as `pull-request-format` already rules when no design is in the diff.
  `storage.track_design_docs` defaults to `none`; `specs` stays as an opt-in, and its removal commit needs no read and
  no new proof when it touches nothing else: told the owning work unit, `classifyPathTreatment` already classes that
  unit's export path (`resolveWorkUnitSpecExportPath`) as `evidence-neutral`.
- No verification scope is approved per fix (the Owner, 2026-12-08; `30d46b61`, `767b88d8`). `arc check` selects
  what a fix's content needs, and the merge gate runs once at the head that is published. This makes working-memory
  `51581735` the design and retires it.
- Where the code pass cannot run before publication (the Owner, 2:29 pm CT, after the design review's finding 8). With
  code review off (`review.standard_sources: []`) there is no code pass, `arc review local prepare` refuses with a
  remedy that names the setting (decided in `local-review-default`), and the ask says review is off. With only hosted
  sources, which need a pull request (`sourceDiagnostic` returns `source-awaits-change-request` without one), the code
  pass runs on the pull request after publication and has its own findings ask there; the criteria read still runs
  locally first, so that project has two asks where a local source has one. A routed review that cannot run at all, as
  on a partial Errand with only hosted sources or where no local reviewer can run, is never skipped by the session: its
  exit is an accepted stop at zero passes (The Owner-accepted stop). A review under way when the list is emptied holds
  (`037c7786`, from `local-review-default`; the Owner, 8:51 pm CT): closure reads the looks recorded at the head and not
  the list as it stands, so a look that is pending, or whose findings have no performed response, keeps an Errand's
  publication, its merge and a partial Errand's push closed as it keeps a work unit's. It ends by finishing, by a cancel
  before a result was recorded (Looks, findings and the ask), or by an accepted stop, and after that nothing more is
  owed, review being off. For the build: an Errand's status has to tell a look open at the exact head from review merely
  owed, and its route has to stop on the first, where `run-errand` completes the lane on a `no-op` resolution today.
  Until this unit lands, the loss is as `local-review-default`'s D4 states it.

Read from the code; this decides nothing:

- **Kinds of look.** Author-run: the author check, the criteria walk, the landing alignment read. Fresh evaluator:
  the criteria read, the complete pass, the fix check and delta check (one instruction set apart from a `Closure`
  axis), and the movement check. The complete pass's rubric names "Intent and scope" and "Verification quality
  and missing cases" but is not given the success criteria; the criteria read is given the design and task list.
  Unexamined: what the author's criteria walk catches that the independent read then does not.

### Looks, findings and the ask

- Each look that leaves something to decide ends in one ask that carries its dispositions and what follows the fixes:
  the reads the fixes get, the next look, and the choice at the ceiling (`0c9a1d94`). Large sets are shown grouped
  (`56906d2a`).
- Review terms come from project policy and are shown at a gate that already exists before review: the last task
  approval for a work unit, the change gate for an Errand. The Owner is asked again only when review would leave
  them.
- The 2026-12-07 disposition rule (`0f143119`) splits by artifact: in a plan, cut trivia; in code, fix minor
  findings (`767b88d8`).
- A cut-back recommendation cuts specification text, never capability (`28907845`; the Owner, 4:48 pm CT, in the
  project manager's session). Where the trend rule (`16043aec`) or the disposition rule (`0f143119`) recommends cutting
  back in place of another pass, it means removing over-specified text, and reworking a design is not narrowing it.
  Dropping behavior the unit's purpose names is a separate scope decision for the Owner, put as one and naming where
  the behavior goes. `review-model` § Successor passes gains the same sentence beside "splitting the change or
  reworking its design". Basis: sessions read that sentence as leave to narrow scope, though it also names reworking
  the design; on 2026-12-08 `local-review-default`'s spec review cited `review-model` as pointing "to cutting back, not
  more passes".
- What a high series of counts means for a planning artifact (`be708447`; the Owner, 4:54 pm CT in the project
  manager's session and 4:57 pm CT here, amended at 6:05 pm CT after fix check round 3's finding 8). The bar does not
  scale with a draft's size: a lower bar for a large draft hides the findings that matter. Three things change in text.
  First, `review-model` § Successor passes, where a session reads the counts, says what the bar is for: a planning
  stage closes when the design holds, as `adversarial-review` § Readiness to advance already has it, and not only when
  a complete pass comes back clean. Second, a series is read by origin before it is read as "the defects come from the
  change itself". Each look's material findings are sorted into four kinds: a wrong decision or missing case in text an
  earlier look also read; a defect in new design written since the last look; a defect in a local correction written
  since; and detail the next stage pins. The first kind staying high says the design is unsettled. The second kind,
  where its fixes are new design again, is the signal `adversarial-review` § Sustained non-convergence already names,
  and its offer to return to shaping is made. This reading never replaces that signal, the re-inspection test
  (`review-model` § Tags and the re-inspection test) or § Readiness to advance. The capture-recapture estimate that
  section cites assumes one subject across looks, and a draft whose fixes add text is not one. Third, a draft is held
  to its decisions: evidence and history go in the unit's notes and detail in the spec. That is this rule's choice; the
  draft template only lets research move to notes at spec creation, and `draft-design` only suggests consolidating a
  draft that has accreted. Where a look's findings are mostly the third or fourth kind, the recommendation is to
  consolidate the text, never to shrink scope (`28907845`). Basis: on 2026-12-08 the looks at four large drafts each
  returned 7 to 28 findings, as the entry counts them. In this unit's fresh loop, 15 of the pass's 25 sat in text
  written since the previous look and 10 in text it had also read; of the second fix-check round's seven, one sat in
  text an earlier look had read; of the third's eight, none did, and seven sat in new design the second round's repairs
  wrote, which is the shipped signal and which this bullet's first wording would have read as a call to consolidate.
  Not claimed: that this would have spared the moved-head rule, whose breaks were design defects the looks were right
  to find. `planning-review`'s rounds and approvals do not change.
- The Owner's choice of another complete pass is stored at the ask that takes it (`8a9f78da`, from
  `review-evaluator-isolation`; the Owner, 4:49 pm CT there). It is the same stored decision closure reads (After the
  head moves), kept where a resumed session reads it too, and it holds across the fixes that ask approved and any later
  head movement: the pass runs at the head then current. Today the decision can be recorded at the ask, at that head
  and pass count (`resolveNativeExtraPassJudgment` records a requested decision before policy runs), but it stops
  applying once a fix moves either: `reaches` in `native-extra-pass-reach.ts` selects a decision only at its own head
  and count of completed passes, and `review-triage` keeps disposition approval apart from authorizing the next
  activity, so the approved set does not carry it. A session that resumes after the response is recorded then cannot
  tell the pass was asked for, and under `incremental` a proved chain can close the lane. Where the ask approves no fix
  the head stays put and today's decision stays valid (that unit's correction, 4:59 pm CT, checked here).
- Fixes may be approved in advance, once per unit (the Owner, 2026-12-08). Approval before a fix stays the rule and the
  advance word is off unless given, at the gate where the review terms are shown. It covers fixes that agree with the
  reviewer's grade and stay inside the design. A decline, deferral, regrade, new design or growth in scope always
  reaches the Owner, and each ask lists what was fixed under that word. The word releases, for those fixes and ahead of
  the look's ask, what a disposition approval releases there: applying them and committing them. A push and any hosted
  settlement wait for the ask. Where the commit stop is `manual`, each commit keeps its own stop (`DEV-RULES.ARC` §
  Review-Increment Invariant), so the advance word is offered only where `arc.commitInterlock` already releases at an
  approval (design review, fresh loop, finding 14). Three shipped passages change with it: `DEV-RULES.ARC` § Review
  finding mutation guard, which requires the complete disposition set before any fix; § Review-Increment Invariant,
  which makes the complete-set approval the commit gate for a finding-driven fix; and `review-triage`, where no path
  may apply an individual fix early. `autonomy-levels` may later make it a property of a level. Basis: in the replayed
  landing no disposition or severity differed between proposal and approval across 75 findings, and both checks run
  after approved fixes found new problems, so the fresh read protects where the approval did not. The recurrence stop
  (`16043aec`) and the scope-growth stop (`a86947b2`, `b572603d`) apply to fixes made under it.
- A look that leaves nothing to decide does not stop (the Owner, 3:56 pm CT, after the fresh loop's finding 15). Before
  publication, where every finding of a look was fixed under the advance word and the lane's bar is met, that look has
  no ask: the fixes get their fresh reads, and the publication ask lists what was fixed. A decline, deferral, regrade,
  new design or growth in scope still stops, as do a pass that found a critical or major finding and the recurrence
  stop. After publication the look's ask stays, since it releases the push and any hosted settlement. This is the stop
  test applied: that ask would change nothing the Owner approved. Turned down: keeping the stop so each look's fixes
  are seen as they land.
- Built to compose with `autonomy-levels`, whose `merge-ready` level hands the agent "publication, review,
  in-scope fixes" and needs "a policy-authorized arm in the finding mutation guard". The advance word is that
  arm's first, narrower use, so three things hold. The arm names what authorizes it (the Owner's word for the
  unit now, the grant later) and is written once. This unit mints no record or setting for the word: it is
  recorded with the ask that gave it, per unit, never inherited. What always reaches the Owner is sorted by that
  draft's kinds of stop: a decline, deferral or regrade accepts a risk and growth in scope is a break-out, both
  at every level; a new design is a design stop.
- Every approved fix gets a fresh read of its range by default, a minor-only fix included: the throughline's
  sequence and the applicability rule already say so. The read is bound to the fix's range and reopens no
  complete pass.
- What ends a review lane (the Owner, 2026-12-08). A lane ends by itself when the bar is met: a complete pass with no
  critical or major finding, and clean reads of its fixes, wherever the ceiling stands and with no ceiling ask
  (`85478006`). A hosted completion refused as a starting point does not meet the bar, whatever it found (After the head
  moves, A hosted read's base). At the last allowed pass, a pass that found critical or major findings offers another
  complete pass or an accepted stop in its own ask (`0c9a1d94`; retires working-memory `6f4872a6`). Under `incremental`
  routing, policy still closes the lane once the fix reads converge, but the ask states that and shows the pass's
  critical and major count, and the session recommends another complete pass when the count warrants one; no threshold
  is added (`1b34b29e`). One counter is shown: complete passes against the ceiling. Fix reads are listed under their
  pass, uncounted and uncapped, bounded by the recurrence stop; the internal attempt number (`logicalPass`) leaves what
  the Owner sees; whether it also leaves the records is for the spec, since shapes can change behind the boundary (The
  head-bound model). A cause's looks are counted across approved fixes: only the Owner's explicit decision on the cause
  restarts the count, and approving a repair does not (`16043aec`; retires working-memory `c61e28de`). Under
  `full-final` (the Owner, 12:38 pm CT, after answering in `applicability-by-head-movement`'s session at 12:28 pm that
  the choice between the earlier complete pass standing and another complete pass stays the Owner's, in the findings
  ask): when the bar is met, the earlier complete pass stands for the moved head by rule, derived from review progress
  bound to a head and the concluded reads since, and nothing is asked or stored. When it is not met, the look's ask
  offers another complete pass or an accepted stop, and that is the choice. `deriveVerifiedTerminalSignal` accepts only
  complete coverage at the current head today, and `projectHostedReservationDischarge` discharges through a retained
  clean attempt, so both change; the covering test is the rule under After the head moves.
- Each read counts its own findings (the Owner, 2:34 pm CT, after the design review's finding 10). The lane's bar
  counts the code pass's critical and major findings only, as `deriveVerifiedTerminalSignal` counts its own producer's
  today; a criteria read's findings make no lane progress (`verification-review` § Independent companion), and each fix
  they draw gets its fresh read like any fix. The one ask shows the two counts apart. So a clean code pass beside a
  major criteria gap, fixed and read clean, meets the bar. Turned down: one combined count, under which nearly every
  landing would miss the bar on its first look, since the criteria read nearly always finds a gap.
- A local review cancelled before a result was recorded (the Owner, 2:34 pm CT; `982cfcf5`, `2b684c4c`, after the
  design review's finding 18). It blocks neither another source nor an accepted stop; an attested `failed` run still
  blocks, as now. Its record says the dispatch was cancelled before a result was recorded and claims nothing about
  whether an evaluator ran: the session launches the evaluator between prepare and attest (`code-review`), so the CLI
  cannot know (fresh loop, finding 20). The look's ask names each cancel. Its approval is not spent: it stays good for
  one replacement that keeps every term a pending retry must keep (`conditional-retry-contract.ts` compares the source,
  vehicle, scope, coverage, correction scope and rubric, and the request's actors, policy binding and attestation
  mechanism), and changing any of them is a new ask. A cancel is told from a failed run by its own record, since both
  write the same one today. Retires working-memory `fc589155`. Turned down: leaving the approval spent, and the
  working-memory workaround with it.

From the inbound entries:

- `0c9a1d94`: done when working-memory `6f4872a6` and `a5444d78` can be removed. The ask raises a stop again only when
  a fix lands outside the findings' scope, grows past what was approved, or a new finding appears.
- `85478006`: `projectFixConsequence` returns `decided-at-fixed-head` for a singleton, and at the ceiling the driver
  returns `approval-required / obtain-ceiling-override` even when the last pass met the bar. An accepted stop is a
  typed command, not a hand-composed `lanes.standard.terminus`, and survives a head advance (working-memory
  `438cc21a`).
- `16043aec`: `review-model` § Trend restarts the count at each Owner decision, so one cause drew findings in six
  consecutive looks. Count across approved local corrections, and offer "say less": cut over-specified text back to
  what the code does. Read with `a7c8e31a` (one material finding per cause). Retires working-memory `c61e28de`.
- `0f143119`: the plan-review rule in full is in working-memory `d7a97cf9`, which this retires. In code, minor findings
  are fixed in the unit: the Owner reads deferring them as the change dodging its own responsibility (`767b88d8`).
- `8a307cd4`: `arc review lane read -` returned `incremental: null` and `completePass: ceiling-decision` after minor
  fixes approved at `focused` scope, so three fix checks ran outside the lane and twice found material defects.
- `1b34b29e`: under `retrigger: incremental` a converged fix-check chain closes the lane with no further complete
  pass, however many majors the first pass found; `review-model` § Successor passes sets the bar as a complete pass
  with no critical or major finding. Most CineXplorer work would route `incremental`.
- `9d4c9076`: `buildIncrementalCorrectionScope` unions inherited and new findings and `resolveCoverageChain` refuses a
  scope that omits one (`material-finding-omitted`); ten finding pairs were re-carried in one pass. Results record no
  per-finding verdict on re-examined findings, and "not raised again" is not validation.
- `76e6fd86`: a fix check re-reported 29 deferred findings that lay outside its 324-line range, and each had to be
  renamed `fix-check-1/<id>` because the gate refuses a finding that recurs from itself.
- `56906d2a`: 81 findings rendered as a 64,416-character report read in full, with no grouping and no way to change
  one disposition without re-proposing the set. Approve per chunk or fix area while the bound set stays whole.
- `b572603d`: five fix checks with majors 1, 1, 1, 1, 2 on one class (#1202). A valve at the first same-class
  recurrence; "out of scope: refuse this input" is a disposition to weigh.
- `a86947b2`: seven review-driven commits across 13 files and about 900 lines on one Errand (#584). The choice at the
  stop: reject as outside the Errand, defer to a work unit, or promote the Errand. Not a line-count threshold.
- `767b88d8`: on a 27,000-line change, each complete pass's fix set ran at `full` scope and so forced the merge gate;
  about 12 hours fell inside eight operations and about 10 daytime hours between them. Weigh the scope minor repairs
  are approved at, how a large fix set is authored, and whether fixes breed the next pass's findings. Working-memory
  `51581735` holds the interim rule (commit and push gates between rounds, one forced gate at convergence).
- `bda801cf`: project routing can only promote (`applyProjectPromotion`), so no project can lower the floor for ADRs,
  analyses and research; the driver refuses a standard-lane `invocation: { mode: "skip" }`. `arc review status` reads
  `review-required` with no obligation level for every unrecorded head. Engage the promote-only rationale first.
- `cac81d52`, `a06df87c`: #1037 shipped the verification guards. Still open: the author check's first whole-target
  read runs before `arc review changeset resolve`; no command returns pre-publication's exact target before its first
  call (`observeTarget`, `policy/pre-publication-composition.ts`); the resolver recommends chunks and derives none.
  Prefer scope and capacity signals to time or effort budgets; an exhausted effort yields an honest partial report.
- `160d770a` (its owner-review class is left out; see Non-goals): local review before publication is decided under The
  sequence up to publication.

### The Owner-accepted stop

- What ends an Owner-accepted stop (the Owner, 2026-12-08). It survives the fixes approved in the ask it was given with
  and a base move after which the head would still land what the stop accepted; the session reports the movement at the
  merge ask and never asks again on movement alone. It ends when the session commits anything that ask did not cover, or
  the comparison shows a difference, a hand-resolved base merge included; the session then reports and asks once. A stop
  given in the ask that approves fixes means those fixes get no fresh read: that is the Owner accepting less, and the
  ask shows what the fixes would otherwise trigger. A finding that arrives later (from a hosted reviewer a project opted
  into, say) does not end the stop; it is verified and brought as its own dispositions ask. The record keeps the head
  and pass count the stop was given at as provenance and reads as accepted risk, never as a clean result. Where it is
  measured from (the Owner, 12:38 pm CT; reworded at 2:06 pm CT after the design review's finding 5): from the head its
  approved fixes were made at, as the performed response records it (`newTarget`); where the ask approved no fix, from
  the head it was accepted at. That starting point's diff base is the one the stop's ask stated, the accepted head's
  merge base with the base tip that ask observed, and nothing observes base again when the response is confirmed (the
  Owner, 7:09 and 8:51 pm CT; After the head moves, An accepted stop's base). Among the answers that failed first: the
  response's target takes it from the local base branch today (`confirmLocalReviewTarget`), so a stop given with a fix
  to a hand-resolved merge would end on its own fix; and the remote tip's merge base observed when the response is
  confirmed takes in a base move made after the Owner's approval (fix check rounds 3 and 4). This is the rule's one
  starting point that is not a read: only the session's response record says that head holds just the approved fixes,
  and the ask names that as part of the risk accepted. From there the rule under After the head moves applies: where the
  head would land what the stop accepted, the stop holds; any difference ends it and the session asks once; and a
  comparison that could not run is a retry. A stop accepts what was read, so content is what it needs witnessed, not who
  moved the head. What it covers for verification (2:06 pm CT, after finding 7): given with fixes, it accepts the
  criteria unconfirmed for those fixes as well as the fixes unread, in one stop with one record (After the head moves).
  At an unmoved head the same comparison decides, since base can remove accepted content there; `arc base drift`'s
  `movement: disjoint` no longer serves alone (`b6355673`). At zero passes (the Owner, 2:29 pm CT, after the design
  review's finding 8 and `local-review-default`'s): a stop may be given before any pass, whatever the obligation level,
  a `required` review included. It is always the Owner's explicit word at that head, recorded as accepted risk with no
  review run, and the session never skips a review by itself. Part of this exists today (fresh loop, finding 21): a work
  unit's standard-lane stop is honored at zero passes (`CompletedReviewPassCountSchema` admits zero and
  `resolveReviewPolicy` checks a bound terminus before it selects a source), and `code-review` lets an Errand's Owner
  accept a verified provider completion whose reviewed commit is unproved, while claiming no pass. What is new is the
  Errand whose first source cannot run, which has no stop today, and one rule for every vehicle; `bda801cf` asked for
  zero passes only at a `recommended` obligation. It differs from project routing, which may only raise an obligation
  (`applyProjectPromotion`): a setting lowers the floor for every change, and this accepts a risk for one head. Turned
  down: no zero-pass stop at `required`, leaving a reviewer made available as the only exit.

From the inbound entries:

- `df71b130`: an accepted stop bound to the exact vehicle, branch, base, head, review progress and rationale; only the
  Owner's explicit judgment accepts it; accepted risk stays distinct from a clean result. `bda801cf` extends it to zero
  passes for a `recommended` obligation; decided above for every level.
- `923cc4e6`, `885a69d7`: an accepted stop is the Owner's standing decision about a unit's review, and today it is
  built as direction bound to one subject and one lane. It is dropped when the Candidate advances
  (`consumeOwnerAcceptedTerminus`, replayed at `candidate-fix-pending`), so the fix it authorized destroys it; it is
  refused for the frontline lane ("owner-accepted terminus can be applied only to the standard lane"); and the stored
  boundary keeps `kind: owner-accepted` while `arc review pre-publication` reads `terminus: null` until `--lanes`
  supplies it again. An Errand's stop is per head: open pull request only, refused while a review request is pending,
  and any changed target needs a new offer, so it cannot be given in the turn that approves a fix (#759 drew a
  second metered pass that way). The ask: show the re-review a fix will trigger beside the dispositions; a stop given
  there binds through the approved fix's head movement, on an Errand as on a singleton, and is recorded as accepted
  risk, never as a clean result. The session may report that the head moved; it never revokes the stop, asks again or
  routes another metered pass on movement alone. The pass count a carried stop holds is provenance of the judgment,
  not authority over the new head (`readLaneProgressAcrossLineage`). The Owner's principle (2026-10-01): acceptance
  overrides routed review policy, above all on token spend. What ends a stop is decided above. Retires working-memory `438cc21a`.
- `20148486`: Owner acceptance has three instances of one shape: a review stop, a contribution's applicability, and a
  Candidate movement the CLI cannot prove (the `applicability-selection` transition). Applicability by head movement
  and the Candidate's removal take the second and third from the Errand and the singleton; `230c2f0b` would add a
  fourth. The entry asked for one primitive once the stop binds correctly. That is what remains: for an Errand and a
  singleton the stored selections go and the stop is the only acceptance, covering review and, when given with fixes,
  their criteria; a stack member keeps the other two until `delivery-rebuild-continuity`.
- `f0e57a7a`: verification has no accepted stop. Once a re-verification is pending, the only exit is an attestation of
  covering scope (`--scope focused|full` chooses what is supplied, never whether it applies). The ask: the Owner may
  discharge a pending re-verification, never the first attestation, bound to the exact subject it accepts, and without
  reusing the review stop's record, which carries lanes and a pass count. It is no remedy for a re-verification
  demanded over a wrong subject. Decided with the stop given with fixes, above: for an Errand and a singleton the
  pending re-verification state goes with the Candidate (`candidate-convergence-pending`), so what remains of this ask
  is that one stop and its one record. A stack member keeps the state until `delivery-rebuild-continuity`.
- `b6355673`: `run-errand` already holds an accepted stop when only the base moves and `arc base drift --json` reads
  the accepted head with `movement: disjoint`; a changed claim, pull request or head, or a new finding, voids it.
- `2b684c4c` (from `local-review-default`; the Owner, 1:43 pm CT there and 2:06 pm CT here; decided under Looks,
  findings and the ask): `arc review local cancel` ends a prepared local review that never ran as `terminal-failure`
  with `consumedPass: false`, and the policy driver blocks on that record before it reaches the terminus check, so it
  stops both another source and an accepted stop; only a new head clears it. `local-review-default`'s design review
  traced three things at `a6cb1bece0`. An attested `failed` result writes the same record (`local-attest-command.ts`),
  so the absence of a receipt cannot tell a cancel from a failed run, and a cancel needs a mark of its own on both
  store arms. A mark on the stored attempt does not reach a full-protection Errand, whose `arc review resolve -`
  request the session composes by hand (`bindReviewPolicyEvidence` returns the supplied attempt). A cancelled attempt
  that consumed a conditional next-pass approval cannot read as never run until that approval's fate is decided
  (`conditional-retry-contract.ts`). On the native store the ended outcome is how an execution ends: it prunes the
  in-flight record and releases a shared source (`hosts/local/in-flight-outcomes.ts`, `source-sweep-records.ts`), so a
  cancel keeps its ended record. A refused hosted request names the holding operation and its exit. Retires
  working-memory `fc589155`.

### Merge and after

- Landing alignment checks and completion notes run only when the landing differs from its plan (the Owner,
  2026-12-08): when the criteria walk recorded a deviation, a supersession or a deferral, or a fix made after
  publication changed a shipped outcome or added a deferral. Otherwise the archive is composed from the criteria marks
  and the pull request's description. Release notes are unchanged. `integrate-work-unit` calls the checks soft and
  completion notes "always present" today. Code requires the section too: `readiness-artifact-facts.ts` reports
  `missing-completion-notes`, and the checkpoint says they are verified before merge, so that fact changes with the
  text.
- The archive's place (the Owner, 2:29 pm CT, after the design review's finding 12). Under `archive.cadence:
  with-integration`, the default, the unit is archived before the merge and the checkpoint requires it
  (`readLifecycleSummary` wants `Shipped` and completed); under `manual` it wants `Integrating` and active, and the
  archive follows the merge. Both stand and `lifecycle-incomplete` keeps its meaning under each. Under
  `with-integration` no stop separates the two; under `manual` the archive keeps its own invocation after delivery
  closeout, as `integrate-work-unit` Step 11 has it (the sixth step's wording, the Owner, 3:56 pm CT, after the fresh
  loop's finding 22). Where state is kept off the branch, archiving writes to the store and does not move the head;
  where it is kept on the branch, see Carried to the spec.

From the inbound entries:

- `230c2f0b` (withdrawn; see Non-goals): `arc errand merge` binds `approvedTarget.headSha` exactly and `DEV-RULES.ARC`
  § Review-Increment Invariant allows no merge authority over a head that does not yet exist, so an approval given
  ahead is asked again after a conflict-free base merge. The ask: an explicit prior approval covers a later head
  inside a witnessed envelope: the only movement is a conflict-free base merge, the change's own diff against the
  new base equals the approved diff (`arc base drift`, `movement: disjoint`), review resolves clean or exempt with no
  new finding, and required checks are green. Anything else stops as now, and the carry is disclosed. It needs a
  typed scope on the merge verbs and amends an invariant's text, which is the Owner's to decide.

### What the CLI carries, and the text that remains

- One dispatch, carried by the CLI (the Owner, 2026-12-08; `2ee5a63e`, `b4c2a732`). Every review result names its
  continuation command and the workflows carry no dispatch tables. The Errand's text keeps only what differs for an
  Errand: no criteria, and its change gate.
- The remaining text is one text (the Owner, 2026-12-08; `1cfca760`): a little fuller than the strongest models
  need, with no per-model setting, since a model's own judgment of whether it needs detail is unreliable.
  Detail that applies only in some cases arrives from the CLI at the step or refusal that needs it.
  `workflow-eval-harness` judges a stripped version on more than one model tier.
- A size bound on the text this unit rewrites (the project manager's relay, 2:34 pm CT; #1477). The commit check
  `lint:arc:read-budget` holds each file over its 39,000-byte budget at its recorded size
  (`packages/arc-framework/read-budget.json`): `integrate-work-unit` 51,601 bytes, `adversarial-review` 49,041,
  `deliver-stack` 45,499, `run-errand` 44,860 and `generate-tasks` 43,188. A rewrite must leave each the same size or
  smaller, or raise its record with the Owner's yes. The spec says where each file this unit rewrites lands against the
  budget.

From the inbound entries:

- `b4c2a732`: four site commands with four vocabularies: `arc review resolve` (Errand), `arc review pre-publication`,
  the boundary's `nextAction`, and `arc review status --target` (stack member). Sort their differences into locus
  facts the CLI can carry and real policy differences.
- `d5bc5ad7`, second list (82 KB, needs CLI work first): every review result names its continuation as a command line
  with its input, or one driver walks the chain (22.3 KB of dispatch); one verb opens the singleton change request
  (8.9 KB plus 1.9 KB); one verb owns the design reaching reviewers; the checkpoint runs the reconcile and shows the
  host's review; the merge calls closeout and the archive; pre-publication sizes its own target; `respond` prints the
  fix commit message and returns the lane's earlier rejections; `arc review hosted await` returns the check state;
  checks and refusals in `arc attest` (a pending capture, missing member-close evidence, no merge gate at the head,
  an unmet or changed criterion) and in the verified-fix replay. For output: a short reading first, JSON behind a flag.
- `2ee5a63e`: `run-errand` § Ship (26.6 KB) repeats 25 of 47 state and action pairs and 13 of 17 commands and was read
  410 times in 16 sessions; the `arc review changeset resolve` dispatch is written five times; `DEV-RULES.PROJECT`
  § Hosted CI before verification attests could be a check in `arc attest`. Eight of ten working-memory entries are
  review workarounds.
- `6b83a3b1`: one durable operation reference drives fix, verify, persist and re-enter; the caller supplies judgments
  and verification evidence only. A concluded hosted pass on an older head stays inspectable and settleable against
  its own target.
- `d6c611ab`: a machine wait returns a handle with a deadline and progress; an Owner decision is a typed pause
  answered by reference, not by echoing the offer (`buildPrePublicationResumeCommand`'s `--resume` token).
- `5e92a50b`: `resolve` answers `create-change-request` and no verb performs it (three `resolve` calls, three
  `merge lock` calls and `gh pr create` by hand, about ten minutes). The verb takes a title file and a body file.
- `46bbfc5a`: a detached head once wrote an approved record with `errand: null`. The response path now refuses that
  before anything is proposed or persisted (`requireResponseErrand` throws `ErrandResponseContextError` when no active
  claim matches), so what remains is repair: no verb rebinds or withdraws an approved record written earlier.
- `5d1d57d6`, `35e0a2b8`: callers cannot compose the review-exempt route or the `standardReview` projection without
  reading source. Working-memory `27687548` holds the interim recipe; `review-request-contracts` `D4.4` is the fix.
- `cb1a25b2`, `995cf79a` (decided; see the decisions in Design): no code reads the exported
  `.arc/specs/<slug>/spec-<slug>.md`, but reviewers do. A local pass reviews a detached worktree with no ARC projection
  (`review-materialization.ts`); `exportWorkUnitSpec` writes the copy at attest and after a performed response and
  exports nothing for a layered design. `storage.track_design_docs: none` and the verb held as `d4111194` wait on this
  answer.
- `982cfcf5`: `bindConditionalPendingAdmission` consumes a next-pass authorization when it publishes the pending
  admission, before the run starts, so cancelling an unrun admission leaves spent permission. Decided under Looks,
  findings and the ask: it authorizes one replacement on the same terms.
- `1cfca760`, the detail question (decided; see the decisions in Design): one text a little fuller than the strongest
  models need (the Owner's lean), detail that arrives from the CLI at the step or refusal that needs it, or a setting.
  A model's own judgment of whether it needs detail is unreliable. `workflow-eval-harness` judges a stripped version on
  more than one model tier.

### ADR dispositions

One list for the decisions above. Each ADR file is written with the build, in the change that completes it.

- **A new ADR: the throughline.** What must hold, the sequence for one change, and who decides, with the alternatives
  turned down. It records these decisions: review, verification and merge bind to a head with no Candidate record for
  an Errand or a singleton, and no verification record, the head being bound by the CLI at the reads' launch and with
  the criteria marks; the verification report arrives in the publication ask; the criteria read runs by default and is
  not an offer; one ask per look that leaves something to decide, with the review terms shown once; every approved fix
  gets a fresh read; what ends a review lane, with each read counting its own findings; and what an Owner-accepted stop
  survives and covers, zero passes included. It also records that a partial Errand's push lands under the push
  interlock with no merge step. The ADR is this repository's internal rationale and is not installed
  (`DEV-RULES.PROJECT` § Audience Boundaries). The throughline's shipped home, which the cohort's closeout asks for, is
  adopter-facing text that stands alone; the spec places it, and `strategy-integration` is where integration doctrine
  already lives (design review, fresh loop, finding 23). It also records the rule for a moved head and what this unit
  decides under After the head moves, and displaces ADR-029's second item at a moved head (next entry).
- **An amendment to ADR-029** (the CLI, agent and human division). Its third item keeps finding-driven fixes and
  pass-ceiling overrides with the human. Three decisions change how that authority is exercised without moving it:
  fixes may be approved in advance, once per unit; the author check's findings take the in-scope path; and a lane that
  meets the bar ends with no ceiling ask, while the last allowed pass carries the choice in its own ask. The same dated
  amendment records D8.6's decision and its reason, and the hand-resolved merge's terms. Its second item does not stand
  as written. It gives the operating agent the bounded applicability and review-strength judgment ("select targeted
  verification, focused supplementation, or complete review"); at a moved head the rule gives the carry and the range
  to the CLI, makes a read mandatory on a refusal, and leaves another complete pass with the Owner. That alters the
  item, so the new ADR records the rule as displacing it at a moved head, and the amendment notes the displacement, as
  ADR-029's 2026-08-04 amendment did when ADR-031 displaced its fourth item. The item still governs a stack member
  until `delivery-rebuild-continuity`.
- **An amendment to ADR-034.** Its 2026-09-10 amendment has the disposition approval authorize a verification scope per
  fix, bound by a lineage attestation. No scope is approved per fix, and the attestation goes with the Candidate for an
  Errand and a singleton; the amendment notes that the new ADR displaces it there.
- **Covered by ADR-029** as it stands: the stop test, the step test for the agent, and one dispatch carried by the CLI,
  which its first item already assigns.
- **Covered by ADR-042** as it stands: the partial Errand's review keeps that ADR's sixth item, with the checkout
  marker owning the review's records.
- **Covered by ADR-036** as it stands: pass records, whose eleventh point already has the pass record carry each
  finding's origin; and the disposition rule for a plan, which changes what the session recommends and not who
  approves.
- **`none`, tactical:** two workflows split at publication; the slimmer criteria walk; the design reaching reviewers
  through the brief and `storage.track_design_docs` defaulting to `none`; alignment checks and completion notes only on
  a deviation; one counter shown; counting a cause's looks across approved fixes; the one text; one planning record per
  look; a cancelled review blocking nothing and keeping its approval; where the code pass runs for a project with only
  hosted sources; the pull request's run as the hosted witness; and the archive's place under each cadence.
- **`none`, meets no criterion:** the scope, the aim, the vocabulary, no new configuration axis, publication staying a
  stop, the composition with `autonomy-levels`, both boundary decisions, and the non-goals: the withdrawn
  merge-approval carry, hosted CI in place of the local new-head check, the owner-review record, dropping the frontline
  shapes, and a base reconcile between fix rounds.
- **Decided in another unit, which carries the disposition:** the review posture and local review by default; and the
  version boundary for stored review state, which `frontline-lane-removal` designs and disposes at its own readiness.
  This unit's use of that boundary is recorded in the new ADR (fresh loop, finding 24).

### Pass records

A phase of this unit's build. From the inbound entries:

- `86a2b659`, `d9aee54d`: a pass is one `review/adversarial-pass` record of its own shape, written by
  `arc review adversarial record` in one call at the disposition approval; the CLI derives artifact versions and the
  pass number. Measure its calls and time against appending to a file.
- One record per look (the Owner, 2:34 pm CT, after the design review's finding 17). A complete pass and each fix-check
  round are each written once, at their own disposition approval, and a round's record names the pass whose fixes it
  checks. The kind stays create-only (`registry.ts`); what a record cannot hold when it is written is carried to the
  spec (finding 18, with `26a42428`); `adversarial-review` § Pass record, which attaches a round's set to its pass's
  record, changes with it. Turned down: keeping one record per pass with later rounds in the unit's notes, which leaves
  a resuming session unable to take its history from the records (`bdcccc8f`); and delaying the record to successor
  launch, which leaves the last pass unwritten.
- From the design review's finding 4: `recordApprovedAdversarialPass` reads the checkout's `HEAD` and the stored
  artifact versions when it records, and `readArtifactVersions` requires one `work-item/spec`, which a layered design
  lacks. The record takes the head and the design parts from the launch that bound them (The head-bound model), a
  layered design's parts included.
- `11aa9224`: the record admits fix-check finding sets with rounds, each finding's origin, fold tags and the author's
  grounding corrections, or recording moves to successor launch; decided above as one record per look. Stored passes
  hold rounds inconsistently today.
- `438f2bfe`: a neutral render verb takes typed finding judgments and returns the report and evidence texts, reusing
  code review's renderer and none of its records.
- `bdcccc8f`: nothing lists or shows a stored pass, so a resuming session cannot take its history from the records.

### What each decision covers

Which cases each core decision designs here, leaves as it is today, leaves to the spec, or leaves to another unit. A
case in neither table is not claimed by this draft. "Here" is this draft's Design; "today" is shipped behavior,
unchanged; "spec" is a particular the spec pins, with a finding number where Carried to the spec holds its case; "the
rebuild" is `delivery-rebuild-continuity`.

By kind of change:

| Decision                             | Singleton | Full Errand | Partial Errand        | Stack member             |
| ------------------------------------ | --------- | ----------- | --------------------- | ------------------------ |
| Review bound to a head, no Candidate | here      | here        | here                  | today, until the rebuild |
| A moved head carried by content      | here      | here        | here                  | today, until the rebuild |
| An accepted stop that binds          | here      | here        | here                  | today, until the rebuild |
| One ask per look; the advance word   | here      | here        | here                  | here                     |
| Reads local, before publication      | here      | here        | here                  | the rebuild (`7e76ab20`) |
| A lane that ends by itself           | here      | here        | here                  | here                     |
| What witnesses verification          | here      | host checks | gates before the push | the rebuild              |

An Errand has no criteria, so its only read is the code pass. A partial Errand has no pull request, so nothing hosted
witnesses it.

By the other things that vary:

| Case                               | What applies                                        | Where                    |
| ---------------------------------- | --------------------------------------------------- | ------------------------ |
| A local review source              | the whole sequence                                  | here                     |
| Hosted sources only                | code pass on the pull request, with its own ask     | here; spec (16, 17)      |
| Code review off                    | no code pass, and the ask says so                   | `local-review-default`   |
| No reader can run                  | criteria read skipped with a note; a zero-pass stop | here                     |
| Commit stop `manual`               | each commit keeps its stop; no advance word         | today                    |
| Push stop `manual`                 | each push is the Owner's word                       | today                    |
| Archive with the merge, or by hand | the sixth step                                      | here; today              |
| Reopened with no task              | resumes at the reads; publication asked again       | here                     |
| Reopened with a task               | execution and verification, then the sequence       | today                    |
| A design amended after the reads   | which marks and reads it voids                      | spec (8)                 |
| A change reviewed in chunks        | the ask groups by chunk; the series driver          | `chunk-scope-binding`    |
| A unit mid-review when this lands  | redoes its review                                   | here                     |
| An older checkout, a newer record  | the version boundary                                | `frontline-lane-removal` |
| State kept on the branch           | the archive's commit; each record change's form     | spec                     |
| A rebase landing; a local driver   | not modeled: the rule's third limit                 | here                     |
| Base takes a change's own commits  | each starting point's base; the fourth limit        | here                     |
| Pull request retargeted mid-pass   | a hosted read refused; the fourth limit             | here                     |
| The stack as a whole               | its own continuation and stops                      | the rebuild              |

Grouping a chunked change's ask by chunk is designed here; the driver that runs a chunk series is
`chunk-scope-binding`'s. This repository keeps state off the branch, and the Design is written for that. A project that
keeps it on the branch is in scope, and its particulars are for the spec (Carried to the spec);
`frontline-lane-removal` lists that arm as an open point of its boundary.

### Carried to the spec

Deferred to the spec: seven findings of the fresh loop's pass (the Owner, 2026-12-08, 3:39 pm CT), one of its fix
check's first round, and the particulars that two repairs of the moved-head rule left (4:45 and 5:08 pm CT). Each is a
particular the spec pins with the code in hand, and each carries the reviewer's case as its test. The project loses
nothing by these: each is pinned at `create-spec`, this unit's next stage, before any task is written, and none moves
to another unit.

- **A design part changed after the reads, at a fixed head** (finding 8). Case: an amendment adds or supersedes a
  criterion with no code change. The launch records which design parts each read was given; the spec says which marks
  and which read a changed criterion voids and how a bounded re-read restores them. `validate-criteria` already
  identifies a criterion by a digest of its text.
- **What the stored disposition set holds where no verification scope is approved** (finding 12).
  `disposition-records.ts` requires `proposedVerification` and `fix-authorization.ts` copies it into the approval. The
  spec says what the record holds for a singleton and an Errand, and how a reader tells that from a stack member's
  approved scope.
- **A hosted-only project after its first hosted pass** (finding 16). Case: an unpushed, hand-resolved base merge.
  `review-source-eligibility.ts` requires `delegated-agent` for a delta check, so that head has no reader before the
  push. The spec says what that project is offered for that head and when it pushes.
- **What a hosted reader is given** (finding 17). `hosted/codex.ts` posts `@codex review` and `hosted/request.ts`
  carries no design. The spec says what reaches a hosted reader and what that discloses.
- **What a pass record cannot hold when it is written** (finding 18). Case: the last approved repair, which has no
  successor round, and a successor approval left unused or withdrawn. The spec says which facts belong to the approval
  and where the response-performance check, the author's grounding corrections and the consumption of a next-pass
  approval are read. A further case (`26a42428`): a loop's stop reason is known only after its last look's record is
  written, as when this unit's fresh loop ended Owner-accepted after its pass record existed. The spec says where a
  loop's stop reason is kept.
- **What identifies a look** (finding 19). `adversarial-record-command.ts` takes the next global number for the
  activity, a repeated call after a lost reply takes the one after it, and a fresh loop has its own pass 1. The spec
  defines the identity of an admitted look, what a repeated call returns, and which identity a round names. It also says
  how a record names its loop (`bfd12b39`): the request's `pass: { number, cap }` is a pass's place in its loop, while
  the stored key counts every pass of the activity (`nextPassNumber`), and nothing in the request or the record names
  the loop. One record was written as 2 of 2 where 1 of 2 was meant, and a create-only record cannot be corrected.
- **The hosted-request owner index at teardown** (finding 25). Case: a request replayed after teardown.
  `readDurableHostedRequestReplay` returns `ambiguous-delivery` for an admitted entry whose operation is gone and
  `null` where no entry exists. The spec says when replay protection ends and who keeps or deletes the entry.
- **Where a starting point's pair is recorded, and the rule's acceptance cases** (the rule under After the head moves).
  A look's target stores `diffBaseSha` and `headSha` today; the spec says how admission of a local read records the
  observed remote tip's merge base there. It says likewise where a hosted read's two observed base tips, the pull
  request's base at each, and an accepted stop's stated pair are recorded. The acceptance cases are the probe's 40
  histories and the four fix-check rounds' histories, each with its expected outcome under this rule (fix check round 2,
  finding 7): `K1` carries; `chain` is read for its last fix and is not shown the earlier loss; the five merge cases of
  the second limit carry; a kept conflict and a restored path settle on the second comparison; a base that lags locally
  settles on the observed base; round 2's rebase history and round 3's unchanged one carry, and round 3's fixed one is
  read for `A fix` (fix check round 4, finding 5); the local-driver history carries, the host's landing being the third
  limit's; and the partial push's window history lands, as the stated race. The histories of the question decided
  between 7:09 and 8:51 pm CT have these expected outcomes. For a stop: `accepted-stop-base-move` is read for `D
  required`, which ends the stop; round 3's lagging-local control carries; a hand-resolved merge made after the ask is
  read for its conflicted path, which ends the stop; a zero-pass stop under the same base move is read for `D required`;
  and a stop offered after a refused hosted pass takes the merge base its ask observes, whatever read stands, and holds
  at its own head, both where the head has since taken a hand-resolved base merge and where base took the change's first
  commit and revised its path; it ends when base later takes and removes a path the stop accepted, and carries where
  base had taken that commit before the ask, as the first limit; and at a head with two merge bases no stop is offered
  until base is merged in. For a hosted read, each of these is refused as a starting point:
  `hosted-moved-base-previous-read`, where the earlier read then stands and `A correction` is read; `hosted-pair` where
  its completion is observed before the rewind; a base that takes a commit during the pass, whether or not it later
  removes it; a head that adds a path and removes it while base takes the adding commit; a rewound base whose tip does
  not descend from the request's, whether or not the rewind involves the change's commits; and a pull request retargeted
  during the pass and left so, including one retargeted after the head is confirmed and before the receipt is observed.
  A head with two merge bases is refused at the request with no pass spent, and where two first appear at completion the
  read gives no coverage; so does a base replaced by an unrelated one, and a base branch deleted and recreated behind
  its tip. A base that only advances by an unrelated commit during the pass is a starting point with nothing unread
  credited, and so is a stack member's read admitted on its predecessor's branch, where that branch does not move, while
  the configured base takes that predecessor's commits; admitted on the configured base, or where the predecessor's
  branch advances, the same landing refuses it. `hosted-move-and-return`, `hosted-pair` after its rewind, a rewind
  followed by an advance, a retarget and return, a reader that began before its request while base took the adding
  commit in between, and a reader that began on another base before the pull request was retargeted and requested are
  starting points with unread content credited, as the fourth limit.
- **State kept on the branch** (fix check, finding 12; the Owner, 4:45 pm CT: in scope, for the spec). Case: under
  `archive.cadence: with-integration` the archive is then a commit in the pull request, made after the reads, so it
  moves the head (`runArchive` takes its store path only for off-branch state). The spec says how that head is carried
  and approved, and what each record change and the version boundary look like there.
- **Reading the last local review at the landing asks** (`9fb29599`, from `review-evaluator-isolation`; the Owner, 9:03
  pm CT). The publication ask and an Errand's landing ask read the disclosure line from the receipt of the last local
  look recorded for the change (The sequence up to publication). The spec names the record that read uses under the
  head-bound model, and its three other renderings. The read must not rest on five paths that fail at those stops today,
  as that unit traced them at `fc3d5274b3`; only the functions' presence was confirmed here. At a work unit's
  publication stop the checkout can hold a staged review copy (`exportWorkUnitSpec`), and the commands that derive their
  target from the checkout refuse it (`deriveFromCheckout`). `arc review pre-publication` answers an unchanged ready
  Candidate from the saved boundary without composing (`readAdvancedPrePublicationReentry`).
  `readLaneProgressAcrossLineage` returns the current head's attempts. With state stored off-branch,
  `inheritedCandidateOwner` drops a superseded Candidate's attempts whose outcome is `findings`, `partial` or
  `ambiguous-delivery`, so the owners `readReviewLaneHistory` returns can omit the last local result. And on the
  repository-backed path a clone with no repository identity record reads empty progress (`readRepositoryIdentity`,
  `readResolvedLane`), so an Errand left `awaiting-merge` and resumed on another machine reads as having no local
  review.

### Measures

From the inbound entries:

- `dc028077`: the acceptance cases: a settled singleton, a completion-only residual, an operational-record write, an
  admitted disjoint base advance, a substantive residual, an interrupted continuation. The settled path reaches one
  final exact-head approval. One landing ran 96 minutes 50 seconds from a clean pass to merge with unchanged sources.
- `565d2303`, `d6c611ab`: per landing, from transcripts: Owner asks by kind, machine wait apart from attended time,
  commands and repeats, output size, head changes after review, full against partial passes. Where a landing's results
  already know a merge approval asked again or an overlapping reconcile, they report it, so the count is copied and not
  reconstructed.

---

## Scope

- Verification, preparation, integration and archive for a work unit; the Errand's review and merge path under both
  protection modes; the review methods they reach; the CLI results those steps consume.

## Non-goals

- Replacing the merge-safety core.
- Autonomy levels, the grant, and executor assignment (`autonomy-levels`, `execution-delegation-doctrine`).
- Stack mechanics (`delivery-rebuild-continuity`'s re-scope starts from this draft's delivery boundary) and the size
  bound on a work unit (`decomposition-doctrine`).
- How slimmer workflow text is authored (`composable-workflows`) and the CLI-wide output contract
  (`cli-output-contract`); this draft states what the review commands' results must carry.
- A merge approval that carries to a later head (`230c2f0b`). Agreed and then withdrawn by the Owner on 2026-12-08. An
  approval already binds the head and the target ref, not a base object, and disjoint base movement needs no reconcile
  commit (`strategy-integration` § Terminal Integration Authority); this repository's ruleset does not require a
  current base. The carry would help only where a base update makes a new head, it would amend `DEV-RULES.ARC` §
  Review-Increment Invariant, and its witness does not exist: an accepted contribution proof (`tree-equality` or
  `mechanical-reapply` from `proveGitDeliveryContribution`) shows the change's own diff is unchanged, but nothing shows
  that only a clean base move happened. `applicability-by-head-movement` reproduced a session commit resolved to base's
  side that still reports `mechanical-reapply`, and two clean base merges that report `contribution-diverged`. That
  needs facts about the range, and the nearest shipped proof, `proveReviewDeltaRange`, proves the opposite shape. Until
  it returns, a merge approval already given is asked again after a base update that makes a new head. Reopen when a
  project's host requires a current base, which `host-policy-evidence`'s host read reports, or when merge approvals
  asked again after a base update recur. `project-manager.ARC`'s integration timings count these per landing from this
  unit's landing on, and go to the Owner after the first five landings and whenever a count reaches three; the
  threshold is the Owner's read (agreed with the project manager, 3:50 pm CT).
- Hosted CI standing in for the local new-head check (`7d37c13d`; the Owner, 2:34 pm CT). After an overlapping
  reconcile the same tree is verified by host CI and by `arc check new-head --from <pre-merge head>`. No seam accepts
  host evidence: pass keys include runtime fingerprints and host jobs are coarser than check IDs. Accepting it changes
  who attests and amends the named local command in `DEV-RULES.ARC` § Review-Increment Invariant. Until it returns, an
  overlapping reconcile costs that second run's minutes. Reopen when overlapping reconciles prove common enough for the
  second run to matter. The same timings count the reconciles where both ran on one tree, with the second run's
  minutes.
- An owner-review obligation (`160d770a`; the Owner, 2:34 pm CT): an opt-in, revision-bound record of "I read this
  diff", lapsing when the head moves and separate from merge approval. Nothing in this unit's stated problem asks for
  it, and until that unit plans it the project has no record of the Owner's own read of a diff, as now. Its home is
  `autonomy-levels`, whose inbound list holds it in scope (`c2ed5f9f`, beside `c15b2509`; the Owner, 3:47 pm CT,
  through the project manager). The class extends this unit's routing reasons and obligations, so the seam is agreed
  with that unit when it plans.
- Dropping the frontline shapes from the stored review schemas (`dc02b5e4`, from `local-review-default`). It is
  `frontline-lane-removal`'s, which deletes the lane's record shapes behind its version boundary and holds that in
  scope. Nothing of it is this unit's.
- A typed base reconcile between fix rounds (`7facc33a`; the Owner, 2:57 pm CT). It would merge base between rounds,
  through the same planner, so the next complete pass reads the resolution. No early base mutation is authorized today,
  and how often overlapping drift arrives between rounds is not measured. Until it returns, overlapping drift that
  arrives between rounds is read after the fixes, at the next read or pass. Reopen when it proves common. The same
  timings count overlapping base merges that arrive between two fix rounds of one review.

## Boundary (decided by the Owner, 2026-12-08)

The design crosses this project's size marks whichever way it is counted. Removing the frontline lane alone touches 37
source files named for it (about 4,500 lines) and about 8,500 lines of tests; the Candidate record is about 5,600
lines of source referenced from 110 files; the text moves are 65 KB cut and 82 KB that waits on CLI work. One spec for
all of it would pass 1,500 lines.

The seams are not equally separate. Three parts are decided, land independently, and do not wait on the open items:

- **The guidance cut.** 65 KB of review text that a command or another passage already states is removed, and the
  doctrine's home is settled (`d5bc5ad7`, `bb743704`).
- **Applicability by head movement.** ADR-029's division restored on today's machinery: no applicability ask after
  the session's own commits, and the agent's read of a bounded overlap with base movement.
- **Local review by default.** `delegated-agent` as the shipped default, hosted review opt-in, and the frontline lane
  removed.

The rest is one coupled design and stays whole in this unit: the head-bound model for the Errand and the singleton
with its records and accepted stop, the single ask per look, and the driver that carries both, with the pass-record
verbs as a phase of it. Its open items sit here, so cutting it further now would cut before the cuts are real.

Decided (the Owner, 2026-12-08): the three parts are extracted as their own work units, the coupled design stays here,
and the throughline is the contract the cohort's members share. Its text stays in this draft; the cohort's record
names it and who consumes it, since a cohort record carries coordination and points at design. One work unit with a
Delivery Plan was the alternative; no single review can hold the whole change.

`applicability-by-head-movement` did not stay cut out. The Owner narrowed and retired it the same day (12:54 pm CT),
after its design review showed that its first design misread the contribution proof and that this unit deletes the
records its interim build would have changed. Its rule is under After the head moves.

Names (agreed by the Owner, 2026-12-08): cohort `review-right-sizing`; members `review-guidance-cut`,
`applicability-by-head-movement` and `local-review-default`; this unit keeps its slug. The cohort cannot take this
unit's slug: the cut refuses a cohort named for its origin (`checkDecomposeNames`, `cohort-origin-name`), and a
rename does not free the name, because a slug lookup resolves a former slug to the renamed unit
(`preferredNameTrees`) and both the cut's cohort check (`checkNamespaceName`) and a rename's admission
(`checkCreationAdmission`) refuse a name a live unit holds, current or former. The existing cohort
`review-protocol-alignment` is not the home: its Purpose is reconciling surfaces with the hosted-review protocol.

### The second read (the Owner, 2026-12-08, 12:27 pm CT)

What remains still crosses the size marks: a forecast of 10,000 to 20,000 changed lines, and a spec past 1,500 lines.
Known inputs: four workflows of 1,880 lines rewritten in both copies, and the integration scripts (7,842 lines in 17
files) reworked. Unknown until the spec traces it: how many of the 744 test files that mention the Candidate change
when the singleton stops using it. The Candidate record's own lines are not deleted here; they go when
`delivery-rebuild-continuity` moves the stack.

The seams offered were three: the head-bound model, the landing sequence, and planning pass records. The Owner decided
it stays one work unit ("yes, agreed", to keeping it whole, built and reviewed in three chunks in that order, with no
new members). The reason one review can hold it: the review is chunked along those three parts; the model and the
sequence both rewrite the same four workflows, so two units would edit them one after the other; and each further unit
costs the Owner attention now against a size risk that is a forecast. If the spec shows the model part alone far larger
than forecast, the cut returns to the Owner with measured numbers.

## Delivery Boundary (for `delivery-rebuild-continuity`'s re-scope)

- A stack member is reviewed under the same rules as any change: a fresh read bound to its head, one ask per look, and
  the rule for a moved head (After the head moves). Nothing in review is specific to a stack. Until the rebuild, a
  moved member keeps its applicability stop and records its selection through `arc candidate applicability resolve`,
  which stays for it.
- The question of which base a starting point takes is on a stack's ordinary path, so the re-scope waits until its
  answer has had its check (the Owner, 6:28 pm CT, on the project manager's input). It was decided between 7:09 and 8:51
  pm CT (After the head moves, An accepted stop's base and A hosted read's base) and checked three times, the rounds
  ending at the Owner's word (The check on those answers). The Owner released the hold at 9:04 pm CT (to the project
  manager): the re-scope takes up the hosted-read and stop parts last, after this unit's spec has had its first review.
  The rebuild inherits the rule and not a reading of the stack: a hosted read's three conditions apply to whichever base
  the member's request was admitted against, and admission accepts the configured base or the member's own
  (`resolveHostedProgressContext`); a stop keeps the merge base its ask observed. Which base a member is admitted on,
  when a landing moves or retargets it (the shipped `teardown-member` retargets an open terminal request to the
  protected base and then deletes the member branch, as `deliver-stack` describes it), and how often the two stops fall
  on a stack and what they cost there have no answer here and stay the rebuild's.
- The stack keeps the Candidate record until that unit rebuilds it on the head-bound model; the record is deleted
  then. What the rebuild must replace is narrow: an identity threaded through publication and the terminal claim, the
  recognized head, and the acknowledgement a member's review fix appends. Whether a member's fix propagation needs
  more is unread (`review-fix-continuation.ts`, `suffix-rematerialization.ts`).
- Deleting the Candidate record changes a stored shape. The rebuild does it behind the same version boundary this unit
  uses, `frontline-lane-removal`'s (The head-bound model).
- Five inbound entries move to that unit with this boundary: `b082df4c`, `fc876e9d`, `efacf5ba`, `34b2d81e`,
  `1042abaa`. Its present scope text excludes review-fix authorization and review scope, so two of them need its
  re-scope to admit them. A sixth was routed there on 2026-12-08 (the Owner, 4:49 pm CT): `c0af2980`, a stack member's
  review held open on an Owner-directed additional pass (After the head moves).
- How a design reaches a stack member's reviewers follows `cb1a25b2`'s answer here: through the brief, with no review
  copy on any member.

## Coordination

- `review-request-contracts` sequenced its `D4` last as the part most exposed if request contracts collapse here;
  `35e0a2b8` is another instance of its `D4.4`.
- `applicability-by-head-movement` retired on 2026-12-08 (the Owner, 12:54 pm CT); its rule, its code read and its
  inbound entries are under After the head moves, and nothing here cites its draft. The hand-resolved merge rule lands
  as an Errand through `guidance.ARC`, which owns edits to `DEV-RULES.ARC` until `naming-conventions` activates.
  `review-activity-contracts`' statement that head movement does not by itself void prior coverage (the integration
  part of its `D7.4`) and the fourth item of its regression (`D7.6`) land here.
- A prior attempt retained across a head move (`applicability: "retain-prior-attempt"`) can discharge a review lane
  today (`projectHostedReservationDischarge`), so removing the applicability ask changes how a lane closes under
  `full-final` (What ends a review lane).
- `review-source-authority` keeps the host's native-review blockers (`a1ad620a`, `6b2e3859`, `3338762c`); the
  Owner-accepted stop itself is designed here.
- `git-read-reuse` re-checks its third phase against this draft: name any read whose freshness the design depends on.
  Its measured repeats on the Candidate readers, and what its review learned about reusing such reads, came here as
  `30b7936f` when the Owner cut those readers from its scope (2026-12-08).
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
- Build timing (the Owner, 2026-12-08, 12:50 pm CT, to the project manager): "RORS's build timing is as soon as it's
  ready and deps cleared". For the spec: whether the first chunk, the head-bound model, can build while
  `frontline-lane-removal` builds, with only this unit's landing waiting for that one's. It depends on whether this
  chunk's files collide with the lane's removal and on that unit's version boundary, which this unit's record changes
  need, and it decides whether the applicability stops end near that landing or well after it.
- `review-evaluator-isolation` lands ahead of `local-review-default`'s default change, or with it. It builds none of the
  stage verbs that replace per-round review scripts: its entry `84e06486` went to `chunk-scope-binding`'s inbound list
  as a hold (the Owner, 2:31 pm CT, in that unit's session), to sit beside `f5b2bdc9` as one chunk-series driver built
  to this unit's continuation shape. This unit's dispatch stops at the lane's own steps and takes none of those verbs.
  Where this draft says the CLI launches both reads, it means the lane's admission step, where the head and the design
  parts are bound, and not a verb that runs an evaluator. That unit changes no lane reading (the Owner, 3:12 pm CT, in
  that unit's session). Its design has a local result arrive with one rendered disclosure line, which this unit's
  findings ask shows, and has `arc review local attest` refuse a run whose evaluator received the author's reasoning, as
  a typed stop the session takes to the Owner as accept or rerun. Nothing is written or cancelled on that refusal, so
  the cancel mark is not involved. A void of a run that counted is the lane's existing Owner-directed additional
  complete pass (`code-review` § Convergence); what holds a review open on that decision is designed here (`9021e687`,
  `5d49a058`). That unit puts the rendered line on every command that returns one local review's result (`arc review
  local attest`, `arc review local resume`, `arc review reduce`), read from that review's receipt, and adds it neither
  to `arc review pre-publication`'s publish-ready result nor to `arc review lane read` (the Owner, 8:57 pm CT, in that
  unit's session, as its session relayed it, replacing what it relayed at 8:06 and 8:33 pm CT). So this unit reads the
  line itself at the publication ask and at an Errand's landing ask (`9fb29599`; The sequence up to publication). This
  unit's asks carry one new stop and one new line, and the two units meet at the review's receipt.
- This unit's build rewrites `DEV-RULES.PROJECT` § Hosted CI before verification attests (The head-bound model). While
  `guidance.ARC` owns edits to the rule files, that edit goes through the project manager.

## Inbound Sort (confirmed by the Owner, 2026-12-08)

All 68 entries, read in full and sorted against the throughline. `fold` means this design answers the entry. No entry
is dismissed: none is fully resolved in the current tree, and the two expected to be moot after the storage flip are
not, because review operation, outcome and evidence records still live in the Git common directory. A folded entry
stays in the inbound list until the draft carries its substance; the list empties at the pass that makes the draft
ready. Groups are the seams the boundary decision will weigh. The last column of each folded row names the section that
now holds the entry's substance; it was rewritten after shaping on 2026-12-08, and the sort itself stands as confirmed.

**The throughline and its measures**

| Entry      | Outcome | Where its substance sits                                                                   |
| ---------- | ------- | ------------------------------------------------------------------------------------------ |
| `1cfca760` | fold    | Throughline; What the CLI carries                                                          |
| `dc028077` | fold    | Throughline; Measures                                                                      |
| `565d2303` | fold    | Measures                                                                                   |
| `160d770a` | fold    | Non-goals; The sequence up to publication                                                  |

**One head-bound model, applicability and records**

| Entry      | Outcome | Where its substance sits                                                                   |
| ---------- | ------- | ------------------------------------------------------------------------------------------ |
| `62d67220` | fold    | After the head moves                                                                       |
| `b838cc68` | fold    | The head-bound model                                                                       |
| `0ec3c87a` | fold    | After the head moves                                                                       |
| `ac017017` | fold    | After the head moves                                                                       |
| `cb00f1db` | fold    | After the head moves                                                                       |
| `2d185d57` | fold    | After the head moves                                                                       |
| `32793de1` | fold    | The head-bound model                                                                       |
| `b6355673` | fold    | The Owner-accepted stop                                                                    |
| `df71b130` | fold    | The Owner-accepted stop                                                                    |
| `30d46b61` | fold    | The head-bound model                                                                       |
| `3f6e71a0` | fold    | The head-bound model                                                                       |
| `44d27cc6` | fold    | The head-bound model                                                                       |
| `f56a55af` | fold    | The head-bound model                                                                       |
| `2093f48b` | fold    | The head-bound model                                                                       |
| `30b7936f` | fold    | The head-bound model                                                                       |
| `cd677b05` | fold    | The head-bound model                                                                       |
| `7facc33a` | fold    | Non-goals                                                                                  |
| `7d37c13d` | fold    | Non-goals                                                                                  |
| `0151bc32` | fold    | The head-bound model                                                                       |
| `914da12d` | fold    | The head-bound model                                                                       |
| `0811a49e` | fold    | Stale responses retire by rule; the frontline lane it names is removed.                    |

**Looks, findings and the ask**

| Entry      | Outcome | Where its substance sits                                                                   |
| ---------- | ------- | ------------------------------------------------------------------------------------------ |
| `0c9a1d94` | fold    | Looks, findings and the ask                                                                |
| `85478006` | fold    | Looks, findings and the ask                                                                |
| `16043aec` | fold    | Looks, findings and the ask                                                                |
| `0f143119` | fold    | Looks, findings and the ask                                                                |
| `8a307cd4` | fold    | Looks, findings and the ask                                                                |
| `1b34b29e` | fold    | Looks, findings and the ask                                                                |
| `9d4c9076` | fold    | Looks, findings and the ask                                                                |
| `76e6fd86` | fold    | Looks, findings and the ask                                                                |
| `56906d2a` | fold    | Looks, findings and the ask                                                                |
| `b572603d` | fold    | Looks, findings and the ask                                                                |
| `a86947b2` | fold    | Looks, findings and the ask                                                                |
| `767b88d8` | fold    | Looks, findings and the ask                                                                |
| `bda801cf` | fold    | Looks, findings and the ask                                                                |
| `cac81d52` | fold    | Looks, findings and the ask                                                                |
| `a06df87c` | fold    | Looks, findings and the ask                                                                |

**What the CLI carries**

| Entry      | Outcome | Where its substance sits                                                                   |
| ---------- | ------- | ------------------------------------------------------------------------------------------ |
| `b4c2a732` | fold    | What the CLI carries, and the text that remains                                            |
| `6b83a3b1` | fold    | What the CLI carries, and the text that remains                                            |
| `d6c611ab` | fold    | What the CLI carries, and the text that remains                                            |
| `5e92a50b` | fold    | What the CLI carries, and the text that remains                                            |
| `46bbfc5a` | fold    | What the CLI carries, and the text that remains                                            |
| `5d1d57d6` | fold    | What the CLI carries, and the text that remains                                            |
| `35e0a2b8` | fold    | What the CLI carries, and the text that remains                                            |
| `d5bc5ad7` | fold    | What the CLI carries, and the text that remains                                            |
| `2ee5a63e` | fold    | What the CLI carries, and the text that remains                                            |
| `cb1a25b2` | fold    | What the CLI carries, and the text that remains                                            |
| `995cf79a` | fold    | What the CLI carries, and the text that remains                                            |
| `70ed5312` | fold    | The frontline run it names is removed with the lane.                                       |
| `982cfcf5` | fold    | What the CLI carries, and the text that remains                                            |

**Pass records and the doctrine's home**

| Entry      | Outcome | Where its substance sits                                                                   |
| ---------- | ------- | ------------------------------------------------------------------------------------------ |
| `86a2b659` | fold    | Pass records                                                                               |
| `d9aee54d` | fold    | Pass records                                                                               |
| `438f2bfe` | fold    | Pass records                                                                               |
| `11aa9224` | fold    | Pass records                                                                               |
| `bdcccc8f` | fold    | Pass records                                                                               |
| `bb743704` | fold    | Boundary                                                                                   |
| `b91d0368` | fold    | Corrects `bb743704`: the pass model is in `review-model`; a strategy carries rationale.    |

**Routed out, or waiting to be**

| Entry      | Outcome                    | Reason                                                                |
| ---------- | -------------------------- | --------------------------------------------------------------------- |
| `1d2e3836` | moved to its new home      | `host-policy-evidence`, Direction: the required-check read.           |
| `e7486ae8` | moved, deferred Errand     | A directory rename, after the cuts shrink the module.                 |
| `b082df4c` | moved to the stack's unit  | Stack member admission; its review rule (size every read) folds here. |
| `fc876e9d` | moved to the stack's unit  | Stack review-fix admission; a fix's range is read, not path-matched.  |
| `efacf5ba` | moved to the stack's unit  | The stack's correction loop; the singleton form is `6b83a3b1`.        |
| `34b2d81e` | moved to the stack's unit  | The delivery continuation's stops.                                    |
| `1042abaa` | moved to the stack's unit  | Its bound-delivery ordering; the singleton half is answered.          |
| `5796e031` | moved to the doctrine      | When a Delivery Plan is warranted is `decomposition-doctrine`'s.      |
| `3338762c` | moved to source authority  | A provider's stale review blocks only where a hosted reviewer runs.   |

**Taken from `review-source-authority`**

| Entry      | Outcome | Where its substance sits                                                                   |
| ---------- | ------- | ------------------------------------------------------------------------------------------ |
| `923cc4e6` | fold    | The Owner-accepted stop                                                                    |
| `885a69d7` | fold    | The Owner-accepted stop                                                                    |
| `20148486` | fold    | The Owner-accepted stop                                                                    |
| `f0e57a7a` | fold    | The Owner-accepted stop                                                                    |
| `230c2f0b` | fold    | Non-goals                                                                                  |

The five stack entries went to `delivery-rebuild-continuity` with this draft's delivery boundary, and a pointer entry
there (`ffb58c84`) starts its re-scope from it; its present scope text excludes two of them, which the re-scope must
admit. `5796e031` went to `decomposition-doctrine`. Both units are paused. `3338762c` went to
`review-source-authority`, beside its two host-blocker entries (`a1ad620a`, `6b2e3859`): a provider's
`CHANGES_REQUESTED` review arises only where a hosted reviewer is used, which that unit owns. `cd677b05` arrived
after the sort was confirmed and is folded beside `30b7936f`.

Five entries came from `review-source-authority`'s inbound list and are folded: the accepted stop this unit absorbs
(`923cc4e6`, `885a69d7`, `20148486`, `f0e57a7a`) and a merge approval carried to a later head (`230c2f0b`), which is
now a non-goal. The inbound list is empty; Design holds each entry's substance, by subject. `c968060e` arrived after
the sort (2026-12-08, from `local-review-default`) and is folded under The head-bound model. `86c2932a` arrived the
same day from `store-cross-call-sharing` and is folded there too. `dc02b5e4` arrived at 2:29 pm CT from
`local-review-default` and is `frontline-lane-removal`'s (Non-goals). `9021e687` (3:58 pm CT) and `5d49a058` (4:13 pm
CT) arrived from `review-evaluator-isolation` and are folded under After the head moves; the second's stack-member part
went to `delivery-rebuild-continuity` as `c0af2980`. `28907845` and `be708447` (4:48 and 4:54 pm CT, from the project
manager) and `8a9f78da` (4:49 pm CT, from `review-evaluator-isolation`) are folded under Looks, findings and the ask.
`2b684c4c` arrived the same day from that unit (the Owner, 1:43 pm CT there, confirmed here at 2:06 pm CT) and is
folded under The Owner-accepted stop.

The owner-review class in `160d770a` is left out as a non-goal (the Owner, 2:34 pm CT).

### At `create-spec`'s entry (confirmed by the Owner, 2026-12-08, 7:09 pm CT)

The inbound entry and the three personal captures that named this unit when the spec stage opened, and two entries
routed here during it. `83f64a26` and `86f00399` were routed after the spec's first review and folded at the
split. No entry stays held.

| Entry      | Outcome                 | Where its substance sits, or the reason                                |
| ---------- | ----------------------- | ---------------------------------------------------------------------- |
| `26a42428` | fold                    | Carried to the spec, What a pass record cannot hold when it is written |
| `bfd12b39` | fold                    | Carried to the spec, What identifies a look                            |
| `600cd5ae` | fold, own-work coverage | After the head moves: both stored selections go                        |
| `34a93ee9` | deferred Errand capture | Errand-shaped on all four record questions; personal inbox             |
| `037c7786` | fold (8:51 pm CT)       | The sequence up to publication: an open review holds on an empty list  |
| `9fb29599` | fold (9:03 pm CT)       | The sequence up to publication: the landing asks read the line         |
| `83f64a26` | fold (12-09 7:31 am CT) | The spec, Testing: suites this unit rewrites re-derive time limits     |
| `86f00399` | fold (12-09 7:39 am CT) | The spec, D2.5: findings shown by stable identity, looks qualified     |

## Provenance

The July capture's "do not start concurrent with the live review-protocol stack" non-goal is dropped: the design half
was moved ahead of that chain on 2026-11-25 (`1cfca760`). Its scale note, that the concern is plausibly larger than
one work unit, is carried in Grooming Status as the boundary question. Its reference to a provisional
`retrospective-right-sizing` wrapper is dropped as no longer bearing on this unit's start.

---
