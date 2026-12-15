# Spec (`detailed` · `RFC`): frontline-lane-removal

- **Origin:** [internal]

- **Purpose:** Remove the frontline review lane, keeping older stored records readable, so that a standard review in
  progress carries on through the upgrade. The lane no longer earns its place on the core path, and its records are
  suspended work that a newer build has to resume, not only parse.

---

## Introduction / Context

ARC's review gate has two lanes. The **standard lane** carries the review a change owes: a local evaluator
(`delegated-agent`) or a hosted one (`coderabbit-pr`, `codex-pr`). The **frontline lane** is an optional, advisory
review before publication, run with `arc review frontline resolve` and `arc review frontline run`. Its only source is
`coderabbit-cli`, the only entry `REVIEW_SOURCE_CAPABILITIES` declares for that lane, and its method,
`code-review-frontline`, ships off.

The lane no longer fits. Once the standard lane can run locally before publication, frontline is one more pass at the
same point, at most a slot for another model. It still costs every reader of the review gate: 37 source files and 43
test files are named for it, and 117 other source files mention it.

Removing it is not mostly deletion, because of two facts about stored state:

- **Stored review records are suspended work.** They hold requests replayed as command input
  (`createLineageReviewComposer` copies a record's `responsePolicyRequest` into its settlement action), saved next
  actions, replay tokens, and a requirement compared with fresh routing.
- **The store has no version boundary.** Each checkout runs its own build against one shared store, and the worktrees of
  a clone share one Git common directory. An older and a newer build meet over the same records.

Terms used below:

- **Older build / new build:** an ARC build from before, or from after, this change.
- **Stored review record:** a record of the kinds `review/outcome`, `review/evidence`, `review/evidence-root-selection`,
  `review/decision`, `review/candidate` or `review/integration-boundary`.
- **In-flight record:** a review operation's machine-local state in the Git common directory, read through
  `ReviewInFlightRecordSchema`.
- **Saved checkpoint:** the composition `arc integrate checkpoint` saves and `arc integrate merge` reads back through
  `readIntegrationCheckpointComposition`.

**What the records hold**, measured in this repository on 2026-12-10. Of 490 stored outcomes, evidence records,
decisions and integration boundaries, live and archived, every standard-lane record held at most one trace of the
frontline lane, the request flag `frontlineActive`. Only the lane's own records held more: 15 outcomes, 8 evidence
records and 19 decisions. No live unit had a frontline finding, response or saved step.

## Goals

1. `arc review frontline` and the frontline settings no longer exist. Shipped content no longer names the lane. Source
   and tests name it only to read older records or to keep new ones readable by older builds.
2. A standard review in progress carries on at the cost any newer build has today. If the project had the lane off, the
   review may have to be finished on the older build.
3. Every stored review record and in-flight record that an older build reads, the new build reads to the same values. An
   older build reads the standard-lane records the new build writes.
4. Before this change merges, every live unit is checked for frontline findings, responses, saved steps and records made
   with the lane off. Anything found goes to the Owner. Later findings are neither listed nor blocking.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- A version boundary, a reset of review state, or any other general way to retire a stored format.
- Carrying frontline work in progress through the upgrade, handling or listing what is left of it, or stopping a unit on
  frontline findings.
- Carrying on a review that was started where the frontline method was off. It is finished on the version that started
  it (§ 5).
- Changing the shipped default of `review.standard_sources`, or what an empty list means.
- A second reviewer on one change. Nothing takes the lane's place.
- Migrating configuration files that still name the removed keys.
- The pages under `docs/`, which are rewritten together before the first public release.
- Removing the in-repository store arm (`ARC_IN_REPO_STORE`, which no production path sets), or later removing the
  readers this change keeps.
- Deleting the machine-local files of the review gate's `outcomes` namespace. No new build reads them, and an older
  build still can.

## Proposed Design

### 1. What goes

| Surface        | Removed                                                                                                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Commands       | `arc review frontline resolve` and `arc review frontline run`, with their help, request schemas and result envelopes                                 |
| Requests       | the `frontline` half of `--lanes`, and the lane value `frontline` in every live request                                                              |
| Results        | `run-frontline` and every other frontline state, action and payload in what a command returns                                                        |
| Source         | `coderabbit-cli` and its entry in `REVIEW_SOURCE_CAPABILITIES`; the whole `providers/coderabbit/` directory                                          |
| Settings       | `review.frontline_sources`, `review.frontline_max_passes`, and the Git config key `arc.frontlineSources`                                             |
| Method         | `code-review-frontline`, and its entry in `ACTIVATABLE_METHOD_REGISTRY`                                                                              |
| Routing        | `activity.frontlineReview`, the decision's `frontlineAction`, `FRONTLINE_ACTION_ORDER`, and a project promotion's `frontlineAction`                  |
| Lane machinery | admission, run, retry, skip, phase, follow-up advice, response projection, and the frontline outcome store (`LocalFrontlineOutcomeStore`)            |
| Settlement     | composing and confirming a `candidate-response-confirmation` action, which `composeCandidateResponseConfirmation` builds only for a frontline source |
| Tests          | the 43 lane-named test files and the lane's fixtures, under the coverage rule in Testing                                                             |

The standard lane's hosted sources `coderabbit-pr` and `codex-pr` stay, with their hosted code and fixtures.

**The lane field stays.** Records, requests and results keep `lane`, `arc review lane read` and `--lanes` keep their
names, and `standard` is the one value a new build writes. The field is kept for a later lane, and renaming it would
touch 196 source files for no change in behavior.

### 2. What surviving code takes from lane-named files

Surviving files import 63 exports from 27 lane-named modules. Each has one of three outcomes.

**Three move**, unchanged in behavior, under neutral names:

- `parseReviewSourceIds` goes to `policy/lane-policy-config.ts`. `resolveConfiguredLanePolicy` and
  `lane-read-composition.ts` parse `review.standard_sources` with it.
- `readNativeApprovedFixPassJudgment` goes to `runtime/native-approved-fix-pass.ts`, with its private helpers.
  `pre-publication-owner-judgments.ts` and `native-saved-grants.ts` read the standard lane's approved-fix pass with it.
- `FrontlineResponseBindingSchema` goes to `core/delivery-member-binding.ts` as `DeliveryMemberBindingSchema`.
  `composePrePublicationReviewRequest` carries a delivery plan's root Candidate head and selected member in it, and the
  pre-publication handler compares that head with the checkout's.

The pre-publication request and envelope keep the field name `responseBinding` and its shape.

**Five are replaced by tolerant readers** (§ 3): `FrontlineOutcomeBindingSchema`, `FrontlineAdmissionSchema`,
`PortableFrontlineAdmissionSchema`, `BoundFrontlineResponseBindingSchema`, and the `FrontlineResolveRequestSchema` that
`integration-boundary-locus-shared.ts` imports.

**The other 55 go** with the lane. Two change the code that used them:

- `createLocalFrontlineSourcePreferenceReader` goes, so `resolveConfiguredLanePolicy` loses its `preferences` input and
  reads `review.standard_sources` and `review.standard_max_passes` alone. Its callers drop the argument.
- `frontlineRetryContract` goes, so `authorizedRetryContract` (`outcome/set-rules.ts`) and `consumedRetryContract`
  (`conditional-retry-contract.ts`) compare the local contract alone.

If other work has come to use the CodeRabbit process runner before this change lands, what it uses moves out under a
neutral name instead of going.

**A delivery plan's review target stays as it is.** `selectDeliveryReviewMember` walks the plan's members and stops
early only when one owes a frontline pass. With none owed it ends on the plan's last member, and that stays the result.
The walk itself stays: it still visits every member in order and records each in `examinedTargets`, and pre-publication
keeps the caller's extra-pass grants only when a saved scope judgment names one of them (`savedScopeExamined`). Only the
frontline composition and the early stop go.

### 3. Reading what older builds stored

**The rule: what is stored is read tolerantly, and what comes in live is read strictly.** The schemas that stored
records and live commands share today keep accepting the lane's shapes. Where a command reads its input, it uses a
narrower form that admits the standard lane only.

**Tolerant readers.** A frontline shape keeps its fields and values. The checks that need the lane's own modules go:
`validateFrontline`, with `validateFrontlineResult` and the admission and source-binding schemas it reads. The lane's
records are history, and nothing on the new build acts on one (the third rule below). Every other check the older
reader makes stays, the disposition approval (`validateDispositionApproval`) among them.

| Stored shape                                                                                          | Read by                                          | What the reader keeps                                                                                            |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| an outcome's `frontline` binding                                                                      | `decodeReviewOutcome`                            | every field, as the older build reads it; `outcomeDigest`, `sourceBindingId` and `admission.policyVersion` typed |
| the lane value `frontline` and source kind `frontline`                                                | the outcome, decision and lane-progress schemas  | the value                                                                                                        |
| a decision's `lane-skip` choice                                                                       | `ReviewDecisionSchema`                           | the choice, valid for the frontline lane only, as today                                                          |
| a disposition set's `frontlineBinding`, and an evidence record's `candidate-member` binding           | `decodeReviewEvidence`                           | both as they are                                                                                                 |
| a stored policy request for the frontline lane, with its ceiling override and `coderabbit-cli` source | `decodeReviewEvidence`, saved checkpoints        | the request's values, with the source's registry entry gone                                                      |
| the in-flight state `frontline-run`, and an attempt's `frontline` binding                             | `ReviewInFlightRecordSchema`                     | every field, as the older build reads it                                                                         |
| the operation state `frontline-phase`                                                                 | `ReviewOperationStateSchema`                     | every field, as the older build reads it                                                                         |
| a saved action's `request` and `authorizationRequest`, and a `frontline` response source              | `decodeReviewIntegrationBoundary`, versions 1, 2 | every field, as the older build reads it                                                                         |
| the resolve result inside a version 1 boundary's `policy`                                             | `decodeReviewIntegrationBoundary`                | the older states and actions                                                                                     |
| a checkpoint's `review-response` action with a frontline source, or `candidate-response-confirmation` | `readIntegrationCheckpointComposition`           | every field, so that the plan re-digests to its saved value (`digestComposition`)                                |

Three rules hold the tolerance in place:

- **A tolerant shape never counts as standard-lane evidence.** `validateReviewOutcome` keeps requiring exactly one
  source binding. The lane `frontline`, the `frontline` binding and the source kind `frontline` still occur together or
  not at all.
- **Old frontline outcomes never block a new standard one** while they read and hold no unresolved conflict. The set
  rules run per lane (`checkReviewOutcomeSet`), and a standard outcome written beside stored frontline ones is admitted.
  The write check still reads and conflict-checks every listed outcome first, as today (`checkReviewOutcome`).
- **Nothing on the new build acts on a frontline record.** No command resumes, settles, repairs or counts one; where one
  would have to, it stops with § 6's shared error. A stored selector is read as it is, whatever its producer's lane, and
  the new build grants nothing from a frontline producer's selection. Store operations that treat records as data, such
  as sync and conflict resolution, move them as today. `arc store repair-review-roots` works as today for a standard
  producer beside frontline records.

**Live input.** Live commands refuse the lane value `frontline`, the source `coderabbit-cli`, a response source of kind
`frontline`, and a `frontline` key in `--lanes`. They accept the flag of § 4. A `skip` invocation stays refused for the
standard lane, with a message that no longer speaks of a frontline override.

**What is read is not acted on.** Nothing starts, resumes or waits for a frontline review. The views a command composes
(lane progress, `arc review lane read`, and the live-review check before a Candidate is re-rooted) cover the standard
lane only. The removal adds no code that searches for frontline work.

**Where the readers live.** Shapes that exist only for the lane are gathered in one module beside the review kinds,
`lib/store/kinds/review/stored-frontline.ts`, which imports no other review module, so both the kinds and
`operation-state-schema.ts` can use it. Arms of a shared schema, such as a lane enum's second value, stay in that
schema. The kept readers, § 6's shared error and the comparisons of § 4 are estimated at 150–250 lines.

The in-repository arm gets this treatment where it shares a schema, and nothing more.

### 4. The flag `frontlineActive`

A policy request carries `frontlineActive`, optional on input and `false` by default (`ReviewPolicyRequestBaseShape`).
It stays in the stored and the live schema exactly so, and no decision reads it.

- A newly composed request says `false`.
- A stored request keeps its value when its record is updated. `isReviewEvidenceAdvance` refuses most updates that
  change the request. The one it allows, where `arc review respond` completes a pending policy projection
  (`isPolicyProjectionAdvance`), keeps the stored flag too.
- Two comparisons of a stored request with a submitted one leave the flag out, since a stored request can say `true`:
  the ordinary replay and the successor replay in `respond-command.ts`.

This is what lets both builds read and advance each other's evidence, and a saved checkpoint keep its digest. Leaving
the flag out of new records was tried: the older build's checkpoint reader and `isReviewEvidenceAdvance` refused them.

### 5. The routing reason `frontline-inactive`

Today `applyAssuranceAndActivity` adds the reason `frontline-inactive` to a review's routing when the
`code-review-frontline` method is off, as it ships. The reason is part of the requirement a review is bound to.

**New routing never produces it, and it stays readable** in `CoreRoutingReasonSchema`, for stored records and for a live
request that repeats a stored one. The other lane-specific reasons (`frontline-policy-*`, the two invocation reasons and
the four source reasons) stay readable too and are no longer produced.

A review that carries the reason therefore no longer matches fresh routing. The commands that compare the two refuse
it as they refuse any mismatch today, through `ReviewProducerPolicyMismatchError`, `assertReservedLocalObligation` and
the two replay comparisons in `respond-command.ts`, with today's remedies. Such a review is finished on the version that
started it. No review record in this repository holds the reason (2026-12-11), since the method is on here, and § 11
looks for one before the merge.

### 6. Leftover frontline work

The new build does not carry frontline work. **Where surviving code meets a stored frontline record that it would have
to act on, it stops with one shared error**, and never skips the record or counts it as standard-lane work. Those places
are where the build removes a branch that handled the lane: for example an approved response or a pending approved fix
with a frontline source on a Candidate, a saved checkpoint step that names the lane, `arc review respond -` or
`arc review reduce -` on frontline input, `arc store repair-review-roots` for a frontline producer, and `arc attest`
carrying forward a stored boundary whose saved action is a frontline step, which stops before it writes anything. At
`arc integrate merge`, the whole saved plan is checked before `executeSettlementPlan` runs its first action, so nothing
is settled halfway.

`selectReviewEvidenceBranch` keeps its stop for a frontline producer with competing approved roots and no selector as it
is, so the store's write and sync checks report it as today. The stored review ports list a unit's responses
(`createReviewResponsePort`) and its disposition records through one read-side selection
(`createReviewSelectionLoader`), which selects a branch for each producer and raises the shared error in place of that
stop for a frontline producer. `NativeReviewInFlightStateStore` reads that listing, so a review command that reads such
a unit's responses or dispositions stops on the new build. A reader that lists evidence without selecting a branch, such
as `deriveReviewReadinessBinding`, which keeps standard-lane records only, reads on as today.

The error's remedy: "This unit has frontline review work, and this ARC version has no frontline lane. Finish the unit,
through its merge, on an ARC version that has the lane." An Errand's text says "Errand" for "unit". Each command reports
it under its existing error code. Where every competing root carries performed work, the older version stops too, as it
does today: `runReviewRootRepair` answers `policy-blocked`, and the unit needs the separate reconciliation that answer
names.

**A checkpoint the host has already merged is not refused.** `arc integrate merge` reads the saved plan, finds the merge
on the host, and records the landing link without running the plan.

### 7. Saved continuations

- **Replay tokens.** An integration boundary's saved command can carry a token with a frontline part
  (`PrePublicationReplayInputSchema` and its version 2). The token decodes as stored. Resuming from it drops
  `lanes.frontline` and `frontlineCeilingHeadSha` and keeps the rest, and `prePublicationJudgmentMatchesSaved` compares
  the caller's judgments with what is left.
- **Saved actions.** A stored boundary's saved action, or a version 1 `policy`, that names
  `arc review frontline resolve -` or a frontline response source is read as stored (§ 3) and is not rewritten. The live
  results that carry boundary content (`PublishedIntegrationBoundaryLocusSchema`, `RoutedReviewObligationSchema` and the
  pre-publication result, `PrePublicationReviewEnvelopeSchema`) narrow with the lane (§ 1, Results), so a status read of
  such a boundary fails where its result is validated, and shows the action as stored where it is not. No live unit
  holds one, and § 11 looks for them before the merge.

### 8. The request for an Owner-accepted stop

`prepare-design-unit` states how to record that the Owner accepts the review as done. With the lane gone, the request is
the standard half alone, given to `arc review pre-publication <wu> --lanes -`:

```json
{ "standard": { "terminus": { "mode": "owner-accepted" } } }
```

A `scopeMode` goes beside `terminus` when the lane's scope has to be named. The `frontline` half that used to go with
it, `{ "invocation": { "mode": "skip" } }`, is refused as an unknown key. No other part of the stop changes.

### 9. Settings and shipped content

- **Configs that still name a removed key** keep today's handling: `validateConfigFile` warns on an unknown key, and
  `readConfigSettings` ignores it.
- **`arc update`** inserts missing changeset thresholds after the line `review.frontline_sources`
  (`ensureChangesetAdvisoryThresholds`). It uses `review.standard_sources` instead.
- **The installed method file.** `arc update` keeps a configurable file that stops shipping and lists it as "Removed
  from framework but kept for review". `code-review-frontline.md` takes that path, and nothing reads the leftover file.
- **Shipped content.** The method file goes, and the lane's passages go from these 18 files, with the surrounding text
  rewritten to read as one lane:
    - `arc-config.yml`;
    - the methods `README`, `adversarial-review`, `code-review`, `disposition-report`, `implementation-audit`,
      `review-chunking`, `review-model`, `review-response` and `review-triage`;
    - the workflows `prepare-design-unit`, `integrate-design-unit`, `run-errand`, `01_verify-and-configure` and
      `process-task-loop`;
    - the strategies `strategy-configurability-architecture` and `strategy-session-operations`;
    - `AGENT-BRIEF.ARC`, whose rule against inferring merge safety stops naming the method.
- **A category goes with its only member.** `strategy-configurability-architecture` describes dual-scope settings, which
  a project sets and a developer can override. `review.frontline_sources` is the only one, so the category goes too.
- **Examples change lane, not subject.** Where `disposition-report` and `review-triage` use a frontline pass as their
  example, the example becomes a standard one.
- **This repository's own files** follow: the installed copies and the manifest, `arc-config.yml`, `arc-checks.yml`, and
  `TECHNICAL-OVERVIEW` § Self-Hosting Review Gate.
- A passage moved into a file with a read budget must not grow it past that budget (`lint:arc:read-budget`).

### 10. The rule for stored records

This change sets a rule for every later change to a stored machine record that holds work in progress or history. What a
build can regenerate is still cleared and rebuilt.

1. **A change keeps reading what older builds wrote.** The kind's own parser accepts the older shape and tells shapes
   apart by content, such as a binding's `kind` or an in-content `schemaVersion`, as `decodeReviewIntegrationBoundary`
   does. The store's format number never selects a parser, and no change raises it under this rule.
2. **What a change cannot keep reading becomes a new kind.** The old kind stays registered, so its stored paths stay
   admitted and no listing reports them as malformed (`decodeCapturedEntry`). Nothing resumes work from its records;
   they are still read as history and still count. The new kind's path pattern and every existing pattern match none of
   each other's paths, because a path is decoded to a key before anything else is known about a record (`keyAtPath`).
   The change that adds the kind decides how its identities relate to the old ones.
3. **An in-flight record that a pin depends on never moves, changes its name or becomes a new kind.** An older build's
   sweep releases a pin whose in-flight record it cannot find (`sweepLocalReviewSources`), which would cost another
   worktree its review. Cleanup never reads "cannot read" as "missing" (`parseCleanupRecord`).
4. **Claims only gain, and authored records stay readable.** Claims hold by presence. Metas, drafts, specs, task lists
   and inboxes are read at saved points in history, which a rewrite at the tip does not change.
5. **A strong default, not an invariant.** The code's owner may let a change drop an old reader, or move an in-flight
   record that no pin depends on, when the change names who still holds such records and what they lose.

**Additions and older builds.** Additions may land. An older build that meets a newer record stops where it parses it,
as it does today, until its checkout merges `main`; one lookup has no such guard and finds no match instead (a newer
claim, under Stated limits). What that stop costs an older build is stated and owned by each change that adds a shape or
kind, in this rule's row in the storage-coupling register. This change writes no shape or kind an older build cannot
read. The first change that adds a kind brings, before its first write, a way back for a checkout whose projection an
abandoned writer has frozen. Nothing waits for a version boundary.

**Where the rule is recorded.** An ADR holds every clause of the rule as the Owner set it on 2026-12-10. Its Status
section holds the landing order, this change's deletion first, then `review-orchestration-right-sizing`, then
`delivery-rebuild-continuity`'s D12, and the two notices given at a merge: at `review-orchestration-right-sizing`'s,
live sessions are asked to finish or cancel pending review operations before they merge `main`; at a claims-store
addition's, live sessions are told to merge `main`, since one person's checkouts read their claims on different builds.
`DEV-RULES.PROJECT` § Engineering Standards, which says development state is cleared rather than migrated, gains one
sentence: records that hold work in progress or history stay readable. A change to a stored format says so at its
opening and adds a row to the project's storage-coupling register (`cohort-state-storage.md`) for each shape it keeps or
kind it replaces; this change adds the rows for the shapes in § 3. The rule is looked at again when a change can neither
keep reading a shape nor use a new kind, or when the kept readers pass about 500 lines; `project-manager.ARC` checks for
both from the register's rows.

### 11. The check at the merge

At the merge, the unit's session reads every live unit's stored records, the saved checkpoints and this clone's
machine-local review state, decoding replay tokens and saved boundary actions, for:

- frontline findings, and approved frontline responses;
- saved frontline steps, in checkpoints and boundary actions, and replay tokens with a frontline part;
- a frontline producer with competing approved roots and no selector;
- the routing reason `frontline-inactive`.

The search includes a reason known to be present, as a control. It reads the local store refs as they are, without
fetching onto them, and compares their names with the store refs `origin` lists (`git ls-remote`). Each ref that
`origin` holds and this clone does not is named in the result, not read, and a listing that fails is reported as
failed. On 2026-12-11 `origin` held two such refs, left by closed Errands.

A token whose only frontline part is a skip, such as the one sessions add to an Owner-accepted stop until this change
lands (§ 8), needs nothing, since resuming drops it (§ 7). Anything else found goes to the Owner before the merge. On
2026-12-11 a search of the stored records, without decoding tokens, found nothing in a live unit.

**Machine-local leftovers.** On 2026-12-11 this clone's in-flight records held 15 frontline ones, written between
2026-11-30 and 2026-12-03 by Errands that have since closed (`project-manager.ARC`), and the older `evidence`,
`operations` and `retired` namespaces, last written on 2026-11-27, held older frontline records. The check counts them.
No production path reads them: in stored mode an operation reads only its own owner's in-flight records
(`NativeReviewInFlightStateStore`'s `readOperationSnapshot`), the source sweep reads only pinned operations
(`createNativeLocalSourceSweepRecords`), the older `evidence` and `operations` namespaces are read only by the
in-repository arm, one lookup of an operation by its ID among them (`readReviewedTarget`), and no code on `main` names
the `retired` one. So they stop no live unit under § 6's rule.

There is no other clone of this repository (2026-12-11), and the check does not see another clone's machine-local or
unsynced records.

### 12. One unit, and the decisions an ADR records

**Boundary:** this stays one design unit. The Owner decided so on 2026-12-11 (12:29 pm CT) with both size marks crossed:
the forecast below and a task list of eight phases. One review of the whole change set holds it, chunked along the task
list's phases, because of the forecast's shape. The forecast is 17,000–20,000 changed lines: 12,000–13,000 removed,
almost all of them whole lane-named files that a reviewer confirms by listing them, and 4,000–7,000 changed around them,
which carry one design. The count was checked again for this spec: 37 source files (4,539 lines), 43 test files (8,607
lines), and 249 lines in the two provider files without the lane's name. The three moves add about 100 lines elsewhere.

| Decision                                                                                                              | Disposition                                                              |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Stored records stay readable (§ 10)                                                                                   | a new ADR, delivered with this change, carrying every clause of the rule |
| The frontline lane is removed and nothing replaces it (§ 1)                                                           | a new ADR, delivered with this change                                    |
| The lane field keeps one written value (§ 1); leftover work stops with one shared error and is checked for (§§ 6, 11) | covered by the removal's ADR                                             |
| Tolerant stored readers and strict live input (§ 3); the flag, the reason, saved continuations (§§ 4, 5, 7)           | covered by the stored-records ADR, as its first application              |
| One unit past the size mark; today's warning for removed keys; the `outcomes` files stay                              | `none`: a planning decision, a temporary state and a tactical choice     |

## Alternatives & Rationale

- **A version boundary with a reset of a unit's review state.** Almost no live record needs one, and it would reset
  reviews that can carry on. The reset would also have to change the store, the Git common directory, checkpoints, pins
  and other clones as one act.
- **Narrowing the schemas outright,** landing when no review is in progress. The readers and writers of these records
  have no closed list. The removal branch's own review runs the new parsers before it lands, lifecycle commands outside
  `arc review` read the same records, and an archived unit with an open pull request still reads its own.
- **Keeping the lane's own schemas as the readers.** They pull seven lane-named modules, 943 lines, into the stored
  kinds, to re-check digests on records that nothing acts on.
- **One schema for stored and live, tolerant or strict.** Tolerant everywhere, a live request could name a lane that
  does not exist. Strict everywhere, stored evidence and saved checkpoints would stop parsing.
- **Dropping the flag, or leaving it out of new records.** Either changes what digests and exact comparisons cover, for
  one build or the other (§ 4).
- **Carrying the reason `frontline-inactive`.** Carrying it into fresh routing needs a rule for which record holds it,
  across reservations, operations and outcomes. Ignoring it where two routings are compared does not end there: it is
  also inside the request an approval is replayed with, and inside the one a hosted request's lock is taken on. No
  review record in use holds it.
- **Carrying frontline work through the upgrade, counting it as done, or stopping on its findings.** The first keeps the
  lane's response, retry and settlement code. The second needs exceptions in four places. A stop that holds needs a
  check on at least four merge paths and a permanent command. No live unit has such work.
- **An inert lane:** remove what starts frontline work, keep every continuation, delete later. It keeps most of the code
  this change exists to remove.

**What these choices cost.** Each is an accepted loss:

- No second model reviews one change. This is reconsidered when a project asks for one.
- There is no general way to retire an old format of a machine record.
- Source does not become free of the lane: the kept readers stay until something removes them, and may stay for good.
- A frontline finding that appears after the check in § 11, or after the check has read its unit's ref, is neither
  shown nor blocking. Only an older build can still make one.
- A unit with leftover frontline work stops on the new build with one shared error, not a message for each command, and
  is finished on the older build.
- A unit whose frontline producer has competing approved roots and no selector stops on the new build. A selection the
  older build made is read as stored, and the new build grants nothing from it. Where every such root carries performed
  work, the older build stops too, as it does today.
- A review started where the method was off meets today's mismatch refusals, whose remedies do not name the older
  version, and is finished there.
- A status read of a saved frontline step shows it as stored, or fails where the result is validated.
- Store refs that `origin` holds and this clone does not are named by the check in § 11, not read.

The last six rest on nobody having installed ARC before this lands and on there being no other clone (the Owner,
2026-12-11). `project-manager.ARC` watches for a change in either, and if one comes, all six go back to the Owner.

## Cross-cutting Considerations

### Trust boundaries

Tolerance applies only to records already in the store, the Git common directory or a saved checkpoint. Live input gets
narrower. The source-binding rule in § 3 is what keeps a loosely read record from satisfying a review obligation, and
nothing on the new build acts on a frontline record (§ 3's third rule).

### Compatibility and rollout

- **In this repository** a checkout takes the new build by merging `main`, which moves the change under review. A
  finished review can then need a repeat, as after any merge of `main` today. Its passes, responses and attestation
  stay. At the merge, `project-manager.ARC` asks live sessions to finish or cancel a running review before they merge
  `main`, and tells each paused checkout that still names the frontline source in its settings, four on 2026-12-11, to
  merge `main` when it resumes, before its next code review.
- **In an installed project with the frontline method on,** a newer CLI does not move the change, and a review in
  progress carries on, unless its Candidate names a frontline response (§ 6). Where the version number changed, a
  prepared local review takes one more `arc review local prepare`, which rebinds it, before its result is attested. Any
  version change does this today.
- **In an installed project on the shipped default,** the method off, § 5 applies.

### Stated limits

- **A review still running when the change moves** is repeated once, because `local-attest-command.ts` confirms the
  exact target. Frequency: a merge of `main` in the middle of a review. Route: finish or cancel it first.
- **A review started where the frontline method was off** meets today's mismatch refusal at each command that compares
  its routing with fresh routing (§ 5). An Errand's hosted request retried takes another lock
  (`hosted-request-owner-index.ts`), does not find its admission and can answer `ambiguous-delivery`, and a fix check
  becomes a complete pass, since `deriveReviewNextPassContext` offers the narrower look only under the same routing
  (`samePolicy`). Loss: the review is finished on the older version, or takes one wider pass. Frequency: only a project
  with the method off that upgrades mid-review; none exists, and § 11 looks for the reason. Route: finish it on the
  version that started it.
- **An older checkout that continues a review the new build started** reads the records but can refuse to go on: where
  its own request says `true` for the flag, or where its method is off and its routing adds the reason. Frequency: rare,
  since a unit has one checkout. Route: merge `main` there.
- **An older checkout can read a newer claim as not its own,** because an exact claim lookup has no guard for a claim it
  cannot parse (`storedClaimId`). Frequency: one person's checkouts on different builds, once a claims kind gains a
  shape; none does here. Route: the first change that adds to a claims kind decides how that lookup treats it.

### Testing

**Coverage rule.** A test whose only subject is the lane is deleted. A test that uses the lane to exercise behavior that
survives keeps that coverage on the standard lane.

**Fixtures.** One per stored shape in § 3, shared by the reader tests and the whole-review tests, and two valid shapes
this repository's store does not hold: a version 1 integration boundary with a policy, and a replay token that names
both lanes. Each is the smallest valid record of its shape, written by or checked against the older build's schema, with
invented finding text. The value the older build reads is kept beside each as the expected one, since those schemas go.
The saved-action fixture's `outcomeRef` carries surrounding spaces, which the older reader trims.

**Whole-review tests.** Each starts a standard review on records as an older build wrote them, stored requests with the
flag `true` among them. With the change unmoved, it then responds, attests where the vehicle does, and reaches its end
state on the new build.

### User-facing impact

Two commands, three settings and one method disappear. A project that enabled the lane loses that pass, gets a warning
for the old keys from config validation, and sees the method file listed by `arc update`.

## Success Criteria

1. `arc review frontline` is an unknown command. `arc config status` lists no frontline setting. A case-insensitive
   search for `frontline` and `coderabbit-cli` finds nothing under `packages/arc-framework/arc/` or in the CLI's help
   text.
2. In source and tests, every remaining mention of the lane is one of: a reader of § 3, the flag, a readable reason,
   § 6's shared error, the dropped token parts of § 7, or a test of these. No file outside them names it.
3. For every stored shape in § 3, a fixture reads to the value the older build gives. Before the merge, the same
   comparison over this repository's whole store and this clone's in-flight records, against `main` at the change's
   merge base, shows no difference. A record that build already refuses is listed, not counted as a difference.
4. The older build reads, and can advance, the standard-lane outcome, evidence, decision and boundary records the new
   build writes, shown by running the older build's parsers and `isReviewEvidenceAdvance` on them.
5. A review begun on older records carries on, each case as a whole-review test: a design unit's local review reaches
   `candidate-publish-ready`; a design unit's hosted review reaches the checkpoint that discharges the same request,
   with its host faked as the suite does today; an Errand's local review and its hosted review are settled.
6. A stored request with `frontlineActive: true` keeps it through every update, a pending policy projection included,
   and replays against a submitted request that says `false`.
7. New routing produces none of the reasons in § 5, and stored records and live requests that carry them still parse.
8. § 6's shared error, with its remedy, stops a unit whose Candidate names a frontline response, a saved, unmerged
   checkpoint that holds a frontline step before any action of its plan runs, a frontline producer with competing
   approved roots and no selector, and an attestation that would carry forward a boundary whose saved action is a
   frontline step, before it writes anything.
9. A checkpoint from before the upgrade that holds a frontline step, and whose merge the host had completed, records its
   landing link.
10. Live commands refuse the lane value `frontline`, the source `coderabbit-cli`, a frontline response source and the
    `frontline` half of `--lanes`, and accept the flag. The request in § 8 records an Owner-accepted stop.
11. A saved replay token that names both lanes resumes with its standard part.
12. A standard outcome is stored beside frontline ones, and `arc store repair-review-roots` previews and applies a
    selection for a standard producer beside frontline records.
13. For a delivery plan, pre-publication selects the same member and visits the same members as the older build does
    when no frontline pass is owed, and a saved scope judgment on an earlier member keeps the caller's extra-pass
    grants.
14. Both ADRs, the sentence in `DEV-RULES.PROJECT` and the register rows are in place.
15. The check in § 11 has been run at the merge, and its result, with anything found and each ref named only at
    `origin`, has gone to the Owner.

## Open Questions

None.

## Amendments

None.

---
