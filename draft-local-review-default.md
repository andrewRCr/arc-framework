# Draft: local-review-default

- **Origin:** [internal] — extracted from `review-orchestration-right-sizing` on 2026-12-08, by the Owner's boundary
  decision recorded in that unit's draft.
- **Purpose:** Make local review through `delegated-agent` the shipped default, make hosted review an opt-in, and remove
  the frontline lane.
- **State:** Draft — reshaped on 2026-12-08 after a design review's first loop; a fresh review follows.
- **Created:** 2026-12-08

---

## Grooming Status

- **Readiness:** maturing. Four decisions were reshaped after design review pass 1 and its fix check (Design); readiness
  is assessed again before a fresh review.
- **Depth and Class:** `high`; `Heavy` confirmed on both triggers at this unit's entry read (2026-12-08). A design is
  owed before work can start (the switch, the cutover, the off value, the posture's skip), and the lane's surface
  needs a substantial map (Size). It composes and cuts existing pieces, so not `Novel`.
- **Boundary fit:** `stays one WU`, decided by the Owner above the project's size marks (2026-12-08). The files deleted
  whole pass the 10,000-line mark on their own; the reason one review can hold the change is that much of it is
  whole-file deletion and the review is chunked. Cutting the lane's removal into its own unit was the alternative: the
  default does not need the removal, since with no frontline source `resolveReviewPolicy` returns `skipped` for the
  lane. The cost accepted: the default, a small change, lands with the removal and not ahead of it.
- **Resolved (2026-12-08):** every item under Design, each decided by the Owner in this unit's pass.
- **Open:** none.
- **Next:** readiness, then a fresh review loop, then capture.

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
  the throughline rules out. Where no evaluator can run, the setting's off value (`review.standard_sources: []`) covers
  the project, and the Owner-accepted stop covers a review that has a completed pass. An Errand's first pass that cannot
  run has neither: `code-review` § Errand stop needs an open pull request and a completed pass or a provider's
  completion receipt. The zero-pass stop `review-orchestration-right-sizing` designs (`bda801cf`) covers that case for a
  `recommended` review only; a `required` review whose first pass cannot run has no planned exit but the off value. `arc
  init` says what exists at launch and promises nothing further. ADR: covered by the new ADR.
- **The off value turns code review off, for an Errand as for a work unit.** With an empty list `resolveReviewPolicy`
  returns `no-op`, and `readErrandRoutedObligation` still reports `review-required` for an Errand head with no recorded
  review; the Errand status path is brought into line. `arc review local prepare` refuses on an empty list, with a
  remedy that names the setting. Today `createLocalPolicyRequest` forces `delegated-agent` there, and the review it
  starts cannot finish: on a throwaway Errand, prepare, attest and reduce succeeded and `arc review resolve` then failed
  with "attempts must be an ordered unique subsequence of configured sources" (`validateConfiguredAttempts`). Keeping
  explicit prepare working was the alternative; it needs a continuation designed through response and successor passes
  on both vehicles. ADR: covered by the new ADR.
- **The default's reach is stated as it is.** Code review is on by default for a work unit and for an Errand under
  `full` protection. Under the shipped `branch.protection: partial` an Errand is not reviewed, and what `arc init` says
  states that. The gap is not intended: partial protection relaxes branches and pull requests, and a local review needs
  neither. It is structural: a partial Errand has no claim, and `arc review local prepare` refuses without one ("No
  single work unit or Errand is active at this checkout to review for"). Closing it needs an owner for review records on
  an Errand that has none, which is the Errand's review binding `review-orchestration-right-sizing` designs, so the
  concern is routed there (`c968060e`) and not built here. Taking it into this unit was the alternative; it would be
  built on the model that unit replaces. It is not a regression: before this unit nothing is reviewed by default. ADR:
  none; temporary, until that entry lands.
- **No migration and no notice for an existing config.** ARC has no users beyond its own projects. A config with no
  `review.standard_sources` key takes the new default as soon as the new CLI runs. A project that never edited its
  config takes it at its next `arc update` (`mergeFileContents` takes the new packaged file whenever the project's copy
  equals its stored baseline, so an untouched `[]` cannot be told from a chosen one). A config that still names a
  frontline key is not migrated or warned about beyond what `validateConfigFile` already reports for an unknown key.
  ADR: none; temporary, under the pre-release posture.
- **This repository's setting changes in a change of its own,** apart from the build: `review.standard_sources` goes
  from `[codex-pr,delegated-agent]` to `[delegated-agent]`. Its `arc-config.yml` is tracked, so a branch gets the new
  list when it merges base, and a unit whose current pass holds a `codex-pr` attempt is then refused (Traced, A changed
  source list). So the switch is made when no live unit's current pass holds a hosted attempt, which the project manager
  checks at the switch. A unit caught keeps the old list on its own branch until its pass settles. ADR: none; a
  project's own configuration value meets none of the five criteria.

### The lane's removal

- **What goes.** The `arc review frontline resolve` and `arc review frontline run` verbs; the frontline half of
  `--lanes` and of every request, result and record shape; the `coderabbit-cli` source, the only one
  `REVIEW_SOURCE_CAPABILITIES` declares for the lane, with `providers/coderabbit/executable.ts` and `process.ts`; the
  settings `review.frontline_sources` and `review.frontline_max_passes` and the git config key `arc.frontlineSources`; a
  decision's `lane-skip` choice, which `ReviewDecisionSchema` admits only for the frontline lane; the routing reason
  `frontline-inactive`, the policy request's `frontlineActive`, and the advisory `unrecordedLaneAdvisory` writes for
  unrecorded frontline progress; the `code-review-frontline` method and the lane's passages in the 18 other shipped
  content files (Size). The standard lane's hosted sources `coderabbit-pr` and `codex-pr` stay. ADR: covered by the new
  ADR.
- **What a surviving file uses from a lane-named file moves.** A lane-named file is not deleted whole by its name.
  Surviving files import 63 exports from 27 lane-named modules (counted from every import of a lane-named module at
  `a6cb1bece0`); each either goes with the frontline code that uses it or moves under another name, and the spec
  classifies all 63. Known to move: `parseReviewSourceIds`, which parses the standard list too;
  `readNativeApprovedFixPassJudgment`, which reads conditional pass authority for the standard lane; and the response
  binding (`FrontlineResponseBindingSchema` and its bound form), which carries a delivery plan's root Candidate head
  beside the selected member for requests the standard lane shares. ADR: none; code organization.
- **A private delivery plan's review target is unchanged.** `selectDeliveryReviewMember` picks the member standard
  review targets by walking each member's frontline state, and keeps the last member when every one is skipped or
  complete, which is every case with no frontline source. With the lane gone the selection is that result: the plan's
  terminal member, with its root Candidate head carried as today. ADR: none; existing behavior kept.
- **Nothing takes the lane's place now.** Where a project wants a second reviewer, the choice was an ordered source or a
  pass rule such as two model families for a sensitive class. Either is new mechanism: no setting asks for complete
  passes from two sources, and no local review record names a model (Traced, Sources). No project asks for it: this
  repository dropped its own frontline source on 2026-12-03. It becomes a non-goal with its trigger. ADR: covered by the
  new ADR.
- **The `lane` field stays, with `standard` as its one value.** Requests keep `lanes.standard`, records keep `lane:
  "standard"`, and the lane keeps its name. Flattening the field out of every request, result and record was the
  alternative: it reshapes each of them a second time just before `review-orchestration-right-sizing` moves review onto
  its head-bound model, which reshapes them again. The cost of keeping it is a field with one value until then. ADR:
  none; temporary.
- **Stored frontline records are deleted, with no reader kept for them,** under the pre-release posture
  (`DEV-RULES.PROJECT` § Engineering Standards). ADR: none; temporary, under the pre-release posture.
- **The removal lands as a quiet cutover, with no mechanism.** The property: once the removal has landed in a
  repository, no CLI without it writes or reads review state there, and no CLI with it reads review state written before
  it. Two conditions give that here. At landing no review is in progress: no live work unit or Errand holds a review
  record, stored or in flight, and no local review's source is pinned. After landing, every checkout takes the removal
  before its next review command, by merging base or by starting its branch from it. The check at landing is a parse of
  every live review record with the new schemas, and an empty pin list. ADR: none; temporary, a one-time cutover.
- **What the cutover costs, and what it accepts.** The project manager holds reviews around the landing: on 2026-12-08
  that is 3 active units among 19 checkouts. A unit that reviews on the old CLI after landing, or still holds old
  records when it must merge, has no recovery of its own, since its records cannot be removed and hand edits are barred;
  it goes to the Owner. That dead end is accepted for a one-time event among this repository's own units.
- **Other projects.** One installed CLI serves every unit there, so the upgrade is taken while no review is in progress,
  and review-gate state written before it is cleared at that moment: on the repository arm
  `LocalReviewOperationStateStore.readOperationSnapshot` reads one shared operations directory, where an ended frontline
  record would otherwise stay. In this repository, on the stored arm, the directories nothing reads (operations,
  outcomes, evidence, and landed units' in-flight records) are deleted by hand after landing.
- **Alternatives to the cutover.** A rule keyed to which unit merges what: two review looks showed its readers and
  writers have no closed list (the repository arm's shared directory, the cross-owner sweep in
  `createNativeLocalSourceSweepRecords`, ended pins, old checkouts that keep writing). Schemas that keep accepting the
  old keys: a reader kept, with the frontline outcome and decision schemas kept beside it. A schema-version bump, with
  readers skipping older records so a unit that crosses mid-review reviews again: new mechanism for a one-time event,
  and `sweepLocalReviewSources` releases the source of any pin it finds no record for. A verb that removes a unit's
  review records: the same (`review-orchestration-right-sizing` has review records leave at teardown, `914da12d`).
- **Frontline defects that go with the lane.** `executeFrontlineRun` refuses replay (`uncertain-provider-execution`) and
  `assertFreshRetryAdmission` leaves no reachable retry (`70ed5312`); stale private frontline dispositions were selected
  as pending corrections (`review-fix-response-invalid`, `review-fix-response-ambiguous`; `0811a49e`). Both are folded
  in `review-orchestration-right-sizing`'s draft on the lane's removal, and the cutover above answers what happens to a
  review's stored responses.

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

- The extraction's figure is the first two rows: gross lines in files named for the lane, about 13,400. Matching lines
  under-count an edit, so the total is unknown above that floor, and not all of the floor is deletion (Design, What a
  surviving file uses from a lane-named file moves).
- That floor includes `providers/coderabbit/executable.ts` and `process.ts` (249 lines), which only
  `frontline-run-composition.ts` imports.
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
- **Stored records in this repository.** `bindReviewFamilyPorts` selects the stored arm when the store keeps state off
  the branch, and the repository arm otherwise. On the repository arm,
  `LocalReviewOperationStateStore.readOperationSnapshot` parses every file in the shared operations directory and
  returns `incomplete` on one it cannot parse, whichever unit wrote it. On the stored arm,
  `NativeReviewInFlightStateStore.readOperationSnapshot` parses only the entries under the current work item's prefix.
  This repository is on the stored arm: its operations, outcomes and evidence directories hold 1,393, 421 and 702 files,
  none written since 2026-11-27 (523 operation records are `frontline-run` or `frontline-phase`, or `lane-progress` for
  the frontline lane). So a frontline value leaving the schemas cannot stop an unrelated unit here; it stops a unit in
  review on its own records, and it stops every unit in a project still on the repository arm.
- **What a stored record holds, and who reads it.** `ReviewEvidenceObjectSchema` stores the response's whole policy
  request under `ReviewPolicyCommandRequestSchema`, a strict object whose keys include `lane` and `frontlineActive`. So
  every evidence record written before the removal carries a key the removal takes out of the schema, on the standard
  lane too. An integration-boundary record's reservation (`StandardReviewReservationV1Schema`) holds the obligation's
  routing reasons and the saved source list. `review/outcome` and `review/decision` are create-only in
  `KIND_MECHANISMS`, and no command removes a live unit's review records. `deriveReviewReadinessBinding` and
  `checkReviewOutcome` list every record of the kind for one owner and parse before they filter, so one record that no
  longer parses refuses that owner's review reads and its publish check. One reader crosses owners: `prepareLocalReview`
  runs a source sweep, and `createNativeLocalSourceSweepRecords` parses the in-flight record of every pending local
  review whose source is still pinned, and throws on one it cannot parse. `mergeArchiveTree` composes archived folders
  as tree entries and imports no kind parser, so archived records pass through no parser at sync.
- **Counted on 2026-12-08.** No live work unit or Errand holds an outcome, evidence or decision record: the 175 live
  refs hold 25 review records, all adversarial passes. The in-flight directory holds 187 records; its frontline records
  belong to 16 Errands, all landed, and its 93 local-review records carry no reason the removal takes out. The 2026 Q4
  archive holds 458 review records; all 140 evidence records, 15 outcomes and 13 decisions carry a frontline value, and
  all 458 parse today. Five of the Q3 archive's 13 candidate records already fail today's parser, left so by an earlier
  narrowing.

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
  config file and the setup workflow say about it.
- The off value: the Errand status path, and `arc review local prepare`'s refusal on an empty list.
- The frontline lane's code, tests, settings, methods and workflow text (Design, What goes), with what surviving files
  use from it moved.
- The new ADR.
- The cutover's landing check, run once.

## Non-goals

- An owner-review obligation (`160d770a`, open in `review-orchestration-right-sizing`).
- A hosted provider's blocking review at merge, and hosted sources' own defects (`review-source-authority`).
- A second reviewer on one change, whether as a required second source or a pass rule over model families. Trigger: a
  project asks for one.
- Config migration, and notices for removed keys or the changed default.
- Review for an Errand under partial protection (`review-orchestration-right-sizing`, `c968060e`).
- A cancelled, unrun review that still blocks its head (`2b684c4c`), an accepted stop for a review with no completed
  pass (`bda801cf`), and the fate of a conditional approval a cancelled pass consumed (`982cfcf5`).
- A rule for a source list that changes while a review is in flight (`review-source-authority`, `a5a53f8e`).
- A reader, a version skip, a migration or a removal verb for review records written before the removal.
- This repository's own source list, which changes in a change of its own.
- The evaluator's isolation (`review-evaluator-isolation`).
- The pages under `docs/`, which the documentation sweep rewrites as a whole (`docs-content-sweep`).

## Coordination

- The throughline every member works against is in `draft-review-orchestration-right-sizing.md`;
  `cohort-review-right-sizing.md` names it and the seams between members.
- `review-evaluator-isolation` splits off the slice the default's change needs (the non-author boundary across chunking,
  report storage and compaction recovery). That slice lands before this unit or with it; which is settled with that unit
  once the slice is sized.
- The project manager holds the quiet cutover (Design, The lane's removal) for this repository and passes it to other
  projects' CLI upgrades, and checks this repository's source-list switch when it is made.
- `review-guidance-cut` also changes `code-review-frontline` and `code-review-standard`; whichever lands second re-reads
  its list against the other's change.
- `review-source-authority` and `host-policy-evidence` design hosted review, which becomes an opt-in here.
  `review-source-authority`'s inbound entries on frontline targets and outcomes (`c7d9455d`, `26b6845e`) go moot with
  the lane, and it holds the changed-source-list rule as its inbound entry `a5a53f8e`, routed from this unit's design
  review on 2026-12-08.
- The rule files' owner changes `AGENT-BRIEF.ARC`'s review-authority paragraph, which names `code-review-frontline`.
- `review-orchestration-right-sizing` holds two concerns routed from this unit on 2026-12-08: review for an Errand under
  partial protection (`c968060e`, from the walk) and the cancel rule (`2b684c4c`, moved by the Owner after the design
  review; the project manager confirmed the home). It also owns the zero-pass accepted stop (`bda801cf`) and the fate of
  a consumed conditional approval (`982cfcf5`).

---
