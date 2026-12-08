# Draft: local-review-default

- **Origin:** [internal] — extracted from `review-orchestration-right-sizing` on 2026-12-08, by the Owner's boundary
  decision recorded in that unit's draft.
- **Purpose:** Make local review through `delegated-agent` the shipped default, make hosted review an opt-in, and
  remove the frontline lane.
- **State:** Draft — maturing (2026-12-08). The direction is decided; what replaces the lane's slot and how the removal
  lands are open.
- **Created:** 2026-12-08

---

## Grooming Status

- **Readiness:** maturing.
- **Depth and Class:** `high`; `Heavy` confirmed on both triggers at this unit's entry read (2026-12-08). A design is
  owed before work can start (the switch, stored records, the withdrawal, the posture's skip), and the lane's surface
  needs a substantial map (Entry Read, Size). It composes and cuts existing pieces, so not `Novel`.
- **Boundary fit:** `stays one WU`, decided by the Owner above the project's size marks (2026-12-08). The files
  deleted whole pass the 10,000-line mark on their own; the reason one review can hold the change is that much of it
  is whole-file deletion and the review is chunked. Cutting the lane's removal into its own unit was the alternative
  (Entry Read, Seams). The cost accepted: the default, a small change, lands with the removal and not ahead of it.
- **Resolved (2026-12-08):** local review by default, hosted review as an opt-in, and the frontline lane's removal
  (the Owner: "frontline removal = decided, not a lean any longer"). Resolved in this unit's pass, the same day, each
  under Decisions:
    - Nothing takes the lane's place now.
    - No migration and no notice for an existing config.
    - Code review gets no skip of its own.
    - `review-evaluator-isolation` is not absorbed.
    - This repository's setting changes in a change of its own.
    - Stored frontline records are deleted, with no reader kept for them.
    - A cancelled local review that never ran reads as a run that never happened (`2b684c4c`).
    - A changed source list never strands a review in flight.
    - The off value turns code review off for an Errand as for a work unit.
    - The end-to-end walk ran in planning, on disposable projects; both halves reached a settled lane (The Walk).
    - The default's reach is stated as it is: work units, and Errands under full protection.
- **Open:**
    - What the removal does with frontline-era values inside standard-lane records, which the walk showed every
      standard review carries (The Walk, What the removal must reach).
    - What the clearing of stored frontline records removes, and when it runs against reviews in flight (`0811a49e`).
    - Whether `review-evaluator-isolation` is waited for or lands with the shipped default; decided with the
      before-or-after-prerelease call.
- **Next:** the design for stored records.

## Entry Read (2026-12-08)

What this unit's first pass measured and traced. Items under Leads come from delegated lookups and are not yet traced
at source by this unit; nothing is settled on them.

### Size

| Surface                                               | Files | Lines                |
| ----------------------------------------------------- | ----- | -------------------- |
| Source files named for the lane                       | 37    | 4,539                |
| Test files named for the lane                         | 43    | 8,607                |
| Other source files that name the lane                 | 117   | 1,062 matching lines |
| Other test, fixture and helper files that name it     | 188   | 1,770 matching lines |
| Shipped methods, workflows, strategies and config     | 19    | not sized            |

- The extraction's figure is the first two rows. Matching lines under-count an edit, so the total is unknown above
  a floor of about 13,400 lines deleted whole.
- That floor includes `providers/coderabbit/executable.ts` and `process.ts` (249 lines), which only
  `frontline-run-composition.ts` imports, and `handlers/review.ts` lists both for its source digest.
- 34 of the 117 shared source files import a lane-named module, and 16 name the lane more than 15 times
  (`handlers/review.ts` 158, `review-command-envelope.ts` 62, `pre-publication-request.ts` 60).
- `AGENT-BRIEF.ARC` names the lane in its review-authority paragraph; that edit goes through the rule files' owner.

### Seams

| Seam                                               | Size                  | What waits on it                        |
| -------------------------------------------------- | --------------------- | --------------------------------------- |
| The default (below)                                | Small, design-bearing | The prerelease decision;                |
|                                                    |                       | `review-evaluator-isolation`            |
| The lane's removal                                 | The table above       | The protocol chain's re-read            |
| `2b684c4c`, withdrawing a prepared, unrun review   | Unsized               | Local review as the main path           |

The default seam is the shipped `review.standard_sources`, what `arc init` says, this repository's setting, and what
an existing config meets.

The default does not need the removal: with no frontline source, `resolveReviewPolicy` returns `skipped` for the lane.

### Traced

- **Empty default, work-unit path.** `resolveReviewPolicy` returns `no-op` for the standard lane when the source
  list is empty or the routed obligation is exempt.
- **Empty default, Errand path.** `readErrandRoutedObligation` returns `review-required` for a head with no recorded
  review, with no empty-list check before it. Whether an Errand merge then proceeds is a lead.
- **No standard-lane skip.** `validatePolicyCommandInput` refuses `invocation: { mode: "skip" }` on the standard lane
  ("frontline invocation override cannot be applied to the standard lane").
- **A changed source list.** `validateConfiguredAttempts` requires a request's attempts to be an ordered subsequence
  of its sources, so an attempt from a source the list no longer names fails that check. On the work-unit path
  `policyAttempts` keeps the latest logical pass's attempts whatever the list now says, `bindReviewPolicyEvidence`
  parses them against the current list, and `evidenceCompositionRefusal` rethrows the failure, so pre-publication
  throws with no typed refusal. On the Errand path `resolveErrandLaneAtHead` binds a settled review against its own
  source placed ahead of the current list, and selects the next source from the current list alone.
- **Errand merge.** The readiness `mergeErrand`'s lock reads (`evaluateReviewReadiness`) is the vehicle's lifecycle
  state, not review policy.
- **Configuration.** The packaged config writes `review.standard_sources: []` and `review.frontline_sources: []`.
  `mergeFileContents` takes the new packaged file whenever the project's copy equals its stored baseline, so on
  `arc update` a project that never edited its config gets a changed default, and an untouched `[]` cannot be told
  from a chosen one. `renderFrontlineSources` and `renderStandardSources` each hard-code the three standard source
  IDs.
- **The switch.** This repository's `arc-config.yml` is tracked, so a branch in flight gets a new source list when
  it merges base, not when this unit lands. `review.frontline_sources` is `[]` here and no frontline pass runs;
  sessions still send `lanes.frontline.invocation: { mode: "skip" }`.
- **Stored records in this repository.** `bindReviewFamilyPorts` selects the stored arm when the store keeps state
  off the branch, and the repository arm otherwise. On the repository arm,
  `LocalReviewOperationStateStore.readOperationSnapshot` parses every file in the shared operations directory and
  returns `incomplete` on one it cannot parse, whichever unit wrote it. On the stored arm,
  `NativeReviewInFlightStateStore.readOperationSnapshot` parses only the entries under the current work item's
  prefix. This repository is on the stored arm: its operations, outcomes and evidence directories hold 1,393, 421 and
  702 files, none written since 2026-11-27 (523 operation records are `frontline-run` or `frontline-phase`, or
  `lane-progress` for the frontline lane), and its in-flight directory holds 185 records, 30 of them frontline. So a
  frontline value leaving the schemas cannot stop an unrelated unit here; it stops a unit in review on its own
  records, and it stops every unit in a project still on the repository arm.

### Leads

- `coderabbit-cli` is the only source that declares the frontline lane; `delegated-agent` serves the standard lane
  whole-target or chunked and needs no pull request.
- The source list is an order of choice and fallback, one source per pass. Nothing requires complete passes from two
  sources, and no local review record carries a model or model family.
- `mergeErrand` decides from drift, host admission and base-movement applicability and does not read the status
  path's `review-required`.
- At config load an unknown key is ignored (`readConfigSettings`); `validateConfigFile` warns "Unknown key … possible
  typo?".
- Outcome, decision and evidence records in the store are parsed strictly per owner (`createReviewFactAccess`), and
  a decision's `lane-skip` choice exists only for the frontline lane. How many such records the units in flight
  hold is not counted.
- `cancelLocalReviewCommand` records `terminal-failure` with `consumedPass: false`, `isSafeUnavailable` does not
  admit it, and the driver returns `blocked / stop` (`2b684c4c`).

## Decisions (2026-12-08, this unit's pass)

Each decided by the Owner on this unit's entry read.

- **Nothing takes the lane's place now.** Where a project wants a second reviewer, the choice was an ordered source
  or a pass rule such as two model families for a sensitive class. The source list selects one source per pass, and
  no local review record names a model, so either is new mechanism, and no project asks for it: this repository
  dropped its own frontline source on 2026-12-03. It becomes a non-goal with its trigger.
- **No migration and no notice for an existing config.** ARC has no users beyond its own projects. A project that
  never edited its config takes the new default at its next `arc update` (`mergeFileContents`), and a config that
  still names a frontline key is not migrated or warned about beyond what `arc config validate` already reports for
  an unknown key.
- **Code review gets no skip of its own.** The cohort's review posture says a pass is skipped with a note where no
  subagent can run. For code review that would have the session judge whether a check applies to its own commits,
  which the throughline rules out. The setting's off value (`review.standard_sources: []`) and the Owner-accepted
  stop cover the case, and `arc init` states both.
- **`review-evaluator-isolation` is not absorbed.** It is its own design. Its order (ahead of the shipped default's
  change, or with it) binds the shipped default only, not this repository's setting or the lane's removal.
- **This repository's setting changes in a change of its own,** apart from the build.
- **A changed source list never strands a review in flight.** The work-unit path takes the Errand path's rule
  (`resolveErrandLaneAtHead`): a recorded pass binds against its own source, and the next source is chosen from the
  current list. Today the work-unit path throws untyped (Entry Read, Traced). With the rule in place this
  repository's switch needs no timing around units in review, and neither does any project that edits its list.
  Timing the switch by hand was the alternative.
- **A cancelled local review that never ran reads as a run that never happened** (`2b684c4c`, the second of its two
  shapes). `cancelLocalReviewCommand` keeps its ended record, which is how the store ends an execution; the lane
  projection and the policy driver stop treating it as a blocking failure, so it blocks neither another source nor
  an Owner-accepted stop, while an attested `failed` run still blocks. A refused hosted request names the holding
  operation and its exit. This is on the main path for the posture above: a prepared review whose evaluator cannot
  run is cancelled, and today that cancel blocks the accepted stop at that head. Withdrawing the attempt and its
  execution record was the alternative; it changes how the store ends an execution.
- **The off value turns code review off for an Errand as for a work unit.** With an empty list
  `resolveReviewPolicy` returns `no-op`, and `readErrandRoutedObligation` still reports `review-required` for an
  Errand head with no review; the Errand status path is brought into line. Leaning, not decided: an explicit
  `arc review local prepare` keeps working with an empty list, since off means no obligation and an explicit prepare
  is an explicit ask.
- **The default's reach is stated as it is.** Code review is on by default for a work unit and for an Errand under
  `full` protection. Under the shipped `branch.protection: partial` an Errand is not reviewed, and the draft, and what
  `arc init` says, state that. The gap is not intended: partial protection relaxes branches and pull requests, and a
  local review needs neither. It is structural: a partial Errand has no claim, and `arc review local prepare` refuses
  without one ("No single work unit or Errand is active at this checkout to review for"). Closing it needs an owner
  for review records on an Errand that has none, which is the Errand's review binding
  `review-orchestration-right-sizing` designs, so the concern is routed there and not built here. Taking it into
  this unit was the alternative; it would be built on the model that unit replaces. It is not a regression: before
  this unit nothing is reviewed by default.
- **Stored frontline records are deleted, with no reader kept for them,** under the pre-release posture
  (`DEV-RULES.PROJECT` § Engineering Standards). The removal carries the step that clears them.

## The Walk (2026-12-08)

The local-only path run for real, on a throwaway project built with this checkout's CLI at `a6cb1bece0`:
`arc init`, `review.standard_sources: [delegated-agent]`, no frontline source, and an origin with no pull request.
The raw command results and both evaluator reports are kept outside the repository.

**Work-unit half.** A verified work unit with one small change that carried two deliberate defects.

| Step                        | Command                                  | Result                                 |
| --------------------------- | ---------------------------------------- | -------------------------------------- |
| Verification attested       | `arc attest`                             | `candidate-review-pending`             |
| Author check settled        | `arc review pre-publication`             | `ready / local-prepare`, pass 1 of 2   |
| Complete pass prepared      | `arc review local prepare`               | `ready / launch-review`                |
| Evaluator, a fresh context  | outside ARC                              | 2 major and 2 minor findings           |
| Result recorded             | `arc review local attest`, then `reduce` | `findings / respond`                   |
| Dispositions approved       | `arc review respond`, twice              | `ready-to-fix / apply-fix`             |
| Fixes committed, verified   | `arc review respond` with `verifiedFix`  | `candidate-advanced / continue-review` |
| Fix check prepared          | `arc review local prepare`, incremental  | `ready / launch-review`                |
| Evaluator, a second context | outside ARC                              | both majors resolved; 3 new findings   |
| Deferrals approved          | `arc review respond`, twice              | `settled`, lane `pass-complete`        |
| Convergence attested        | `arc attest --scope focused`             | `candidate-review-pending`             |
| Ready to publish            | `arc review pre-publication`             | `candidate-publish-ready`              |

The second evaluator's new findings (1 major, 2 minor) came from the repair of a minor finding.

Nothing on the path needed a pull request, a hosted source or a frontline source: the frontline lane resolved as
skipped at every call, and `--lanes` was accepted naming the standard lane alone.

**Errand half.** A second throwaway project, the same settings, and an Errand on its own branch with one small change
that carried one deliberate defect.

| Step                        | Command                                 | Result                               |
| --------------------------- | --------------------------------------- | ------------------------------------ |
| Errand opened               | `arc errand open --type fix`            | its own branch and claim             |
| Complete pass prepared      | `arc review local prepare`              | `ready / launch-review`              |
| Evaluator, a fresh context  | outside ARC                             | 1 major and 1 minor finding          |
| Result recorded             | `arc review local attest`, `reduce`     | `findings / respond`                 |
| Dispositions approved       | `arc review respond`, twice             | `ready-to-fix / apply-fix`           |
| Fix committed, verified     | `arc review respond` with `verifiedFix` | `errand-advanced / continue-review`  |
| Fix check prepared          | `arc review local prepare`, incremental | `ready / launch-review`              |
| Evaluator, a second context | outside ARC                             | clean; the major resolved            |
| Result recorded             | `arc review local attest`, `reduce`     | `advisory-complete / none`           |
| Lane resolved               | `arc review resolve`                    | `pass-complete / none`               |

The lane settled before any pull request existed. `arc review status` and `arc errand merge` need a change request on
a host, which a throwaway project has none of, so the Errand's merge side is not walked.

Three things the Errand half showed:

- **Under the shipped `branch.protection: partial`, an Errand has no review.** `arc errand open` there occupies the
  primary on the base branch with no branch and no claim, and `run-errand`'s Ship steps for partial protection push
  and close with no review step. So in a default install the default-on code review reaches work units and not
  Errands; it reaches an Errand only under `full` protection.
- **A cancelled review blocks the accepted stop, at runtime.** On a new head, `arc review local prepare` then
  `arc review local cancel` returned `cancelled / rerun-review`. `arc review resolve` with that attempt returned
  `blocked / stop` (`source-outcome-terminal-failure`), and the same request carrying an Owner-accepted terminus
  returned the same (`2b684c4c`).
- **The off value is not off for `arc review local prepare`.** With `review.standard_sources: []`,
  `arc review resolve` returned `no-op / none`, and `arc review local prepare` returned `ready / launch-review`:
  `createLocalPolicyRequest` forces `delegated-agent` when the list is empty.

**What the removal must reach, seen in the walk.**

- Every standard review's requirement carries the routing reason `frontline-inactive` (`applyAssuranceAndActivity`
  adds it whenever the frontline activity is off), and the response's policy request carries `frontlineActive:
  false`. Both are stored with the review. Deleting frontline records is therefore not the whole of the stored-record
  question: a standard-lane record of a unit in review holds frontline-era values too.
- `arc review pre-publication` writes "The frontline lane has no durable progress at this head…" to stderr on every
  call.

**Seen in the walk, not this unit's.**

- No command returns the `standardReview` projection the approving `arc review respond` call must carry; the walk
  derived it from the recorded review with a test helper (`review-request-contracts`' `D4.4`).
- The fix check counted as pass 2 of 2 in the lane's result (`pass: 2`, `completedPasses: 2`), which
  `review-orchestration-right-sizing` lists among the lane's three counters.
- A first call without `--change-set` routed as an unknown change set and the later call refused with its remedy;
  a call after the verified fix refused until `--lanes` was supplied. Both refusals named a working continuation.
- The evaluator ran on a clone made by the caller's own tooling, not in the review root `prepare` materialized; the
  two are independent, and ARC's contract names only the root.

## Local review by default

Decided (the Owner, 2026-12-08).

- Agent review runs locally and before publication by default, through `delegated-agent`; a fresh context of
  the same model family is acceptable. Hosted review is opt-in and never assumed. The pull request is for people
  and CI. This repository's sources and the shipped default follow (`160d770a`).
- The frontline lane no longer fits as a core-path concept and is removed; the pre-release posture rules out
  compatibility aliases. Extra review layers are ordered sources and risk-routed rules on the one lane, added when a
  project needs one.

From the inbound entries:

- `160d770a`: without a hosted pass after publication the frontline lane is one more pass, at most a slot for another
  model. Reviewer diversity becomes a pass rule (for example, a sensitive class needs complete passes from two model
  families). Research found no norm on placement, and that review activity is configured apart from merge
  authorization.
- `70ed5312`, `0811a49e`: frontline-specific defects that go with the lane: `executeFrontlineRun` refuses replay
  (`uncertain-provider-execution`) and `assertFreshRetryAdmission` leaves no reachable retry; stale private frontline
  dispositions were selected as pending corrections (`review-fix-response-invalid`, `review-fix-response-ambiguous`).
- This repository's `review.standard_sources` is `[codex-pr,delegated-agent]` and the shipped default is empty; both
  change. Walk the local-only path end to end before the flip.

## Scope

- The shipped default for `review.standard_sources`, this repository's setting, the frontline lane's code, tests,
  methods and workflow text.

## Non-goals

- An owner-review obligation (`160d770a`, open in `review-orchestration-right-sizing`).
- A hosted provider's blocking review at merge, and hosted sources' own defects (`review-source-authority`).
- A second reviewer on one change, whether as a required second source or a pass rule over model families. Trigger:
  a project asks for one.
- Config migration, and notices for removed keys or the changed default.
- Review for an Errand under partial protection (`review-orchestration-right-sizing`).

## Coordination

- The throughline every member works against is in `draft-review-orchestration-right-sizing.md`;
  `cohort-review-right-sizing.md` names it and the seams between members.
- `review-guidance-cut` also changes `code-review-frontline` and `code-review-standard`; whichever lands second
  re-reads its list against the other's change.
- `review-source-authority` and `host-policy-evidence` design hosted review, which becomes an opt-in here.
- `review-orchestration-right-sizing` holds review for an Errand under partial protection as its inbound entry
  `c968060e`, routed from this unit's walk on 2026-12-08.

---
