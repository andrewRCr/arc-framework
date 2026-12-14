# Task List: frontline-lane-removal

- **Design:** `spec-frontline-lane-removal.md`

---

## **Phase 1:** What older builds stored, pinned

_Purpose:_ Record the rule that keeps stored records readable, pin every stored frontline shape to the value the
current build reads while the schemas that read it still exist, and build the cross-build comparison later phases
re-run.

_Mode:_ `layer` through Phase 2 — closes on a settled reading layer for what older builds stored.

### `[ ]` **1.1 Record the rule for stored records — D10, D12**

- _Goal:_ The rule that a change to a stored machine record holding work in progress or history keeps reading what
  older builds wrote stands in a proposed ADR, and the storage-coupling register names each shape this change keeps.

    - `[ ]` **1.1.a Write the stored-records ADR**
        - Next free number in `.arc/reference/adr/`, `Proposed`; the merge that delivers it accepts it.
        - Every clause of the rule as § 10 states it: the five numbered rules, additions and older builds, and the
          rule's review triggers (a change that can neither keep reading a shape nor use a new kind; kept readers past
          about 500 lines).
        - Its first application: tolerant stored readers with strict live input, the flag, the routing reason and
          saved continuations (§§ 3, 4, 5, 7), with the alternatives § Alternatives & Rationale sets aside for them.
        - The Status section carries the landing order and the two merge notices of § 10.

    - `[ ]` **1.1.b Add the register rows**
        - In `cohort-state-storage.md` § Storage-coupling register, one row for each stored shape in § 3's table
          that this change keeps, owned by this unit; persist with `arc save`.

### `[ ]` **1.2 Older-build fixtures for every stored shape — D3**

- _Goal:_ Each stored shape in § 3's table, and the two valid shapes this store does not hold, has one smallest valid
  fixture committed as record bytes and checked against today's schemas, with the value today's build reads committed
  beside it as the fixed expected value the tolerant readers are held to once those schemas go.

- _Approach:_ Build each record once with the existing builders (`frontlineOutcome` in `review-outcome.ts`,
  `reviewEvidenceFixture`, the decision fixtures, `boundaryV1Fixture`, `boundaryV2Fixture`, `createFrontlineFixture`,
  `nativeFrontlineReview`), then commit its serialized bytes and its decoded value. The fixture modules load neither
  the builders nor any lane module, so the fixtures outlive both.

- _Note:_ The fixtures live in `__tests__/fixtures/stored-frontline/`, one module per record family, with invented
  finding text. The Phase 3 whole-review tests seed from them.

    - `[ ]` **1.2.a Outcomes and decisions**
        - A frontline outcome with its `frontline` binding, lane and source kind `frontline`; a failed one whose
          `reason.detail` carries surrounding spaces; a `lane-skip` decision.

    - `[ ]` **1.2.b Evidence**
        - A disposition set with its `frontlineBinding`; an evidence record with a `candidate-member` binding; a
          stored policy request for the frontline lane with a ceiling override and the `coderabbit-cli` source, whose
          last attempt is a completed whole-target terminal pass; standard-lane requests stored with
          `frontlineActive: true`.

    - `[ ]` **1.2.c Operation state, lane progress and in-flight records**
        - Four fixtures, as the schemas split them: an in-flight record in `frontline-run`, pending, with its bound
          `responseBinding`; an in-flight lane record for the frontline lane holding an attempt with its `frontline`
          admission; operation state in `frontline-phase`, the skip marker; and a lane-progress operation holding a
          frontline attempt.

    - `[ ]` **1.2.d Integration boundaries and replay tokens**
        - For each boundary version, two saved actions: a resolver action naming `arc review frontline resolve -`
          with `request` and `authorizationRequest`, and a respond action whose `frontline` response source has an
          `outcomeRef` with surrounding spaces.
        - A version 1 boundary whose `policy` holds a resolve result in an older frontline state.
        - A replay token naming both lanes, in each token version, as the literal bytes a saved command carries.

    - `[ ]` **1.2.e Saved checkpoints**
        - A whole saved checkpoint, with its original handle, whose plan holds a `review-response` with a frontline
          source and a `candidate-response-confirmation`.

    - `[ ]` **1.2.f Pin each fixture to today's reader**
        - One unit test reads every fixture through today's public entry point (`decodeReviewOutcome`,
          `decodeReviewEvidence`, `ReviewDecisionSchema`, `ReviewInFlightRecordSchema`, `ReviewOperationStateSchema`,
          `decodeReviewIntegrationBoundary`, `decodePrePublicationReplay` with the token's version,
          `readIntegrationCheckpointComposition`) and asserts the committed expected value.

### `[ ]` **1.3 The cross-build comparison — D3, D4**

- _Goal:_ One untracked tool compares, record by record, what the branch's build and the merge base's build read from
  one captured set of records, and checks records one build wrote with the other build's parsers, so a clean result
  comes only from equal reads and real advances.

- _Note:_ Nothing here is committed. The tool lives in `packages/arc-framework/.scratch/cross-build/`; the merge
  base's checkout and its build live in `~/dev/agents/arc-framework/runs/frontline-lane-removal/`. Read the local
  store refs as they are, and never fetch onto a `refs/arc/*` name.

    - `[ ]` **1.3.a Capture**
        - One corpus per run: every store ref's name and tip; the raw bytes at every path of the six review kinds the
          spec defines, read from those refs' trees at the recorded tips without any kind's parser, so a record
          either build refuses is still captured; and the bytes of every in-flight record under
          `<Git common directory>/arc/review-gate/in-flight` and every saved checkpoint under the identity root's
          `.internal/integration-checkpoints`.
        - Each record is identified by its store ref and path, and each local file by its directory and path; the
          reads are compared under that identity.
        - A ref or file that cannot be read fails the capture. `review/adversarial-pass` records are counted and
          reported apart.

    - `[ ]` **1.3.b A reader in each checkout**
        - Each checkout runs a reader from its own sources over the captured corpus: it decodes each record's reference
          and content with its own kind's decoder, and prints one canonical value or refusal per record, with its
          commit and module root. Neither reader resolves a module from the other checkout.

    - `[ ]` **1.3.c Compare the reads**
        - Every record is accounted for once by what the two builds did: both read it, to an equal or a changed value;
          the branch alone refused it; the merge base alone refused it; or both refused it. The last two are listed
          apart as older refusals.
        - A changed value, a branch-only refusal, a record one reader did not report, or a failed capture fails the
          comparison, and a test exercises each accept and refuse combination. The report gives counts by kind and
          both build identities.

    - `[ ]` **1.3.d Advance mode**
        - Given what one build's tests wrote (3.1.a's capture), decode each record with the other build's parsers
          and run its `isReviewEvidenceAdvance` over every adjacent pair of distinct versions of one evidence record,
          in the order they were written.
        - It fails unless each of the outcome, evidence, decision and integration-boundary kinds has at least one
          record the tests wrote, every such record decodes, and every such pair, of which there is at least one, is
          accepted as an advance. Seeded records are not counted as written. The report gives counts by kind, the
          advances, refusals and both build identities.

    - `[ ]` **1.3.e The older checkout and a baseline**
        - Check out and build the merge base once. A read comparison before any reader changes shows no difference;
          record it in `notes-frontline-lane-removal.md` § Cross-build evidence.

## **Phase 2:** Tolerant stored readers

_Purpose:_ Move the three surviving exports to neutral modules and read every stored frontline shape through
`stored-frontline.ts`, so the stored readers no longer depend on the lane's own schemas.

_Exit criterion:_ Every Phase 1 fixture reads to its expected value through the readers 1.2.f names, every frontline
shape those readers use comes from `stored-frontline.ts`, which imports no other review module, and the whole-store
comparison shows no difference.

_Design decisions:_ Through Phase 5, each task carries every importer, test, fixture and helper its change breaks, so
both type checks pass at its commit; a module goes in the commit that removes its last importer, and a type narrows
with or after its consumers. See `notes-frontline-lane-removal.md` § Task plan decisions.

### `[ ]` **2.1 Move the three surviving exports to neutral modules — D2**

- _Goal:_ The standard lane's source-list parsing, its approved-fix pass judgment and a delivery plan's member binding
  live in neutral modules with unchanged behavior, so deleting the lane's modules deletes none of them.

- _Note:_ Lane modules that still use them, `frontline-source-preferences.ts` and `nativeFrontlineCapContinues` among
  them, import them from the new homes until they go.

    - `parseReviewSourceIds` moves to `policy/lane-policy-config.ts`; `lane-read-composition.ts` imports it there.
    - `readNativeApprovedFixPassJudgment`, with `approvedFixPassConsumed`, `matchingApprovedFix` and
      `selectedFixPerformance`, moves to `runtime/native-approved-fix-pass.ts`; `pre-publication-owner-judgments.ts`,
      `native-saved-grants.ts` and the two tests that import it follow.
    - `FrontlineResponseBindingSchema` moves to `core/delivery-member-binding.ts` as `DeliveryMemberBindingSchema`;
      `composePrePublicationReviewRequest` and `pre-publication-procedure.ts` use it, the pre-publication request and
      envelope keep the field name `responseBinding` and its shape, and the binding keeps the Candidate's `head`,
      which the handler compares with the checkout's, apart from the durable `target`.
    - Existing tests pass with only their import paths changed.

### `[ ]` **2.2 Tolerant outcome reading and the outcome set rules — D3**

- _Goal:_ A stored frontline outcome reads to the value the older build read without the lane's modules, never counts
  as standard-lane evidence, and never blocks a standard outcome written beside it.

    - `lib/store/kinds/review/stored-frontline.ts` imports no other review module and holds the tolerant outcome
      binding: every field as the older build reads it, with `outcomeDigest`, `sourceBindingId` and
      `admission.policyVersion` typed.
    - `outcome/schema.ts` reads the binding from it, and `outcome/validation.ts` drops `validateFrontline`; the cases
      of `bindings.test.ts` and `schema.test.ts` that assert its checks change in this commit. `outcome/frontline.ts`
      loses the store kind as an importer and goes with its last one in Phase 3.
    - `validateReviewOutcome` keeps requiring exactly one source binding, and the lane `frontline`, the `frontline`
      binding and the source kind `frontline` together or not at all.
    - Build `test-first` (one behavior at a time):
        - Each outcome fixture decodes to its expected value through `decodeReviewOutcome`, the failed one's
          `reason.detail` trimmed as the older reader trims it.
        - An outcome pairing the `frontline` binding with the standard lane, a standard binding with source kind
          `frontline`, or the frontline lane and binding with source kind `local` is refused; so is one with no source
          binding or two.
        - `checkReviewOutcome` admits a standard outcome written beside stored frontline outcomes of the same owner,
          and refuses one beside a frontline outcome with an unresolved conflict.

### `[ ]` **2.3 Evidence and decision kinds read their frontline shapes as stored — D3**

- _Goal:_ Stored evidence and decisions read their frontline shapes to the older build's values, and every check the
  older reader makes on them holds without the `coderabbit-cli` source's registry entry.

    - A disposition set's `frontlineBinding` reads through a shape in `stored-frontline.ts` in place of
      `FrontlineDispositionBindingSchema` (`disposition-records.ts`). The machine-local frontline outcome record in
      `advisory-records.ts`, which evidence does not hold, keeps its schemas until its last reader goes in Phase 5.
    - Every check the older reader makes stays, `validateDispositionApproval` among them.
    - `stored-frontline.ts` holds the `coderabbit-cli` source's eligibility facts as `REVIEW_SOURCE_CAPABILITIES`
      states them today, and `lastEligibleAttempt` (through `sourceDiagnostic`, `review-policy-driver.ts`) uses them
      for a stored attempt of that source, so `validateTerminalPassProgress` keeps checking a stored frontline
      request once the entry goes.
    - Build `test-first` (one behavior at a time):
        - The evidence fixtures decode through `decodeReviewEvidence` and the decision fixtures through
          `ReviewDecisionSchema`, each to its expected value; `lane-skip` stays valid for the frontline lane only.
        - The stored frontline policy request with `completedPasses: 0` after its completed terminal pass is refused,
          as the older reader refuses it.

### `[ ]` **2.4 Tolerant operation-state and in-flight reading — D3**

- _Goal:_ Operation state (`frontline-phase` and lane progress) and in-flight records (`frontline-run`, and a lane
  record's attempt with its `frontline` admission) read to the older build's values through `stored-frontline.ts`.

    - `operation-state-schema.ts` takes tolerant admission, portable admission and bound response binding shapes
      from `stored-frontline.ts` in place of `FrontlineAdmissionSchema`, `PortableFrontlineAdmissionSchema` and
      `BoundFrontlineResponseBindingSchema`; `ReviewInFlightRecordSchema` reads through them, and the live callers
      that use those shapes' fields keep their types until they go.
    - `lane-attempt-validation.ts` stops parsing a pending frontline attempt as an executable admission; the refusal
      to execute one stays at the run command's boundary until Phase 3 removes the command, and the case in
      `in-flight-state-store-composition.test.ts` that asserts it moves there in this commit.
    - Build `test-first` (one behavior at a time):
        - Each fixture of 1.2.c decodes to its expected value through its reader.

### `[ ]` **2.5 Tolerant integration-boundary, replay-token and checkpoint reading — D3, D7**

- _Goal:_ A stored integration boundary, version 1 or 2, a saved replay token and a saved checkpoint read their
  frontline parts as stored, and the checkpoint re-digests to its saved value.

    - `integration-boundary-locus-shared.ts` types a saved action's `request` and `authorizationRequest` with a
      tolerant resolve-request shape from `stored-frontline.ts` in place of `FrontlineResolveRequestSchema`, keeping
      its other checks; the `frontline` response source in `response-plan-schema.ts` stays readable.
    - A version 1 boundary's `policy` reads through a stored variant of the resolve result kept beside the boundary
      schema, with the older states and actions, apart from the live `ReviewResolveEnvelopeSchema` that
      `PrePublicationReviewEnvelopeSchema` shares, so narrowing the live result in Phase 5 leaves it readable.
    - Each replay-token version decodes through a stored schema of its own rather than the live
      `PrePublicationLaneJudgmentsSchema`, keeping both lanes and `frontlineCeilingHeadSha`, so narrowing `--lanes` in
      Phase 3 leaves what a token decodes to unchanged.
    - `readIntegrationCheckpointComposition` reads a `review-response` action with a frontline source and a
      `candidate-response-confirmation` action field for field; the plan schemas keep both after Phase 5 stops
      composing them.
    - Build `test-first` (one behavior at a time):
        - Each boundary fixture decodes to its expected value through `decodeReviewIntegrationBoundary`, the respond
          action's `outcomeRef` trimmed as the older reader trims it.
        - Each replay-token fixture decodes through `decodePrePublicationReplay` to its expected value, both lanes
          included.
        - The saved checkpoint reads through `readIntegrationCheckpointComposition` with its handle and re-digests to
          its saved value.

### `[ ]` **2.6 Compare the whole store with the reading layer in place — D3**

- _Goal:_ Over this repository's whole store and this clone's in-flight records and saved checkpoints, the branch
  reads every record to the same value as the merge base's build.

    - Run 1.3's capture and read comparison; record the invocation, both build commits, counts by kind, older
      refusals and differences in `notes-frontline-lane-removal.md` § Cross-build evidence.
    - A difference is fixed in the Phase 2 task whose reader caused it before Phase 3 starts.

## **Phase 3:** The lane's commands out

_Purpose:_ Guard the end-to-end standard review with whole-review tests from older-build records, take the frontline
composition out of pre-publication, then remove the `arc review frontline` commands with everything only they reach.

_Mode:_ `slice` through Phase 5 — closes on a standard review that, begun on older-build records, carries on to its
end state with the lane gone.

_Design decisions:_ Pre-publication loses its frontline composition before the commands go, so it emits no command that
no longer exists. The commands, their modes and envelope variants and the machinery only they reach are each
other's last callers, so they go in one commit. See `notes-frontline-lane-removal.md` § Task plan decisions.

### `[ ]` **3.1 Whole-review tests from older-build records**

- _Goal:_ A standard review begun on records as an older build wrote them carries on to its end state with the
  reviewed change unmoved, a design unit's approval replaying against a stored `frontlineActive: true`, and each test
  can hand what it wrote to the cross-build comparison.

- _Context:_ Each case names its starting records, owner, target, request identity and the approval it consumes. It
  seeds Phase 1's outcome, evidence and decision fixtures that can sit beside a standard review without frontline
  work pending on its subject, and standard-lane records as an older build wrote them, with routing as it is when the
  frontline method is on, so no `frontline-inactive` reason is bound. In the design-unit cases the stored request
  says `true`, with routing facts whose frontline action is not `skip`. The approval submits the request this build
  composes, taken from the policy result the pre-publication step returns (`pre-publication-procedure.ts`), not one a
  test fixture builds; it says `true` on today's build and `false` after 4.1, and the test asserts that value both
  times against the same resolved stored `true`. Every build composes an Errand's request with `false`
  (`status-errand.ts`, `hosted-terminal-policy.ts`), so the Errand cases seed `false`, as older builds wrote it. The
  reviewed change stays unmoved from the first response to the end state. The tests pass on today's build and stay
  green through Phase 5.

    - `[ ]` **3.1.a The capture hook**
        - A helper the 3.1 tests and 3.2.d's share: when `ARC_TEST_REVIEW_CAPTURE_DIR` names a directory, it copies
          there the review records the test seeded, then every record the test writes, each version of an evidence
          record in the order it was written (at the write, or from the store ref's history), keyed by test, so
          seeded records stay apart from written ones; otherwise it does nothing.

    - `[ ]` **3.1.b A design unit's local review reaches `candidate-publish-ready`**
        - The harness of `store-publication-selection.test.ts`, with the `delegated-agent` source in place of its
          `codex-pr` source and Owner terminus; it asserts the producer's response and the attestation on the way.

    - `[ ]` **3.1.c A design unit's hosted review reaches the checkpoint that discharges the same request**
        - The host faked as `review-fan-out-lifecycle.test.ts` fakes it; the checkpoint discharges the hosted
          admission the review began with.

    - `[ ]` **3.1.d An Errand's local review is settled**
        - The harness of the correction-pass case in `errand.e2e.test.ts`, with a response that needs no fix, so the
          change does not move; it asserts the Errand's final status.

    - `[ ]` **3.1.e An Errand's hosted review is settled**
        - From `review-status-errand-correction.test.ts`'s hosted-settle helper, with the requirement routed without
          `frontline-inactive` and the approvals in the store rather than the machine-local disposition store; it
          asserts the Errand's own status after the settle, not only the settle's result.

### `[ ]` **3.2 Pre-publication composes the standard lane alone — D2, D7, D8**

- _Goal:_ Pre-publication composes, resumes and records the standard lane alone: it selects and visits a delivery
  plan's members as the older build does when no frontline pass is owed, refuses a `frontline` key in fresh `--lanes`,
  resumes a saved token from its standard part, and records an Owner-accepted stop from the standard half.

    - `[ ]` **3.2.a The composition, the procedure and the handler**
        - These go from pre-publication and its handler: frontline phase closure (`frontlinePhaseClosed`,
          `settledFrontlineAdviceReader`), the skip recorders (`recordNativeFrontlineSkip`,
          `createNativeFrontlineSkipRecorder`) and the in-repository skip marker, lane preparation's use of
          `frontlineResolveRequestFromAdmission`, the procedure's frontline-first resolution with its
          `arc review frontline resolve -` projection, `pre-publication-remedy.ts`'s frontline replay, lane judgments'
          frontline closure and ceiling judgment, and `unrecordedLaneAdvisory`'s frontline call. Pre-publication no
          longer asks lane policy or the policy driver about the frontline lane.
        - The request's `frontline` part goes with every reader: `ReviewLane` and `ReviewPolicyTarget` stop deriving
          from it, the pending-review refusal drops `FrontlineResolveRequest`, the handler's resume commands read the
          standard target, and the skip predicate (`acceptedSingletonFrontlineSkip`) goes with the skip persistence
          it guards (`pre-publication-contract.ts`, `pre-publication-lane-preparation.ts`, `handlers/review.ts`). The
          local resume and hosted await remedies, the standard response's `resumeCommand` and
          `responseBinding.candidate.head` for the root-head check stay.
        - Tests of what goes go with it, and mixed tests (`review-pre-publication-store.test.ts`,
          `native-owner-guards.test.ts`, `native-extra-pass.test.ts`) keep their standard ceiling, additional-pass,
          owner-identity and missing-progress advisory cases. `frontline-phase.ts` and `native-frontline-window.ts`
          keep importers, and go with the last of them in 4.4.a.
        - The flag's computation in `composePrePublicationReviewRequest` stays until 4.1.

    - `[ ]` **3.2.b Fresh `--lanes` and saved replay tokens**
        - Fresh `--lanes` reads through a strict, standard-only form of `PrePublicationLaneJudgmentsSchema`. A replay
          token keeps decoding through 2.5's stored schema, and every decode for resuming drops `lanes.frontline` and
          `frontlineCeilingHeadSha` before normalization, rebinding, grant matching and
          `prePublicationJudgmentMatchesSaved` read the lanes: `--resume` (`review-pre-publication-replay.ts`), plain
          re-entry from a pending action, and the attestation-ordering recovery, whose re-issued token carries neither
          field (`handlers/review.ts`). The stored boundary command and its token are not rewritten.
        - Build `test-first` (one behavior at a time):
            - A `frontline` key in fresh `--lanes` is refused as an unknown key.
            - The both-lanes token fixture, in each version, resumes pre-publication with its standard judgments,
              through `--resume` and through plain re-entry.
            - The recovery token re-issued from a both-lanes token decodes without the two fields, in each version.
            - A token whose standard part differs from the caller's judgments is still refused.

    - `[ ]` **3.2.c The delivery plan's member walk**
        - `selectDeliveryReviewMember` keeps visiting every member in order and recording each in `examinedTargets`;
          with the frontline composition and its early stop gone it ends on the plan's last member. The selected
          member is still verified (`preparation.verify`) before any grant is resolved or written.
        - Build `test-first` (one behavior at a time):
            - A plan whose members owe no frontline pass selects the last member and visits every member, as the
              older build does.
            - A saved scope judgment naming an earlier visited member keeps the caller's ceiling and additional-pass
              grants (`savedScopeExamined`).

    - `[ ]` **3.2.d `--lanes` and the Owner-accepted stop**
        - Build `test-first` (one behavior at a time):
            - `arc review pre-publication <unit> --lanes -` given
              `{ "standard": { "terminus": { "mode": "owner-accepted" } } }` records an Owner-accepted stop, with and
              without a `scopeMode`.
        - The test runs under 3.1.a's capture hook, writing the fresh standard decision and boundary the advance
          check needs.

### `[ ]` **3.3 Remove `arc review frontline` and everything only it reaches — D1**

- _Goal:_ `arc review frontline` is an unknown command; no help text, request schema, command mode, envelope or
  registry names it; no surviving module emits its name; and every module only it reached is gone with its tests,
  `providers/coderabbit/` included.

- _Note:_ The subtasks land as one commit, so both type checks and `command-surface-documentation.test.ts` pass at it.
  What still points at the lane goes with its producer: ordinary resolve's `run-frontline` with the policy driver's
  frontline arms (4.4.a), and `reduce`'s `frontline-run` retry and the follow-up advice naming `frontline-resolve`
  that `respond` and `reduce` return with their frontline handling (4.3.b). Until 5.5's strict results refuse it,
  `arc review status` can also project a stored boundary's saved resolver action as the next step.

    - `[ ]` **3.3.a Registration, help, schemas and handlers**
        - `cli.ts`'s `frontline` command with its two subcommands, and the `--lanes` help text's frontline half;
          `handleReviewFrontlineResolve` and `handleReviewFrontlineRun` in `handlers/review.ts` with their dependency
          builders, resolve-only helpers, request-schema path entries and the run command's input-policy declaration.
        - `cli-help-content.ts`, `cli-help-summaries.ts`, `review-request-schema.ts`, `request-command-schemas.ts`,
          `register-review-schemas.ts` and `review-command-envelope-registry.ts`.

    - `[ ]` **3.3.b Command modes and envelopes**
        - `ReviewCommandModeSchema`'s frontline modes, their `COMMAND_PATHS` entries (`project-identity-remedy.ts`),
          their `reviewCommandEnvelopeVariant` variants, the run-request schema that embeds the resolve envelope
          (`frontline-run-command-schema.ts`) and the public error envelope generated from the modes; the CLI and
          schema inventories (`review-cli-surfaces.e2e.test.ts`, `production-schema-ids.ts`) follow.
        - The request and envelope schema IDs leave their registrations and the test inventories
          (`production-schema-ids.ts`, `review-schema-registration.test.ts`); the durable inventory
          (`schema-inventory.ts`) keeps its outcome record and both stored operation variants, and the production
          registry still constructs.

    - `[ ]` **3.3.c Command names surviving modules emit**
        - `continuation-invocation.ts`, `project-identity-remedy.ts`, `source-invocation.ts`, `reduce-invocation.ts`,
          and the resolve remedy in `handlers/review.ts`.
        - `command-surface-documentation.test.ts` lists the saved-action comparison in
          `integration-boundary-locus-shared.ts`, which reads a stored command, in its exception list with that
          reason.
        - Build `test-first` (one behavior at a time):
            - An emitted `arc review frontline` literal still fails the test, and the stored-command comparison
              passes it.

    - `[ ]` **3.3.d The run and resolve machinery and the provider**
        - `frontline-command`, `frontline-invocation`, `frontline-run-command`, `frontline-run-composition`,
          `frontline-retry-remedy`, `native-frontline-retry-authority`, `native-frontline-pass-judgments`,
          `frontline-operation`, `frontline-carrier`, `frontline-materialization`, `frontline-changed-files`,
          `frontline-pending-admission`, `frontline-execution-boundary`, `frontline-admission-validation`,
          `frontline-command-schema`, the outcome kind's `frontline.ts`, and `providers/coderabbit/` whole.

    - `[ ]` **3.3.e Their tests, callers and shared fixtures**
        - Their tests go: among them `coderabbit-process.test.ts`, `executable.test.ts`, the CodeRabbit agent and
          execution tests, `frontline-target-materialization.test.ts`, `frontline-run-command.test.ts`,
          `frontline-conditional-retry.test.ts`, `review-frontline-store.test.ts`,
          `review-frontline-local-base.test.ts`, `publication-frontline-pending.e2e.test.ts`, and the frontline cases
          of `review-protocol.e2e.test.ts` and `review.test.ts`.
        - Tests that reach surviving behavior through the removed handlers keep it on the standard lane: the Candidate
          lineage harness (`candidate-lineage-suite.ts`) resumes a verified Candidate fix and replays a settled no-fix
          response through standard producers, and the project-identity and live-context refusal tests keep their
          subject.
        - `native-frontline-review.ts` and `native-conditional-pass.ts` split their local and hosted setup from the
          frontline run; the conditional admission, withdrawal and supersession, Candidate continuation and schema
          cases they serve move to that setup, or to Phase 1's records where reading history is the subject, and
          mixed schema tables keep their standard rows.

## **Phase 4:** The standard path without the lane

_Purpose:_ Take the lane out of the request flag's handling and routing, stop `respond` and `reduce` with the shared
error on frontline input, take the lane out of lane policy, and show the merge base's build still reads and advances
what the branch writes.

### `[ ]` **4.1 The flag `frontlineActive` kept, written `false` and left out of replays — D4**

- _Goal:_ Both builds read and advance each other's evidence and a saved checkpoint keeps its digest: the flag stays in
  the stored and live request schemas, a new request says `false`, a stored value survives every update, and the two
  replay comparisons leave it out.

    - `ReviewPolicyRequestBaseShape` keeps `frontlineActive` optional with default `false`. No decision reads it once
      4.4.a removes the policy driver's inactive skip, the one reader it has today.
    - The flag `composePrePublicationReviewRequest` computes from method activity and routing becomes `false`; the
      explicit `false` assignments elsewhere stay.
    - The writers keep the stored flag while applying the corrected request's other fields:
      `appendAndResolveApprovedPolicy` (`respond-command.ts`), `replayNativeReviewApproval`
      (`native-review-approval.ts`) and the native successor path (`native-review-successor.ts`), so the write is one
      `isPolicyProjectionAdvance` and `isReviewEvidenceAdvance` accept. The hosted approval test that expects a
      submitted `true` to replace a stored `false` (`native-review-approval.test.ts`) expects the stored value kept,
      and keeps its settlement and idempotence assertions.
    - The ordinary and the successor replay comparisons in `respond-command.ts` compare the two requests without the
      flag.
    - Build `test-first` (one behavior at a time):
        - A newly composed request says `false`.
        - A stored request with `true` keeps it through an ordinary update and through a pending policy projection's
          completion, on the command path and the native publisher, while the projection still corrects the
          request's other fields.
        - The ordinary and the successor replay of a stored `true` request accept a submitted `false` one, and still
          refuse one that differs in another field, `standardReview.reasons` among them.

### `[ ]` **4.2 Routing produces no frontline activity, action or reason — D1, D5**

- _Goal:_ Fresh routing carries no frontline activity, action or reason, while every frontline routing reason a stored
  record or a repeated live request holds still parses, and a review bound to one meets today's mismatch refusals.

- _Note:_ `source-unbound` is also a standard attempt-failure class (`review-policy-attempt.ts`,
  `operation-state-schema.ts`, `lane-progress.ts`); only the routing reason of that name stops being produced.

    - `bindReviewMethodActivity` stops reading `code-review-frontline`, and `frontlineReview` leaves the activity
      shape (`activity.ts`, `assurance-schema.ts`).
    - `applyAssuranceAndActivity` drops `FRONTLINE_ACTION_ORDER`, the decision's `frontlineAction` and the
      `frontline-inactive` reason (`routing.ts`, `routing-schema.ts`); a project promotion's `frontlineAction` goes
      (`project-promotion-schema.ts`); the synthetic routing decisions in `reduce-command.ts` and `respond-command.ts`
      follow, and so do the tests and fixtures that import `FRONTLINE_ACTION_ORDER`, read the activation or type a
      routing decision (`routing.test.ts`, `routing-totality.test.ts`, `activity.test.ts`,
      `standard-review-projection.test.ts`, `frontline-review.ts`). Phase 1's records keep their stored routing
      values.
    - `CoreRoutingReasonSchema` and `routing-reason-facts.ts` keep `frontline-inactive`, the three
      `frontline-policy-*` reasons, the two invocation reasons and the four source reasons.
    - Build `test-first` (one behavior at a time):
        - Routing with the frontline method off adds no `frontline-inactive`, and no decision carries
          `frontlineAction`.
        - A stored record whose requirement holds each retained reason parses, and so does a live request repeating it.
        - A review whose stored requirement holds `frontline-inactive` is refused against fresh routing, with today's
          remedy, at terminal producer binding (`ReviewProducerPolicyMismatchError`), at local admission and replay
          (`assertReservedLocalObligation`), and at the ordinary and successor response replays.

### `[ ]` **4.3 The shared error, and `respond` and `reduce` on frontline input — D6, D3**

- _Goal:_ Wherever a review command would act on a stored frontline record, it can stop with one shared error whose
  remedy reaches the user unchanged under the command's existing error code; `respond` and `reduce` stop with it on
  frontline input before they write anything, so lane policy can then narrow to the standard lane.

    - `[ ]` **4.3.a The shared error**
        - One definition, in `stored-frontline.ts` so the store kinds can raise it, as a typed native refusal beside
          the three `isNativeTypedRefusal` (`native-refusal.ts`) recognizes today. Every catch between a store read
          and the command that reports it passes it on unchanged, among them `resolveReduceInvocation`'s and the stored
          result reader's (`stored-result-reader.ts`), which today wrap any error they do not list.
        - Its remedy: "This unit has frontline review work, and this ARC version has no frontline lane. Finish the
          unit, through its merge, on an ARC version that has the lane.", with "Errand" for "unit" for an Errand. Code
          that raises it without the work item's primary record, such as the selection loader
          (`createReviewSelectionLoader`), leaves the vehicle out, and the command that reports it fills it in from
          that record.
        - Each command passes the remedy through: `ReduceCommandError` and the review handler's code-derived remedies
          (`review-handler-errors.ts`) carry it, root repair reports it as it reports a `StoreRefusalError`, and
          merge's catch keeps it rather than answering `operation-failed` with a re-checkpoint remedy.
        - Build `test-first` (one behavior at a time):
            - A design unit and an Errand each get the command's error code and the remedy with their own word in the
              final JSON.
            - Raised where `resolveReduceInvocation`'s catch and the stored result reader's would see it, the error
              reaches the final JSON unchanged.

    - `[ ]` **4.3.b `respond` and `reduce`**
        - `arc review respond -` with a well-formed `frontline` response source stops with it before any write,
          whether it proposes, withdraws or approves; `arc review reduce -` on a pending `frontline-run` operation or
          an ended native frontline outcome stops with it. `respond-command.ts` and `reduce-command.ts` lose their
          frontline outcome loading, response source handling, follow-up advice and `reduce`'s `frontline-run` retry.
        - Delete `frontline-response.ts` with its tests: `frontline-response.test.ts`, and the projection case in
          `stored-result-reader-frontline.test.ts`.
        - Build `test-first` (one behavior at a time):
            - Each command, given frontline input, stops with the shared error in its final JSON and writes nothing,
              `respond` for a proposal, a withdrawal and an approval; malformed input keeps its ordinary validation
              error.
            - A stored settlement holding a frontline response source still decodes.

### `[ ]` **4.4 Lane policy reads the standard lane alone; the source and the settings go — D1, D2, D9**

- _Goal:_ Lane policy resolves from `review.standard_sources` and `review.standard_max_passes` alone, a live request
  for the frontline lane is refused where it reaches lane policy, and nothing reads, validates or ships the frontline
  settings, `arc.frontlineSources` or the `coderabbit-cli` source.

    - `[ ]` **4.4.a Lane policy and the policy driver without the lane**
        - `resolveConfiguredLanePolicy` takes the standard lane only and loses its `preferences` input; its callers in
          `handlers/review.ts`, `status-singleton.ts`, `status-errand.ts`, `status-composition.ts`,
          `local-prepare-composition.ts`, `respond-composition.ts` and `pre-publication-composition.ts` drop the
          argument and `createLocalFrontlineSourcePreferenceReader`.
        - Ordinary `arc review resolve -` and the response-policy composition (`respond-composition.ts`), which pass a
          submitted lane, refuse the frontline lane as invalid input before they reach it; a well-formed frontline
          response has already stopped with 4.3.b's shared error. Reading a stored policy request does not depend on
          it.
        - The policy driver's frontline arms go (`review-policy-driver.ts`: the explicit, inactive and no-source skips,
          the closed phase, the scope decline, the frontline exception in ceiling arithmetic and the `run-frontline`
          capability path), and so does the Errand's phase closure in ordinary resolution
          (`errandFrontlinePhaseClosed`, `handlers/review.ts`), the last importer of `frontline-phase.ts` and, through
          it, `native-frontline-window.ts`; both go here with their tests.
        - Delete `frontline-source-preferences.ts`, whose `parseReviewSourceIds` moved in 2.1, and its test.
        - Build `test-first` (one behavior at a time):
            - `arc review resolve -` naming the frontline lane is refused.

    - `[ ]` **4.4.b The settings and the shipped config**
        - `review.frontline_sources` and `review.frontline_max_passes` leave `lib/config/schema.ts` and
          `commands/config/validate.ts`; the handler's direct read of the frontline ceiling and the read of
          `arc.frontlineSources` go. `ConfigSettings` derives its keys from the registry, so the typed config fixtures
          and indexed-key assertions (`config-format.test.ts`, `status-reader.test.ts`, `config.test.ts`) change here.
        - The package's `arc-config.yml` and this repository's `.arc/system/arc-config.yml` drop both keys, and the
          review-sources text around them reads as one lane.
        - Build `test-first` (one behavior at a time):
            - A config naming either removed key gets `validateConfigFile`'s unknown-key warning, and
              `readConfigSettings` ignores it.
            - `arc config status` lists no frontline setting.

    - `[ ]` **4.4.c `arc update` anchors on the standard sources**
        - The test's pristine input lacks the thresholds and any frontline key, with another setting after
          `review.standard_sources`, so inserting there is told apart from appending; the override-preservation case
          stays.
        - Build `test-first` (one behavior at a time):
            - `ensureChangesetAdvisoryThresholds` inserts missing changeset thresholds after `review.standard_sources`
              in a config that has no frontline keys.

    - `[ ]` **4.4.d The `coderabbit-cli` source and the retry contracts**
        - The entry leaves `REVIEW_SOURCE_CAPABILITIES`.
        - `authorizedRetryContract` (`outcome/set-rules.ts`) and `consumedRetryContract`
          (`conditional-retry-contract.ts`) compare the local contract alone; delete `frontline-retry-contract.ts`.
        - Build `test-first` (one behavior at a time):
            - With the entry gone, the stored frontline policy request fixture still decodes to its expected value,
              and its `completedPasses: 0` variant is still refused.
            - Outcomes one decision admits with the same local contract stay admitted; a differing local contract is
              still refused.
            - A conditional retry compares the original local contract with the previous attempt and the replacement.

### `[ ]` **4.5 The older build reads and advances what the branch writes — D3, D4**

- _Goal:_ With pre-publication, the flag, routing, `respond`, `reduce` and lane policy changed, the merge base's build
  reads and advances the standard-lane outcome, evidence, decision and boundary records the branch now writes.

    - Run the 3.1 tests and 3.2.d's Owner-accepted stop test on the branch with `ARC_TEST_REVIEW_CAPTURE_DIR` set,
      then 1.3's advance mode over the capture with the merge base's build; it passes only on 1.3.d's terms.
    - Record the invocation, both build commits, counts by kind, the advances and any refusal in
      `notes-frontline-lane-removal.md` § Cross-build evidence. A refusal or failure is fixed where it arises, in the
      producer, the reader or the capture, before Phase 5 starts.

## **Phase 5:** Results, leftover work and saved continuations

_Purpose:_ Stop with the shared error wherever else surviving code would act on a stored frontline record, take the
lane out of results, their readers and live input, keep saved boundary actions readable, and sweep what is left.

_Exit criterion:_ The Phase 3 whole-review tests pass with every lane-named module but `stored-frontline.ts` deleted,
and `arc review frontline` is an unknown command.

_Design decisions:_ The shared error (4.3) reaches each command that meets frontline work before the result types and
live schemas narrow, so a command reaches the error rather than a parse failure. No schema a command reads input through
or returns admits a frontline value: one test over the production schema registry checks the literal values (5.3.a), and
tests at the parsers check what it cannot see, a source a pattern admits, a parser outside the registry (5.4) and a
saved command held as text (5.5). Stored records keep the tolerant forms. See `notes-frontline-lane-removal.md` § Task
plan decisions.

### `[ ]` **5.1 A Candidate and competing roots meet frontline work — D6, D3**

- _Goal:_ A Candidate whose named or required response, pending fix or superseded predecessor depends on frontline work
  stops with the shared error, and so does a frontline producer with competing approved roots wherever its responses
  or dispositions are read, while standard work beside frontline history carries on.

    - `[ ]` **5.1.a A Candidate's frontline response or fix**
        - The selected Candidate's named or required record is checked before either branch of
          `createLineageReviewComposer` (`lineage-review-composition.ts`) composes, and at the delivery handler's early
          `review-fix-response-invalid` return (`delivery-execution.ts`); `candidate-review-fix-continuation.ts`,
          `lib/delivery/review-fix-continuation.ts` and `review-fix.ts` stop with it where they read a frontline
          response or fix.
        - Build `test-first` (one behavior at a time):
            - A Candidate naming an approved frontline response with no pending fix stops with the shared error, and
              so does one with a pending approved fix with a frontline source.
            - A standard Candidate beside unrelated frontline history carries on.

    - `[ ]` **5.1.b A superseded Candidate**
        - `readCandidateInheritedLaneProgress` (`lane-progress-supersession.ts`) never continues past a missing
          standard owner on a frontline owner's account. It still reads, as history, which of the ancestor's
          responses a frontline producer performed, to choose between the two errors below, and 5.3.b keeps that read.
        - Build `test-first` (one behavior at a time):
            - A superseded Candidate whose responses only its frontline owner accounts for stops with the shared error.
            - The same disposition IDs with no matching frontline performance keep today's error, which asks to restore
              the standard owner.

    - `[ ]` **5.1.c Competing roots and root repair**
        - `selectReviewEvidenceBranch` keeps its competing-root stop as it is, so the store's write and sync checks
          report it as today. The selection loader's `select` (`createReviewSelectionLoader`), which response and
          disposition reads share, raises the shared error in its place for a frontline producer with competing
          approved roots and no selector. The selector keeps its binding, inventory and eligibility checks on an
          invalid selector; a stored selector is read whatever its producer's lane, and nothing is granted from a
          frontline producer's selection.
        - `arc store repair-review-roots` (`runReviewRootRepair`) stops with it for a frontline producer.
        - Build `test-first` (one behavior at a time):
            - Listing a unit's responses (`createReviewResponsePort`) or its disposition records
              (`listDispositionRecords`, `readDispositionRecord`) with such a frontline producer stops with the shared
              error, while `deriveReviewReadinessBinding` over the same records reads the standard lane.
            - The error reaches the final JSON through `reduce` by its operation reference and through an authority
              read (`stored-result-reader.ts`).
            - An Errand with such a producer, read through a command that takes a snapshot
              (`NativeReviewInFlightStateStore`), reports the shared error with "Errand" in its final JSON.
            - A valid stored selector for a frontline producer reads as stored and grants nothing.
            - Syncing a store that holds both frontline roots succeeds, reporting them as today.
            - `arc store repair-review-roots` previews and applies a selection for a standard producer beside stored
              frontline records, and refuses a frontline producer with the shared error.

### `[ ]` **5.2 Integration and attestation meet saved frontline steps — D1, D6**

- _Goal:_ An unmerged saved checkpoint holding a frontline step is refused whole before any action of its plan runs,
  one whose merge the host completed records its landing link, no Candidate response confirmation is composed, and
  `arc attest` stops before it writes or stages anything when it would carry forward a frontline step.

    - `[ ]` **5.2.a The Candidate response confirmation**
        - `composeCandidateResponseConfirmation` and confirming a `candidate-response-confirmation` action go
          (`candidate-response-confirmation.ts`, `createLineageReviewComposer`); the plan schema keeps reading the
          action (2.5), and the settlement execution dependencies lose `confirmCandidateResponse`, with their tests
          and the native lineage tests.

    - `[ ]` **5.2.b `arc integrate merge` and a saved frontline step**
        - The whole saved plan is checked before `executeSettlementPlan` runs its first action
          (`merge-composition.ts`); a frontline `review-response` or a `candidate-response-confirmation` stops it with
          the shared error.
        - A checkpoint whose merge the host already completed records its landing link without running the plan
          (`merge.ts`, `landing-link.ts`).
        - Build `test-first` (one behavior at a time):
            - Each retired action kind, placed after a standard one in an unmerged checkpoint, stops merge with the
              shared error and no settlement call.
            - A checkpoint holding a frontline step whose merge the host completed records its landing link.

    - `[ ]` **5.2.c `arc attest` and a stored frontline boundary**
        - Attest selects and inspects every saved action it would carry forward, the boundary's `nextAction`, a
          `postAttestContinuation`'s and one inside a convergence action, before it exports or stages the spec or
          writes the Candidate (`lifecycle-delivery-review.ts`, `attest-publication.ts`), and stops with the shared
          error on a frontline step.
        - Build `test-first` (one behavior at a time):
            - On both boundary versions, a carried frontline step, as the action, as a post-attest continuation beside a
              standard action, or inside a convergence action, stops attest with the shared error before anything is
              written or staged.
            - A superseded boundary that attest does not carry forward does not stop it.

### `[ ]` **5.3 Results, envelopes, views and outcome readers carry the standard lane only — D1, D3**

- _Goal:_ No command result carries a frontline state, action or payload, and lane progress, `arc review lane read`
  and the re-root check cover the standard lane only, while the stored validation and composition that read older
  records keep reading them, so a valid old record reaches the shared error rather than a parse failure.

    - `[ ]` **5.3.a Result envelopes**
        - `review-command-envelope.ts` loses the frontline resolve and run states, their payloads, and its imports of
          `FrontlineAdmissionSchema`, `FrontlineFollowUpAdviceSchema`, `FrontlineSemanticRecordSchema` and the
          frontline outcome types.
        - The ordinary `arc review resolve` result (`ReviewResolveEnvelopeSchema`) loses its frontline-only `skipped`
          result, its frontline lane on shared states and `ready / run-frontline`, and so do the policy request and
          approval binding it embeds (`approval-policy-binding.ts`); the version 1 boundary's stored `policy` keeps
          2.5's reader.
        - Every other result schema a command returns admits no frontline value, nested shapes included.
        - Build `test-first` (one behavior at a time):
            - One test walks every command result schema in the production schema registry
              (`createProductionSchemaRegistry`, `projectKernelSchemas`) and fails on any key or literal value naming
              `frontline` or `coderabbit-cli`, except the `frontlineActive` flag, the retained routing reasons and,
              until their tasks narrow them, lane read (5.3.b) and the results that carry boundary content (5.5).

    - `[ ]` **5.3.b Lane progress and lane read**
        - `lane-progress.ts`, `lane-progress-outcomes.ts`, `lane-read-composition.ts` and `lane-read-schema.ts`
          compose and report the standard lane only: `readReviewLaneHistory` (`lane-history.ts`) loads the standard
          owners and their dispositions, `projectReviewLaneRead` reports their rejections, and the native in-flight
          store's lane owners (`in-flight-state-store.ts`, `lane-outcome-composition.ts`) are the standard lane's. The
          frontline performances 5.1.b reads stay readable as history.
        - `validateLaneProgressState` still checks a persisted frontline admission against its lane owner.
        - Build `test-first` (one behavior at a time):
            - A unit holding a current and a superseded frontline producer, each with a rejected finding, beside a
              standard producer reads the same standard-lane progress as without them, and `arc review lane read`
              reports and reads the dispositions of the standard producer only.
            - A persisted frontline admission under the wrong lane owner is still refused.
            - 5.3.a's schema test covers lane read's result.

    - `[ ]` **5.3.c The re-root check**
        - Attest's live-review check before re-rooting a blocked Candidate (`attest.ts`,
          `lifecycle-delivery-review.ts`) inspects the standard lane only.
        - Build `test-first` (one behavior at a time):
            - A stored frontline review left live does not block the re-root; a live standard review still refuses
              it as `re-root-live-review`.

    - `[ ]` **5.3.d Outcome readers and records**
        - `FrontlineReviewResult` leaves `ReviewResult`, and every consumer that tells a result's kind apart changes in
          the same commit, which the type checks find; the outcome readers (`review-result-reader.ts`,
          `LocalFrontlineOutcomeStore` in `review-result-reader-composition.ts`, `projectStoredFrontlineOutcome` in
          `stored-result-reader.ts`, `lane-outcome-composition.ts`) drop their frontline variants.
        - The machine-local frontline outcome record's schemas (`advisory-records.ts`), which the repository outcome
          store embeds, go with their last store reader. The durable inventory (`schema-inventory.ts`) drops the
          outcome record's row and keeps both stored operation variants, and the production registry still constructs.
          `composeReviewDispositionRecord` still composes an approved record with its producer's actual source.
        - With these, the modules whose last importers they were go: `frontline-result.ts`, `frontline-follow-up.ts`,
          `frontline-outcome.ts`, `frontline-outcome-store.ts`, `frontline-source-binding.ts` and
          `frontline-response-binding.ts`, and their test importers change here, their local, hosted and lineage
          coverage moving to the standard lane.

### `[ ]` **5.4 Live input admits the standard lane only — D3**

- _Goal:_ Every command refuses the lane value `frontline`, the source `coderabbit-cli` wherever a request names a
  source, and a frontline ceiling override, and stops a `frontline` response source with the shared error; commands
  accept `frontlineActive` and the readable routing reasons, and refuse a standard-lane `skip` with a message that no
  longer speaks of a frontline override, while the stored readers keep accepting what they read.

    - Every schema a command reads input through takes a standard-only form, and the stored forms stay: local
      prepare's delivery admission keeps its tolerant form in operation state (`delivery-local-review-admission.ts`),
      and stored settlements keep the tolerant response source (`response-plan-schema.ts`). A source ID's live form
      refuses `coderabbit-cli`, which its pattern admits. `--schema` prints the strict forms.
    - A well-formed frontline response source reaches 4.3.b's shared error at each place a respond request is parsed
      (`review-handler.ts`, `handlers/review.ts`, `respond-command.ts`), rather than `invalid-input`.
    - Build `test-first` (one behavior at a time):
        - 5.3.a's schema test covers every registered command request schema too, with the same exceptions.
        - The lane value `frontline`, the source `coderabbit-cli` and a `frontline` key in `--lanes` are each refused
          at every command parser that takes that field, found from the importers of the schemas that type it, beside
          an otherwise identical standard request that is accepted. Among them: a forced `invocation.sourceId` and
          `attempts[].sourceId` in the policy request, the lane judgments of fresh `--lanes`
          (`PrePublicationLaneJudgmentsSchema`) and of local prepare, local prepare's delivery admission, the hosted
          request's ceiling override, and both status options' `--ceiling-override`
          (`ReviewStatusTargetInputSchema`, `ReviewStatusWorkUnitInputSchema`), which no registry holds.
        - A live request carrying `frontlineActive`, either value, or repeating a readable routing reason is accepted.
        - A standard-lane `skip` is refused with the new message.
        - A well-formed frontline response source gets the shared error, and a malformed one its ordinary error.
        - The stored readers still decode every Phase 1 fixture to its expected value.

### `[ ]` **5.5 Boundary results keep saved actions readable — D7**

- _Goal:_ A stored boundary's frontline saved action, or an older version 1 `policy`, reads as stored, while the live
  results that carry boundary content admit the standard lane only.

    - `PublishedIntegrationBoundaryLocusSchema`, `RoutedReviewObligationSchema` and the pre-publication result
      (`PrePublicationReviewEnvelopeSchema`, which extends each boundary version's schema) take strict result forms of
      their own. The per-version schemas the store reads and writes with (`integration-boundary/schema.ts`) keep the
      tolerant shapes, and the slug status query and the reads before validation (`handlers/status/lifecycle.ts`,
      `status-unreserved-obligation.ts`) take the stored types.
    - Build `test-first` (one behavior at a time):
        - 5.3.a's schema test covers the results that carry boundary content, with the stored types of the slug
          status query as its only exception there.
        - `arc status <slug> --json` shows as stored a boundary whose saved action is a frontline step, directly or
          as a post-attest continuation beside a standard action, and a version 1 boundary whose `policy` is frontline.
        - `arc review status` reads a version 1 boundary whose only frontline part is its `policy` as the standard
          action it projects.
        - The stored resolver-action fixture (1.2.d) is refused by the live boundary result
          (`PublishedIntegrationBoundaryLocusSchema`), by the pre-publication result and, projected from a current
          unreserved boundary, by `RoutedReviewObligationSchema`, beside a standard action that passes.

### `[ ]` **5.6 Sweep what is left in source and tests**

- _Goal:_ No lane-named module but `stored-frontline.ts` remains, and no lane-named test remains but those of the
  stored readers and the shared error.

    - `[ ]` **5.6.a The remaining lane-named modules, tests and fixtures**
        - Whatever is left of the lane's modules (`frontline-admission`, `frontline-admission-error`,
          `frontline-semantic`, `frontline-resolution`, `frontline-source`, `frontline-lane-outcome`,
          `portable-frontline-admission` among them), its tests, and the fixtures `frontline-review.ts`,
          `native-frontline-review.ts` and `coderabbit-frontline/`.

    - `[ ]` **5.6.b The other source and test files**
        - Each remaining mention in source, tests, fixtures and helpers: a test whose only subject is the lane goes,
          and one that uses the lane to exercise surviving behavior keeps that coverage on the standard lane.

### `[ ]` **5.7 Prove the standard review carries on with the lane gone** — validate exit criterion at segment scope

- _Goal:_ The segment's exit criterion holds on this head, shown by the whole-review tests, `arc check segment` and
  the unknown command.

    - Request `arc check segment`; run the Phase 3 whole-review tests and `arc review frontline`; list the lane-named
      files left under `packages/arc-framework/src` and `__tests__`.

## **Phase 6:** Shipped content and this repository's files

_Purpose:_ Take the lane out of every shipped file and this repository's own copies, rewriting the text around each
passage to read as one lane, record the removal, and account for every mention left in source and tests.

_Mode:_ `replication` — closes when the enumerated shipped files and repository copies are exhausted, the content
search is clean and every remaining mention in source and tests is accounted for.

_Exit criterion:_ A case-insensitive search for `frontline` and `coderabbit-cli` finds nothing under
`packages/arc-framework/arc/` or in the CLI's help text, `lint:arc:read-budget` passes, and every remaining mention of
the lane in source and tests is a stored or live reader of the spec's § 3, the flag, a readable reason, the shared
error, a dropped token part, or a test of these.

### `[ ]` **6.1 The method goes, and the methods read as one lane — D1, D9**

- _Goal:_ `code-review-frontline` no longer ships or registers, `arc update` keeps an installed copy for review, and
  every shipped method reads as one lane, its examples changed in lane and not in subject.

    - `[ ]` **6.1.a The method**
        - In one commit, since `lint:arc:triggers` pairs the registry entry with the file: the package's
          `code-review-frontline.md` and its `.arc/` copy, its `ACTIVATABLE_METHOD_REGISTRY` entry, its manifest
          key, its `format:tables` input in `.arc/system/arc-checks.yml`, every link, `arc.methods` entry and
          `related:` entry naming it, and the tests that open the file or check the registry
          (`framework-sync.test.ts`, `audit-method-triggers.test.ts`).
        - `audit-method-triggers.test.ts` checks a wrong default and a missing file in one case; it is split onto
          the surviving registered method, and its unregistered-method check stays.
        - Committed coverage of the update path stays generic: the residue case in `update.test.ts`, a configurable
          file that stops shipping. Run the same case once for `code-review-frontline.md`, from an older manifest's
          managed `Configurable` entry, its pristine baseline and a customized copy on disk: the first `arc update`
          lists it as "Removed from framework but kept for review" and keeps its bytes, and a second no longer manages
          it. Record the result in `notes-frontline-lane-removal.md` § Cross-build evidence.

    - `[ ]` **6.1.b Nine methods**
        - `README`, `adversarial-review`, `code-review`, `disposition-report`, `implementation-audit`,
          `review-chunking`, `review-model`, `review-response` and `review-triage`, in the package and its `.arc/`
          copy; `disposition-report` and `review-triage` keep their examples with a standard pass in place of a
          frontline one.

### `[ ]` **6.2 Workflows read as one lane — D8, D9**

- _Goal:_ Every shipped workflow reads as one lane, and `prepare-design-unit` gives the standard half alone as the
  request for an Owner-accepted stop.

    - `prepare-design-unit` (with § 8's request and its optional `scopeMode`), `integrate-design-unit`, `run-errand`,
      `01_verify-and-configure` and the `process-task-loop` template, in the package and its `.arc/` copy.
    - The content tests that read these passages, `review-gate-workflows-code-review.test.ts` and
      `pr-lifecycle.test.ts` among them, follow.

### `[ ]` **6.3 Strategies and the brief read as one lane — D9**

- _Goal:_ The shipped strategies and `AGENT-BRIEF.ARC` read as one lane, and the dual-scope settings category goes with
  its only member.

    - `strategy-configurability-architecture` loses the dual-scope category; `strategy-session-operations` loses its
      passage; `AGENT-BRIEF.ARC`'s rule against inferring merge safety stops naming the method.

### `[ ]` **6.4 This repository's technical overview and copies — D9**

- _Goal:_ This repository's own documents describe one review lane, and its installed copies and manifest match the
  package.

    - `TECHNICAL-OVERVIEW` § Self-Hosting Review Gate describes one lane.
    - `framework-sync.test.ts`, run by file, passes against the installed copies and the manifest.

### `[ ]` **6.5 Record the removal — D1, D10, D12**

- _Goal:_ The removal and what replaces nothing stand in a proposed ADR, and `DEV-RULES.PROJECT` says that records
  holding work in progress or history stay readable.

    - `[ ]` **6.5.a The removal ADR**
        - Next free number, `Proposed`: the lane goes and nothing replaces it, the lane field keeps one written value,
          and leftover frontline work stops with one shared error and is checked for at the merge (§§ 1, 6, 11), with
          § Alternatives & Rationale's alternatives and what these choices cost.

    - `[ ]` **6.5.b The rule's sentence**
        - `DEV-RULES.PROJECT` § Engineering Standards gains the sentence of § 10 beside the rule that development
          state is cleared rather than migrated.

### `[ ]` **6.6 Prove the shipped content and source are free of the lane** — validate exit criterion at segment scope

- _Goal:_ The segment's exit criterion holds on this head.

    - Run the case-insensitive search under `packages/arc-framework/arc/` and over the CLI's help text, nested review
      commands included, and `lint:arc:read-budget`.
    - List each remaining mention of `frontline` and `coderabbit-cli` in `packages/arc-framework/src` and `__tests__`
      with its category.

## **Phase 7:** Cross-build evidence and the merge check

_Purpose:_ Re-run the cross-build comparison at the final head, and prepare and run the check the landing repeats.

_Mode:_ `slice` — closes on the merge check run end to end over this clone's records.

_Exit criterion:_ The merge check reads every live unit's stored records, the saved checkpoints and this clone's
in-flight records, finds its control, and reports what it found, each store ref named only at `origin`, the leftover
counts and any input it could not read.

### `[ ]` **7.1 Re-run the cross-build comparison at the final head — D3, D4**

- _Goal:_ At the head verification will check, the whole-store read comparison and the advance check against the merge
  base's build pass on their own terms, the advance check on records the final build wrote.

    - Run 1.3's capture and read comparison, then the 3.1 tests and 3.2.d's with `ARC_TEST_REVIEW_CAPTURE_DIR` set,
      and the advance mode over their capture.
    - Record in `notes-frontline-lane-removal.md` § Cross-build evidence, as the verification run: both invocations as
      they can be re-run, the head and merge base with both build commits, counts by kind, the advances, older
      refusals and any coverage gap.

### `[ ]` **7.2 Prepare the merge check — D11**

- _Goal:_ An untracked script reports every case § 11 names across this clone's records, proves its control, and tells
  an unreadable input or a failed listing apart from finding nothing.

- _Note:_ It lives beside 1.3's tool and changes no tracked file; close the task with
  `arc task close 7.2 --state-only`.

    - It reads every live unit's stored outcomes, evidence and selectors raw, by producer, not through the response
      listing or the in-flight snapshot, which select and synthesize; the saved checkpoints in each layout they are
      kept in; and this clone's machine-local review state. It decodes replay tokens as stored, in each version and
      wherever a saved command carries one (`nextAction.command`, a `resumeCommand`, a post-attest continuation), with
      the separate ceiling-head field, and saved boundary actions.
    - It looks for frontline findings and approved frontline responses; saved frontline steps and tokens with a
      frontline part; a frontline producer with competing approved roots and no selector; and the routing reason
      `frontline-inactive`.
    - Its control is a routing reason the store is known to hold; it reports where it found it, and a run that does not
      find it fails.
    - A token whose only frontline part is a skip needs nothing, since resuming drops it; a token with any other
      frontline part is reported as found.
    - It reads the local store refs as they are, compares their names with the `refs/arc/*` refs `origin` lists
      (`git ls-remote`), and names each ref only `origin` holds without reading it.
    - It counts the machine-local leftovers on disk: frontline run and lane-progress in-flight records, and each of the
      older `evidence`, `operations` and `retired` namespaces.
    - An unreadable input, a store listing reported incomplete or with missed entries, and a failed remote listing are
      each reported as such, never as zero.
    - A rehearsal over a scratch store seeded with Phase 1's records; two independent approvals of one producer,
      with and without a selector; a record holding `frontline-inactive`; a skip-only token; and a token with another
      frontline part. It reports each case, passes the skip-only token and finds its control, kept apart from the
      seeded cases. Runs with the control removed, an input made unreadable and a failed remote listing each fail or
      report as such.

### `[ ]` **7.3 Run the merge check over this clone** — validate exit criterion at segment scope

- _Goal:_ The segment's exit criterion holds on this head, and the result is ready for verification and the landing.

    - Run 7.2's script. Record in `notes-frontline-lane-removal.md` § Cross-build evidence, as the verification run:
      the invocation as it can be re-run, the head, the control and where it was found, what it found, the refs named
      only at `origin` and the remote listing's status, the leftover counts, and any input it could not read.

## **Phase 8:** Verification

### `[ ]` **8.1 Complete verification** — load and follow `verify-design-unit.md`

---

## Success Criteria

- `[ ]` `arc review frontline` is an unknown command, `arc config status` lists no frontline setting, and a
  case-insensitive search for `frontline` and `coderabbit-cli` finds nothing under `packages/arc-framework/arc/` or in
  the CLI's help text.

- `[ ]` Every remaining mention of the lane in source and tests is a stored or live reader of the spec's § 3, the flag,
  a readable routing reason, the shared error, a dropped replay-token part, or a test of these.

- `[ ]` Every stored-shape fixture reads to its older-build value, and at the verified head the comparison of this
  repository's whole store and this clone's in-flight records against the merge base's build shows no difference, a
  record that build refuses listed rather than counted, with the result given to the Owner; the landing re-runs it at
  the merge.

- `[ ]` The merge base's build reads and advances the standard-lane outcome, evidence, decision and boundary records the
  branch writes.

- `[ ]` Whole-review tests begun on older-build records carry a design unit's local review to
  `candidate-publish-ready`, its hosted review to the checkpoint that discharges the same request, and an Errand's
  local and hosted reviews to settled.

- `[ ]` A stored request with `frontlineActive: true` keeps it through every update, a pending policy projection
  included, and replays against a submitted request that says `false`.

- `[ ]` New routing produces none of the frontline routing reasons, and stored records and live requests that carry
  them still parse.

- `[ ]` The shared error, with its remedy, stops a unit whose Candidate names a frontline response, a saved unmerged
  checkpoint holding a frontline step before any action of its plan runs, a frontline producer with competing approved
  roots and no selector, and an attestation that would carry forward a boundary whose saved action is a frontline
  step, before it writes anything.

- `[ ]` A checkpoint from before the upgrade that holds a frontline step, and whose merge the host completed, records
  its landing link.

- `[ ]` Live commands refuse the lane value `frontline`, the source `coderabbit-cli`, a frontline response source and
  the `frontline` half of `--lanes`, and accept the flag; the standard half alone records an Owner-accepted stop.

- `[ ]` A saved replay token that names both lanes resumes with its standard part.

- `[ ]` A standard outcome is stored beside frontline ones, and `arc store repair-review-roots` previews and applies a
  selection for a standard producer beside frontline records.

- `[ ]` For a delivery plan, pre-publication selects the same member and visits the same members as the older build
  when no frontline pass is owed, and a saved scope judgment on an earlier member keeps the caller's extra-pass grants.

- `[ ]` Both ADRs, the `DEV-RULES.PROJECT` sentence and the register rows are in place.

- `[ ]` At the verified head the merge check has run over every live unit's stored records, the saved checkpoints and
  this clone's in-flight records with its control found, and its result, with anything found and each store ref named
  only at `origin`, has gone to the Owner; the landing re-runs it at the merge.

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
