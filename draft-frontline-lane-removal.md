# Draft: frontline-lane-removal

- **Origin:** [internal] — extracted from `review-orchestration-right-sizing` on 2026-12-08, by the Owner's boundary
  decision recorded in that unit's draft.
- **Purpose:** Make local review through `delegated-agent` the shipped default, make hosted review an opt-in, and remove
  the frontline lane.
- **State:** Draft — cut back on 2026-12-08 after a second design review loop; no stored review schema changes.
- **Created:** 2026-12-08

---

## Grooming Status

- **Readiness:** maturing. Two design review loops ended in a return to shaping (the unit's notes); readiness is
  assessed again on this version.
- **Depth and Class:** `high`; `Heavy` confirmed on both triggers at this unit's entry read (2026-12-08). A design is
  owed before work can start (the switch, the off value, the posture's skip, what the removal leaves in place), and the
  lane's surface needs a substantial map (Size). It composes and cuts existing pieces, so not `Novel`.
- **Boundary fit:** `stays one WU`, decided by the Owner above the project's size marks (2026-12-08). The files deleted
  pass the 10,000-line mark on their own; the reason one review can hold the change is that much of it is whole-file
  deletion and the review is chunked. Cutting the lane's removal into its own unit was the alternative: the default does
  not need the removal, since with no frontline source `resolveReviewPolicy` returns `skipped` for the lane. The cost
  accepted: the default, a small change, lands with the removal and not ahead of it. ADR: none; a planning boundary
  meets none of the five criteria.
- **Resolved (2026-12-08):** every item under Design, each decided by the Owner in this unit's pass.
- **Open:** none.
- **Next:** readiness, the Owner's call on a further review look, then capture.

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
  longer"). Without a hosted pass after publication it is one more pass, at most a slot for another model (`160d770a`).
  Extra review layers are ordered sources and risk-routed rules on the one lane, added when a project needs one.

The cohort's review posture (`cohort-review-right-sizing.md` § Shared contracts) makes fresh-context review the shipped
default for planning audits, the verification read and code review; this unit owns code review's default.

**Success signal.** A project created by `arc init` and left unconfigured takes a verified work unit's change through a
complete local pass by a non-author evaluator, its findings, a fix and a fix check to `candidate-publish-ready`, with no
pull request, hosted source or frontline source. `arc review frontline` and the frontline settings no longer exist, and
source, tests and shipped content no longer name the lane.

Amended by the Owner on 2026-12-08 (2:28 pm CT): the last clause holds outside the schemas stored review records are
read with, which this unit leaves as they are (Design, Stored review schemas are untouched).

## Design

Each item was decided by the Owner on 2026-12-08. Each names its alternatives and its ADR disposition.

### The default

- **The shipped `review.standard_sources` is `[delegated-agent]`,** in both places the default lives: the packaged
  `arc-config.yml`, and the catalog default in `schema.ts` that `readConfigSettings` applies to a config with no such
  key. A missing key therefore means the default, and an explicit `[]` is off. `arc init`'s output, the config file's
  comments and the setup workflow's review-sources section (`01_verify-and-configure`, both passages) state the posture
  as information: local review is on, what it reaches, how to turn it off, and that a hosted source is an opt-in. ADR: a
  new ADR this unit delivers, recording local review before publication as the default, hosted review as an opt-in, and
  the frontline lane's removal with nothing in its place.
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
  remedy that names the setting. Today `createLocalPolicyRequest` forces `delegated-agent` there, and the review it
  starts cannot finish: on a throwaway Errand, prepare, attest and reduce succeeded and `arc review resolve` then failed
  with "attempts must be an ordered unique subsequence of configured sources" (`validateConfiguredAttempts`). Keeping
  explicit prepare working was the alternative; it needs a continuation designed through response and successor passes
  on both vehicles. ADR: covered by the new ADR.
- **The default's reach is stated as it is.** By default, code review runs for a work unit delivered as one change and
  for an Errand under `full` protection, and what `arc init` says states that and no more. Three limits, none intended,
  each another unit's to close:
    - An Errand under the shipped `branch.protection: partial` is not reviewed. It has no claim, and `arc review local
      prepare` refuses without one ("No single work unit or Errand is active at this checkout to review for"). Closing
      it needs an owner for review records on an Errand that has none, which is the Errand's review binding
      `review-orchestration-right-sizing` designs (`c968060e`).
    - A work unit with a private delivery plan is not reviewed locally before publication. `LocalPrepareRequestSchema`
      refuses a member selector without a delivery admission, which `validateLocalDeliveryAdmission` grants only against
      a stored delivery reservation and a matching status action for the member; and a pass on the last member alone
      would not read the others, since `deriveDeliveryMaterialization` bases each member on its predecessor's head.
      `delivery-rebuild-continuity` holds it (`7e76ab20`).
    - A full-protection Errand is reviewed before its pull request and after its branch's first push: `run-errand` §
      Ship — full protection pushes the branch in step 2, before it resolves review. Moving the push behind the review
      is the sequence `review-orchestration-right-sizing` designs (its draft, § The sequence up to publication).
  Taking any of the three into this unit was the alternative; each would be built on a model its owning unit replaces.
  None is a regression: before this unit nothing is reviewed by default. ADR: none; temporary, until those units land.
- **No migration and no notice for an existing config.** ARC has no users beyond its own projects. A config with no
  `review.standard_sources` key takes the new default as soon as the new CLI runs. A project that never edited its
  config takes it at its next `arc update` (`mergeFileContents` takes the new packaged file whenever the project's copy
  equals its stored baseline, so an untouched `[]` cannot be told from a chosen one). A config that still names a
  frontline key is not migrated or warned about beyond what `validateConfigFile` already reports for an unknown key.
  ADR: none; temporary, under the pre-release posture.
- **This repository's own source list is not this unit's.** Its change from `[codex-pr,delegated-agent]` to
  `[delegated-agent]` is a project configuration change the project manager times, for a moment when no live unit's
  review state names a hosted source: an attempt, a reservation or a pending request (Traced, A changed source list).
  ADR: none; a project's own configuration value meets none of the five criteria.

### The lane's removal

- **The rule: the CLI behaves as today's does with no frontline source configured.** That is every default install, and
  this repository since it dropped its frontline source on 2026-12-03. Wherever a surviving path consults the frontline
  lane, it takes the result it gets today when the lane is skipped; `selectDeliveryReviewMember`, for one, keeps a
  delivery plan's last member. The removal adds no behavior and changes none for such a project. ADR: covered by the new
  ADR.
- **What goes.** The `arc review frontline resolve` and `arc review frontline run` verbs; the frontline half of
  `--lanes` and of every command's request and result; the `coderabbit-cli` source, the only one
  `REVIEW_SOURCE_CAPABILITIES` declares for the lane, with `providers/coderabbit/executable.ts` and `process.ts`; the
  settings `review.frontline_sources` and `review.frontline_max_passes` and the git config key `arc.frontlineSources`;
  the advisory `unrecordedLaneAdvisory` writes for unrecorded frontline progress; the `code-review-frontline` method and
  the lane's passages in the 18 other shipped content files (Size). The standard lane's hosted sources `coderabbit-pr`
  and `codex-pr` stay. ADR: covered by the new ADR.
- **Stored review schemas are untouched.** The property: every schema a stored review record is parsed with accepts
  exactly what it accepts at `a6cb1bece0`, and the new CLI writes only records that CLI reads. Old and new CLIs
  therefore read each other's records, in any checkout or clone, and the removal needs no cutover, hold or landing
  check. A standard-lane record is written as today, with its constant fields (`frontlineActive: false`, the routing
  reason `frontline-inactive`); no frontline-lane record is written; one a unit already holds is parsed and ignored. Two
  command request schemas are embedded in stored records (Traced, What stored records embed): the stored copy is split
  from the command's input, so the input drops the frontline half and the stored shape stays. The check: the review
  records in this repository's 2026 Q4 archive and its in-flight records parse under the new CLI, and the records the
  walk's path writes on the new CLI parse at `a6cb1bece0`. ADR: none; temporary, until the frontline shapes are removed.
- **What that leaves, and where its removal stands.** About 1,000 lines of lane-named schema source that stored records
  embed, and in shared schemas the `lane` enum's `frontline` value, `frontlineActive`, the reason `frontline-inactive`
  and a decision's `lane-skip` choice. Their removal is open in `review-orchestration-right-sizing`, which holds it as
  an inbound entry (`dc02b5e4`): that unit has no change to stored review kinds planned yet, and whether they change
  shape there, and whether these shapes go with that change or in an Errand after it, is its question for the Owner.
  This replaces the earlier decision to delete stored frontline records here with no reader kept (the Owner, 2026-12-08,
  2:28 pm CT). Under the pre-release posture the shapes would go at once; they stay because removing them is the one
  part of the removal that needs a cutover.
- **Alternatives to leaving the schemas.** Narrowing them here, with a landing rule or a quiet cutover: three review
  looks showed the readers and writers of these records have no closed list (the removal branch's own review, which runs
  the new parsers before it lands; the cross-owner sweep in `createNativeLocalSourceSweepRecords`; lifecycle commands
  outside `arc review`; an archived unit with an open pull request; other clones). Moving the whole removal to a later
  unit: it delays what `review-source-authority` waits on and reopens the one-unit decision.
- **The `lane` field stays in commands too, with `standard` as its one value.** Requests keep `lanes.standard` and the
  lane keeps its name. Flattening the field out of every request and result was the alternative: it reshapes each of
  them for no change in behavior, while the stored records keep the field. ADR: none; temporary, with the stored shapes.
- **What a surviving file uses from a lane-named file moves.** A lane-named file is not deleted whole by its name.
  Surviving files import 63 exports from 27 lane-named modules (counted from every import of a lane-named module at
  `a6cb1bece0`); each goes with the frontline behavior that uses it, stays as stored schema, or moves under another
  name, and the spec classifies all 63. Known to move: `parseReviewSourceIds`, which parses the standard list too;
  `readNativeApprovedFixPassJudgment`, which reads conditional pass authority for the standard lane; and the response
  binding, which carries a delivery plan's root Candidate head beside the selected member for requests the standard lane
  shares. ADR: none; a tactical choice.
- **Nothing takes the lane's place now.** Where a project wants a second reviewer, the choice was an ordered source or a
  pass rule such as two model families for a sensitive class. Either is new mechanism: no setting asks for complete
  passes from two sources, and no local review record names a model (Traced, Sources). No project asks for it: this
  repository dropped its own frontline source on 2026-12-03. It becomes a non-goal with its trigger. ADR: covered by the
  new ADR.
- **Frontline defects that go moot with the lane.** `70ed5312` and `0811a49e`, both folded in
  `review-orchestration-right-sizing`'s draft on the lane's removal.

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

## Size

Measured at `a6cb1bece0`.

| Surface                                               | Files | Lines                |
| ----------------------------------------------------- | ----- | -------------------- |
| Source files named for the lane                       | 37    | 4,539                |
| Test files named for the lane                         | 43    | 8,607                |
| Other source files that name the lane                 | 117   | 1,062 matching lines |
| Other test, fixture and helper files that name it     | 188   | 1,770 matching lines |
| Shipped methods, workflows, strategies and config     | 19    | not sized            |

- The extraction's figure is the first two rows plus `providers/coderabbit/executable.ts` and `process.ts` (249 lines):
  about 13,400 gross lines. Matching lines under-count an edit, so the total is unknown above that floor, and not all of
  the floor is deletion: about 1,000 source lines stay as stored schema, and what surviving files use moves (Design, The
  lane's removal).
- 34 of the 117 shared source files import a lane-named module, and 16 name the lane more than 15 times
  (`handlers/review.ts` 158, `review-command-envelope.ts` 62, `pre-publication-request.ts` 60).
- `AGENT-BRIEF.ARC` names `code-review-frontline` in its review-authority paragraph; that edit goes through the rule
  files' owner.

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
- **What stored records embed.** `ReviewEvidenceObjectSchema` stores the response's whole policy request under
  `ReviewPolicyCommandRequestSchema`, a strict object whose keys include `lane` and `frontlineActive`. The integration
  boundary stores two optional `FrontlineResolveRequestSchema` values and a reservation
  (`StandardReviewReservationV1Schema`) that holds the obligation's routing reasons. The outcome schema embeds
  `FrontlineOutcomeBindingSchema`, and the operation state embeds `PortableFrontlineAdmissionSchema` and
  `BoundFrontlineResponseBindingSchema`. Following schema imports from the stored review kinds and the in-flight record
  reaches seven lane-named modules, 943 lines; the frontline resolve request's module is an eighth.
- **Who reads them.** `deriveReviewReadinessBinding` and `checkReviewOutcome` list every record of a kind for one owner
  and parse before they filter. `prepareLocalReview` runs a source sweep in which `createNativeLocalSourceSweepRecords`
  parses the in-flight record of every pinned local review, whoever owns it. `review/outcome` and `review/decision` are
  create-only in `KIND_MECHANISMS`, and no command removes a live unit's review records.
- **A corpus for the check.** In this repository's store on 2026-12-08 the 2026 Q4 archive held 458 review records, all
  parsing at `a6cb1bece0`, among them frontline outcomes and decisions. The count is this session's measurement and the
  check reruns it.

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
- **The off value is not off for `arc review local prepare`, and the review it starts cannot finish.** With
  `review.standard_sources: []`, `arc review resolve` returned `no-op / none`, and `arc review local prepare` returned
  `ready / launch-review`. Attesting a clean result and reducing it succeeded; `arc review resolve` naming that attempt
  then failed (`unexpected-failure`, "attempts must be an ordered unique subsequence of configured sources").

**What the removal must reach, seen in the walk.**

- Every standard review's requirement carries the routing reason `frontline-inactive` (`applyAssuranceAndActivity` adds
  it whenever the frontline activity is off), and the response's policy request carries `frontlineActive: false`. Both
  are stored with the review.
- `arc review pre-publication` writes "The frontline lane has no durable progress at this head…" to stderr on each call
  that finds frontline progress unrecorded (`unrecordedLaneAdvisory`).

**Seen in the walk, not this unit's.**

- No command returns the `standardReview` projection the approving `arc review respond` call must carry; the walk
  derived it from the recorded review with a test helper (`review-request-contracts`' `D4.4`).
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

- The shipped default for `review.standard_sources` in the packaged config and the catalog, and what `arc init`, the
  config file and the setup workflow say about it and its reach.
- The off value: the Errand status path, and `arc review local prepare`'s refusal on an empty list.
- The frontline lane's behavior, tests, settings, methods and workflow text (Design, What goes), with what surviving
  files use from it moved.
- The split of the two stored request schemas from their command inputs, and the check that stored records parse both
  ways.
- The new ADR.

## Non-goals

- Any change to what a stored review schema accepts, including removing the frontline shapes
  (`review-orchestration-right-sizing`, `dc02b5e4`).
- An owner-review obligation (`160d770a`, open in `review-orchestration-right-sizing`).
- A hosted provider's blocking review at merge, and hosted sources' own defects (`review-source-authority`).
- A second reviewer on one change, whether as a required second source or a pass rule over model families. Trigger: a
  project asks for one.
- Config migration, and notices for removed keys or the changed default.
- Review for an Errand under partial protection (`c968060e`), and moving a full-protection Errand's push behind its
  review (`review-orchestration-right-sizing`).
- Local review of a private delivery plan's members (`delivery-rebuild-continuity`, `7e76ab20`).
- A cancelled, unrun review that still blocks its head (`2b684c4c`), the Owner-accepted stop's reach (`bda801cf`), and
  the fate of a conditional approval a cancelled pass consumed (`982cfcf5`).
- A rule for a source list that changes while a review is in flight (`review-source-authority`, `a5a53f8e`).
- This repository's own source list.
- The evaluator's isolation (`review-evaluator-isolation`).
- The pages under `docs/`, which the documentation sweep rewrites as a whole (`docs-content-sweep`).

## Coordination

- The throughline every member works against is in `draft-review-orchestration-right-sizing.md`;
  `cohort-review-right-sizing.md` names it and the seams between members.
- `review-evaluator-isolation` splits off the slice the default's change needs (the non-author boundary across chunking,
  report storage and compaction recovery). That slice lands before this unit or with it; which is settled with that unit
  once the slice is sized.
- The removal needs no landing rule (Design, Stored review schemas are untouched). The project manager times this
  repository's own source-list switch.
- `review-guidance-cut` also changes `code-review-frontline` and `code-review-standard`; whichever lands second re-reads
  its list against the other's change.
- `review-source-authority` and `host-policy-evidence` design hosted review, which becomes an opt-in here.
  `review-source-authority`'s inbound entries on frontline targets and outcomes (`c7d9455d`, `26b6845e`) go moot with
  the lane, and it holds the changed-source-list rule as its inbound entry `a5a53f8e`.
- The rule files' owner changes `AGENT-BRIEF.ARC`'s review-authority paragraph, which names `code-review-frontline`.
- `review-orchestration-right-sizing` holds three concerns routed from this unit on 2026-12-08, each home confirmed by
  the project manager: review for an Errand under partial protection (`c968060e`), the cancel rule (`2b684c4c`), and the
  frontline shapes' removal from stored schemas (`dc02b5e4`), which is open there and cannot run before this unit lands.
  It also owns the accepted stop (`bda801cf`, `982cfcf5`) and the sequence that would move an Errand's push.
- `delivery-rebuild-continuity` holds local review of a delivery plan's members as its inbound entry `7e76ab20`.

---
