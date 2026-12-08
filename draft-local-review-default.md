# Draft: local-review-default

- **Origin:** [internal] — extracted from `review-orchestration-right-sizing` on 2026-12-08, by the Owner's boundary
  decision recorded in that unit's draft.
- **Purpose:** Make local review through `delegated-agent` the shipped default and make hosted review an opt-in.
- **State:** Draft — formalization-ready (2026-12-08); the default alone, after the lane's removal was extracted to
  `frontline-lane-removal`.
- **Created:** 2026-12-08

---

## Grooming Status

- **Readiness:** formalization-ready (2026-12-08). Three design review loops ended in a return to shaping (the unit's
  notes); the last ended in the split, and the Owner took this version to capture without a further look.
- **Depth and Class:** `Light` (the Owner, 2026-12-08, 3:27 pm CT). `Heavy` was confirmed at the entry read while this
  unit held the lane's removal; with the removal gone the design is small and composes existing pieces (a default in two
  places, the off value on two paths, what `arc init` says, one ADR).
- **Boundary fit:** a cut, by extraction (the Owner, 2026-12-08, 3:13 pm CT), on new evidence: the removal is not mostly
  deletion, which was the reason one review could hold both. It is `frontline-lane-removal` now, in this cohort. The
  earlier `stays one WU` decision (12:00 pm CT) is replaced. ADR: none; a planning boundary meets none of the five
  criteria.
- **Size:** the packaged and catalog default, the Errand status path, one refusal in `arc review local prepare`, the
  text of `arc init`, the config file and the setup workflow, and the ADR. Not counted in lines.
- **Resolved (2026-12-08):** every item under Design, each decided by the Owner in this unit's pass.
- **Open:** none.
- **Next:** create-spec.

## Problem

Agent review today is configured around a hosted reviewer on the pull request, with an optional frontline pass before
publication. The shipped config leaves both source lists empty, so a new install has no non-author review until someone
configures one, although "a reviewer is never the author" is in what must hold
(`draft-review-orchestration-right-sizing.md` § Throughline). A local evaluator in a fresh context can review before
publication with no pull request and no provider.

Decided (the Owner, 2026-12-08):

- Agent review runs locally and before publication by default, through `delegated-agent`; a fresh context of the same
  model family is acceptable. Hosted review is opt-in and never assumed. The pull request is for people and CI.
- The frontline lane no longer fits as a core-path concept and is removed ("frontline removal = decided, not a lean any
  longer"). `frontline-lane-removal` builds that; this unit does not.

The cohort's review posture (`cohort-review-right-sizing.md` § Shared contracts) makes fresh-context review the shipped
default for planning audits, the verification read and code review; this unit owns code review's default.

**Success signal.** A project created by `arc init` and left unconfigured takes a verified work unit's change through a
complete local pass by a non-author evaluator, its findings, a fix and a fix check to `candidate-publish-ready`, with no
pull request, hosted source or frontline source.

The signal's second sentence, on the frontline lane no longer existing, moved to `frontline-lane-removal` with the split
(the Owner, 2026-12-08, 3:13 pm CT).

## Design

Each item was decided by the Owner on 2026-12-08. Each names its alternatives and its ADR disposition.

### The default

- **The shipped `review.standard_sources` is `[delegated-agent]`,** in both places the default lives: the packaged
  `arc-config.yml`, and the catalog default in `schema.ts` that `readConfigSettings` applies to a config with no such
  key. A missing key therefore means the default, and an explicit `[]` is off. `arc init`'s output, the config file's
  comments and the setup workflow's review-sources section (`01_verify-and-configure`, both passages) state the posture
  as information: local review is on, what it reaches, how to turn it off, and that a hosted source is an opt-in. ADR: a
  new ADR this unit delivers, recording local review before publication as the default and hosted review as an opt-in.
- **Code review gets no skip of its own.** The cohort's review posture says a pass is skipped with a note where no
  subagent can run. For code review that would have the session judge whether a check applies to its own commits, which
  the throughline rules out. The exit this unit gives a project where no evaluator can run is the off value
  (`review.standard_sources: []`), set before a review is prepared, and `arc init` says that and promises no other. What
  happens once a review has started and cannot go on belongs to other units: the Owner-accepted stop and its reach, and
  a cancelled review (`review-orchestration-right-sizing`: `bda801cf`, `982cfcf5`, `2b684c4c`); and a source list
  changed under a review in flight, which includes turning review off after a prepare (`review-source-authority`,
  `a5a53f8e`). ADR: covered by the new ADR.
- **The off value turns code review off, for an Errand as for a work unit.** With an empty list `resolveReviewPolicy`
  returns `no-op`, and `readErrandRoutedObligation` still reports `review-required` for an Errand head with no recorded
  review; the Errand status path is brought into line. `arc review local prepare` refuses on an empty list, with a
  remedy that names the setting. Today `createLocalPolicyRequest` forces `delegated-agent` there, and before a pull
  request exists the review it starts cannot be continued: on a throwaway Errand, prepare, attest and reduce succeeded
  and `arc review resolve` then failed with "attempts must be an ordered unique subsequence of configured sources"
  (`validateConfiguredAttempts`). Keeping explicit prepare working was the alternative; it needs a continuation designed
  through response and successor passes on both vehicles. ADR: covered by the new ADR.
- **The default's reach is stated as it is.** By default, code review runs for a work unit delivered as one change and
  for an Errand under `full` protection, and what `arc init` says states that and no more. Three limits, none intended,
  each another unit's to close:
    - An Errand under the shipped `branch.protection: partial` is not reviewed. It has no claim, and `arc review local
      prepare` refuses without one ("No single work unit or Errand is active at this checkout to review for").
      `review-orchestration-right-sizing` designs its review (`c968060e`).
    - A work unit with a private delivery plan is blocked before publication, where today's empty list lets it publish.
      `resolveReviewPolicy` returns `ready / local-prepare` for the selected member, and `LocalPrepareRequestSchema`
      refuses a member selector without a delivery admission, which `validateLocalDeliveryAdmission` grants only against
      a stored delivery reservation and a matching status action. The block is accepted with a remedy: that refusal
      names the setting, and `arc init` says a project that uses delivery plans turns code review off or names a hosted
      source first until `delivery-rebuild-continuity` lands (`7e76ab20`). Having the policy return `no-op` for a
      delivery member was the alternative; it is new mechanism in the path that unit rebuilds. Delivery is paused in
      this repository.
    - A full-protection Errand is reviewed before its pull request and after its branch's first push: `run-errand` §
      Ship — full protection pushes the branch in step 2, before it resolves review. Moving the push behind the review
      is the sequence `review-orchestration-right-sizing` designs (its draft, § The sequence up to publication).

  Taking any of the three into this unit was the alternative; each would be built on a model its owning unit replaces.
  The first and third are no regression, since before this unit nothing is reviewed by default; the second is one, for a
  project with a delivery plan. ADR: none; temporary, until those units land.
- **No migration and no notice for an existing config.** ARC has no users beyond its own projects. A config with no
  `review.standard_sources` key takes the new default as soon as the new CLI runs. A project that never edited its
  config takes it at its next `arc update` (`mergeFileContents` takes the new packaged file whenever the project's copy
  equals its stored baseline, so an untouched `[]` cannot be told from a chosen one). ADR: none; temporary, under the
  pre-release posture.
- **This repository's own source list is not this unit's.** Its change from `[codex-pr,delegated-agent]` to
  `[delegated-agent]` is a project configuration change the project manager times, for a moment when no live unit's
  review state names a hosted source: an attempt, a reservation or a pending request (Traced, A changed source list).
  ADR: none; a project's own configuration value meets none of the five criteria.

### Planning boundaries

- **`review-evaluator-isolation` is not absorbed.** It is its own design. Its order binds the shipped default only, not
  this repository's setting or the lane's removal (Coordination). ADR: none; a planning boundary meets none of the five
  criteria.
- **A changed source list is not this unit's.** A review whose source leaves the list mid-review can be stranded
  (Traced, A changed source list). The rule that would fix it has three readers and belongs with the source-order design
  in `review-source-authority`, which holds it as an inbound entry (Coordination); until it lands, this repository's
  switch is timed by hand (The default). Building the rule here for the work-unit path alone was the alternative; a
  design review showed it incomplete. ADR: none; a planning boundary meets none of the five criteria.
- **The cancel rule is not this unit's.** A cancelled local review that never ran blocks another source and an
  Owner-accepted stop at its head (`2b684c4c`). The fix needs a mark the record does not have, since an attested
  `failed` result and a cancel write the same record (Traced, A cancelled review); it must reach an Errand's
  hand-composed `arc review resolve` request, which carries no stored mark; and it rests on the accepted stop's basis
  and the fate of a consumed conditional approval, which `review-orchestration-right-sizing` designs (`bda801cf`,
  `982cfcf5`). That unit holds the entry (Coordination). Local review ships as the default with the trap known: a
  prepared review is run and attested, or cancelled only to be run again, or left behind by a new head. Building the
  mark here was the alternative; two review looks showed it incomplete on the Errand path. ADR: none; a planning
  boundary meets none of the five criteria.
- **The frontline lane's removal is not this unit's.** It was extracted to `frontline-lane-removal` on 2026-12-08, after
  three design review loops here showed it is not mostly deletion: stored review records are suspended work that a newer
  CLI has to resume, and the store has no version boundary. That unit starts with the boundary. The default does not
  need the removal: with no frontline source `resolveReviewPolicy` returns `skipped` for the lane. Keeping it here was
  the alternative. ADR: none; a planning boundary meets none of the five criteria.

## Traced

What this unit read at source on 2026-12-08.

- **Sources.** `REVIEW_SOURCE_CAPABILITIES` declares `coderabbit-cli` for the frontline lane alone, `coderabbit-pr` and
  `codex-pr` for the standard lane with a pull request required, and `delegated-agent` for the standard lane,
  whole-target or chunked, with none required. A search of the local review and outcome schemas found no field naming a
  model.
- **Empty default, work-unit path.** `resolveReviewPolicy` returns `no-op` for the standard lane when the source list is
  empty or the routed obligation is exempt.
- **Empty default, Errand path.** `readErrandRoutedObligation` returns `review-required` for a head with no recorded
  review, with no empty-list check before it. `errand-merge.ts` does not read that result; the readiness `mergeErrand`'s
  lock reads (`evaluateReviewReadiness`) is the vehicle's lifecycle state, not review policy.
- **No standard-lane skip.** `validatePolicyCommandInput` refuses `invocation: { mode: "skip" }` on the standard lane
  ("frontline invocation override cannot be applied to the standard lane").
- **A changed source list.** `validateConfiguredAttempts` requires a request's attempts to be an ordered subsequence of
  its sources, so an attempt from a source the list no longer names fails that check. On the work-unit path
  `policyAttempts` keeps the latest logical pass's attempts whatever the list now says, `bindReviewPolicyEvidence`
  parses them against the current list, and `evidenceCompositionRefusal` rethrows the failure, so pre-publication throws
  with no typed refusal. On the Errand path `resolveErrandLaneAtHead` binds a settled review against its own source
  placed ahead of the current list, and selects the next source from the current list alone. The response path uses
  recorded sources only when the configured list is empty (`respond-composition.ts`), and
  `applyCarriedStandardReviewReservation` restores a reservation's saved list.
- **A cancelled review.** `cancelLocalReviewCommand` records the attempt as `terminal-failure` with `consumedPass:
  false`, and so does the `failed` branch of the attest command, which returns before any receipt is written.
  `isSafeUnavailable` admits only `rate-limited` and `transient-unavailable`, so `isBlockingReviewOutcome` holds for
  both and the driver returns `blocked / stop`.
- **Configuration.** The packaged config writes `review.standard_sources: []` and `review.frontline_sources: []`, and
  `schema.ts` registers `[]` as each key's catalog default. `readConfigSettings` reads only the catalogued keys and
  fills an absent one from that default, so an unknown key is ignored at load, and `validateConfigFile` warns "Unknown
  key … (possible typo?)". `renderFrontlineSources` and `renderStandardSources` each hard-code the three standard source
  IDs.
- **This repository's lane today.** `review.frontline_sources` is `[]` here and no frontline pass runs; sessions still
  send `lanes.frontline.invocation: { mode: "skip" }`.

## The Walk (2026-12-08)

The local-only path run for real, on throwaway projects built with this checkout's CLI at `a6cb1bece0`: `arc init`,
`review.standard_sources: [delegated-agent]`, no frontline source, and an origin with no pull request. Four evaluator
runs, each a fresh context of another model. The raw command results and the evaluator reports are kept outside the
repository.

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

Nothing on the path needed a pull request, a hosted source or a frontline source: the frontline lane resolved as skipped
at every call, and `--lanes` was accepted naming the standard lane alone.

**Errand half.** A second throwaway project, the same settings with `branch.protection: full`, and an Errand on its own
branch with one small change that carried one deliberate defect.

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

The lane settled before any pull request existed. `arc review status` and `arc errand merge` need a change request on a
host, which a throwaway project has none of, so the Errand's merge side is not walked.

Three things the Errand half showed:

- **Under the shipped `branch.protection: partial`, an Errand has no review.** On a third throwaway project, `arc errand
  open` occupied the primary on the base branch with no branch and no claim, `arc review local prepare` refused for want
  of an active work unit or Errand, and `run-errand`'s Ship steps for partial protection push and close with no review
  step.
- **A `terminal-failure` attempt blocks the accepted stop.** On a new head, `arc review local prepare` then `arc review
  local cancel` returned `cancelled / rerun-review`. An `arc review resolve` request naming that source's attempt as
  `terminal-failure`, which is what `cancelLocalReviewCommand` records, returned `blocked / stop`
  (`source-outcome-terminal-failure`), and the same request carrying an Owner-accepted terminus returned the same
  (`2b684c4c`). The request was composed by hand, so this shows the policy's order and not the cancel carried end to
  end.
- **The off value is not off for `arc review local prepare`.** With `review.standard_sources: []`, `arc review resolve`
  returned `no-op / none`, and `arc review local prepare` returned `ready / launch-review`. Attesting a clean result and
  reducing it succeeded; `arc review resolve` naming that attempt then failed (`unexpected-failure`, "attempts must be
  an ordered unique subsequence of configured sources"). The walk had no pull request, so it does not show what Errand
  status does with that pass once one is open.

**Seen in the walk, not this unit's.**

- On the walk's path no command returned the `standardReview` projection the approving `arc review respond` call must
  carry; the walk derived it from the recorded review with a test helper (`review-request-contracts`' `D4.4`).
- The fix check counted as pass 2 of 2 in the lane's result (`pass: 2`, `completedPasses: 2`), which
  `review-orchestration-right-sizing` lists among the lane's three counters.
- A first call without `--change-set` routed as an unknown change set and the later call refused with its remedy; a call
  after the verified fix refused until `--lanes` was supplied. Both refusals named a working continuation.
- The evaluator ran on a clone made by the caller's own tooling, not in the review root `prepare` materialized; the two
  are independent, and ARC's contract names only the root.

## Inbound dispositions

| Entry      | Outcome | Location                                    | Reason                                      |
| ---------- | ------- | ------------------------------------------- | ------------------------------------------- |
| `2b684c4c` | hold    | `review-orchestration-right-sizing` inbound | Design, The cancel rule is not this unit's. |

## Scope

- The shipped default for `review.standard_sources` in the packaged config and the catalog.
- What `arc init`, the config file and the setup workflow say about the default, its reach and its off value.
- The off value: the Errand status path, and `arc review local prepare`'s refusal on an empty list.
- The remedy in `arc review local prepare`'s refusal of a delivery member.
- The new ADR.

## Non-goals

- The frontline lane's removal, and any change to stored review state (`frontline-lane-removal`).
- An owner-review obligation (`160d770a`), held in scope by `autonomy-levels` as its inbound entry `c2ed5f9f`.
- A hosted provider's blocking review at merge, and hosted sources' own defects (`review-source-authority`).
- A second reviewer on one change, whether as a required second source or a pass rule over model families. No setting
  asks for complete passes from two sources, and no local review record names a model (Traced, Sources). Trigger: a
  project asks for one. The Owner measures it (2026-12-08, 3:50 pm CT): the trigger is a request, and today every
  project is the Owner's.
- Migration or a notice for the changed default: none, under the pre-release posture (Design, No migration and no
  notice). Migrating a project's config when ARC's keys change is `config-migration-registry`'s.
- Review for an Errand under partial protection (`c968060e`), and moving a full-protection Errand's push behind its
  review (`review-orchestration-right-sizing`).
- Local review of a private delivery plan's members (`delivery-rebuild-continuity`, `7e76ab20`).
- A cancelled, unrun review that still blocks its head (`2b684c4c`), the Owner-accepted stop's reach (`bda801cf`), and
  the fate of a conditional approval a cancelled pass consumed (`982cfcf5`).
- A rule for a source list that changes while a review is in flight (`review-source-authority`, `a5a53f8e`).
- This repository's own source list.
- The evaluator's isolation (`review-evaluator-isolation`).
- The pages under `docs/`, which the documentation sweep rewrites as a whole (`docs-content-sweep`). The two pages this
  unit's change makes stale are personal inbox capture `8bff136c`, targeted at that unit; the next inbox drain routes it
  into its inbound list.

## Coordination

- The throughline every member works against is in `draft-review-orchestration-right-sizing.md`;
  `cohort-review-right-sizing.md` names it and the seams between members.
- `review-evaluator-isolation` splits off the slice the default's change needs (the non-author boundary across chunking,
  report storage and compaction recovery). That slice lands before this unit or with it; which is settled with that unit
  once the slice is sized.
- `frontline-lane-removal` holds the lane's removal. Neither unit depends on the other; both change `arc-config.yml` and
  the setup workflow's review-sources text, so whichever lands second re-reads the other's change there.
- `review-orchestration-right-sizing` names this unit in its `Depends On` for a reason that belongs to the removal ("its
  model assumes one lane"). The Owner approved repointing it to `frontline-lane-removal` (2026-12-08, 3:15 pm CT); the
  move is that unit's owner's to make. It also holds two concerns routed from this unit: review for an Errand under
  partial protection (`c968060e`) and the cancel rule (`2b684c4c`).
- `review-source-authority` and `host-policy-evidence` design hosted review, which becomes an opt-in here.
  `review-source-authority` holds the changed-source-list rule as its inbound entry `a5a53f8e`.
- `delivery-rebuild-continuity` holds local review of a delivery plan's members as its inbound entry `7e76ab20`.
- The project manager times this repository's own source-list switch.

---
